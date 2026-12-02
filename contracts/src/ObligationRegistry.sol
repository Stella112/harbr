// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {PQAuth} from "./PQAuth.sol";
import {KeyBinding} from "./KeyBinding.sol";
import {CreditHistory} from "./CreditHistory.sol";

/// @title ObligationRegistry — invoices as commercial obligations with lineage
/// @notice The exporter registers (ML-DSA-signed) a canonical invoice fingerprint; the carrier and then the buyer
///         confirm with their own ML-DSA signatures. A fingerprint can be registered only once: the
///         double-financing guard. Documents never come on chain, only the sha256 id of their sealed
///         container (docHash / blHash, see packages/seal).
///
///         v2 lifecycle (change order 9.1):
///           Draft → Shipped (carrier confirmShipment) → Accepted (buyer confirmByBuyer: goods received, invoice
///           accepted) → Financed (offer accepted or buyer-program early payment) → Paid;
///           Disputed from any state except Paid; Overdue after dueDate + grace without full payment.
///         `milestone` is tracked separately (Shipped or Accepted) because financing may start at Shipped: the
///         buyer can still accept a Financed obligation, which lifts its milestone (60% → 80% advance rate).
///         Status only moves forward — one documented exception: a dispute RESOLVED as "resume" (both parties sign)
///         returns the obligation to the state it had before the dispute.
///         v3 (description 5.9 / change order 9.5): carrier delivery confirmation (sealed proof-of-delivery hash), credit
///         notes signed by seller AND buyer (face value reduced; the controller flags a margin shortfall), disputes with
///         a sealed evidence envelope and two-party resolution (resume with an amount adjustment, or cancel).
interface IMarginCheck {
    function checkMargin(address exporter) external;
}

interface IPaidOf {
    function paidOf(uint256 obligationId) external view returns (uint256);
}

contract ObligationRegistry is PQAuth {
    // Must equal packages/pq INTENT_TYPES exactly (locked by test/IntentVectors.t.sol).
    bytes32 public constant REGISTER_TYPEHASH = keccak256(
        "RegisterObligation(bytes32 fingerprint,bytes32 invoiceKey,bytes32 irnHash,address exporter,address buyer,address carrier,uint256 amount,uint64 dueDate,bytes32 docHash,uint256 nonce,uint64 deadline)"
    );
    bytes32 public constant CONFIRM_BUYER_TYPEHASH = keccak256(
        "ConfirmByBuyer(uint256 obligationId,bytes32 fingerprint,bytes32 docHash,address buyer,uint256 nonce,uint64 deadline)"
    );
    bytes32 public constant CONFIRM_SHIPMENT_TYPEHASH = keccak256(
        "ConfirmShipment(uint256 obligationId,bytes32 fingerprint,bytes32 blHash,address carrier,uint256 nonce,uint64 deadline)"
    );
    bytes32 public constant MARK_DISPUTED_TYPEHASH =
        keccak256("MarkDisputed(uint256 obligationId,address party,bytes32 reasonHash,uint256 nonce,uint64 deadline)");
    bytes32 public constant CONFIRM_DELIVERY_TYPEHASH = keccak256(
        "ConfirmDelivery(uint256 obligationId,bytes32 fingerprint,bytes32 podHash,address carrier,uint256 nonce,uint64 deadline)"
    );
    bytes32 public constant CREDIT_NOTE_TYPEHASH = keccak256(
        "IssueCreditNote(uint256 obligationId,uint256 amount,bytes32 reasonHash,uint256 sellerNonce,uint256 buyerNonce,uint64 deadline)"
    );
    bytes32 public constant RESOLVE_DISPUTE_TYPEHASH = keccak256(
        "ResolveDispute(uint256 obligationId,uint8 outcome,uint256 amountAdjust,bytes32 resolutionHash,uint256 sellerNonce,uint256 buyerNonce,uint64 deadline)"
    );
    uint8 public constant OUTCOME_RESUME = 1;
    uint8 public constant OUTCOME_CANCEL = 2;

    /// @dev Bounds the controller's per-exporter loop (audit S1-4).
    uint256 public constant MAX_OBLIGATIONS_PER_EXPORTER = 32;

    enum Status {
        None,
        Draft,
        Shipped,
        Accepted,
        Financed,
        Paid,
        Disputed,
        Overdue,
        Cancelled // v3: dispute resolved as cancelled (final)
    }

    struct Obligation {
        address exporter;
        address buyer;
        address carrier;
        uint128 amount; // token base units (hUSD, 6 decimals)
        uint64 dueDate;
        Status status;
        Status milestone; // None, Shipped or Accepted
        bool financed;
        bool defaulted;
        bytes32 fingerprint;
        bytes32 docHash;
        bytes32 blHash;
        bytes32 disputeReasonHash; // v3: the sealed dispute-evidence envelope's id
        // v3
        bool delivered;
        Status preDisputeStatus;
        uint128 creditNotes; // total face reduction by credit notes and dispute adjustments
        bytes32 podHash; // sealed proof-of-delivery envelope id
    }

    KeyBinding public immutable keyBinding;
    CreditHistory public immutable creditHistory;
    /// @notice Seconds after dueDate + grace before an Overdue obligation can be marked defaulted.
    uint64 public immutable defaultAfter;
    address public immutable deployer;
    address public offerBook;
    address public lockbox;
    address public buyerProgram;
    address public controller;

    uint256 public obligationCount;
    mapping(uint256 => Obligation) internal _obligations;
    mapping(bytes32 => uint256) public obligationOfFingerprint;
    /// @notice v4 split-invoice guard: invoiceKey = keccak256(abi.encode(sellerIdHash, buyerIdHash, normalised invoice
    ///         number)), WITHOUT the amount, date or currency (packages/pq invoiceKey). Splitting one invoice into two
    ///         amounts changes the fingerprint but not this key, so the second part is refused.
    mapping(bytes32 => uint256) public obligationOfInvoiceKey;
    /// @notice v4: an e-invoice reference (IRN hash) can back only one obligation, whatever the other fields say.
    mapping(bytes32 => uint256) public obligationOfIrn;
    mapping(address => uint256[]) internal _byExporter;

    event ObligationRegistered(
        uint256 indexed id, bytes32 indexed fingerprint, address indexed exporter, address buyer, address carrier, uint256 amount, bytes32 docHash
    );
    event BuyerConfirmed(uint256 indexed id, address indexed buyer);
    event ShipmentConfirmed(uint256 indexed id, address indexed carrier, bytes32 blHash);
    event MilestoneReached(uint256 indexed id, Status milestone);
    event StatusChanged(uint256 indexed id, Status from, Status to);
    event Disputed(uint256 indexed id, address indexed party, bytes32 reasonHash);
    event Defaulted(uint256 indexed id);
    event DeliveryConfirmed(uint256 indexed id, address indexed carrier, bytes32 podHash);
    event CreditNoteIssued(uint256 indexed id, uint256 amount, uint256 newFace, bytes32 reasonHash);
    event DisputeResolved(uint256 indexed id, uint8 outcome, uint256 amountAdjust, uint256 newFace, bytes32 resolutionHash);

    error DuplicateFingerprint(bytes32 fingerprint, uint256 existingId);
    error DuplicateInvoiceKey(bytes32 invoiceKey, uint256 existingId);
    error DuplicateIrn(bytes32 irnHash, uint256 existingId);
    error InvalidParties();
    error InvalidAmount();
    error InvalidHash();
    error UnknownObligation(uint256 id);
    error InvalidTransition(uint256 id, Status from, Status to);
    error AlreadyConfirmed(uint256 id);
    error NotShipped(uint256 id);
    error NotAParty(uint256 id, address party);
    error NotAuthorized(address caller);
    error AlreadyWired();
    error TooManyObligations(address exporter);
    error NotYetOverdue(uint256 id, uint64 overdueAt);
    error NotYetDefaulted(uint256 id, uint64 defaultAt);
    error CreditTooLarge(uint256 id, uint256 amount, uint256 maxAllowed);
    error InvalidOutcome(uint8 outcome);

    constructor(KeyBinding keyBinding_, CreditHistory creditHistory_, uint64 defaultAfter_) {
        keyBinding = keyBinding_;
        creditHistory = creditHistory_;
        defaultAfter = defaultAfter_;
        deployer = msg.sender;
    }

    /// @notice One-time wiring by the deployer; afterwards nobody holds admin powers.
    function wire(address offerBook_, address lockbox_, address buyerProgram_, address controller_) external {
        if (msg.sender != deployer) revert NotAuthorized(msg.sender);
        if (offerBook != address(0)) revert AlreadyWired();
        if (offerBook_ == address(0) || lockbox_ == address(0) || buyerProgram_ == address(0) || controller_ == address(0)) {
            revert InvalidParties();
        }
        offerBook = offerBook_;
        lockbox = lockbox_;
        buyerProgram = buyerProgram_;
        controller = controller_;
    }

    // ---------------------------------------------------------------- signed actions (relayed)

    /// @param invoiceKey hash of (seller, buyer, invoice number) without the amount: the split-invoice guard. Required.
    /// @param irnHash    hash of the normalised e-invoice reference, or bytes32(0) when the invoice has none.
    function registerObligation(
        bytes32 fingerprint,
        bytes32 invoiceKey,
        bytes32 irnHash,
        address exporter,
        address buyer,
        address carrier,
        uint256 amount,
        uint64 dueDate,
        bytes32 docHash,
        uint256 nonce,
        uint64 deadline,
        bytes calldata sig
    ) external returns (uint256 id) {
        if (fingerprint == bytes32(0) || invoiceKey == bytes32(0) || docHash == bytes32(0)) revert InvalidHash();
        if (exporter == address(0) || buyer == address(0) || carrier == address(0) || exporter == buyer) revert InvalidParties();
        if (amount == 0 || amount > type(uint128).max) revert InvalidAmount();
        _requireUnique(fingerprint, invoiceKey, irnHash);
        keyBinding.requireBound(exporter);
        keyBinding.requireBound(buyer);
        keyBinding.requireBound(carrier);
        if (_byExporter[exporter].length >= MAX_OBLIGATIONS_PER_EXPORTER) revert TooManyObligations(exporter);

        bytes32 structHash = keccak256(
            abi.encode(
                REGISTER_TYPEHASH, fingerprint, invoiceKey, irnHash, exporter, buyer, carrier, amount, dueDate, docHash, nonce, deadline
            )
        );
        _authorize(exporter, REGISTER_TYPEHASH, structHash, nonce, deadline, sig);

        id = ++obligationCount;
        obligationOfInvoiceKey[invoiceKey] = id;
        if (irnHash != bytes32(0)) obligationOfIrn[irnHash] = id;
        Obligation storage o = _obligations[id];
        o.exporter = exporter;
        o.buyer = buyer;
        o.carrier = carrier;
        o.amount = uint128(amount);
        o.dueDate = dueDate;
        o.status = Status.Draft;
        o.fingerprint = fingerprint;
        o.docHash = docHash;
        obligationOfFingerprint[fingerprint] = id;
        _byExporter[exporter].push(id);
        emit ObligationRegistered(id, fingerprint, exporter, buyer, carrier, amount, docHash);
        emit StatusChanged(id, Status.None, Status.Draft);
    }

    /// @notice The named carrier confirms shipment and anchors the sealed bill of lading's id. Draft → Shipped.
    function confirmShipment(uint256 id, bytes32 blHash, uint256 nonce, uint64 deadline, bytes calldata sig) external {
        Obligation storage o = _get(id);
        if (blHash == bytes32(0)) revert InvalidHash();
        if (o.milestone != Status.None) revert AlreadyConfirmed(id);
        if (o.status != Status.Draft) revert InvalidTransition(id, o.status, Status.Shipped);
        bytes32 structHash =
            keccak256(abi.encode(CONFIRM_SHIPMENT_TYPEHASH, id, o.fingerprint, blHash, o.carrier, nonce, deadline));
        _authorize(o.carrier, CONFIRM_SHIPMENT_TYPEHASH, structHash, nonce, deadline, sig);
        o.blHash = blHash;
        o.milestone = Status.Shipped;
        emit ShipmentConfirmed(id, o.carrier, blHash);
        emit MilestoneReached(id, Status.Shipped);
        _setStatus(id, o, Status.Shipped);
    }

    /// @notice The named buyer confirms delivery and accepts the invoice (its signature covers fingerprint and
    ///         docHash). Needs shipment first. Shipped → Accepted; a Financed obligation stays Financed with its
    ///         milestone lifted to Accepted.
    function confirmByBuyer(uint256 id, uint256 nonce, uint64 deadline, bytes calldata sig) external {
        Obligation storage o = _get(id);
        if (o.milestone == Status.None) revert NotShipped(id);
        if (o.milestone == Status.Accepted) revert AlreadyConfirmed(id);
        if (o.status != Status.Shipped && o.status != Status.Financed) revert InvalidTransition(id, o.status, Status.Accepted);
        bytes32 structHash =
            keccak256(abi.encode(CONFIRM_BUYER_TYPEHASH, id, o.fingerprint, o.docHash, o.buyer, nonce, deadline));
        _authorize(o.buyer, CONFIRM_BUYER_TYPEHASH, structHash, nonce, deadline, sig);
        o.milestone = Status.Accepted;
        emit BuyerConfirmed(id, o.buyer);
        emit MilestoneReached(id, Status.Accepted);
        if (o.status == Status.Shipped) _setStatus(id, o, Status.Accepted);
    }

    /// @notice The exporter or the buyer flags a dispute; the obligation drops out of the collateral limit and
    ///         the dispute is counted in both parties' CreditHistory.
    function markDisputed(uint256 id, address party, bytes32 reasonHash, uint256 nonce, uint64 deadline, bytes calldata sig)
        external
    {
        Obligation storage o = _get(id);
        if (party != o.exporter && party != o.buyer) revert NotAParty(id, party);
        if (o.status == Status.Paid || o.status == Status.Disputed) revert InvalidTransition(id, o.status, Status.Disputed);
        if (o.status == Status.Cancelled) revert InvalidTransition(id, o.status, Status.Disputed);
        bytes32 structHash = keccak256(abi.encode(MARK_DISPUTED_TYPEHASH, id, party, reasonHash, nonce, deadline));
        _authorize(party, MARK_DISPUTED_TYPEHASH, structHash, nonce, deadline, sig);
        o.disputeReasonHash = reasonHash; // id of the sealed evidence envelope (to exporter, financier, auditor)
        o.preDisputeStatus = o.status;
        _setStatus(id, o, Status.Disputed);
        creditHistory.recordDispute(o.exporter, id);
        creditHistory.recordDispute(o.buyer, id);
        emit Disputed(id, party, reasonHash);
    }

    // ---------------------------------------------------------------- v3: delivery, credit notes, resolution

    /// @notice The named carrier confirms delivery (proof-of-delivery sealed; its envelope id anchored). Needs shipment.
    function confirmDelivery(uint256 id, bytes32 podHash, uint256 nonce, uint64 deadline, bytes calldata sig) external {
        Obligation storage o = _get(id);
        if (podHash == bytes32(0)) revert InvalidHash();
        if (o.milestone == Status.None) revert NotShipped(id);
        if (o.delivered) revert AlreadyConfirmed(id);
        if (o.status == Status.Paid || o.status == Status.Cancelled || o.status == Status.Disputed) {
            revert InvalidTransition(id, o.status, o.status);
        }
        bytes32 structHash =
            keccak256(abi.encode(CONFIRM_DELIVERY_TYPEHASH, id, o.fingerprint, podHash, o.carrier, nonce, deadline));
        _authorize(o.carrier, CONFIRM_DELIVERY_TYPEHASH, structHash, nonce, deadline, sig);
        o.delivered = true;
        o.podHash = podHash;
        emit DeliveryConfirmed(id, o.carrier, podHash);
    }

    /// @notice Seller (exporter) AND buyer sign a credit note reducing face value (e.g. damaged goods). The limit
    ///         recalculates at once; the controller emits MarginShortfall if outstanding now exceeds it.
    function issueCreditNote(
        uint256 id,
        uint256 amount,
        bytes32 reasonHash,
        uint256 sellerNonce,
        uint256 buyerNonce,
        uint64 deadline,
        bytes calldata sellerSig,
        bytes calldata buyerSig
    ) external {
        Obligation storage o = _get(id);
        if (o.status == Status.Paid || o.status == Status.Cancelled) revert InvalidTransition(id, o.status, o.status);
        if (reasonHash == bytes32(0)) revert InvalidHash();
        uint256 floor_ = IPaidOf(lockbox).paidOf(id);
        uint256 maxAllowed = o.amount > floor_ + 1 ? o.amount - floor_ - 1 : 0; // face stays > 0 and >= paid
        if (amount == 0 || amount > maxAllowed) revert CreditTooLarge(id, amount, maxAllowed);
        bytes32 structHash =
            keccak256(abi.encode(CREDIT_NOTE_TYPEHASH, id, amount, reasonHash, sellerNonce, buyerNonce, deadline));
        _twoParty(o, CREDIT_NOTE_TYPEHASH, structHash, sellerNonce, buyerNonce, deadline, sellerSig, buyerSig);
        o.amount -= uint128(amount);
        o.creditNotes += uint128(amount);
        emit CreditNoteIssued(id, amount, o.amount, reasonHash);
        IMarginCheck(controller).checkMargin(o.exporter);
    }

    /// @notice Seller AND buyer resolve a dispute: RESUME (back to the pre-dispute state, face reduced by
    ///         amountAdjust) or CANCEL (final; the obligation never counts again).
    function resolveDispute(
        uint256 id,
        uint8 outcome,
        uint256 amountAdjust,
        bytes32 resolutionHash,
        uint256 sellerNonce,
        uint256 buyerNonce,
        uint64 deadline,
        bytes calldata sellerSig,
        bytes calldata buyerSig
    ) external {
        Obligation storage o = _get(id);
        if (o.status != Status.Disputed) revert InvalidTransition(id, o.status, Status.Disputed);
        if (outcome != OUTCOME_RESUME && outcome != OUTCOME_CANCEL) revert InvalidOutcome(outcome);
        if (outcome == OUTCOME_RESUME && amountAdjust != 0) {
            uint256 floor_ = IPaidOf(lockbox).paidOf(id);
            uint256 maxAllowed = o.amount > floor_ + 1 ? o.amount - floor_ - 1 : 0;
            if (amountAdjust > maxAllowed) revert CreditTooLarge(id, amountAdjust, maxAllowed);
        }
        bytes32 structHash = keccak256(
            abi.encode(RESOLVE_DISPUTE_TYPEHASH, id, outcome, amountAdjust, resolutionHash, sellerNonce, buyerNonce, deadline)
        );
        _twoParty(o, RESOLVE_DISPUTE_TYPEHASH, structHash, sellerNonce, buyerNonce, deadline, sellerSig, buyerSig);
        if (outcome == OUTCOME_RESUME) {
            if (amountAdjust != 0) {
                o.amount -= uint128(amountAdjust);
                o.creditNotes += uint128(amountAdjust);
            }
            _setStatus(id, o, o.preDisputeStatus);
        } else {
            _setStatus(id, o, Status.Cancelled);
        }
        emit DisputeResolved(id, outcome, amountAdjust, o.amount, resolutionHash);
        IMarginCheck(controller).checkMargin(o.exporter);
    }

    /// @dev Both the exporter (seller) and the buyer sign the same digest; each consumes its own nonce.
    function _twoParty(
        Obligation storage o,
        bytes32 typehash,
        bytes32 structHash,
        uint256 sellerNonce,
        uint256 buyerNonce,
        uint64 deadline,
        bytes calldata sellerSig,
        bytes calldata buyerSig
    ) internal {
        if (block.timestamp > deadline) revert Expired(deadline);
        _useNonce(o.exporter, sellerNonce);
        _useNonce(o.buyer, buyerNonce);
        bytes32 digest = intentDigest(typehash, structHash);
        _verifyPQ(_registeredKey(o.exporter), digest, sellerSig);
        _verifyPQ(_registeredKey(o.buyer), digest, buyerSig);
    }

    // ---------------------------------------------------------------- permissionless time triggers

    /// @notice Anyone may mark an unpaid obligation Overdue after dueDate + grace. It leaves the limit.
    function markOverdue(uint256 id) external {
        Obligation storage o = _get(id);
        if (o.status != Status.Shipped && o.status != Status.Accepted && o.status != Status.Financed) {
            revert InvalidTransition(id, o.status, Status.Overdue);
        }
        uint64 at = o.dueDate + creditHistory.grace();
        if (block.timestamp <= at) revert NotYetOverdue(id, at);
        _setStatus(id, o, Status.Overdue);
    }

    /// @notice Anyone may record a default on an Overdue obligation defaultAfter seconds later (once). Both the
    ///         exporter's and the buyer's records count it; either drops to Tier 0.
    function markDefault(uint256 id) external {
        Obligation storage o = _get(id);
        if (o.status != Status.Overdue || o.defaulted) revert InvalidTransition(id, o.status, Status.Overdue);
        uint64 at = o.dueDate + creditHistory.grace() + defaultAfter;
        if (block.timestamp <= at) revert NotYetDefaulted(id, at);
        o.defaulted = true;
        creditHistory.recordDefault(o.exporter, id);
        creditHistory.recordDefault(o.buyer, id);
        emit Defaulted(id);
    }

    // ---------------------------------------------------------------- module hooks

    /// @notice OfferBook (offer accepted) or BuyerProgram (early payment): Shipped/Accepted → Financed.
    function markFinanced(uint256 id) external {
        if (msg.sender != offerBook && msg.sender != buyerProgram) revert NotAuthorized(msg.sender);
        Obligation storage o = _get(id);
        if (o.status != Status.Shipped && o.status != Status.Accepted) revert InvalidTransition(id, o.status, Status.Financed);
        o.financed = true;
        _setStatus(id, o, Status.Financed);
    }

    /// @notice Lockbox, once the full amount is paid. Exactly once.
    function markPaid(uint256 id) external {
        if (msg.sender != lockbox) revert NotAuthorized(msg.sender);
        Obligation storage o = _get(id);
        if (o.status != Status.Accepted && o.status != Status.Financed && o.status != Status.Overdue) {
            revert InvalidTransition(id, o.status, Status.Paid);
        }
        _setStatus(id, o, Status.Paid);
    }

    // ---------------------------------------------------------------- views

    /// @notice Public duplicate check (the shared-registry / MonetaGo model): any lender, here or on another platform,
    ///         can ask whether an invoice is already registered by fingerprint, by (seller, buyer, number) key or by
    ///         IRN, without learning anything else. Returns the existing obligation id per check (0 = free).
    function checkDuplicate(bytes32 fingerprint, bytes32 invoiceKey, bytes32 irnHash)
        external
        view
        returns (uint256 byFingerprint, uint256 byInvoiceKey, uint256 byIrn)
    {
        byFingerprint = fingerprint == bytes32(0) ? 0 : obligationOfFingerprint[fingerprint];
        byInvoiceKey = invoiceKey == bytes32(0) ? 0 : obligationOfInvoiceKey[invoiceKey];
        byIrn = irnHash == bytes32(0) ? 0 : obligationOfIrn[irnHash];
    }

    function buyerOf(uint256 id) external view returns (address) {
        return _obligations[id].buyer;
    }

    function carrierOf(uint256 id) external view returns (address) {
        return _obligations[id].carrier;
    }

    function defaultedOf(uint256 id) external view returns (bool) {
        return _obligations[id].defaulted;
    }

    function getObligation(uint256 id) external view returns (Obligation memory) {
        if (_obligations[id].status == Status.None) revert UnknownObligation(id);
        return _obligations[id];
    }

    function statusOf(uint256 id) external view returns (Status) {
        return _obligations[id].status;
    }

    /// @notice Cheap reads for the controller's per-exporter loop (avoid copying the whole struct).
    function faceOf(uint256 id) external view returns (uint256) {
        return _obligations[id].amount;
    }

    function exporterOf(uint256 id) external view returns (address) {
        return _obligations[id].exporter;
    }

    function milestoneOf(uint256 id) external view returns (Status) {
        return _obligations[id].milestone;
    }

    function obligationsOf(address exporter) external view returns (uint256[] memory) {
        return _byExporter[exporter];
    }

    // ---------------------------------------------------------------- internal

    function _requireUnique(bytes32 fingerprint, bytes32 invoiceKey, bytes32 irnHash) internal view {
        uint256 existing = obligationOfFingerprint[fingerprint];
        if (existing != 0) revert DuplicateFingerprint(fingerprint, existing);
        existing = obligationOfInvoiceKey[invoiceKey];
        if (existing != 0) revert DuplicateInvoiceKey(invoiceKey, existing);
        if (irnHash != bytes32(0)) {
            existing = obligationOfIrn[irnHash];
            if (existing != 0) revert DuplicateIrn(irnHash, existing);
        }
    }

    function _get(uint256 id) internal view returns (Obligation storage o) {
        o = _obligations[id];
        if (o.status == Status.None) revert UnknownObligation(id);
    }

    function _setStatus(uint256 id, Obligation storage o, Status to) internal {
        Status from = o.status;
        o.status = to;
        emit StatusChanged(id, from, to);
    }
}
