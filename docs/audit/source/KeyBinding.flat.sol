// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

// src/PQAuth.sol

/// @title PQAuth — ML-DSA-87 authorisation for HARBR intents
/// @notice Every sensitive action carries an app-level ML-DSA-87 signature; EVM transactions themselves are
///         classically signed and submitted by a relayer (prompt §5).
/// @dev Precompiles (https://docs.qorechain.io/developer-guide/evm-precompiles, read 2026-11-30):
///        0x…0a01 pqcVerify(bytes pubkey, bytes signature, bytes message) view returns (bool valid)
///                gas 25,000 + 8/byte; measured ~108.6k in-contract on testnet (spike S2/S6)
///        0x…0a02 pqcKeyStatus(address) view returns (bool registered, uint8 algorithmId, bytes pubkey,
///                bool possessionProven); algorithmId 1 = ML-DSA-87. Docs: rely on a key only when
///                possessionProven. An inactive precompile returns empty data with success: treated as failure.
///      The signer's key is ALWAYS read from the chain's registry (0x…0a02), never taken from calldata.
///      Digest (identical to packages/pq intentDigest, locked by test/IntentVectors.t.sol):
///        keccak256(abi.encode(keccak256("HARBR"), block.chainid, address(this), TYPEHASH, structHash))
abstract contract PQAuth {
    address internal constant PQC_VERIFY = 0x0000000000000000000000000000000000000a01;
    address internal constant PQC_KEY_STATUS = 0x0000000000000000000000000000000000000a02;
    uint8 internal constant ALG_ML_DSA_87 = 1;
    bytes32 public constant NAME_HASH = keccak256("HARBR");

    /// @notice Next expected nonce per signer (sequential, per contract).
    mapping(address => uint256) public nonces;

    error BadSignature();
    error KeyNotRegistered(address signer);
    error PossessionNotProven(address signer);
    error WrongNonce(address signer, uint256 expected, uint256 got);
    error Expired(uint64 deadline);

    /// @notice The 32-byte message a signer signs for `structHash` of intent `typehash` on this contract.
    function intentDigest(bytes32 typehash, bytes32 structHash) public view returns (bytes32) {
        return keccak256(abi.encode(NAME_HASH, block.chainid, address(this), typehash, structHash));
    }

    /// @dev Deadline, then nonce, then ML-DSA signature against the signer's registered key. Reverts on failure.
    function _authorize(
        address signer,
        bytes32 typehash,
        bytes32 structHash,
        uint256 nonce,
        uint64 deadline,
        bytes calldata sig
    ) internal {
        _authorizeWithKey(signer, _registeredKey(signer), typehash, structHash, nonce, deadline, sig);
    }

    function _authorizeWithKey(
        address signer,
        bytes memory pubkey,
        bytes32 typehash,
        bytes32 structHash,
        uint256 nonce,
        uint64 deadline,
        bytes calldata sig
    ) internal {
        if (block.timestamp > deadline) revert Expired(deadline);
        _useNonce(signer, nonce);
        _verifyPQ(pubkey, intentDigest(typehash, structHash), sig);
    }

    function _useNonce(address signer, uint256 nonce) internal {
        uint256 expected = nonces[signer];
        if (nonce != expected) revert WrongNonce(signer, expected, nonce);
        nonces[signer] = expected + 1;
    }

    /// @dev The ML-DSA-87 key registered on chain for `signer`, with proven possession.
    function _registeredKey(address signer) internal view returns (bytes memory pubkey) {
        (bool ok, bytes memory ret) =
            PQC_KEY_STATUS.staticcall(abi.encodeWithSignature("pqcKeyStatus(address)", signer));
        if (!ok || ret.length < 128) revert KeyNotRegistered(signer);
        bool registered;
        uint8 algorithmId;
        bool possessionProven;
        (registered, algorithmId, pubkey, possessionProven) = abi.decode(ret, (bool, uint8, bytes, bool));
        if (!registered || algorithmId != ALG_ML_DSA_87 || pubkey.length == 0) revert KeyNotRegistered(signer);
        if (!possessionProven) revert PossessionNotProven(signer);
    }

    function _verifyPQ(bytes memory pubkey, bytes32 digest, bytes calldata sig) internal view {
        (bool ok, bytes memory ret) = PQC_VERIFY.staticcall(
            abi.encodeWithSignature("pqcVerify(bytes,bytes,bytes)", pubkey, sig, abi.encodePacked(digest))
        );
        if (!ok || ret.length != 32 || !abi.decode(ret, (bool))) revert BadSignature();
    }
}

// src/KeyBinding.sol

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

