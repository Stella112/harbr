// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {PQAuth} from "./PQAuth.sol";
import {HarbrPoolVault} from "./HarbrPoolVault.sol";


/// @title PoolCommittee — 2-of-3 ML-DSA-87 risk committee for the HARBR lender pool (change order 9.4, v3)
/// @notice The only party allowed to change HarbrPoolVault's risk limits (per exporter, per buyer, single pull, allowed
///         buyers). Two DISTINCT members sign the same SetRisk intent; keys come from the chain (pqcKeyStatus 0x0A02),
///         checked with pqcVerify (0x0A01). riskNonce makes every proposal single-use. Demo members: AUDITOR, FIN_A,
///         FIN_B (testnet demo keys).
contract PoolCommittee is PQAuth {
    /// @dev Must equal packages/pq INTENT_TYPES.SetRisk exactly.
    bytes32 public constant SET_RISK_TYPEHASH = keccak256(
        "SetRisk(uint256 maxPerExporter,uint256 maxPerBuyer,uint256 maxSingle,bytes32 buyersHash,uint256 riskNonce,uint64 deadline)"
    );

    /// @dev v4. Must equal packages/pq INTENT_TYPES.SetCarriers exactly. Shares riskNonce with SetRisk.
    bytes32 public constant SET_CARRIERS_TYPEHASH =
        keccak256("SetCarriers(bytes32 carriersHash,uint256 riskNonce,uint64 deadline)");

    address public immutable member0;
    address public immutable member1;
    address public immutable member2;
    address public immutable deployer;
    HarbrPoolVault public pool;
    uint256 public riskNonce;

    event RiskSet(uint256 maxPerExporter, uint256 maxPerBuyer, uint256 maxSingle, address signerA, address signerB, uint256 riskNonce);

    event CarriersSet(bytes32 carriersHash, address signerA, address signerB, uint256 riskNonce);

    error NotCommittee(address signer);
    error SameSigner();
    error LengthMismatch();
    error NotAuthorized(address caller);
    error AlreadyWired();

    constructor(address[3] memory members) {
        member0 = members[0];
        member1 = members[1];
        member2 = members[2];
        deployer = msg.sender;
    }

    function wire(HarbrPoolVault pool_) external {
        if (msg.sender != deployer) revert NotAuthorized(msg.sender);
        if (address(pool) != address(0)) revert AlreadyWired();
        if (address(pool_) == address(0)) revert NotAuthorized(address(0));
        pool = pool_;
    }

    function isMember(address a) public view returns (bool) {
        return a != address(0) && (a == member0 || a == member1 || a == member2);
    }

    function setRisk(
        HarbrPoolVault.Limits calldata l,
        address[] calldata buyers,
        bool[] calldata allowed,
        address signerA,
        address signerB,
        uint64 deadline,
        bytes calldata sigA,
        bytes calldata sigB
    ) external {
        if (buyers.length != allowed.length) revert LengthMismatch();
        if (signerA == signerB) revert SameSigner();
        if (!isMember(signerA)) revert NotCommittee(signerA);
        if (!isMember(signerB)) revert NotCommittee(signerB);
        if (block.timestamp > deadline) revert Expired(deadline);
        uint256 n = riskNonce;
        bytes32 structHash = keccak256(
            abi.encode(SET_RISK_TYPEHASH, l.maxPerExporter, l.maxPerBuyer, l.maxSingle, keccak256(abi.encode(buyers, allowed)), n, deadline)
        );
        bytes32 digest = intentDigest(SET_RISK_TYPEHASH, structHash);
        _verifyPQ(_registeredKey(signerA), digest, sigA);
        _verifyPQ(_registeredKey(signerB), digest, sigB);
        riskNonce = n + 1;
        pool.applyRisk(l, buyers, allowed);
        emit RiskSet(l.maxPerExporter, l.maxPerBuyer, l.maxSingle, signerA, signerB, n);
    }

    /// @notice v4: approve or remove carriers for pool lending, with two distinct member signatures.
    function setCarriers(
        address[] calldata carriers,
        bool[] calldata allowed,
        address signerA,
        address signerB,
        uint64 deadline,
        bytes calldata sigA,
        bytes calldata sigB
    ) external {
        if (carriers.length != allowed.length) revert LengthMismatch();
        if (signerA == signerB) revert SameSigner();
        if (!isMember(signerA)) revert NotCommittee(signerA);
        if (!isMember(signerB)) revert NotCommittee(signerB);
        if (block.timestamp > deadline) revert Expired(deadline);
        uint256 n = riskNonce;
        bytes32 carriersHash = keccak256(abi.encode(carriers, allowed));
        bytes32 structHash = keccak256(abi.encode(SET_CARRIERS_TYPEHASH, carriersHash, n, deadline));
        bytes32 digest = intentDigest(SET_CARRIERS_TYPEHASH, structHash);
        _verifyPQ(_registeredKey(signerA), digest, sigA);
        _verifyPQ(_registeredKey(signerB), digest, sigB);
        riskNonce = n + 1;
        pool.applyCarriers(carriers, allowed);
        emit CarriersSet(carriersHash, signerA, signerB, n);
    }
}
