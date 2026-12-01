// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {PQAuth} from "./PQAuth.sol";

/// @title KeyBinding — binds a party's ML-KEM-1024 key (QoreSeal recipient key) to its ML-DSA-87 identity
/// @notice The KEM key itself is registered on the Cosmos lane (MsgRegisterKEMKey) and served at
///         /qorechain/pqc/v1/kem/{address} (spike S4). There is no EVM view of that registry, so the party
///         signs keccak256(kemPublicKey) with its ML-DSA identity key and this contract stores the binding.
///         Clients check keccak256(REST KEM key) == kemKeyHash before sealing to a party.
///         v2 (change order 8.2.2): every binding carries `validUntil`. After it, the binding no longer counts:
///         contracts refuse the party (KeyExpired) and clients refuse to seal to it.
contract KeyBinding is PQAuth {
    /// @dev Must equal packages/pq INTENT_TYPES.BindKey exactly.
    bytes32 public constant BIND_KEY_TYPEHASH = keccak256(
        "BindKey(address party,bytes32 kemKeyHash,bytes32 dsaPubkeyHash,uint64 validUntil,uint256 nonce,uint64 deadline)"
    );

    struct Binding {
        bytes32 kemKeyHash;
        bytes32 dsaPubkeyHash;
        uint64 boundAt;
        uint64 validUntil;
    }

    /// @notice Binding state for clients: why a party can or cannot receive sealed documents.
    enum State {
        None,
        Valid,
        Expired,
        Stale // the party rotated its on-chain ML-DSA key after binding
    }

    mapping(address => Binding) internal _bindings;

    event KeyBound(address indexed party, bytes32 kemKeyHash, bytes32 dsaPubkeyHash, uint64 validUntil);
    event KeyRebound(address indexed party, bytes32 oldKemKeyHash, bytes32 newKemKeyHash, bytes32 dsaPubkeyHash, uint64 validUntil);

    error ZeroKemKeyHash();
    error AlreadyBound(address party, bytes32 kemKeyHash);
    error InvalidValidUntil(uint64 validUntil);
    error NotBound(address party);
    error KeyExpired(address party, uint64 validUntil);
    error StaleBinding(address party);

    /// @notice Bind (or rebind, e.g. to extend validUntil) `party`'s KEM key hash. Requires `party`'s ML-DSA-87
    ///         signature over the BindKey intent, whose dsaPubkeyHash must be the hash of the key registered on
    ///         chain for `party`.
    function bind(address party, bytes32 kemKeyHash, uint64 validUntil, uint256 nonce, uint64 deadline, bytes calldata sig)
        external
    {
        if (kemKeyHash == bytes32(0)) revert ZeroKemKeyHash();
        if (validUntil <= block.timestamp) revert InvalidValidUntil(validUntil);
        bytes memory pubkey = _registeredKey(party);
        bytes32 dsaPubkeyHash = keccak256(pubkey);
        Binding memory old = _bindings[party];
        if (old.kemKeyHash == kemKeyHash && old.dsaPubkeyHash == dsaPubkeyHash && old.validUntil == validUntil) {
            revert AlreadyBound(party, kemKeyHash);
        }

        bytes32 structHash =
            keccak256(abi.encode(BIND_KEY_TYPEHASH, party, kemKeyHash, dsaPubkeyHash, validUntil, nonce, deadline));
        _authorizeWithKey(party, pubkey, BIND_KEY_TYPEHASH, structHash, nonce, deadline, sig);

        _bindings[party] = Binding(kemKeyHash, dsaPubkeyHash, uint64(block.timestamp), validUntil);
        if (old.kemKeyHash == bytes32(0)) emit KeyBound(party, kemKeyHash, dsaPubkeyHash, validUntil);
        else emit KeyRebound(party, old.kemKeyHash, kemKeyHash, dsaPubkeyHash, validUntil);
    }

    /// @notice True when `party` bound exactly `kemKeyHash` with its current ML-DSA key and it has not expired.
    function isBound(address party, bytes32 kemKeyHash) external view returns (bool) {
        return stateOf(party) == State.Valid && _bindings[party].kemKeyHash == kemKeyHash;
    }

    /// @notice True when `party` has a valid (current, unexpired) binding.
    function hasBinding(address party) public view returns (bool) {
        return stateOf(party) == State.Valid;
    }

    /// @notice Reverts with the reason a party cannot be used (NotBound / KeyExpired / StaleBinding).
    function requireBound(address party) external view {
        State s = stateOf(party);
        if (s == State.Valid) return;
        if (s == State.None) revert NotBound(party);
        if (s == State.Expired) revert KeyExpired(party, _bindings[party].validUntil);
        revert StaleBinding(party);
    }

    function stateOf(address party) public view returns (State) {
        Binding memory b = _bindings[party];
        if (b.kemKeyHash == bytes32(0)) return State.None;
        if (!_isCurrent(party, b)) return State.Stale;
        if (block.timestamp > b.validUntil) return State.Expired;
        return State.Valid;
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
