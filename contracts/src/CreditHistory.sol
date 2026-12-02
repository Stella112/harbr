// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {PQAuth} from "./PQAuth.sol";

interface IAllowedBuyers {
    function allowedBuyer(address buyer) external view returns (bool);
}

interface IObligationParties {
    function buyerOf(uint256 id) external view returns (address);
    function exporterOf(uint256 id) external view returns (address);
}

/// @title CreditHistory — portable, on-chain repayment record per party (change order 9.2)
/// @notice Written only by Lockbox (payments) and ObligationRegistry (disputes, defaults). Public numbers only:
///         the underlying invoices stay sealed. An exporter shares the details with a lender by sealing a summary
///         pack to it with QoreSeal (client side) and logging the pack's hash here with its ML-DSA signature
///         (shareHistory → HistoryShared), so consent is on chain.
///         Tier 1 = at least 3 on-time payments and no default → +500 bps on the Accepted milestone advance rate,
///         capped at 8500 bps. Tier 0 = everything else.
///         v4 (wash-trading guard): only QUALIFYING on-time payments count towards Tier 1 — the paying buyer must be
///         on the allow list the 2-of-3 pool committee keeps (HarbrPoolVault.allowedBuyer) — and they must come from
///         at least 2 different counterparties (an exporter needs 2 different buyers; a buyer needs 2 different
///         exporters). The raw record (paidOnTime etc.) still counts every payment, so the public numbers stay complete.
contract CreditHistory is PQAuth {
    /// @dev Must equal packages/pq INTENT_TYPES.ShareHistory exactly.
    bytes32 public constant SHARE_HISTORY_TYPEHASH =
        keccak256("ShareHistory(address exporter,address lender,bytes32 packHash,uint256 nonce,uint64 deadline)");

    uint16 public constant TIER1_MIN_ON_TIME = 3;
    uint16 public constant TIER1_MIN_COUNTERPARTIES = 2;
    uint16 public constant TIER1_BONUS_BPS = 500;
    uint16 public constant MAX_ADVANCE_BPS = 8500;
    uint256 public constant CENT = 1e4; // token has 6 decimals: 1 cent = 10^4 base units

    struct Record {
        uint32 paidOnTime;
        uint32 paidLate;
        uint64 totalDaysLate;
        uint32 defaulted;
        uint32 disputed;
        uint128 volumePaid; // cents
        uint64 firstActivityAt;
        uint64 lastActivityAt;
    }

    /// @notice Seconds after the due date that still count as on time (GRACE in .env; short for the demo).
    uint64 public immutable grace;
    address public immutable deployer;
    address public lockbox;
    address public registry;
    /// @notice v4: source of allowed buyers (the lender pool, whose allow list only the PoolCommittee changes).
    IAllowedBuyers public allowList;

    mapping(address => Record) internal _records;
    /// @notice v4: on-time payments where the paying buyer was allowed (these count towards Tier 1).
    mapping(address => uint32) public qualifyingOnTime;
    /// @notice v4: distinct counterparties across qualifying on-time payments.
    mapping(address => uint32) public distinctCounterparties;
    mapping(address => mapping(address => bool)) internal _seen;

    event PaymentRecorded(address indexed party, uint256 indexed obligationId, bool onTime, uint64 daysLate, uint256 cents);
    event DisputeRecorded(address indexed party, uint256 indexed obligationId);
    event DefaultRecorded(address indexed party, uint256 indexed obligationId);
    event HistoryShared(address indexed exporter, address indexed lender, bytes32 packHash);
    event QualifyingPayment(address indexed party, address indexed counterparty, uint256 indexed obligationId, bool newCounterparty);

    error NotAuthorized(address caller);
    error AlreadyWired();
    error InvalidHash();

    constructor(uint64 grace_) {
        grace = grace_;
        deployer = msg.sender;
    }

    function wire(address lockbox_, address registry_, IAllowedBuyers allowList_) external {
        if (msg.sender != deployer) revert NotAuthorized(msg.sender);
        if (lockbox != address(0)) revert AlreadyWired();
        if (lockbox_ == address(0) || registry_ == address(0) || address(allowList_) == address(0)) revert NotAuthorized(address(0));
        lockbox = lockbox_;
        registry = registry_;
        allowList = allowList_;
    }

    // ---------------------------------------------------------------- writers

    /// @notice Lockbox records a full payment. On time if paidAt <= dueDate + grace; otherwise late, with the
    ///         days late counted from the due date and rounded up.
    function recordPayment(address party, uint256 obligationId, uint64 dueDate, uint256 amount) external returns (bool onTime) {
        if (msg.sender != lockbox) revert NotAuthorized(msg.sender);
        Record storage r = _touch(party);
        uint64 paidAt = uint64(block.timestamp);
        onTime = paidAt <= dueDate + grace;
        uint64 daysLate;
        if (onTime) {
            r.paidOnTime += 1;
            _qualify(party, obligationId);
        } else {
            daysLate = (paidAt - dueDate + 1 days - 1) / 1 days;
            r.paidLate += 1;
            r.totalDaysLate += daysLate;
        }
        uint256 cents = amount / CENT;
        r.volumePaid += uint128(cents);
        emit PaymentRecorded(party, obligationId, onTime, daysLate, cents);
    }

    /// @dev v4: the buyer and exporter come from the registry, not from the caller, so the counterparty can't be faked.
    function _qualify(address party, uint256 obligationId) internal {
        IObligationParties reg = IObligationParties(registry);
        address buyer = reg.buyerOf(obligationId);
        if (!allowList.allowedBuyer(buyer)) return;
        address counterparty = party == buyer ? reg.exporterOf(obligationId) : buyer;
        qualifyingOnTime[party] += 1;
        bool isNew = !_seen[party][counterparty];
        if (isNew) {
            _seen[party][counterparty] = true;
            distinctCounterparties[party] += 1;
        }
        emit QualifyingPayment(party, counterparty, obligationId, isNew);
    }

    function recordDispute(address party, uint256 obligationId) external {
        if (msg.sender != registry) revert NotAuthorized(msg.sender);
        _touch(party).disputed += 1;
        emit DisputeRecorded(party, obligationId);
    }

    function recordDefault(address party, uint256 obligationId) external {
        if (msg.sender != registry) revert NotAuthorized(msg.sender);
        _touch(party).defaulted += 1;
        emit DefaultRecorded(party, obligationId);
    }

    /// @notice The exporter logs that it sealed its history pack to `lender` (consent on chain).
    function shareHistory(address exporter, address lender, bytes32 packHash, uint256 nonce, uint64 deadline, bytes calldata sig)
        external
    {
        if (packHash == bytes32(0)) revert InvalidHash();
        bytes32 structHash = keccak256(abi.encode(SHARE_HISTORY_TYPEHASH, exporter, lender, packHash, nonce, deadline));
        _authorize(exporter, SHARE_HISTORY_TYPEHASH, structHash, nonce, deadline, sig);
        emit HistoryShared(exporter, lender, packHash);
    }

    // ---------------------------------------------------------------- views

    function getRecord(address party) external view returns (Record memory) {
        return _records[party];
    }

    function tier(address party) public view returns (uint8) {
        return qualifyingOnTime[party] >= TIER1_MIN_ON_TIME && distinctCounterparties[party] >= TIER1_MIN_COUNTERPARTIES
                && _records[party].defaulted == 0
            ? 1
            : 0;
    }

    /// @notice The Accepted-milestone rate after the tier bonus: base + 500 for Tier 1, never above 8500.
    function boostedRate(address party, uint16 baseBps) external view returns (uint16) {
        if (tier(party) == 0) return baseBps;
        uint256 r = uint256(baseBps) + TIER1_BONUS_BPS;
        if (r > MAX_ADVANCE_BPS) r = MAX_ADVANCE_BPS > baseBps ? MAX_ADVANCE_BPS : baseBps;
        return uint16(r);
    }

    function _touch(address party) internal returns (Record storage r) {
        r = _records[party];
        uint64 t = uint64(block.timestamp);
        if (r.firstActivityAt == 0) r.firstActivityAt = t;
        r.lastActivityAt = t;
    }
}
