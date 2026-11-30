// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {PQAuth} from "./PQAuth.sol";

/// @title KeyBinding — binds a party's ML-KEM-1024 key (QoreSeal recipient key) to its ML-DSA-87 identity
/// @notice The KEM key itself is registered on the Cosmos lane (MsgRegisterKEMKey) and served at
///         /qorechain/pqc/v1/kem/{address} (spike S4). There is no EVM view of that registry, so the party
///         signs keccak256(kemPublicKey) with its ML-DSA identity key and this contract stores the binding.
///         Clients check keccak256(REST KEM key) == kemKeyHash before sealing to a party.
contract KeyBinding is PQAuth {
    /// @dev Must equal packages/pq INTENT_TYPES.BindKey exactly.
    bytes32 public constant BIND_KEY_TYPEHASH =
        keccak256("BindKey(address party,bytes32 kemKeyHash,bytes32 dsaPubkeyHash,uint256 nonce,uint64 deadline)");

    struct Binding {
        bytes32 kemKeyHash;
        bytes32 dsaPubkeyHash;
        uint64 boundAt;
    }

    mapping(address => Binding) internal _bindings;

    event KeyBound(address indexed party, bytes32 kemKeyHash, bytes32 dsaPubkeyHash);
    event KeyRebound(address indexed party, bytes32 oldKemKeyHash, bytes32 newKemKeyHash, bytes32 dsaPubkeyHash);

    error ZeroKemKeyHash();
    error AlreadyBound(address party, bytes32 kemKeyHash);

    /// @notice Bind (or rebind) `party`'s KEM key hash. Requires `party`'s ML-DSA-87 signature over the BindKey
    ///         intent, whose dsaPubkeyHash must be the hash of the key registered on chain for `party`.
    function bind(address party, bytes32 kemKeyHash, uint256 nonce, uint64 deadline, bytes calldata sig) external {
        if (kemKeyHash == bytes32(0)) revert ZeroKemKeyHash();
        bytes memory pubkey = _registeredKey(party);
        bytes32 dsaPubkeyHash = keccak256(pubkey);
        Binding memory old = _bindings[party];
        if (old.kemKeyHash == kemKeyHash && old.dsaPubkeyHash == dsaPubkeyHash) revert AlreadyBound(party, kemKeyHash);

        bytes32 structHash = keccak256(abi.encode(BIND_KEY_TYPEHASH, party, kemKeyHash, dsaPubkeyHash, nonce, deadline));
        _authorizeWithKey(party, pubkey, BIND_KEY_TYPEHASH, structHash, nonce, deadline, sig);

        _bindings[party] = Binding(kemKeyHash, dsaPubkeyHash, uint64(block.timestamp));
        if (old.kemKeyHash == bytes32(0)) emit KeyBound(party, kemKeyHash, dsaPubkeyHash);
        else emit KeyRebound(party, old.kemKeyHash, kemKeyHash, dsaPubkeyHash);
    }

    /// @notice True when `party` bound exactly `kemKeyHash` with its current registered ML-DSA key.
    function isBound(address party, bytes32 kemKeyHash) external view returns (bool) {
        Binding memory b = _bindings[party];
        return b.kemKeyHash != bytes32(0) && b.kemKeyHash == kemKeyHash && _isCurrent(party, b);
    }

    /// @notice True when `party` has a binding made with its current registered ML-DSA key.
    function hasBinding(address party) public view returns (bool) {
        Binding memory b = _bindings[party];
        return b.kemKeyHash != bytes32(0) && _isCurrent(party, b);
    }

    function bindingOf(address party) external view returns (Binding memory) {
        return _bindings[party];
    }

    /// @dev A binding is stale once the party rotates its on-chain ML-DSA key.
    function _isCurrent(address party, Binding memory b) internal view returns (bool) {
        (bool ok, bytes memory ret) =
            PQC_KEY_STATUS.staticcall(abi.encodeWithSignature("pqcKeyStatus(address)", party));
        if (!ok || ret.length < 128) return false;
        (bool registered,, bytes memory pubkey,) = abi.decode(ret, (bool, uint8, bytes, bool));
        return registered && keccak256(pubkey) == b.dsaPubkeyHash;
    }
}
