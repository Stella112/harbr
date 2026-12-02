// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {HarbrTestBase} from "./utils/HarbrTestBase.sol";
import {PQAuth} from "../src/PQAuth.sol";
import {ObligationRegistry} from "../src/ObligationRegistry.sol";
import {HarbrPoolVault, IRegistryMilestone} from "../src/HarbrPoolVault.sol";
import {PoolCommittee} from "../src/PoolCommittee.sol";
import {PqHolderEligibility} from "../src/PqHolderEligibility.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

/// @notice v4 fixes for the known limitations (LIMITS.md "Fixed in v4"):
///         1. split-invoice duplicates (invoiceKey without the amount) and IRN-only duplicates;
///         2. credit-history wash trading (Tier 1 needs allowed buyers and 2 distinct counterparties);
///         3. approved carriers for pool lending (2-of-3 committee);
///         4. a first-loss reserve funded by 10% of pool income, drawn first on default.
contract V4FixesTest is HarbrTestBase {
    function setUp() public override {
        POOL_RESERVE_BPS = 1000; // 10% of pool income to the first-loss reserve
        super.setUp();
        bindAll();
    }

    // ================================================================ 1. split invoices and IRN

    function test_v4_split_invoice_refused_by_invoice_key() public {
        bytes32 ik = keccak256("seller|buyer|INV-077");
        uint256 first = registerKeys(exporter, exporter, buyer, keccak256("fp INV-077 $60k"), ik, bytes32(0), 60 * U, uint64(block.timestamp + 90 days));
        // same seller, buyer and invoice number, different amount → different fingerprint, same key → refused
        expectNext(abi.encodeWithSelector(ObligationRegistry.DuplicateInvoiceKey.selector, ik, first));
        registerKeys(exporter, exporter, buyer, keccak256("fp INV-077 $40k"), ik, bytes32(0), 40 * U, uint64(block.timestamp + 90 days));
    }

    function test_v4_irn_alone_is_unique() public {
        bytes32 irn = keccak256("NGIRN-0001-PLACEHOLDER");
        uint256 first = registerKeys(exporter, exporter, buyer, keccak256("fp A"), keccak256("ik A"), irn, 10 * U, uint64(block.timestamp + 90 days));
        // everything else differs, but the same e-invoice reference → refused
        expectNext(abi.encodeWithSelector(ObligationRegistry.DuplicateIrn.selector, irn, first));
        registerKeys(exporter, exporter, buyer, keccak256("fp B"), keccak256("ik B"), irn, 11 * U, uint64(block.timestamp + 90 days));
        // no IRN (zero) never collides
        registerKeys(exporter, exporter, buyer, keccak256("fp C"), keccak256("ik C"), bytes32(0), 1 * U, uint64(block.timestamp + 90 days));
        registerKeys(exporter, exporter, buyer, keccak256("fp D"), keccak256("ik D"), bytes32(0), 1 * U, uint64(block.timestamp + 90 days));
    }

    function test_v4_invoice_key_required() public {
        expectNext(abi.encodeWithSelector(ObligationRegistry.InvalidHash.selector));
        registerKeys(exporter, exporter, buyer, keccak256("fp"), bytes32(0), bytes32(0), 1 * U, uint64(block.timestamp + 90 days));
    }

    function test_v4_exporter_signature_covers_invoice_key_and_irn() public {
        // the relayer swaps the signed invoiceKey for another one → the ML-DSA check fails
        uint256 n = reg.nonces(exporter);
        uint64 dl = deadline();
        uint64 due = uint64(block.timestamp + 90 days);
        bytes32 fp = keccak256("fp swap");
        bytes32 sh = keccak256(
            abi.encode(reg.REGISTER_TYPEHASH(), fp, keccak256("ik signed"), bytes32(0), exporter, buyer, carrier, 1 * U, due, DOC, n, dl)
        );
        bytes memory s = sign(exporter, reg.intentDigest(reg.REGISTER_TYPEHASH(), sh));
        vm.prank(relayer);
        vm.expectRevert(PQAuth.BadSignature.selector);
        reg.registerObligation(fp, keccak256("ik swapped"), bytes32(0), exporter, buyer, carrier, 1 * U, due, DOC, n, dl, s);
    }

    function test_v4_public_duplicate_check() public {
        bytes32 irn = keccak256("NGIRN-9");
        uint256 id = registerKeys(exporter, exporter, buyer, keccak256("fp Q"), keccak256("ik Q"), irn, 5 * U, uint64(block.timestamp + 90 days));
        (uint256 a, uint256 b, uint256 c) = reg.checkDuplicate(keccak256("fp Q"), keccak256("ik Q"), irn);
        assertEq(a, id);
        assertEq(b, id);
        assertEq(c, id);
        (a, b, c) = reg.checkDuplicate(keccak256("fp other"), keccak256("ik Q"), bytes32(0));
        assertEq(a, 0);
        assertEq(b, id, "a split part is caught by the key");
        assertEq(c, 0, "zero IRN never matches");
    }

    // ================================================================ 2. credit-history wash trading

    function _hist(address exp, address b, bytes32 fp) internal returns (uint256 id) {
        id = registerKeys(exp, exp, b, fp, ikOf(fp), bytes32(0), 1 * U, uint64(block.timestamp) + 30 days);
        confirmShipmentSigned(id, carrier);
        confirmBuyerSigned(id, b);
        payAs(b, id, 1 * U);
    }

    function test_v4_one_buyer_cannot_make_tier_1() public {
        _hist(exporter, buyer, keccak256("w1"));
        _hist(exporter, buyer, keccak256("w2"));
        _hist(exporter, buyer, keccak256("w3"));
        _hist(exporter, buyer, keccak256("w4"));
        assertEq(ch.getRecord(exporter).paidOnTime, 4, "raw record still counts every payment");
        assertEq(ch.qualifyingOnTime(exporter), 4);
        assertEq(ch.distinctCounterparties(exporter), 1);
        assertEq(ch.tier(exporter), 0, "one buyer, however many payments: Tier 0");
        _hist(exporter, buyer2, keccak256("w5"));
        assertEq(ch.distinctCounterparties(exporter), 2);
        assertEq(ch.tier(exporter), 1, "second allowed buyer: Tier 1");
    }

    function test_v4_payments_from_unapproved_buyers_do_not_count() public {
        // supplierB acts as a buyer the pool committee has NOT approved (e.g. the exporter's own shell company)
        _hist(exporter, supplierB, keccak256("s1"));
        _hist(exporter, supplierB, keccak256("s2"));
        _hist(exporter, supplierB, keccak256("s3"));
        _hist(exporter, buyer, keccak256("s4"));
        assertEq(ch.getRecord(exporter).paidOnTime, 4);
        assertEq(ch.qualifyingOnTime(exporter), 1);
        assertEq(ch.distinctCounterparties(exporter), 1);
        assertEq(ch.tier(exporter), 0);
        assertEq(ch.tier(supplierB), 0, "the unapproved buyer gets nothing either");
    }

    function test_v4_buyer_counterparties_are_exporters() public {
        _hist(exporter, buyer, keccak256("b1"));
        _hist(supplierB, buyer, keccak256("b2"));
        _hist(exporter, buyer, keccak256("b3"));
        assertEq(ch.distinctCounterparties(buyer), 2);
        assertEq(ch.tier(buyer), 1);
    }

    // ================================================================ 3. approved carriers

    function _setCarriers(address[] memory cs, bool[] memory allowed, address signerA, address signerB, address a, address b) internal {
        uint64 dl = deadline();
        bytes32 sh = keccak256(abi.encode(committee.SET_CARRIERS_TYPEHASH(), keccak256(abi.encode(cs, allowed)), committee.riskNonce(), dl));
        bytes32 dg = committee.intentDigest(committee.SET_CARRIERS_TYPEHASH(), sh);
        bytes memory sa = sign(a, dg);
        bytes memory sb = sign(b, dg);
        _arm();
        committee.setCarriers(cs, allowed, signerA, signerB, dl, sa, sb);
    }

    function _poolFinanced(bytes32 fp, uint256 amount, uint256 offerMax, uint16 rate) internal returns (uint256 id) {
        id = acceptedObligation(exporter, fp, amount, 90 days);
        uint256 o = postOffer(id, address(pool), offerMax, rate, 200, fp);
        acceptSigned(exporter, id, o, address(pool), offerMax, rate, 200, fp);
    }

    function test_v4_pool_lends_only_with_an_approved_carrier() public {
        depositAs(finA, 100 * U);
        _poolFinanced(keccak256("c1"), 100 * U, 50 * U, 5000);
        address[] memory cs = _oneAddr(carrier);
        bool[] memory no = new bool[](1);
        _setCarriers(cs, no, auditor, finB, auditor, finB); // committee removes the carrier
        assertFalse(pool.allowedCarrier(carrier));
        expectNext(abi.encodeWithSelector(HarbrPoolVault.ExposureLimit.selector, bytes32("carrierNotAllowed"), 50 * U, 0));
        drawSigned(exporter, 50 * U);
        bool[] memory yes = new bool[](1);
        yes[0] = true;
        _setCarriers(cs, yes, finA, finB, finA, finB);
        drawSigned(exporter, 50 * U);
        assertEq(pool.lent(), 50 * U);
    }

    function test_v4_only_committee_changes_carriers() public {
        address[] memory cs = _oneAddr(outsider);
        bool[] memory yes = new bool[](1);
        yes[0] = true;
        expectNext(abi.encodeWithSelector(PoolCommittee.SameSigner.selector));
        _setCarriers(cs, yes, finA, finA, finA, finA);
        expectNext(abi.encodeWithSelector(PoolCommittee.NotCommittee.selector, outsider));
        _setCarriers(cs, yes, finA, outsider, finA, outsider);
        expectNext(abi.encodeWithSelector(PQAuth.BadSignature.selector));
        _setCarriers(cs, yes, finA, finB, finA, auditor); // finB named, auditor signed
        vm.expectRevert(abi.encodeWithSelector(HarbrPoolVault.NotAuthorized.selector, outsider));
        vm.prank(outsider);
        pool.applyCarriers(cs, yes);
        assertFalse(pool.allowedCarrier(outsider));
        assertEq(committee.riskNonce(), 0);
    }

    // ================================================================ 4. first-loss reserve

    /// Same pool numbers as demo scenario 12 ($100k + $50k, $50k draw, $1,000 fee), with a 10% reserve:
    /// $100 of the fee goes to the reserve, so A can redeem $100,600 and B $50,300.
    function test_v4_ten_percent_of_income_funds_the_reserve() public {
        depositAs(finA, 100 * U);
        depositAs(finB, 50 * U);
        uint256 id = _poolFinanced(keccak256("r1"), 100 * U, 50 * U, 5000);
        drawSigned(exporter, 50 * U);
        payAs(buyer, id, 100 * U);
        assertEq(pool.reserve(), 100e6, "$100 = 10% of the $1,000 fee");
        assertEq(usd.balanceOf(address(pool)), 151 * U);
        assertEq(pool.idle(), 150_900e6, "reserve is not idle liquidity");
        assertEq(pool.totalAssets(), 150_900e6);
        assertEq(pool.previewRedeem(pool.balanceOf(finA)), 100_599_990_000, "A $100,599.99 (rounded down to the cent)");
        assertEq(pool.previewRedeem(pool.balanceOf(finB)), 50_299_990_000, "B $50,299.99");
        // lenders can't withdraw the reserve
        uint256 shares = pool.balanceOf(finA);
        vm.prank(finA);
        pool.redeem(shares, finA, finA);
        shares = pool.balanceOf(finB);
        vm.prank(finB);
        pool.redeem(shares, finB, finB);
        assertGe(usd.balanceOf(address(pool)), pool.reserve(), "reserve stays in the vault");
    }

    function test_v4_default_draws_on_the_reserve_first() public {
        depositAs(finA, 100 * U);
        depositAs(finB, 50 * U);
        uint256 y = _poolFinanced(keccak256("r1"), 100 * U, 50 * U, 5000);
        drawSigned(exporter, 50 * U);
        payAs(buyer, y, 100 * U); // reserve $100, totalAssets $150,900

        uint256 x = _poolFinanced(keccak256("r2"), 100 * U, 50 * U, 5000);
        drawSigned(exporter, 50 * U);
        vm.expectRevert(abi.encodeWithSelector(HarbrPoolVault.NotDefaulted.selector, x));
        pool.writeOff(x);

        uint64 due = reg.getObligation(x).dueDate;
        vm.warp(due + GRACE + 1);
        reg.markOverdue(x);
        vm.warp(due + GRACE + DEFAULT_AFTER + 1);
        reg.markDefault(x);

        vm.expectEmit(address(pool));
        emit HarbrPoolVault.WrittenOff(x, 50 * U, 100e6, 49_900e6);
        vm.prank(outsider); // permissionless
        pool.writeOff(x);
        assertEq(pool.reserve(), 0, "reserve absorbed the first $100");
        assertEq(pool.lent(), 0);
        assertEq(pool.exposureOfExporter(exporter), 0, "exposure released");
        assertEq(pool.totalAssets(), 101 * U, "lenders lose $49,900, not $50,000");
        vm.expectRevert(abi.encodeWithSelector(HarbrPoolVault.NothingToWriteOff.selector, x));
        pool.writeOff(x);
    }

    function test_v4_reserve_bps_capped() public {
        PqHolderEligibility elig = new PqHolderEligibility();
        vm.expectRevert(abi.encodeWithSelector(HarbrPoolVault.InvalidReserveBps.selector, uint16(5001)));
        new HarbrPoolVault(
            IERC20(address(usd)),
            elig,
            IRegistryMilestone(address(reg)),
            finA,
            address(committee),
            HarbrPoolVault.Limits(1, 1, 1),
            new address[](0),
            new address[](0),
            5001
        );
    }
}
