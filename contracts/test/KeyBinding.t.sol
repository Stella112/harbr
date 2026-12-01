// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {HarbrTestBase} from "./utils/HarbrTestBase.sol";
import {PQAuth} from "../src/PQAuth.sol";
import {KeyBinding} from "../src/KeyBinding.sol";
import {ObligationRegistry} from "../src/ObligationRegistry.sol";

contract KeyBindingTest is HarbrTestBase {
    function _until() internal view returns (uint64) {
        return uint64(block.timestamp + 30 days);
    }

    function _bind(address who, bytes32 kem) internal {
        _bindUntil(who, kem, _until());
    }

    function _bindUntil(address who, bytes32 kem, uint64 vu) internal {
        uint256 n = kb.nonces(who);
        uint64 dl = deadline();
        bytes32 sh = keccak256(abi.encode(kb.BIND_KEY_TYPEHASH(), who, kem, keccak256(pk(who)), vu, n, dl));
        kb.bind(who, kem, vu, n, dl, sign(who, kb.intentDigest(kb.BIND_KEY_TYPEHASH(), sh)));
    }

    function test_unsigned_binding_fails() public {
        uint64 vu = _until();
        vm.expectRevert(PQAuth.BadSignature.selector);
        kb.bind(buyer, keccak256("kem"), vu, 0, deadline(), "");
    }

    function test_binding_signed_by_someone_else_fails() public {
        bytes32 kem = keccak256("kem");
        uint64 dl = deadline();
        uint64 vu = _until();
        bytes32 sh = keccak256(abi.encode(kb.BIND_KEY_TYPEHASH(), buyer, kem, keccak256(pk(buyer)), vu, uint256(0), dl));
        bytes memory s = sign(outsider, kb.intentDigest(kb.BIND_KEY_TYPEHASH(), sh));
        vm.expectRevert(PQAuth.BadSignature.selector);
        kb.bind(buyer, kem, vu, 0, dl, s);
    }

    function test_first_bind_emits_KeyBound() public {
        bytes32 kem = keccak256("kem1");
        vm.expectEmit(true, false, false, true, address(kb));
        emit KeyBinding.KeyBound(buyer, kem, keccak256(pk(buyer)), _until());
        _bind(buyer, kem);
        assertTrue(kb.isBound(buyer, kem));
        assertTrue(kb.hasBinding(buyer));
        assertFalse(kb.isBound(buyer, keccak256("kem2")));
    }

    function test_rebinding_needs_new_signature_and_emits_KeyRebound() public {
        bytes32 k1 = keccak256("kem1");
        bytes32 k2 = keccak256("kem2");
        _bind(buyer, k1);
        vm.expectEmit(true, false, false, true, address(kb));
        emit KeyBinding.KeyRebound(buyer, k1, k2, keccak256(pk(buyer)), _until());
        _bind(buyer, k2);
        assertTrue(kb.isBound(buyer, k2));
        assertFalse(kb.isBound(buyer, k1));
    }

    function test_same_binding_twice_reverts() public {
        bytes32 k1 = keccak256("kem1");
        _bind(buyer, k1);
        uint64 dl = deadline();
        uint64 vu = _until();
        vm.expectRevert(abi.encodeWithSelector(KeyBinding.AlreadyBound.selector, buyer, k1));
        kb.bind(buyer, k1, vu, 1, dl, "");
    }

    function test_zero_kem_hash_reverts() public {
        uint64 vu = _until();
        vm.expectRevert(KeyBinding.ZeroKemKeyHash.selector);
        kb.bind(buyer, bytes32(0), vu, 0, deadline(), "");
    }

    function test_binding_goes_stale_when_dsa_key_rotates() public {
        bytes32 k1 = keccak256("kem1");
        _bind(buyer, k1);
        keyStatus.set(buyer, true, 1, abi.encodePacked("rotated key"), true);
        assertFalse(kb.hasBinding(buyer));
        assertFalse(kb.isBound(buyer, k1));
        assertEq(uint8(kb.stateOf(buyer)), uint8(KeyBinding.State.Stale));
        vm.expectRevert(abi.encodeWithSelector(KeyBinding.StaleBinding.selector, buyer));
        kb.requireBound(buyer);
    }

    // ---------------------------------------------------------------- 8.2.2 key expiry

    function test_validUntil_in_the_past_is_refused() public {
        uint64 vu = uint64(block.timestamp);
        vm.expectRevert(abi.encodeWithSelector(KeyBinding.InvalidValidUntil.selector, vu));
        kb.bind(buyer, keccak256("kem"), vu, 0, deadline(), "");
    }

    function test_binding_expires_after_validUntil() public {
        bytes32 k1 = keccak256("kem1");
        uint64 vu = uint64(block.timestamp + 1 days);
        _bindUntil(buyer, k1, vu);
        assertTrue(kb.isBound(buyer, k1));
        vm.warp(vu); // still valid at validUntil
        assertTrue(kb.hasBinding(buyer));
        vm.warp(vu + 1);
        assertFalse(kb.hasBinding(buyer));
        assertFalse(kb.isBound(buyer, k1));
        assertEq(uint8(kb.stateOf(buyer)), uint8(KeyBinding.State.Expired));
        vm.expectRevert(abi.encodeWithSelector(KeyBinding.KeyExpired.selector, buyer, vu));
        kb.requireBound(buyer);
    }

    function test_expired_party_cannot_be_named_in_a_new_obligation() public {
        bindAll();
        uint64 vu = uint64(block.timestamp + 1 days);
        _bindUntil(buyer, keccak256("kem short"), vu);
        vm.warp(vu + 1);
        expectNext(abi.encodeWithSelector(KeyBinding.KeyExpired.selector, buyer, vu));
        registerSigned(exporter, FP_INV001, 100 * U);
    }

    function test_rebinding_extends_validUntil() public {
        bytes32 k1 = keccak256("kem1");
        uint64 vu = uint64(block.timestamp + 1 days);
        _bindUntil(buyer, k1, vu);
        _bindUntil(buyer, k1, vu + 30 days); // same KEM key, new expiry: allowed, emits KeyRebound
        vm.warp(vu + 1);
        assertTrue(kb.isBound(buyer, k1));
    }

    function test_unbound_party_refused_with_NotBound() public {
        vm.expectRevert(abi.encodeWithSelector(KeyBinding.NotBound.selector, outsider));
        kb.requireBound(outsider);
    }
}
