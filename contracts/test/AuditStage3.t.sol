// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {HarbrTestBase} from "./utils/HarbrTestBase.sol";
import {PQAuth} from "../src/PQAuth.sol";
import {CollateralController} from "../src/CollateralController.sol";
import {HarbrPoolVault} from "../src/HarbrPoolVault.sol";
import {Lockbox} from "../src/Lockbox.sol";
import {ObligationRegistry} from "../src/ObligationRegistry.sol";
import {IERC20Min, SafeToken} from "../src/lib/SafeToken.sol";

/// @notice Regression tests for the QoreChain Contract Auditor Stage 3 report on the live v4 contracts
///         (docs/audit/2026-12-02-stage3-v4.pdf, 7 findings). Each test pins the behaviour the triage in docs/AUDIT.md
///         relies on, so a future change that breaks it fails CI.
contract AuditStage3Test is HarbrTestBase {
    function setUp() public override {
        super.setUp();
    }

    // ---------------------------------------------------------------- S3-1 (HIGH, by design) draw() access control

    /// draw() is authorised by the EXPORTER's ML-DSA-87 signature over (exporter, amount, to, nonce, deadline),
    /// read against the exporter's registered key (0x0A02) and checked by pqcVerify (0x0A01). A msg.sender check
    /// would add nothing and would break relayed and self-delivered intents.
    function test_S3_1_draw_signed_by_anyone_but_the_exporter_is_refused() public {
        financedObligation();
        expectNext(abi.encodeWithSelector(PQAuth.BadSignature.selector));
        drawFor(buyer, exporter, 10 * U); // the buyer signs a draw for the exporter
        expectNext(abi.encodeWithSelector(PQAuth.BadSignature.selector));
        drawFor(finA, exporter, 10 * U); // the financier signs it
        assertEq(cc.outstanding(exporter), 0);
    }

    /// The exporter's own signature works from ANY sender (the relayer, or relay-self from another account), and the
    /// money goes only to the `to` the exporter signed.
    function test_S3_1_exporter_signed_draw_works_from_any_sender_and_pays_the_signed_recipient() public {
        financedObligation();
        uint256 n = cc.nonces(exporter);
        uint64 dl = deadline();
        bytes32 sh = keccak256(abi.encode(cc.DRAW_TYPEHASH(), exporter, 10 * U, exporter, n, dl));
        bytes memory s = sign(exporter, cc.intentDigest(cc.DRAW_TYPEHASH(), sh));
        uint256 before = usd.balanceOf(exporter);
        vm.prank(makeAddr("some other account"));
        cc.draw(exporter, 10 * U, exporter, n, dl, s);
        assertEq(usd.balanceOf(exporter) - before, 10 * U);
        assertEq(cc.outstanding(exporter), 10 * U);
    }

    /// Redirecting the money to another recipient changes the signed struct → refused.
    function test_S3_1_changing_the_recipient_after_signing_is_refused() public {
        financedObligation();
        uint256 n = cc.nonces(exporter);
        uint64 dl = deadline();
        bytes32 sh = keccak256(abi.encode(cc.DRAW_TYPEHASH(), exporter, 10 * U, exporter, n, dl));
        bytes memory s = sign(exporter, cc.intentDigest(cc.DRAW_TYPEHASH(), sh));
        vm.prank(relayer);
        vm.expectRevert(PQAuth.BadSignature.selector);
        cc.draw(exporter, 10 * U, outsider, n, dl, s);
    }

    // ---------------------------------------------------------------- S3-2 (HIGH, not applicable) overflow in lend()

    /// Solidity 0.8.28 checked arithmetic (no `unchecked` blocks in contracts/src), lend() is callable only by the
    /// controller or the buyer program, and every amount is bounded by the committee's limits before it is added.
    function test_S3_2_lend_is_callable_only_by_the_controller_or_the_buyer_program() public {
        vm.expectRevert(abi.encodeWithSelector(HarbrPoolVault.NotAuthorized.selector, address(this)));
        pool.lend(1, exporter, buyer, 1, address(this));
    }

    function testFuzz_S3_2_lend_amount_above_the_single_limit_reverts_before_any_addition(uint256 amount) public {
        amount = bound(amount, 100 * U + 1, type(uint256).max);
        bindAll();
        uint256 id = acceptedObligation(exporter, keccak256("fp s3-2"), 100 * U, 30 days);
        bytes32 single = pool.KIND_SINGLE(); // read before the prank (a call would consume it)
        vm.prank(address(cc));
        vm.expectRevert(abi.encodeWithSelector(HarbrPoolVault.ExposureLimit.selector, single, amount, 100 * U));
        pool.lend(id, exporter, buyer, amount, address(cc));
    }

    // ---------------------------------------------------------------- S3-3 (MEDIUM, not applicable) race in draw()

    /// EVM transactions run one at a time; each draw consumes the exporter's next nonce and re-reads the limit.
    /// A replayed (or concurrently submitted) copy of the same signed draw is refused.
    function test_S3_3_the_same_signed_draw_cannot_land_twice() public {
        financedObligation();
        uint256 n = cc.nonces(exporter);
        uint64 dl = deadline();
        bytes32 sh = keccak256(abi.encode(cc.DRAW_TYPEHASH(), exporter, 30 * U, exporter, n, dl));
        bytes memory s = sign(exporter, cc.intentDigest(cc.DRAW_TYPEHASH(), sh));
        vm.prank(relayer);
        cc.draw(exporter, 30 * U, exporter, n, dl, s);
        vm.prank(makeAddr("second submitter"));
        vm.expectRevert(abi.encodeWithSelector(PQAuth.WrongNonce.selector, exporter, n + 1, n));
        cc.draw(exporter, 30 * U, exporter, n, dl, s);
        assertEq(cc.outstanding(exporter), 30 * U);
    }

    /// Two draws signed with consecutive nonces cannot together exceed the limit: the second sees the first.
    function test_S3_3_sequential_draws_cannot_exceed_the_limit_together() public {
        financedObligation(); // limit $80,000
        drawSigned(exporter, 50 * U);
        expectNext(abi.encodeWithSelector(CollateralController.OverLimit.selector, 50 * U, 30 * U));
        drawSigned(exporter, 50 * U);
        assertEq(cc.outstanding(exporter), 50 * U);
    }

    // ---------------------------------------------------------------- S3-4 (MEDIUM, not applicable) SafeToken returns

    function test_S3_4_token_returning_false_is_refused() public {
        SafeTokenHarness h = new SafeTokenHarness();
        address t = address(new FalseToken());
        vm.expectRevert(abi.encodeWithSelector(SafeToken.TokenTransferFailed.selector, t));
        h.send(IERC20Min(t), outsider, 1);
    }

    function test_S3_4_reverting_token_is_refused() public {
        SafeTokenHarness h = new SafeTokenHarness();
        address t = address(new RevertingToken());
        vm.expectRevert(abi.encodeWithSelector(SafeToken.TokenTransferFailed.selector, t));
        h.send(IERC20Min(t), outsider, 1);
    }

    function test_S3_4_address_without_code_is_refused() public {
        SafeTokenHarness h = new SafeTokenHarness();
        address t = makeAddr("not a token");
        vm.expectRevert(abi.encodeWithSelector(SafeToken.TokenTransferFailed.selector, t));
        h.send(IERC20Min(t), outsider, 1);
    }

    function test_S3_4_token_returning_nothing_is_accepted() public {
        SafeTokenHarness h = new SafeTokenHarness();
        h.send(IERC20Min(address(new NoReturnToken())), outsider, 1);
    }

    // ---------------------------------------------------------------- S3-5 (MEDIUM, already fixed) loop in draw()

    /// The loop runs over obligationsOf(exporter), capped at 32 by the registry (audit S1-4; worst case measured in
    /// test_S1_4_limitOf_gas_at_the_cap_is_bounded).
    function test_S3_5_draw_loop_is_bounded_by_the_registry_cap() public {
        bindAll();
        uint256 max = reg.MAX_OBLIGATIONS_PER_EXPORTER();
        assertEq(max, 32);
        for (uint256 i; i < max; ++i) registerSigned(exporter, keccak256(abi.encode("fp s3-5", i)), 1 * U);
        expectNext(abi.encodeWithSelector(ObligationRegistry.TooManyObligations.selector, exporter));
        registerSigned(exporter, keccak256("fp s3-5 one too many"), 1 * U);
    }

    // ---------------------------------------------------------------- S3-6 (LOW) reentrancy in Lockbox.pay()

    /// Checks-effects-interactions: paidOf / paidToFinancier are written before any transfer, so a payment that has
    /// been made can never be made again, and the obligation is settled exactly once.
    function test_S3_6_pay_updates_state_before_transfers_and_settles_once() public {
        uint256 id = financedObligation();
        drawSigned(exporter, 80 * U);
        payAs(buyer, id, 40 * U);
        assertEq(lb.paidOf(id), 40 * U);
        payAs(buyer, id, 60 * U);
        assertEq(lb.paidOf(id), 100 * U);
        assertEq(uint256(reg.statusOf(id)), uint256(ObligationRegistry.Status.Paid));
        // nothing is left to pay, and a settled obligation is no longer payable
        usd.mint(buyer, 1);
        vm.startPrank(buyer);
        usd.approve(address(lb), 1);
        vm.expectRevert(abi.encodeWithSelector(Lockbox.NotPayable.selector, id, ObligationRegistry.Status.Paid));
        lb.pay(id, 1);
        vm.stopPrank();
    }

    /// hUSD has no transfer hooks, so a payer cannot get control back in the middle of pay(): the balances move by
    /// exactly the waterfall amounts and nothing else.
    function test_S3_6_waterfall_moves_exactly_the_paid_amount() public {
        uint256 id = financedObligation();
        drawSigned(exporter, 80 * U);
        uint256 fin0 = usd.balanceOf(finA);
        uint256 exp0 = usd.balanceOf(exporter);
        payAs(buyer, id, 100 * U);
        assertEq(usd.balanceOf(finA) - fin0, 81_600e6); // $80,000 + 2% fee
        assertEq(usd.balanceOf(exporter) - exp0, 18_400e6);
        assertEq(usd.balanceOf(address(lb)), 0);
    }

    // ---------------------------------------------------------------- S3-7 (LOW, by design) no admin / pause

    /// There is no owner and no pause key by design (nothing upgradeable; README "No admin after deploy"). The pool's
    /// parameters change only through the 2-of-3 ML-DSA PoolCommittee contract.
    function test_S3_7_pool_parameters_change_only_through_the_committee() public {
        address[] memory none = new address[](0);
        bool[] memory no = new bool[](0);
        vm.expectRevert(abi.encodeWithSelector(HarbrPoolVault.NotAuthorized.selector, address(this)));
        pool.applyRisk(HarbrPoolVault.Limits(1, 1, 1), none, no);
        vm.prank(finA); // even the pool manager key cannot
        vm.expectRevert(abi.encodeWithSelector(HarbrPoolVault.NotAuthorized.selector, finA));
        pool.applyCarriers(none, no);
    }
}

contract SafeTokenHarness {
    using SafeToken for IERC20Min;

    function send(IERC20Min t, address to, uint256 amount) external {
        t.safeTransfer(to, amount);
    }
}

contract FalseToken {
    function transfer(address, uint256) external pure returns (bool) {
        return false;
    }
}

contract RevertingToken {
    function transfer(address, uint256) external pure returns (bool) {
        revert("no");
    }
}

contract NoReturnToken {
    function transfer(address, uint256) external {}
}
