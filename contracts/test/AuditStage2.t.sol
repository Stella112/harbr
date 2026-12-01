// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {HarbrTestBase} from "./utils/HarbrTestBase.sol";
import {PQAuth} from "../src/PQAuth.sol";
import {ObligationRegistry} from "../src/ObligationRegistry.sol";
import {BuyerProgram} from "../src/BuyerProgram.sol";
import {HarbrPoolVault} from "../src/HarbrPoolVault.sol";

/// @notice Regression tests for the QoreChain Contract Auditor Stage 2 report on the v2 contracts
///         (docs/audit/2026-12-01-stage2.pdf). Decisions in docs/AUDIT.md.
contract AuditStage2Test is HarbrTestBase {
    bytes32 constant PID = keccak256("program S2");

    function setUp() public override {
        super.setUp();
        bindAll();
    }

    // ---------------------------------------------------------------- S2-1 (HIGH) overflow in capOf (v2 rates)

    /// v2 rate = min(milestone 6000 / 8000 (+500 Tier 1, ≤ 8500), offer ≤ 10000); amount ≤ uint128 max.
    /// Worst product 2^128 × 10^4 < 2^142: no overflow (and 0.8 checked maths would revert anyway).
    function testFuzz_S2_1_capOf_never_overflows_at_any_milestone(uint128 amount, uint16 rate, bool accepted) public {
        amount = uint128(bound(amount, 1, type(uint128).max));
        rate = uint16(bound(rate, 1, 10_000));
        uint256 id = registerSigned(exporter, keccak256(abi.encode("fp s2", amount, rate, accepted)), amount);
        shipOnly(id);
        if (accepted) confirmBuyerSigned(id, buyer);
        uint256 o = postOffer(id, finA, type(uint128).max, rate, 0, bytes32("s"));
        acceptSigned(exporter, id, o, finA, type(uint128).max, rate, 0, bytes32("s"));
        uint256 m = accepted ? ACCEPTED_BPS : SHIPPED_BPS;
        uint256 r = rate < m ? rate : m;
        assertEq(cc.capOf(id), uint256(amount) * r / 10_000);
    }

    // ---------------------------------------------------------------- S2-2 (HIGH) authorisation in BuyerProgram

    function _create(address b, address fin, address bSigner, address fSigner) internal {
        uint256 bn = prog.nonces(b);
        uint256 fn = prog.nonces(fin);
        uint64 dl = deadline();
        bytes32 th = keccak256("terms");
        bytes32 sh = keccak256(abi.encode(prog.CREATE_PROGRAM_TYPEHASH(), PID, b, fin, uint16(900), 500 * U, uint16(120), th, bn, fn, dl));
        bytes32 dg = prog.intentDigest(prog.CREATE_PROGRAM_TYPEHASH(), sh);
        bytes memory s1 = sign(bSigner, dg);
        bytes memory s2 = sign(fSigner, dg);
        _arm();
        prog.createProgram(BuyerProgram.ProgramTerms(PID, b, fin, 900, 500 * U, 120, th, bn, fn, dl), s1, s2);
    }

    /// createProgram needs BOTH named parties' ML-DSA signatures (checked against keys from 0x0A02).
    function test_S2_2_createProgram_needs_buyer_and_financier_signatures() public {
        expectNext(abi.encodeWithSelector(PQAuth.BadSignature.selector));
        _create(buyer, finA, outsider, finA);
        expectNext(abi.encodeWithSelector(PQAuth.BadSignature.selector));
        _create(buyer, finA, buyer, outsider);
    }

    /// Accepted risk (documented): an attacker can take a programId first with ITS OWN buyer/financier keys. The
    /// genuine creation then reverts ProgramExists (retry with another id), but the squatted program grants no
    /// power over the real buyer's payables: approval is signed by the program's buyer and must name that buyer.
    function test_S2_2_squatted_programId_gives_no_authority_over_the_real_buyer() public {
        _create(outsider, finB, outsider, finB); // squatter: outsider as "buyer", finB as financier
        expectNext(abi.encodeWithSelector(BuyerProgram.ProgramExists.selector, PID));
        _create(buyer, finA, buyer, finA);
        uint256 id = acceptedObligation(exporter, keccak256("real payable"), 10 * U, 30 days); // names the real buyer
        uint256[] memory ids = new uint256[](1);
        ids[0] = id;
        uint256 n = prog.nonces(outsider);
        uint64 dl = deadline();
        bytes32 sh = keccak256(abi.encode(prog.APPROVE_PAYABLES_TYPEHASH(), PID, keccak256(abi.encodePacked(ids)), outsider, n, dl));
        bytes memory s = sign(outsider, prog.intentDigest(prog.APPROVE_PAYABLES_TYPEHASH(), sh));
        vm.expectRevert(abi.encodeWithSelector(BuyerProgram.WrongBuyer.selector, id, buyer));
        prog.approvePayables(PID, ids, n, dl, s);
    }

    function test_S2_2_module_hooks_are_contract_only() public {
        vm.startPrank(outsider);
        vm.expectRevert(abi.encodeWithSelector(BuyerProgram.NotAuthorized.selector, outsider));
        prog.release(1);
        vm.expectRevert(abi.encodeWithSelector(BuyerProgram.NotAuthorized.selector, outsider));
        prog.wire(outsider);
        vm.stopPrank();
    }

    // ---------------------------------------------------------------- S2-4 (MEDIUM) "unchecked delegatecall"

    /// There is no delegatecall in HARBR. PQAuth uses STATICCALL to the precompiles and fails closed on a failed call,
    /// empty data (inactive precompile) or a false result.
    function test_S2_4_precompile_responses_fail_closed() public {
        uint256 id = register(10 * U);
        vm.etch(PQC_VERIFY, hex"60006000f3"); // returns empty data with success
        expectNext(abi.encodeWithSelector(PQAuth.BadSignature.selector));
        confirmShipmentSigned(id, carrier);
        vm.etch(PQC_VERIFY, hex"60006000fd"); // reverts
        expectNext(abi.encodeWithSelector(PQAuth.BadSignature.selector));
        confirmShipmentSigned(id, carrier);
    }

    // ---------------------------------------------------------------- S2-5 (LOW) loop: covered by S1-4 (cap 32)

    // ---------------------------------------------------------------- S2-6 (INFO) ERC-4626 behaviour

    function test_S2_6_previews_match_actions_and_max_reflects_idle() public {
        depositAs(finA, 100 * U);
        assertEq(pool.previewDeposit(1 * U), pool.convertToShares(1 * U));
        uint256 id = acceptedObligation(exporter, keccak256("pool s2"), 100 * U, 90 days);
        uint256 o = postOffer(id, address(pool), 50 * U, 5000, 200, bytes32("p"));
        acceptSigned(exporter, id, o, address(pool), 50 * U, 5000, 200, bytes32("p"));
        drawSigned(exporter, 50 * U);
        // max* reflect the real limit (idle liquidity), as ERC-4626 requires
        assertEq(pool.maxWithdraw(finA), 50 * U);
        uint256 shares = pool.balanceOf(finA);
        assertLe(pool.previewRedeem(pool.maxRedeem(finA)), pool.idle());
        // previewRedeem equals what redeem pays (both round down to the cent)
        payAs(buyer, id, 100 * U);
        uint256 preview = pool.previewRedeem(shares);
        uint256 before = usd.balanceOf(finA);
        vm.prank(finA);
        uint256 paid = pool.redeem(shares, finA, finA);
        assertEq(paid, preview);
        assertEq(usd.balanceOf(finA) - before, preview);
        assertEq(paid % 1e4, 0, "whole cents");
    }
}
