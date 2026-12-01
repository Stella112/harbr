// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {HarbrTestBase} from "./utils/HarbrTestBase.sol";
import {PQAuth} from "../src/PQAuth.sol";
import {ObligationRegistry} from "../src/ObligationRegistry.sol";
import {CollateralController} from "../src/CollateralController.sol";
import {HarbrPoolVault} from "../src/HarbrPoolVault.sol";
import {BuyerProgram} from "../src/BuyerProgram.sol";

/// @notice The demo scenarios (CLAUDE.md §3 and §9.7) end to end, with the exact numbers, in labelled HarbrTestUSD
///         (1 hUSD = $1). Scenario 2 (financier opens docs client-side, outsider fails) is off-chain: covered by
///         packages/seal tests and the live demo runner.
contract ScenariosTest is HarbrTestBase {
    function test_demo_scenarios_1_to_8() public {
        bindAll();

        // 1. Exporter registers the $100k cocoa invoice; carrier ships, buyer accepts.
        uint256 id = register(100 * U);
        confirmShipmentSigned(id, carrier);
        confirmBuyerSigned(id, buyer);
        assertEq(uint8(reg.statusOf(id)), uint8(ObligationRegistry.Status.Accepted), "1: Accepted");

        // 3. Financier B registers the same invoice under a new id → duplicate fingerprint.
        expectNext(abi.encodeWithSelector(ObligationRegistry.DuplicateFingerprint.selector, FP_INV001, id));
        registerSignedAs(finB, finB, FP_INV001, 100 * U);

        // 4. Sealed offers from A (80%, 2%) and B (75%, 1.5%); exporter accepts A → terms hash on chain.
        uint256 offerA = postOffer(id, finA, 80 * U, 8000, 200, bytes32("saltA"));
        postOffer(id, finB, 75 * U, 7500, 150, bytes32("saltB"));
        acceptSigned(exporter, id, offerA, finA, 80 * U, 8000, 200, bytes32("saltA"));
        assertEq(ob.accepted(id).termsHash, terms(id, finA, 80 * U, 8000, 200, bytes32("saltA")), "4: terms hash");
        assertEq(uint8(reg.statusOf(id)), uint8(ObligationRegistry.Status.Financed));
        fundAs(finA, 80 * U);

        // 5. Draw $30k ok; $60k reverts over limit.
        drawSigned(exporter, 30 * U);
        expectNext(abi.encodeWithSelector(CollateralController.OverLimit.selector, 60 * U, 50 * U));
        drawSigned(exporter, 60 * U);

        // 6. Draw $50k succeeds; limit fully used.
        drawSigned(exporter, 50 * U);
        assertEq(cc.limitOf(exporter), 0, "6: limit used");

        // 7. Forged buyer confirmation → bad signature (new shipped invoice; exporter signs as if it were the buyer).
        uint256 id2 = registerSigned(exporter, keccak256("fp INV-009"), 10 * U);
        shipOnly(id2);
        expectNext(abi.encodeWithSelector(PQAuth.BadSignature.selector));
        confirmBuyerSigned(id2, exporter);

        // 8. Buyer pays $100k into the lockbox: financier repaid first ($80,000 + 2% = $81,600), exporter gets $18,400, Paid.
        uint256 expBefore = usd.balanceOf(exporter);
        payAs(buyer, id, 100 * U);
        assertEq(usd.balanceOf(finA), 81_600 * 1e6, "8: financier first");
        assertEq(usd.balanceOf(exporter) - expBefore, 18_400 * 1e6, "8: exporter rest");
        assertEq(uint8(reg.statusOf(id)), uint8(ObligationRegistry.Status.Paid), "8: Paid");
        assertEq(ch.getRecord(exporter).paidOnTime, 1, "8: on-time payment recorded");
    }

    /// 9. Draw $65k at Shipped reverts; $60k succeeds (SUPPLIER_B's own $100k invoice).
    function test_demo_scenario_9_shipped_limit() public {
        bindAll();
        uint256 id = registerSignedAs(supplierB, supplierB, keccak256("fp SB-001"), 100 * U);
        shipOnly(id);
        uint256 o = postOffer(id, finA, 80 * U, 8000, 200, bytes32("s9"));
        acceptSigned(supplierB, id, o, finA, 80 * U, 8000, 200, bytes32("s9"));
        fundAs(finA, 80 * U);
        assertEq(cc.limitOf(supplierB), 60 * U, "Shipped: $60k");
        expectNext(abi.encodeWithSelector(CollateralController.OverLimit.selector, 65 * U, 60 * U));
        drawFor(supplierB, supplierB, 65 * U);
        drawFor(supplierB, supplierB, 60 * U);
        assertEq(cc.limitOf(supplierB), 0);
        confirmBuyerSigned(id, buyer);
        assertEq(cc.limitOf(supplierB), 20 * U, "Accepted lifts the limit to $80k");
    }

    /// 10. Exporter reaches Tier 1 after 3 on-time demo-history payments: an Accepted $100k invoice with a 90%
    ///     offer gives $85,000 (80% + 5% bonus, capped at 85%).
    function test_demo_scenario_10_tier1_limit_85k() public {
        bindAll();
        paidHistoryObligation(exporter, keccak256("hist 1"));
        paidHistoryObligation(exporter, keccak256("hist 2"));
        assertEq(ch.tier(exporter), 0);
        paidHistoryObligation(exporter, keccak256("hist 3"));
        assertEq(ch.tier(exporter), 1);
        uint256 id = acceptedObligation(exporter, keccak256("fp INV-010"), 100 * U, 90 days);
        uint256 o = postOffer(id, finB, 90 * U, 9000, 150, bytes32("s10"));
        acceptSigned(exporter, id, o, finB, 90 * U, 9000, 150, bytes32("s10"));
        assertEq(cc.limitOf(exporter), 85 * U, "Tier 1: $85k");
    }

    /// 11. Buyer program at 9%: $50k due in 60 days → supplier receives $49,260.28 now.
    function test_demo_scenario_11_early_payment() public {
        bindAll();
        bytes32 pid = keccak256("program cocoa 2026");
        // buyer + financier A sign the same terms
        uint256 bn = prog.nonces(buyer);
        uint256 fn = prog.nonces(finA);
        uint64 dl = deadline();
        bytes32 th = keccak256("sealed program terms id");
        bytes32 sh = keccak256(
            abi.encode(prog.CREATE_PROGRAM_TYPEHASH(), pid, buyer, finA, uint16(900), 500 * U, uint16(120), th, bn, fn, dl)
        );
        bytes32 dg = prog.intentDigest(prog.CREATE_PROGRAM_TYPEHASH(), sh);
        vm.prank(relayer);
        prog.createProgram(_terms(pid, finA, th, bn, fn, dl), sign(buyer, dg), sign(finA, dg));
        fundProgramAs(finA, 100 * U);

        uint64 sixty = 60 days + 1 hours;
        uint256 a1 = acceptedObligation(exporter, keccak256("sA 1"), 50 * U, sixty);
        uint256 a2 = acceptedObligation(exporter, keccak256("sA 2"), 20 * U, 30 days);
        uint256 b1 = acceptedObligation(supplierB, keccak256("sB 1"), 30 * U, 90 days);
        uint256[] memory ids = new uint256[](3);
        (ids[0], ids[1], ids[2]) = (a1, a2, b1);
        _approve(pid, ids);

        uint256 before = usd.balanceOf(exporter);
        _early(a1, exporter);
        assertEq(usd.balanceOf(exporter) - before, 49_260_280_000, "receives $49,260.28");
        assertEq(prog.advanceOf(a1).discount, 739_720_000, "discount $739.72");

        // at maturity the buyer pays face; financier A gets all of it
        uint256 finBefore = usd.balanceOf(finA);
        vm.warp(block.timestamp + 60 days);
        payAs(buyer, a1, 50 * U);
        assertEq(usd.balanceOf(finA) - finBefore, 50 * U);
        assertEq(ch.getRecord(buyer).paidOnTime, 1);
    }

    /// 12 + 13. Pool: A deposits $100k, B $50k; the pool funds a $50k draw at 2% fee; repaid → $151k; A redeems
    ///          $100,666.66, B $50,333.33. Then a pull above the buyer exposure limit reverts ExposureLimit.
    function test_demo_scenarios_12_13_pool() public {
        bindAll();
        depositAs(finA, 100 * U);
        depositAs(finB, 50 * U);
        assertEq(pool.balanceOf(finA), 2 * pool.balanceOf(finB), "shares 2:1");
        uint256 id = acceptedObligation(exporter, keccak256("fp pool 1"), 100 * U, 90 days);
        uint256 o = postOffer(id, address(pool), 50 * U, 5000, 200, bytes32("sp")); // signed by the pool manager
        acceptSigned(exporter, id, o, address(pool), 50 * U, 5000, 200, bytes32("sp"));
        drawSigned(exporter, 50 * U);
        assertEq(pool.idle(), 100 * U);
        assertEq(pool.totalAssets(), 150 * U);
        payAs(buyer, id, 100 * U);
        assertEq(pool.totalAssets(), 151 * U, "pool holds $151,000");
        assertEq(pool.previewRedeem(pool.balanceOf(finA)), 100_666_660_000, "A $100,666.66");
        assertEq(pool.previewRedeem(pool.balanceOf(finB)), 50_333_330_000, "B $50,333.33");

        // 13: committee lowers the per-buyer limit to $60k (2 of 3 signatures), then a $70k-exposure pull reverts
        _setRisk(HarbrPoolVault.Limits(100 * U, 60 * U, 100 * U), auditor, finB);
        uint256 id2 = acceptedObligation(exporter, keccak256("fp pool 2"), 100 * U, 90 days);
        uint256 o2 = postOffer(id2, address(pool), 70 * U, 7000, 200, bytes32("sp2"));
        acceptSigned(exporter, id2, o2, address(pool), 70 * U, 7000, 200, bytes32("sp2"));
        expectNext(abi.encodeWithSelector(HarbrPoolVault.ExposureLimit.selector, bytes32("buyer"), 70 * U, 60 * U));
        drawSigned(exporter, 70 * U);
    }

    // ------------------------------------------------------------ helpers

    function _terms(bytes32 pid, address fin, bytes32 th, uint256 bn, uint256 fn, uint64 dl)
        internal
        view
        returns (BuyerProgram.ProgramTerms memory t)
    {
        t = BuyerProgram.ProgramTerms(pid, buyer, fin, 900, 500 * U, 120, th, bn, fn, dl);
    }

    function _approve(bytes32 pid, uint256[] memory ids) internal {
        uint256 n = prog.nonces(buyer);
        uint64 dl = deadline();
        bytes32 sh = keccak256(abi.encode(prog.APPROVE_PAYABLES_TYPEHASH(), pid, keccak256(abi.encodePacked(ids)), buyer, n, dl));
        bytes memory s = sign(buyer, prog.intentDigest(prog.APPROVE_PAYABLES_TYPEHASH(), sh));
        vm.prank(relayer);
        prog.approvePayables(pid, ids, n, dl, s);
    }

    function _early(uint256 id, address supplier) internal {
        uint256 n = prog.nonces(supplier);
        uint64 dl = deadline();
        bytes32 sh = keccak256(abi.encode(prog.EARLY_PAYMENT_TYPEHASH(), id, prog.programOf(id), supplier, n, dl));
        bytes memory s = sign(supplier, prog.intentDigest(prog.EARLY_PAYMENT_TYPEHASH(), sh));
        vm.prank(relayer);
        prog.requestEarlyPayment(id, n, dl, s);
    }

    function _setRisk(HarbrPoolVault.Limits memory l, address a, address b) internal {
        address[] memory buyers = new address[](0);
        bool[] memory allowed = new bool[](0);
        uint64 dl = deadline();
        bytes32 sh = keccak256(
            abi.encode(committee.SET_RISK_TYPEHASH(), l.maxPerExporter, l.maxPerBuyer, l.maxSingle, keccak256(abi.encode(buyers, allowed)), committee.riskNonce(), dl)
        );
        bytes32 dg = committee.intentDigest(committee.SET_RISK_TYPEHASH(), sh);
        committee.setRisk(l, buyers, allowed, a, b, dl, sign(a, dg), sign(b, dg));
    }
}

