// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {HarbrTestBase} from "./utils/HarbrTestBase.sol";
import {PQAuth} from "../src/PQAuth.sol";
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
        expectNext(abi.encodeWithSelector(ObligationRegistry.PartyNotBound.selector, stranger));
        registerSignedAs(stranger, stranger, keccak256("fp2"), 1 * U);
    }

    function test_wrong_buyer_cannot_confirm() public {
        uint256 id = register(100 * U);
        expectNext(abi.encodeWithSelector(PQAuth.BadSignature.selector));
        confirmBuyerSigned(id, outsider);
    }

    function test_forged_buyer_confirmation_by_exporter_reverts() public {
        uint256 id = register(100 * U);
        expectNext(abi.encodeWithSelector(PQAuth.BadSignature.selector));
        confirmBuyerSigned(id, exporter); // demo scenario 7
    }

    function test_wrong_carrier_cannot_confirm() public {
        uint256 id = register(100 * U);
        expectNext(abi.encodeWithSelector(PQAuth.BadSignature.selector));
        confirmShipmentSigned(id, buyer);
    }

    function test_confirmed_only_after_both() public {
        uint256 id = register(100 * U);
        confirmBuyerSigned(id, buyer);
        assertEq(uint8(reg.statusOf(id)), uint8(ObligationRegistry.Status.Draft));
        confirmShipmentSigned(id, carrier);
        assertEq(uint8(reg.statusOf(id)), uint8(ObligationRegistry.Status.Confirmed));
        assertEq(reg.getObligation(id).blHash, BL);
    }

    function test_status_cannot_go_backwards() public {
        uint256 id = register(100 * U);
        confirmBoth(id);
        // confirming again after Confirmed
        expectNext(
            abi.encodeWithSelector(
                ObligationRegistry.InvalidTransition.selector, id, ObligationRegistry.Status.Confirmed, ObligationRegistry.Status.Confirmed
            )
        );
        confirmBuyerSigned(id, buyer);
        // only modules can move it further
        vm.expectRevert(abi.encodeWithSelector(ObligationRegistry.NotAuthorized.selector, address(this)));
        reg.markFinanced(id);
        vm.expectRevert(abi.encodeWithSelector(ObligationRegistry.NotAuthorized.selector, address(this)));
        reg.markPaid(id);
        // lockbox cannot mark an unfinanced obligation paid
        vm.prank(address(lb));
        vm.expectRevert(
            abi.encodeWithSelector(
                ObligationRegistry.InvalidTransition.selector, id, ObligationRegistry.Status.Confirmed, ObligationRegistry.Status.Paid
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

    function test_wire_is_one_time_and_deployer_only() public {
        vm.expectRevert(ObligationRegistry.AlreadyWired.selector);
        reg.wire(address(1), address(2));
        ObligationRegistry r2 = new ObligationRegistry(kb);
        vm.prank(outsider);
        vm.expectRevert(abi.encodeWithSelector(ObligationRegistry.NotAuthorized.selector, outsider));
        r2.wire(address(1), address(2));
    }
}
