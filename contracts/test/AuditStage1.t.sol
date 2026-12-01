// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {HarbrTestBase} from "./utils/HarbrTestBase.sol";
import {PQAuth} from "../src/PQAuth.sol";
import {ObligationRegistry} from "../src/ObligationRegistry.sol";
import {OfferBook} from "../src/OfferBook.sol";
import {CollateralController} from "../src/CollateralController.sol";

/// @notice Regression tests for the QoreChain Contract Auditor Stage 1 report
///         (docs/audit/2026-12-01-stage1.pdf). One test group per finding; decisions in docs/AUDIT.md.
contract AuditStage1Test is HarbrTestBase {
    function setUp() public override {
        super.setUp();
        bindAll();
    }

    // ---------------------------------------------------------------- S1-1 (HIGH) access control on wire()

    function test_S1_1_controller_wire_is_deployer_only_and_one_time() public {
        // setUp already wired cc → a second call by the deployer reverts
        vm.expectRevert(CollateralController.AlreadyWired.selector);
        cc.wire(address(0xBEEF));

        CollateralController c2 = new CollateralController(cc.token(), reg, ob, ch, address(pool), SHIPPED_BPS, ACCEPTED_BPS);
        vm.prank(outsider);
        vm.expectRevert(abi.encodeWithSelector(CollateralController.NotAuthorized.selector, outsider));
        c2.wire(address(0xBEEF));
        c2.wire(address(0xBEEF)); // deployer (this contract) once
        assertEq(c2.lockbox(), address(0xBEEF));
        vm.expectRevert(CollateralController.AlreadyWired.selector);
        c2.wire(address(0xCAFE));
    }

    function test_S1_1_registry_wire_is_deployer_only_and_one_time() public {
        ObligationRegistry r2 = new ObligationRegistry(kb, ch, DEFAULT_AFTER);
        vm.prank(outsider);
        vm.expectRevert(abi.encodeWithSelector(ObligationRegistry.NotAuthorized.selector, outsider));
        r2.wire(address(1), address(2), address(5), address(7));
        r2.wire(address(1), address(2), address(5), address(7));
        vm.expectRevert(ObligationRegistry.AlreadyWired.selector);
        r2.wire(address(3), address(4), address(6), address(8));
    }

    function test_S1_1_markFinanced_markPaid_repay_are_contract_only() public {
        uint256 id = register(100 * U);
        vm.startPrank(outsider);
        vm.expectRevert(abi.encodeWithSelector(ObligationRegistry.NotAuthorized.selector, outsider));
        reg.markFinanced(id);
        vm.expectRevert(abi.encodeWithSelector(ObligationRegistry.NotAuthorized.selector, outsider));
        reg.markPaid(id);
        vm.expectRevert(abi.encodeWithSelector(CollateralController.NotAuthorized.selector, outsider));
        cc.repay(id, 1);
        vm.stopPrank();
    }

    // ---------------------------------------------------------------- S1-2 (MEDIUM) overflow in capOf

    function test_S1_2_inputs_are_bounded() public {
        // amount above uint128 is refused at registration
        expectNext(abi.encodeWithSelector(ObligationRegistry.InvalidAmount.selector));
        registerSigned(exporter, keccak256("fp big"), uint256(type(uint128).max) + 1);
        // rate above 100% is refused at acceptance
        uint256 id = register(100 * U);
        confirmBoth(id);
        uint256 o = postOffer(id, finA, 80 * U, 10_001, 0, bytes32("s"));
        expectNext(abi.encodeWithSelector(OfferBook.InvalidTerms.selector));
        acceptSigned(exporter, id, o, finA, 80 * U, 10_001, 0, bytes32("s"));
    }

    /// Worst case: uint128 max × 10_000 < 2^142, far below 2^256, so capOf cannot overflow.
    function testFuzz_S1_2_capOf_never_overflows(uint128 amount, uint16 rate) public {
        amount = uint128(bound(amount, 1, type(uint128).max));
        rate = uint16(bound(rate, 1, 10_000));
        uint256 id = registerSigned(exporter, keccak256(abi.encode("fp fuzz", amount, rate)), amount);
        confirmBoth(id);
        uint256 o = postOffer(id, finA, type(uint128).max, rate, 0, bytes32("s"));
        acceptSigned(exporter, id, o, finA, type(uint128).max, rate, 0, bytes32("s"));
        uint256 cap = cc.capOf(id);
        assertEq(cap, uint256(amount) * (rate < ACCEPTED_BPS ? rate : ACCEPTED_BPS) / 10_000); // min(milestone 80%, offer rate)
        assertLe(cap, amount);
    }

    // ---------------------------------------------------------------- S1-3 (MEDIUM) front-running acceptOffer

    /// The exporter's ML-DSA signature covers obligationId, offerId, termsHash, rate, fee and nonce, and the terms
    /// were committed at postOffer. Whoever submits the tx (relayer or a front-runner) can only execute exactly the
    /// exporter's choice, once.
    function test_S1_3_signed_accept_cannot_be_redirected_or_replayed() public {
        uint256 id = register(100 * U);
        confirmBoth(id);
        uint256 oA = postOffer(id, finA, 80 * U, 8000, 200, bytes32("sA"));
        uint256 oB = postOffer(id, finB, 75 * U, 7500, 150, bytes32("sB"));

        // exporter signs "accept A"
        bytes32 thA = ob.getOffer(oA).termsHash;
        uint256 n = ob.nonces(exporter);
        uint64 dl = deadline();
        bytes32 sh = keccak256(abi.encode(ob.ACCEPT_OFFER_TYPEHASH(), id, oA, thA, uint16(8000), uint16(200), exporter, n, dl));
        bytes memory sig = sign(exporter, ob.intentDigest(ob.ACCEPT_OFFER_TYPEHASH(), sh));

        // a front-runner reuses the signature for offer B → BadSignature
        bytes32 thB = ob.getOffer(oB).termsHash;
        vm.prank(outsider);
        vm.expectRevert(PQAuth.BadSignature.selector);
        ob.acceptOffer(id, oB, thB, 7500, 150, 75 * U, bytes32("sB"), n, dl, sig);

        // submitting it unchanged just executes the exporter's own choice (A)
        vm.prank(outsider);
        ob.acceptOffer(id, oA, thA, 8000, 200, 80 * U, bytes32("sA"), n, dl, sig);
        assertEq(ob.accepted(id).financier, finA);

        // replay is refused
        vm.prank(relayer);
        vm.expectRevert(abi.encodeWithSelector(OfferBook.AlreadyAccepted.selector, id));
        ob.acceptOffer(id, oA, thA, 8000, 200, 80 * U, bytes32("sA"), n, dl, sig);
    }

    // ---------------------------------------------------------------- S1-4 (LOW) unbounded loop in limitOf

    function test_S1_4_obligations_per_exporter_are_capped() public {
        uint256 max = reg.MAX_OBLIGATIONS_PER_EXPORTER();
        for (uint256 i; i < max; ++i) registerSigned(exporter, keccak256(abi.encode("fp", i)), 1 * U);
        expectNext(abi.encodeWithSelector(ObligationRegistry.TooManyObligations.selector, exporter));
        registerSigned(exporter, keccak256("fp one too many"), 1 * U);
    }

    function test_S1_4_limitOf_gas_at_the_cap_is_bounded() public {
        uint256 max = reg.MAX_OBLIGATIONS_PER_EXPORTER();
        for (uint256 i; i < max; ++i) {
            uint256 id = registerSigned(exporter, keccak256(abi.encode("fp", i)), 1 * U);
            confirmBoth(id);
            uint256 o = postOffer(id, finA, 1 * U, 8000, 0, bytes32(i));
            acceptSigned(exporter, id, o, finA, 1 * U, 8000, 0, bytes32(i));
        }
        uint256 g = gasleft();
        uint256 lim = cc.limitOf(exporter);
        g -= gasleft();
        assertEq(lim, max * 8 * U / 10);
        assertLt(g, 1_500_000, "worst-case limitOf well inside a block");
        emit log_named_uint("limitOf gas at 32 financed obligations", g);
    }
}
