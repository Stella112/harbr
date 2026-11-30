// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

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
