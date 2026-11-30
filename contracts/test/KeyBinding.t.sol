// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {HarbrTestBase} from "./utils/HarbrTestBase.sol";
import {PQAuth} from "../src/PQAuth.sol";
import {KeyBinding} from "../src/KeyBinding.sol";

contract KeyBindingTest is HarbrTestBase {
    function _bind(address who, bytes32 kem) internal {
        uint256 n = kb.nonces(who);
        uint64 dl = deadline();
        bytes32 sh = keccak256(abi.encode(kb.BIND_KEY_TYPEHASH(), who, kem, keccak256(pk(who)), n, dl));
        kb.bind(who, kem, n, dl, sign(who, kb.intentDigest(kb.BIND_KEY_TYPEHASH(), sh)));
    }

    function test_unsigned_binding_fails() public {
        vm.expectRevert(PQAuth.BadSignature.selector);
        kb.bind(buyer, keccak256("kem"), 0, deadline(), "");
    }

    function test_binding_signed_by_someone_else_fails() public {
        bytes32 kem = keccak256("kem");
        uint64 dl = deadline();
        bytes32 sh = keccak256(abi.encode(kb.BIND_KEY_TYPEHASH(), buyer, kem, keccak256(pk(buyer)), uint256(0), dl));
        bytes memory s = sign(outsider, kb.intentDigest(kb.BIND_KEY_TYPEHASH(), sh));
        vm.expectRevert(PQAuth.BadSignature.selector);
        kb.bind(buyer, kem, 0, dl, s);
    }

    function test_first_bind_emits_KeyBound() public {
        bytes32 kem = keccak256("kem1");
        vm.expectEmit(true, false, false, true, address(kb));
        emit KeyBinding.KeyBound(buyer, kem, keccak256(pk(buyer)));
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
        emit KeyBinding.KeyRebound(buyer, k1, k2, keccak256(pk(buyer)));
        _bind(buyer, k2);
        assertTrue(kb.isBound(buyer, k2));
        assertFalse(kb.isBound(buyer, k1));
    }

    function test_same_binding_twice_reverts() public {
        bytes32 k1 = keccak256("kem1");
        _bind(buyer, k1);
        uint64 dl = deadline();
        vm.expectRevert(abi.encodeWithSelector(KeyBinding.AlreadyBound.selector, buyer, k1));
        kb.bind(buyer, k1, 1, dl, "");
    }

    function test_zero_kem_hash_reverts() public {
        vm.expectRevert(KeyBinding.ZeroKemKeyHash.selector);
        kb.bind(buyer, bytes32(0), 0, deadline(), "");
    }

    function test_binding_goes_stale_when_dsa_key_rotates() public {
        bytes32 k1 = keccak256("kem1");
        _bind(buyer, k1);
        keyStatus.set(buyer, true, 1, abi.encodePacked("rotated key"), true);
        assertFalse(kb.hasBinding(buyer));
        assertFalse(kb.isBound(buyer, k1));
    }
}
