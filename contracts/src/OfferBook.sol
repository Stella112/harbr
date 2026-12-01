// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {PQAuth} from "./PQAuth.sol";
import {KeyBinding} from "./KeyBinding.sol";
import {ObligationRegistry} from "./ObligationRegistry.sol";

interface IPoolManager {
    function manager() external view returns (address);
}

/// @title OfferBook — sealed competing financing offers
/// @notice Financiers seal their terms (amount, advance rate, fee) to the exporter only (QoreSeal, client side)
///         and post just the sealed container's id plus a commitment:
///           termsHash = keccak256(abi.encode(obligationId, financier, maxAmount, rateBps, feeBps, salt))
///         The exporter opens the offers in its own client, accepts one with its ML-DSA signature and reveals that
///         offer's terms; the contract checks them against the financier's commitment. Losing offers stay sealed.
///         v2 (9.1): offers can be posted and accepted from the Shipped milestone on (60% until the buyer accepts).
///         v2 (9.4): the lender pool can be the financier; its offers are signed by the pool manager's ML-DSA key.
///         v3 (9.6): two to four lenders can split one invoice (acceptSyndicate). The exporter signs one intent over
///         the hash of the revealed member offers; shares sum to 10000. The accepted record then names this contract
///         as the financier (sentinel) and the members are in syndicateOf(); cap rate = the lowest member rate and
///         cap amount = the sum of member maxAmounts.
contract OfferBook is PQAuth {
    // Must equal packages/pq INTENT_TYPES exactly (locked by test/IntentVectors.t.sol).
    bytes32 public constant POST_OFFER_TYPEHASH = keccak256(
        "PostOffer(uint256 obligationId,bytes32 sealedOfferHash,bytes32 termsHash,address financier,uint256 nonce,uint64 deadline)"
    );
    bytes32 public constant ACCEPT_OFFER_TYPEHASH = keccak256(
        "AcceptOffer(uint256 obligationId,uint256 offerId,bytes32 termsHash,uint16 rateBps,uint16 feeBps,address exporter,uint256 nonce,uint64 deadline)"
    );
    uint16 public constant BPS = 10_000;
    /// @dev revealsHash = keccak256(abi.encode(Reveal[])).
    bytes32 public constant ACCEPT_SYNDICATE_TYPEHASH = keccak256(
        "AcceptSyndicate(uint256 obligationId,bytes32 revealsHash,address exporter,uint256 nonce,uint64 deadline)"
    );

    struct Reveal {
        uint256 offerId;
        uint16 rateBps;
        uint16 feeBps;
        uint256 maxAmount;
        bytes32 salt;
        uint16 shareBps;
    }

    struct Member {
        address financier;
        uint16 shareBps;
        uint16 feeBps;
        uint16 rateBps;
        uint128 maxAmount;
    }

    struct Offer {
        uint256 obligationId;
        address financier;
        bytes32 sealedOfferHash; // sha256 id of the sealed offer container in the vault
        bytes32 termsHash;
        uint64 postedAt;
    }

    struct Accepted {
        uint256 offerId;
        address financier;
        bytes32 termsHash;
        uint16 rateBps;
        uint16 feeBps;
        uint128 maxAmount;
        uint64 acceptedAt;
    }

    ObligationRegistry public immutable registry;
    KeyBinding public immutable keyBinding;
    address public immutable deployer;
    address public pool;

    uint256 public offerCount;
    mapping(uint256 => Offer) internal _offers;
    mapping(uint256 => uint256[]) internal _offersOf;
    mapping(uint256 => Accepted) internal _accepted;
    mapping(uint256 => Member[]) internal _syndicate;

    event OfferPosted(uint256 indexed obligationId, uint256 indexed offerId, address indexed financier, bytes32 sealedOfferHash, bytes32 termsHash);
    event SyndicateAccepted(uint256 indexed obligationId, bytes32 revealsHash, uint256 members, uint16 capRateBps, uint256 maxAmount);
    event OfferAccepted(
        uint256 indexed obligationId, uint256 indexed offerId, address indexed financier, bytes32 termsHash, uint16 rateBps, uint16 feeBps, uint256 maxAmount
    );

    error NotOfferable(uint256 obligationId, ObligationRegistry.Status status);
    error BadSyndicate(string reason);
    error NotAuthorized(address caller);
    error AlreadyWired();
    error AlreadyAccepted(uint256 obligationId);
    error UnknownOffer(uint256 offerId);
    error TermsMismatch();
    error InvalidTerms();
    error InvalidHash();

    constructor(ObligationRegistry registry_) {
        registry = registry_;
        keyBinding = registry_.keyBinding();
        deployer = msg.sender;
    }

    /// @notice One-time wiring of the lender pool (HarbrPoolVault) by the deployer.
    function wire(address pool_) external {
        if (msg.sender != deployer) revert NotAuthorized(msg.sender);
        if (pool != address(0)) revert AlreadyWired();
        if (pool_ == address(0)) revert NotAuthorized(address(0));
        pool = pool_;
    }

    /// @notice Who signs for `financier`: itself, or the pool manager when the financier is the pool.
    function signerFor(address financier) public view returns (address) {
        return financier == pool && pool != address(0) ? IPoolManager(pool).manager() : financier;
    }

    function postOffer(
        uint256 obligationId,
        bytes32 sealedOfferHash,
        bytes32 termsHash,
        address financier,
        uint256 nonce,
        uint64 deadline,
        bytes calldata sig
    ) external returns (uint256 offerId) {
        if (sealedOfferHash == bytes32(0) || termsHash == bytes32(0)) revert InvalidHash();
        _requireOfferable(obligationId);
        if (_accepted[obligationId].offerId != 0) revert AlreadyAccepted(obligationId);
        address signer = signerFor(financier);
        keyBinding.requireBound(signer);
        bytes32 structHash =
            keccak256(abi.encode(POST_OFFER_TYPEHASH, obligationId, sealedOfferHash, termsHash, financier, nonce, deadline));
        _authorize(signer, POST_OFFER_TYPEHASH, structHash, nonce, deadline, sig);

        offerId = ++offerCount;
        _offers[offerId] = Offer(obligationId, financier, sealedOfferHash, termsHash, uint64(block.timestamp));
        _offersOf[obligationId].push(offerId);
        emit OfferPosted(obligationId, offerId, financier, sealedOfferHash, termsHash);
    }

    /// @notice Only the obligation's exporter can accept (its ML-DSA signature), once per obligation.
    function acceptOffer(
        uint256 obligationId,
        uint256 offerId,
        bytes32 termsHash,
        uint16 rateBps,
        uint16 feeBps,
        uint256 maxAmount,
        bytes32 salt,
        uint256 nonce,
        uint64 deadline,
        bytes calldata sig
    ) external {
        Offer memory off = _offers[offerId];
        if (off.financier == address(0) || off.obligationId != obligationId) revert UnknownOffer(offerId);
        if (_accepted[obligationId].offerId != 0) revert AlreadyAccepted(obligationId);
        if (rateBps == 0 || rateBps > BPS || feeBps > BPS || maxAmount == 0 || maxAmount > type(uint128).max) revert InvalidTerms();
        if (termsHash != off.termsHash) revert TermsMismatch();
        if (keccak256(abi.encode(obligationId, off.financier, maxAmount, rateBps, feeBps, salt)) != termsHash) revert TermsMismatch();
        _requireOfferable(obligationId);

        address exporter = registry.getObligation(obligationId).exporter;
        bytes32 structHash = keccak256(
            abi.encode(ACCEPT_OFFER_TYPEHASH, obligationId, offerId, termsHash, rateBps, feeBps, exporter, nonce, deadline)
        );
        _authorize(exporter, ACCEPT_OFFER_TYPEHASH, structHash, nonce, deadline, sig);

        _accepted[obligationId] =
            Accepted(offerId, off.financier, termsHash, rateBps, feeBps, uint128(maxAmount), uint64(block.timestamp));
        registry.markFinanced(obligationId);
        emit OfferAccepted(obligationId, offerId, off.financier, termsHash, rateBps, feeBps, maxAmount);
    }

    function _requireOfferable(uint256 obligationId) internal view {
        ObligationRegistry.Status s = registry.statusOf(obligationId);
        if (s != ObligationRegistry.Status.Shipped && s != ObligationRegistry.Status.Accepted) revert NotOfferable(obligationId, s);
    }

    /// @notice The exporter accepts several sealed offers as one syndicate (9.6). Each revealed offer must match the
    ///         financier's posted commitment; shares sum to 10000; distinct, non-pool financiers; 2 to 4 members.
    function acceptSyndicate(uint256 obligationId, Reveal[] calldata r, uint256 nonce, uint64 deadline, bytes calldata sig)
        external
    {
        if (r.length < 2 || r.length > 4) revert BadSyndicate("members");
        if (_accepted[obligationId].offerId != 0) revert AlreadyAccepted(obligationId);
        _requireOfferable(obligationId);
        uint256 shares;
        uint16 minRate = BPS;
        uint256 sumMax;
        for (uint256 i; i < r.length; ++i) {
            Offer memory off = _offers[r[i].offerId];
            if (off.financier == address(0) || off.obligationId != obligationId) revert UnknownOffer(r[i].offerId);
            if (off.financier == pool) revert BadSyndicate("pool");
            for (uint256 j; j < i; ++j) {
                if (_offers[r[j].offerId].financier == off.financier) revert BadSyndicate("duplicate financier");
            }
            if (r[i].shareBps == 0 || r[i].rateBps == 0 || r[i].rateBps > BPS || r[i].feeBps > BPS || r[i].maxAmount == 0) {
                revert InvalidTerms();
            }
            if (r[i].maxAmount > type(uint128).max) revert InvalidTerms();
            if (keccak256(abi.encode(obligationId, off.financier, r[i].maxAmount, r[i].rateBps, r[i].feeBps, r[i].salt)) != off.termsHash) {
                revert TermsMismatch();
            }
            shares += r[i].shareBps;
            if (r[i].rateBps < minRate) minRate = r[i].rateBps;
            sumMax += r[i].maxAmount;
        }
        if (shares != BPS) revert BadSyndicate("shares");
        if (sumMax > type(uint128).max) revert InvalidTerms();
        address exporter = registry.getObligation(obligationId).exporter;
        bytes32 revealsHash = keccak256(abi.encode(r));
        bytes32 structHash = keccak256(abi.encode(ACCEPT_SYNDICATE_TYPEHASH, obligationId, revealsHash, exporter, nonce, deadline));
        _authorize(exporter, ACCEPT_SYNDICATE_TYPEHASH, structHash, nonce, deadline, sig);

        for (uint256 i; i < r.length; ++i) {
            _syndicate[obligationId].push(
                Member(_offers[r[i].offerId].financier, r[i].shareBps, r[i].feeBps, r[i].rateBps, uint128(r[i].maxAmount))
            );
        }
        _accepted[obligationId] = Accepted(r[0].offerId, address(this), revealsHash, minRate, 0, uint128(sumMax), uint64(block.timestamp));
        registry.markFinanced(obligationId);
        emit SyndicateAccepted(obligationId, revealsHash, r.length, minRate, sumMax);
    }

    // ---------------------------------------------------------------- views

    function isSyndicated(uint256 obligationId) external view returns (bool) {
        return _accepted[obligationId].financier == address(this);
    }

    function syndicateOf(uint256 obligationId) external view returns (Member[] memory) {
        return _syndicate[obligationId];
    }

    function accepted(uint256 obligationId) external view returns (Accepted memory) {
        return _accepted[obligationId];
    }

    function getOffer(uint256 offerId) external view returns (Offer memory) {
        return _offers[offerId];
    }

    function offersOf(uint256 obligationId) external view returns (uint256[] memory) {
        return _offersOf[obligationId];
    }

    /// @notice Helper for clients: the commitment a financier posts for its sealed terms.
    function termsCommitment(uint256 obligationId, address financier, uint256 maxAmount, uint16 rateBps, uint16 feeBps, bytes32 salt)
        external
        pure
        returns (bytes32)
    {
        return keccak256(abi.encode(obligationId, financier, maxAmount, rateBps, feeBps, salt));
    }
}
