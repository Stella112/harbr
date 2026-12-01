// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {PQAuth} from "./PQAuth.sol";
import {KeyBinding} from "./KeyBinding.sol";
import {ObligationRegistry} from "./ObligationRegistry.sol";

/// @title DisclosureLog — who was given which sealed envelope of an obligation (change order 8.2.1)
/// @notice One obligation, three disclosure tiers, all sealed client side with QoreSeal:
///           FULL     — full pack (invoice, BL) to the buyer and the accepted financier
///           SUMMARY  — amount, due date, status to financiers who bid
///           TOTALS   — totals only to the auditor
///         The auditor may request the full pack (requestFullPack, ML-DSA signed); the exporter answers by sealing
///         it to the auditor and logging FULL_ON_REQUEST against that request. Only hashes are on chain.
contract DisclosureLog is PQAuth {
    // Must equal packages/pq INTENT_TYPES exactly.
    bytes32 public constant DISCLOSE_TYPEHASH = keccak256(
        "Disclose(uint256 obligationId,address from,address to,bytes32 envelopeHash,uint8 kind,uint256 requestId,uint256 nonce,uint64 deadline)"
    );
    bytes32 public constant REQUEST_FULL_TYPEHASH = keccak256(
        "RequestFullPack(uint256 obligationId,address requester,bytes32 reasonHash,uint256 nonce,uint64 deadline)"
    );

    uint8 public constant FULL = 1;
    uint8 public constant SUMMARY = 2;
    uint8 public constant TOTALS = 3;
    uint8 public constant FULL_ON_REQUEST = 4;

    struct Request {
        uint256 obligationId;
        address requester;
        bytes32 reasonHash;
        bool fulfilled;
    }

    ObligationRegistry public immutable registry;
    KeyBinding public immutable keyBinding;

    uint256 public requestCount;
    mapping(uint256 => Request) public requests;

    event Disclosed(uint256 indexed obligationId, address indexed from, address indexed to, bytes32 envelopeHash, uint8 kind, uint256 requestId);
    event FullPackRequested(uint256 indexed requestId, uint256 indexed obligationId, address indexed requester, bytes32 reasonHash);

    error InvalidKind(uint8 kind);
    error InvalidHash();
    error NotAParty(uint256 obligationId, address from);
    error BadRequest(uint256 requestId);

    constructor(ObligationRegistry registry_) {
        registry = registry_;
        keyBinding = registry_.keyBinding();
    }

    /// @notice A party of the obligation (exporter or carrier) logs an envelope it sealed to `to`.
    function disclose(
        uint256 obligationId,
        address from,
        address to,
        bytes32 envelopeHash,
        uint8 kind,
        uint256 requestId,
        uint256 nonce,
        uint64 deadline,
        bytes calldata sig
    ) external {
        if (kind < FULL || kind > FULL_ON_REQUEST) revert InvalidKind(kind);
        if (envelopeHash == bytes32(0)) revert InvalidHash();
        ObligationRegistry.Obligation memory o = registry.getObligation(obligationId);
        if (from != o.exporter && from != o.carrier) revert NotAParty(obligationId, from);
        keyBinding.requireBound(to);
        if (kind == FULL_ON_REQUEST) {
            Request storage r = requests[requestId];
            if (r.obligationId != obligationId || r.requester != to || r.fulfilled) revert BadRequest(requestId);
            r.fulfilled = true;
        } else if (requestId != 0) {
            revert BadRequest(requestId);
        }
        bytes32 structHash =
            keccak256(abi.encode(DISCLOSE_TYPEHASH, obligationId, from, to, envelopeHash, kind, requestId, nonce, deadline));
        _authorize(from, DISCLOSE_TYPEHASH, structHash, nonce, deadline, sig);
        emit Disclosed(obligationId, from, to, envelopeHash, kind, requestId);
    }

    /// @notice A bound party (the auditor in the demo) asks for the full pack of an obligation.
    function requestFullPack(uint256 obligationId, address requester, bytes32 reasonHash, uint256 nonce, uint64 deadline, bytes calldata sig)
        external
        returns (uint256 requestId)
    {
        registry.getObligation(obligationId); // reverts UnknownObligation
        keyBinding.requireBound(requester);
        bytes32 structHash = keccak256(abi.encode(REQUEST_FULL_TYPEHASH, obligationId, requester, reasonHash, nonce, deadline));
        _authorize(requester, REQUEST_FULL_TYPEHASH, structHash, nonce, deadline, sig);
        requestId = ++requestCount;
        requests[requestId] = Request(obligationId, requester, reasonHash, false);
        emit FullPackRequested(requestId, obligationId, requester, reasonHash);
    }
}
