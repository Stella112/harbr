// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {PQAuth} from "harbr/PQAuth.sol";

/// @title MultisigAgent — 2-of-3 ML-DSA-87 agent for a HARBR ERC-3643 participation token
/// @notice ERC-3643 (T-REX) agents can mint, burn, force transfers, freeze and register investor identities, so a
///         single agent key is a single point of failure. HARBR's agent is this contract: every agent action is an
///         exact call (target + calldata) that two DISTINCT committee members sign with ML-DSA-87 (keys from the
///         chain's pqcKeyStatus precompile 0x0A02, checked with pqcVerify 0x0A01). agentNonce makes each approval
///         single-use; only the token and its identity registry can be called.
///         The token represents participation in one financed HARBR receivable (obligationId on the
///         ObligationRegistry). Demo committee: AUDITOR, FIN_A, FIN_B (testnet demo keys).
/// @dev MIT. It never imports T-REX (GPL-3.0); it only makes calls to the deployed token.
contract MultisigAgent is PQAuth {
    /// @dev Must equal packages/pq INTENT_TYPES.AgentCall exactly.
    bytes32 public constant AGENT_CALL_TYPEHASH =
        keccak256("AgentCall(address target,bytes32 dataHash,uint256 agentNonce,uint64 deadline)");

    address public immutable member0;
    address public immutable member1;
    address public immutable member2;
    address public immutable deployer;
    /// @notice The financed HARBR obligation this participation token represents, and its registry.
    address public immutable obligationRegistry;
    uint256 public immutable obligationId;

    address public token;
    address public identityRegistry;
    uint256 public agentNonce;

    event Wired(address token, address identityRegistry);
    event Executed(address indexed target, bytes4 indexed selector, uint256 agentNonce, address signerA, address signerB);

    error NotCommittee(address signer);
    error SameSigner();
    error TargetNotAllowed(address target);
    error CallFailed(bytes returnData);
    error NotAuthorized(address caller);
    error AlreadyWired();

    constructor(address[3] memory members, address obligationRegistry_, uint256 obligationId_) {
        member0 = members[0];
        member1 = members[1];
        member2 = members[2];
        deployer = msg.sender;
        obligationRegistry = obligationRegistry_;
        obligationId = obligationId_;
    }

    /// @notice One-time: the token and identity registry this agent controls (after the T-REX suite is deployed).
    function wire(address token_, address identityRegistry_) external {
        if (msg.sender != deployer) revert NotAuthorized(msg.sender);
        if (token != address(0)) revert AlreadyWired();
        if (token_ == address(0) || identityRegistry_ == address(0)) revert NotAuthorized(address(0));
        token = token_;
        identityRegistry = identityRegistry_;
        emit Wired(token_, identityRegistry_);
    }

    function isMember(address a) public view returns (bool) {
        return a != address(0) && (a == member0 || a == member1 || a == member2);
    }

    /// @notice Execute one agent call approved by two distinct committee members.
    function execute(
        address target,
        bytes calldata data,
        address signerA,
        address signerB,
        uint64 deadline,
        bytes calldata sigA,
        bytes calldata sigB
    ) external returns (bytes memory ret) {
        if (target == address(0) || (target != token && target != identityRegistry)) revert TargetNotAllowed(target);
        if (signerA == signerB) revert SameSigner();
        if (!isMember(signerA)) revert NotCommittee(signerA);
        if (!isMember(signerB)) revert NotCommittee(signerB);
        if (block.timestamp > deadline) revert Expired(deadline);
        uint256 n = agentNonce;
        bytes32 structHash = keccak256(abi.encode(AGENT_CALL_TYPEHASH, target, keccak256(data), n, deadline));
        bytes32 digest = intentDigest(AGENT_CALL_TYPEHASH, structHash);
        _verifyPQ(_registeredKey(signerA), digest, sigA);
        _verifyPQ(_registeredKey(signerB), digest, sigB);
        agentNonce = n + 1;
        bool ok;
        (ok, ret) = target.call(data);
        if (!ok) revert CallFailed(ret);
        emit Executed(target, bytes4(data), n, signerA, signerB);
    }
}
