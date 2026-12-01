// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {HarbrTestBase} from "./utils/HarbrTestBase.sol";
import {PQAuth} from "../src/PQAuth.sol";
import {KeyBinding} from "../src/KeyBinding.sol";
import {ObligationRegistry} from "../src/ObligationRegistry.sol";

contract ObligationRegistryTest is HarbrTestBase {
    function setUp() public override {
        super.setUp();
        bindAll();
    }

    function test_register_needs_exporter_signature() public {
        expectNext(abi.encodeWithSelector(PQAuth.BadSignature.selector));
        registerSigned(outsider, FP_INV001, 100 * U);
        uint256 id = register(100 * U);
        assertEq(id, 1);
        assertEq(uint8(reg.statusOf(id)), uint8(ObligationRegistry.Status.Draft));
    }

    function test_duplicate_fingerprint_reverts() public {
        uint256 id = register(100 * U);
        // same invoice registered again (even by another bound exporter, e.g. financier B under a new id)
        expectNext(abi.encodeWithSelector(ObligationRegistry.DuplicateFingerprint.selector, FP_INV001, id));
        registerSignedAs(finB, finB, FP_INV001, 100 * U);
    }

    function test_unbound_party_refused() public {
        address stranger = makeAddr("stranger");
        keyStatus.set(stranger, true, 1, pk(stranger), true); // has a PQ key but no KEM binding
        expectNext(abi.encodeWithSelector(KeyBinding.NotBound.selector, stranger));
        registerSignedAs(stranger, stranger, keccak256("fp2"), 1 * U);
    }

    function test_wrong_buyer_cannot_confirm() public {
        uint256 id = register(100 * U);
        shipOnly(id);
        expectNext(abi.encodeWithSelector(PQAuth.BadSignature.selector));
        confirmBuyerSigned(id, outsider);
    }

    function test_forged_buyer_confirmation_by_exporter_reverts() public {
        uint256 id = register(100 * U);
        shipOnly(id);
        expectNext(abi.encodeWithSelector(PQAuth.BadSignature.selector));
        confirmBuyerSigned(id, exporter); // demo scenario 7
    }

    function test_wrong_carrier_cannot_confirm() public {
        uint256 id = register(100 * U);
        expectNext(abi.encodeWithSelector(PQAuth.BadSignature.selector));
        confirmShipmentSigned(id, buyer);
    }

    // ---------------------------------------------------------------- 9.1 milestones

    function test_milestones_draft_shipped_accepted() public {
        uint256 id = register(100 * U);
        assertEq(uint8(reg.milestoneOf(id)), uint8(ObligationRegistry.Status.None));
        shipOnly(id);
        assertEq(uint8(reg.statusOf(id)), uint8(ObligationRegistry.Status.Shipped));
        assertEq(uint8(reg.milestoneOf(id)), uint8(ObligationRegistry.Status.Shipped));
        assertEq(reg.getObligation(id).blHash, BL);
        confirmBuyerSigned(id, buyer);
        assertEq(uint8(reg.statusOf(id)), uint8(ObligationRegistry.Status.Accepted));
        assertEq(uint8(reg.milestoneOf(id)), uint8(ObligationRegistry.Status.Accepted));
    }

    function test_buyer_cannot_accept_before_shipment() public {
        uint256 id = register(100 * U);
        expectNext(abi.encodeWithSelector(ObligationRegistry.NotShipped.selector, id));
        confirmBuyerSigned(id, buyer);
    }

    function test_carrier_cannot_confirm_twice() public {
        uint256 id = register(100 * U);
        shipOnly(id);
        expectNext(abi.encodeWithSelector(ObligationRegistry.AlreadyConfirmed.selector, id));
        shipOnly(id);
        confirmBuyerSigned(id, buyer);
        expectNext(abi.encodeWithSelector(ObligationRegistry.AlreadyConfirmed.selector, id));
        shipOnly(id);
    }

    function test_buyer_cannot_accept_twice() public {
        uint256 id = register(100 * U);
        confirmBoth(id);
        expectNext(abi.encodeWithSelector(ObligationRegistry.AlreadyConfirmed.selector, id));
        confirmBuyerSigned(id, buyer);
    }

    function test_buyer_can_accept_a_financed_obligation_status_stays_Financed() public {
        uint256 id = register(100 * U);
        shipOnly(id);
        uint256 o = postOffer(id, finA, 80 * U, 8000, 200, bytes32("s"));
        acceptSigned(exporter, id, o, finA, 80 * U, 8000, 200, bytes32("s"));
        assertEq(uint8(reg.statusOf(id)), uint8(ObligationRegistry.Status.Financed));
        assertEq(uint8(reg.milestoneOf(id)), uint8(ObligationRegistry.Status.Shipped));
        confirmBuyerSigned(id, buyer);
        assertEq(uint8(reg.statusOf(id)), uint8(ObligationRegistry.Status.Financed));
        assertEq(uint8(reg.milestoneOf(id)), uint8(ObligationRegistry.Status.Accepted));
    }

    function test_status_cannot_go_backwards() public {
        uint256 id = register(100 * U);
        confirmBoth(id);
        // only modules can move it further
        vm.expectRevert(abi.encodeWithSelector(ObligationRegistry.NotAuthorized.selector, address(this)));
        reg.markFinanced(id);
        vm.expectRevert(abi.encodeWithSelector(ObligationRegistry.NotAuthorized.selector, address(this)));
        reg.markPaid(id);
        // a Draft obligation cannot be financed or paid
        uint256 id2 = registerSigned(exporter, keccak256("fp draft"), 1 * U);
        vm.prank(address(ob));
        vm.expectRevert(
            abi.encodeWithSelector(
                ObligationRegistry.InvalidTransition.selector, id2, ObligationRegistry.Status.Draft, ObligationRegistry.Status.Financed
            )
        );
        reg.markFinanced(id2);
        vm.prank(address(lb));
        vm.expectRevert(
            abi.encodeWithSelector(
                ObligationRegistry.InvalidTransition.selector, id2, ObligationRegistry.Status.Draft, ObligationRegistry.Status.Paid
            )
        );
        reg.markPaid(id2);
        // Paid is final
        payAs(buyer, id, 100 * U);
        vm.prank(address(lb));
        vm.expectRevert(
            abi.encodeWithSelector(
                ObligationRegistry.InvalidTransition.selector, id, ObligationRegistry.Status.Paid, ObligationRegistry.Status.Paid
            )
        );
        reg.markPaid(id);
    }

    function _dispute(uint256 id, address party, address signer) internal {
        uint256 n = reg.nonces(party);
        uint64 dl = deadline();
        bytes32 reason = keccak256("sealed evidence id");
        bytes32 sh = keccak256(abi.encode(reg.MARK_DISPUTED_TYPEHASH(), id, party, reason, n, dl));
        bytes memory s = sign(signer, reg.intentDigest(reg.MARK_DISPUTED_TYPEHASH(), sh));
        _arm();
        reg.markDisputed(id, party, reason, n, dl, s);
    }

    function test_dispute_by_buyer_and_no_way_back() public {
        uint256 id = register(100 * U);
        confirmBoth(id);
        _dispute(id, buyer, buyer);
        assertEq(uint8(reg.statusOf(id)), uint8(ObligationRegistry.Status.Disputed));
        assertEq(ch.getRecord(exporter).disputed, 1);
        assertEq(ch.getRecord(buyer).disputed, 1);
        vm.prank(address(ob));
        vm.expectRevert(
            abi.encodeWithSelector(
                ObligationRegistry.InvalidTransition.selector, id, ObligationRegistry.Status.Disputed, ObligationRegistry.Status.Financed
            )
        );
        reg.markFinanced(id);
    }

    function test_dispute_only_by_parties_with_their_signature() public {
        uint256 id = register(100 * U);
        expectNext(abi.encodeWithSelector(ObligationRegistry.NotAParty.selector, id, outsider));
        _dispute(id, outsider, outsider);
        expectNext(abi.encodeWithSelector(PQAuth.BadSignature.selector));
        _dispute(id, buyer, exporter);
    }

    // ---------------------------------------------------------------- overdue and default

    function test_overdue_only_after_due_plus_grace_and_leaves_status_flow() public {
        uint256 id = register(100 * U); // due in 90 days
        confirmBoth(id);
        uint64 at = reg.getObligation(id).dueDate + GRACE;
        vm.warp(at);
        vm.expectRevert(abi.encodeWithSelector(ObligationRegistry.NotYetOverdue.selector, id, at));
        reg.markOverdue(id);
        vm.warp(at + 1);
        reg.markOverdue(id); // anyone
        assertEq(uint8(reg.statusOf(id)), uint8(ObligationRegistry.Status.Overdue));
        vm.expectRevert(
            abi.encodeWithSelector(
                ObligationRegistry.InvalidTransition.selector, id, ObligationRegistry.Status.Overdue, ObligationRegistry.Status.Overdue
            )
        );
        reg.markOverdue(id);
    }

    function test_default_after_default_window_once() public {
        uint256 id = register(100 * U);
        confirmBoth(id);
        uint64 due = reg.getObligation(id).dueDate;
        vm.warp(due + GRACE + 1);
        reg.markOverdue(id);
        uint64 at = due + GRACE + DEFAULT_AFTER;
        vm.expectRevert(abi.encodeWithSelector(ObligationRegistry.NotYetDefaulted.selector, id, at));
        reg.markDefault(id);
        vm.warp(at + 1);
        reg.markDefault(id);
        assertEq(ch.getRecord(exporter).defaulted, 1);
        assertEq(ch.getRecord(buyer).defaulted, 1);
        vm.expectRevert(
            abi.encodeWithSelector(
                ObligationRegistry.InvalidTransition.selector, id, ObligationRegistry.Status.Overdue, ObligationRegistry.Status.Overdue
            )
        );
        reg.markDefault(id);
    }

    function test_wire_is_one_time_and_deployer_only() public {
        vm.expectRevert(ObligationRegistry.AlreadyWired.selector);
        reg.wire(address(1), address(2), address(3), address(4));
        ObligationRegistry r2 = new ObligationRegistry(kb, ch, DEFAULT_AFTER);
        vm.prank(outsider);
        vm.expectRevert(abi.encodeWithSelector(ObligationRegistry.NotAuthorized.selector, outsider));
        r2.wire(address(1), address(2), address(3), address(4));
    }
}
