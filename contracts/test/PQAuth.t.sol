// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {HarbrTestBase} from "./utils/HarbrTestBase.sol";
import {PQAuth} from "../src/PQAuth.sol";

/// @notice PQAuth required tests (CLAUDE.md §6), exercised through KeyBinding.bind (a PQAuth contract).
contract PQAuthTest is HarbrTestBase {
    bytes32 kem = keccak256("kem:exporter");
    uint64 constant VU = 1_900_000_000; // binding validUntil, after the test clock

    function _sh(uint256 n, uint64 dl) internal view returns (bytes32) {
        return keccak256(abi.encode(kb.BIND_KEY_TYPEHASH(), exporter, kem, keccak256(pk(exporter)), VU, n, dl));
    }

    function _digest(uint256 n, uint64 dl) internal view returns (bytes32) {
        return kb.intentDigest(kb.BIND_KEY_TYPEHASH(), _sh(n, dl));
    }

    function test_valid_signature_passes() public {
        uint64 dl = deadline();
        kb.bind(exporter, kem, VU, 0, dl, sign(exporter, _digest(0, dl)));
        assertTrue(kb.isBound(exporter, kem));
        assertEq(kb.nonces(exporter), 1);
    }

    function test_tampered_message_reverts_BadSignature() public {
        uint64 dl = deadline();
        bytes memory s = sign(exporter, _digest(0, dl));
        // same signature, different signed field (kemKeyHash)
        vm.expectRevert(PQAuth.BadSignature.selector);
        kb.bind(exporter, keccak256("other kem"), VU, 0, dl, s);
    }

    function test_wrong_key_reverts_BadSignature() public {
        uint64 dl = deadline();
        bytes memory s = sign(outsider, _digest(0, dl));
        vm.expectRevert(PQAuth.BadSignature.selector);
        kb.bind(exporter, kem, VU, 0, dl, s);
    }

    function test_reused_nonce_reverts_WrongNonce() public {
        uint64 dl = deadline();
        kb.bind(exporter, kem, VU, 0, dl, sign(exporter, _digest(0, dl)));
        bytes32 kem2 = keccak256("rotated kem");
        bytes32 sh = keccak256(abi.encode(kb.BIND_KEY_TYPEHASH(), exporter, kem2, keccak256(pk(exporter)), VU, uint256(0), dl));
        bytes memory s = sign(exporter, kb.intentDigest(kb.BIND_KEY_TYPEHASH(), sh));
        vm.expectRevert(abi.encodeWithSelector(PQAuth.WrongNonce.selector, exporter, 1, 0));
        kb.bind(exporter, kem2, VU, 0, dl, s);
    }

    function test_expired_deadline_reverts_Expired() public {
        uint64 dl = uint64(block.timestamp - 1);
        bytes memory s = sign(exporter, _digest(0, dl));
        vm.expectRevert(abi.encodeWithSelector(PQAuth.Expired.selector, dl));
        kb.bind(exporter, kem, VU, 0, dl, s);
    }

    function test_unregistered_key_reverts() public {
        keyStatus.set(exporter, false, 0, "", false);
        uint64 dl = deadline();
        bytes memory s = sign(exporter, _digest(0, dl));
        vm.expectRevert(abi.encodeWithSelector(PQAuth.KeyNotRegistered.selector, exporter));
        kb.bind(exporter, kem, VU, 0, dl, s);
    }

    function test_wrong_algorithm_reverts() public {
        keyStatus.set(exporter, true, 2, pk(exporter), true);
        uint64 dl = deadline();
        bytes memory s = sign(exporter, _digest(0, dl));
        vm.expectRevert(abi.encodeWithSelector(PQAuth.KeyNotRegistered.selector, exporter));
        kb.bind(exporter, kem, VU, 0, dl, s);
    }

    function test_possession_not_proven_reverts() public {
        keyStatus.set(exporter, true, 1, pk(exporter), false);
        uint64 dl = deadline();
        bytes memory s = sign(exporter, _digest(0, dl));
        vm.expectRevert(abi.encodeWithSelector(PQAuth.PossessionNotProven.selector, exporter));
        kb.bind(exporter, kem, VU, 0, dl, s);
    }

    function test_inactive_verify_precompile_fails_closed() public {
        vm.etch(PQC_VERIFY, ""); // inactive precompile returns empty data with success (docs)
        uint64 dl = deadline();
        bytes memory s = sign(exporter, _digest(0, dl));
        vm.expectRevert(PQAuth.BadSignature.selector);
        kb.bind(exporter, kem, VU, 0, dl, s);
    }

    function test_inactive_keystatus_precompile_fails_closed() public {
        vm.etch(PQC_KEY_STATUS, "");
        uint64 dl = deadline();
        vm.expectRevert(abi.encodeWithSelector(PQAuth.KeyNotRegistered.selector, exporter));
        kb.bind(exporter, kem, VU, 0, dl, hex"00");
    }

    function test_digest_matches_packages_pq_encoding() public view {
        bytes32 th = kb.BIND_KEY_TYPEHASH();
        bytes32 sh = keccak256("any");
        assertEq(kb.intentDigest(th, sh), keccak256(abi.encode(keccak256("HARBR"), block.chainid, address(kb), th, sh)));
    }
}
