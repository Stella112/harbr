// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

// =====================================================================================================================
// HARBR — flattened contract source for the QoreChain Contract Auditor (two-stage audit, P6)
// Repo commit: daab1ea00e01   Compiler: solc 0.8.24, optimizer 200 runs, via_ir = true, evm cancun
// Network: QoreChain Diana testnet (EVM chain id 9800). Deployed addresses:
//   HarbrTestUSD           0x4f7a537c203d7f7E141821F29C296cb11299DC40
//   KeyBinding             0xE27e7CFbeA76Ca8007F8c2227e3869942cE1745c
//   ObligationRegistry     0x016278299a7c5c510a577EAdbde368cBe73568b4
//   OfferBook              0x8f5767E8b5B69564fd504d15C4a6826a52D91711
//   CollateralController   0xe51980eaA7129469b40aaea9f0bB3D870361C52c
//   Lockbox                0xfD9930D692364ebdfD2fD9ee38C658f560Dda411
//
// Context for the reviewer:
//   - PQAuth calls QoreChain precompiles 0x…0a01 pqcVerify(bytes,bytes,bytes) and 0x…0a02 pqcKeyStatus(address)
//     (https://docs.qorechain.io/developer-guide/evm-precompiles). The signer's ML-DSA-87 key is always read from
//     the chain registry, never from calldata. msg.sender is NOT used for authorisation of signed intents: a
//     relayer submits them; authority comes from the ML-DSA-87 signature over a domain-separated digest.
//   - HarbrTestUSD is a SIMULATED test token (testnet only, no value), used because faucet fUSD could not be
//     converted to ERC-20 on Diana.
//   - Lockbox.pay and CollateralController.fund/withdraw are called directly by token holders (classical EVM txs,
//     PQ-authorised at the chain level by an EVM authorisation window).
// Files (in order): lib/SafeToken.sol, PQAuth.sol, KeyBinding.sol, ObligationRegistry.sol, OfferBook.sol,
//                   CollateralController.sol, Lockbox.sol, HarbrTestUSD.sol
// =====================================================================================================================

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

// src/lib/SafeToken.sol

/// @notice Minimal ERC-20 surface HARBR uses (fUSD on Diana: 0x97143B771D34ddb9130b807b135Ae675A5a963CA, 6 decimals).
interface IERC20Min {
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
    function balanceOf(address who) external view returns (uint256);
}

/// @notice Transfers that revert unless the token call succeeds and returns true or nothing.
library SafeToken {
    error TokenTransferFailed(address token);

    function safeTransfer(IERC20Min token, address to, uint256 amount) internal {
        if (amount == 0) return;
        (bool ok, bytes memory ret) = address(token).call(abi.encodeCall(IERC20Min.transfer, (to, amount)));
        _check(token, ok, ret);
    }

    function safeTransferFrom(IERC20Min token, address from, address to, uint256 amount) internal {
        if (amount == 0) return;
        (bool ok, bytes memory ret) = address(token).call(abi.encodeCall(IERC20Min.transferFrom, (from, to, amount)));
        _check(token, ok, ret);
    }

    function _check(IERC20Min token, bool ok, bytes memory ret) private view {
        if (!ok || address(token).code.length == 0 || (ret.length != 0 && !abi.decode(ret, (bool)))) {
            revert TokenTransferFailed(address(token));
        }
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

// src/ObligationRegistry.sol

/// @title ObligationRegistry — invoices as commercial obligations with lineage
/// @notice The exporter registers (ML-DSA-signed) a canonical invoice fingerprint; the buyer and the carrier each
///         confirm with their own ML-DSA signatures. A fingerprint can be registered only once: the
///         double-financing guard. Documents never come on chain, only the sha256 id of their sealed
///         container (docHash / blHash, see packages/seal).
///         Status: Draft -> Confirmed (buyer + carrier) -> Financed (offer accepted) -> Paid;
///         Disputed from any state except Paid. Status only moves forward.
contract ObligationRegistry is PQAuth {
    // Must equal packages/pq INTENT_TYPES exactly (locked by test/IntentVectors.t.sol).
    bytes32 public constant REGISTER_TYPEHASH = keccak256(
        "RegisterObligation(bytes32 fingerprint,address exporter,address buyer,address carrier,uint256 amount,uint64 dueDate,bytes32 docHash,uint256 nonce,uint64 deadline)"
    );
    bytes32 public constant CONFIRM_BUYER_TYPEHASH = keccak256(
        "ConfirmByBuyer(uint256 obligationId,bytes32 fingerprint,bytes32 docHash,address buyer,uint256 nonce,uint64 deadline)"
    );
    bytes32 public constant CONFIRM_SHIPMENT_TYPEHASH = keccak256(
        "ConfirmShipment(uint256 obligationId,bytes32 fingerprint,bytes32 blHash,address carrier,uint256 nonce,uint64 deadline)"
    );
    bytes32 public constant MARK_DISPUTED_TYPEHASH =
        keccak256("MarkDisputed(uint256 obligationId,address party,bytes32 reasonHash,uint256 nonce,uint64 deadline)");

    /// @dev Bounds the controller's per-exporter loop.
    uint256 public constant MAX_OBLIGATIONS_PER_EXPORTER = 32;

    enum Status {
        None,
        Draft,
        Confirmed,
        Financed,
        Paid,
        Disputed
    }

    struct Obligation {
        address exporter;
        address buyer;
        address carrier;
        uint128 amount; // token base units (fUSD 6 decimals; demo scale 1:1000, OPEN_QUESTIONS Q3)
        uint64 dueDate;
        Status status;
        bool buyerConfirmed;
        bool shipmentConfirmed;
        bytes32 fingerprint;
        bytes32 docHash;
        bytes32 blHash;
        bytes32 disputeReasonHash;
    }

    KeyBinding public immutable keyBinding;
    address public immutable deployer;
    address public offerBook;
    address public lockbox;

    uint256 public obligationCount;
    mapping(uint256 => Obligation) internal _obligations;
    mapping(bytes32 => uint256) public obligationOfFingerprint;
    mapping(address => uint256[]) internal _byExporter;

    event ObligationRegistered(
        uint256 indexed id, bytes32 indexed fingerprint, address indexed exporter, address buyer, address carrier, uint256 amount, bytes32 docHash
    );
    event BuyerConfirmed(uint256 indexed id, address indexed buyer);
    event ShipmentConfirmed(uint256 indexed id, address indexed carrier, bytes32 blHash);
    event StatusChanged(uint256 indexed id, Status from, Status to);
    event Disputed(uint256 indexed id, address indexed party, bytes32 reasonHash);

    error DuplicateFingerprint(bytes32 fingerprint, uint256 existingId);
    error PartyNotBound(address party);
    error InvalidParties();
    error InvalidAmount();
    error InvalidHash();
    error UnknownObligation(uint256 id);
    error InvalidTransition(uint256 id, Status from, Status to);
    error AlreadyConfirmed(uint256 id);
    error NotAParty(uint256 id, address party);
    error NotAuthorized(address caller);
    error AlreadyWired();
    error TooManyObligations(address exporter);

    constructor(KeyBinding keyBinding_) {
        keyBinding = keyBinding_;
        deployer = msg.sender;
    }

    /// @notice One-time wiring by the deployer; afterwards nobody holds admin powers.
    function wire(address offerBook_, address lockbox_) external {
        if (msg.sender != deployer) revert NotAuthorized(msg.sender);
        if (offerBook != address(0)) revert AlreadyWired();
        if (offerBook_ == address(0) || lockbox_ == address(0)) revert InvalidParties();
        offerBook = offerBook_;
        lockbox = lockbox_;
    }

    // ---------------------------------------------------------------- signed actions (relayed)

    function registerObligation(
        bytes32 fingerprint,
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
        if (fingerprint == bytes32(0) || docHash == bytes32(0)) revert InvalidHash();
        if (exporter == address(0) || buyer == address(0) || carrier == address(0) || exporter == buyer) revert InvalidParties();
        if (amount == 0 || amount > type(uint128).max) revert InvalidAmount();
        uint256 existing = obligationOfFingerprint[fingerprint];
        if (existing != 0) revert DuplicateFingerprint(fingerprint, existing);
        if (!keyBinding.hasBinding(exporter)) revert PartyNotBound(exporter);
        if (!keyBinding.hasBinding(buyer)) revert PartyNotBound(buyer);
        if (!keyBinding.hasBinding(carrier)) revert PartyNotBound(carrier);
        if (_byExporter[exporter].length >= MAX_OBLIGATIONS_PER_EXPORTER) revert TooManyObligations(exporter);

        bytes32 structHash = keccak256(
            abi.encode(REGISTER_TYPEHASH, fingerprint, exporter, buyer, carrier, amount, dueDate, docHash, nonce, deadline)
        );
        _authorize(exporter, REGISTER_TYPEHASH, structHash, nonce, deadline, sig);

        id = ++obligationCount;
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

    /// @notice The named buyer confirms the obligation it saw (its signature covers fingerprint and docHash).
    function confirmByBuyer(uint256 id, uint256 nonce, uint64 deadline, bytes calldata sig) external {
        Obligation storage o = _get(id);
        if (o.status != Status.Draft) revert InvalidTransition(id, o.status, Status.Confirmed);
        if (o.buyerConfirmed) revert AlreadyConfirmed(id);
        bytes32 structHash =
            keccak256(abi.encode(CONFIRM_BUYER_TYPEHASH, id, o.fingerprint, o.docHash, o.buyer, nonce, deadline));
        _authorize(o.buyer, CONFIRM_BUYER_TYPEHASH, structHash, nonce, deadline, sig);
        o.buyerConfirmed = true;
        emit BuyerConfirmed(id, o.buyer);
        _maybeConfirm(id, o);
    }

    /// @notice The named carrier confirms shipment and anchors the sealed bill of lading's id.
    function confirmShipment(uint256 id, bytes32 blHash, uint256 nonce, uint64 deadline, bytes calldata sig) external {
        Obligation storage o = _get(id);
        if (blHash == bytes32(0)) revert InvalidHash();
        if (o.status != Status.Draft) revert InvalidTransition(id, o.status, Status.Confirmed);
        if (o.shipmentConfirmed) revert AlreadyConfirmed(id);
        bytes32 structHash =
            keccak256(abi.encode(CONFIRM_SHIPMENT_TYPEHASH, id, o.fingerprint, blHash, o.carrier, nonce, deadline));
        _authorize(o.carrier, CONFIRM_SHIPMENT_TYPEHASH, structHash, nonce, deadline, sig);
        o.shipmentConfirmed = true;
        o.blHash = blHash;
        emit ShipmentConfirmed(id, o.carrier, blHash);
        _maybeConfirm(id, o);
    }

    /// @notice The exporter or the buyer flags a dispute; the obligation drops out of the collateral limit.
    function markDisputed(uint256 id, address party, bytes32 reasonHash, uint256 nonce, uint64 deadline, bytes calldata sig)
        external
    {
        Obligation storage o = _get(id);
        if (party != o.exporter && party != o.buyer) revert NotAParty(id, party);
        if (o.status == Status.Paid || o.status == Status.Disputed) revert InvalidTransition(id, o.status, Status.Disputed);
        bytes32 structHash = keccak256(abi.encode(MARK_DISPUTED_TYPEHASH, id, party, reasonHash, nonce, deadline));
        _authorize(party, MARK_DISPUTED_TYPEHASH, structHash, nonce, deadline, sig);
        o.disputeReasonHash = reasonHash;
        _setStatus(id, o, Status.Disputed);
        emit Disputed(id, party, reasonHash);
    }

    // ---------------------------------------------------------------- module hooks

    function markFinanced(uint256 id) external {
        if (msg.sender != offerBook) revert NotAuthorized(msg.sender);
        Obligation storage o = _get(id);
        if (o.status != Status.Confirmed) revert InvalidTransition(id, o.status, Status.Financed);
        _setStatus(id, o, Status.Financed);
    }

    function markPaid(uint256 id) external {
        if (msg.sender != lockbox) revert NotAuthorized(msg.sender);
        Obligation storage o = _get(id);
        if (o.status != Status.Financed) revert InvalidTransition(id, o.status, Status.Paid);
        _setStatus(id, o, Status.Paid);
    }

    // ---------------------------------------------------------------- views

    function getObligation(uint256 id) external view returns (Obligation memory) {
        if (_obligations[id].status == Status.None) revert UnknownObligation(id);
        return _obligations[id];
    }

    function statusOf(uint256 id) external view returns (Status) {
        return _obligations[id].status;
    }

    function obligationsOf(address exporter) external view returns (uint256[] memory) {
        return _byExporter[exporter];
    }

    // ---------------------------------------------------------------- internal

    function _get(uint256 id) internal view returns (Obligation storage o) {
        o = _obligations[id];
        if (o.status == Status.None) revert UnknownObligation(id);
    }

    function _maybeConfirm(uint256 id, Obligation storage o) internal {
        if (o.buyerConfirmed && o.shipmentConfirmed) _setStatus(id, o, Status.Confirmed);
    }

    function _setStatus(uint256 id, Obligation storage o, Status to) internal {
        Status from = o.status;
        o.status = to;
        emit StatusChanged(id, from, to);
    }
}

// src/OfferBook.sol

/// @title OfferBook — sealed competing financing offers
/// @notice Financiers seal their terms (amount, advance rate, fee) to the exporter only (QoreSeal, client side)
///         and post just the sealed container's id plus a commitment:
///           termsHash = keccak256(abi.encode(obligationId, financier, maxAmount, rateBps, feeBps, salt))
///         The exporter opens the offers in its own client, accepts one with its ML-DSA signature and reveals that
///         offer's terms; the contract checks them against the financier's commitment. Losing offers stay sealed.
contract OfferBook is PQAuth {
    // Must equal packages/pq INTENT_TYPES exactly (locked by test/IntentVectors.t.sol).
    bytes32 public constant POST_OFFER_TYPEHASH = keccak256(
        "PostOffer(uint256 obligationId,bytes32 sealedOfferHash,bytes32 termsHash,address financier,uint256 nonce,uint64 deadline)"
    );
    bytes32 public constant ACCEPT_OFFER_TYPEHASH = keccak256(
        "AcceptOffer(uint256 obligationId,uint256 offerId,bytes32 termsHash,uint16 rateBps,uint16 feeBps,address exporter,uint256 nonce,uint64 deadline)"
    );
    uint16 public constant BPS = 10_000;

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

    uint256 public offerCount;
    mapping(uint256 => Offer) internal _offers;
    mapping(uint256 => uint256[]) internal _offersOf;
    mapping(uint256 => Accepted) internal _accepted;

    event OfferPosted(uint256 indexed obligationId, uint256 indexed offerId, address indexed financier, bytes32 sealedOfferHash, bytes32 termsHash);
    event OfferAccepted(
        uint256 indexed obligationId, uint256 indexed offerId, address indexed financier, bytes32 termsHash, uint16 rateBps, uint16 feeBps, uint256 maxAmount
    );

    error ObligationNotConfirmed(uint256 obligationId);
    error AlreadyAccepted(uint256 obligationId);
    error UnknownOffer(uint256 offerId);
    error TermsMismatch();
    error InvalidTerms();
    error InvalidHash();
    error FinancierNotBound(address financier);

    constructor(ObligationRegistry registry_) {
        registry = registry_;
        keyBinding = registry_.keyBinding();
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
        if (registry.statusOf(obligationId) != ObligationRegistry.Status.Confirmed) revert ObligationNotConfirmed(obligationId);
        if (_accepted[obligationId].offerId != 0) revert AlreadyAccepted(obligationId);
        if (!keyBinding.hasBinding(financier)) revert FinancierNotBound(financier);
        bytes32 structHash =
            keccak256(abi.encode(POST_OFFER_TYPEHASH, obligationId, sealedOfferHash, termsHash, financier, nonce, deadline));
        _authorize(financier, POST_OFFER_TYPEHASH, structHash, nonce, deadline, sig);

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
        if (registry.statusOf(obligationId) != ObligationRegistry.Status.Confirmed) revert ObligationNotConfirmed(obligationId);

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

    // ---------------------------------------------------------------- views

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

// src/CollateralController.sol

/// @title CollateralController — on-chain borrowing limit against confirmed obligations
/// @notice limitOf(exporter) = Σ eligible obligations' advance cap − outstanding, where
///           cap(ob) = min(amount × rateBps / 10000, accepted offer's maxAmount)
///         and eligible = Financed (confirmed by buyer and carrier, offer accepted), not Paid, not Disputed.
///         The advance rate comes from the accepted offer. draw() refuses anything above the limit.
///         Worked example (CLAUDE.md, scaled 1:1000 in fUSD): 100 × 80% = 80; draw 30 ok; 60 reverts
///         OverLimit(60, 50); 50 ok; limit 0.
///         Cash: each financier pre-funds its own pool here (fUSD; approve exact amounts). A draw is paid out of
///         the pool of the financier whose offer backs each obligation.
contract CollateralController is PQAuth {
    using SafeToken for IERC20Min;

    // Must equal packages/pq INTENT_TYPES.Draw exactly (locked by test/IntentVectors.t.sol).
    bytes32 public constant DRAW_TYPEHASH =
        keccak256("Draw(address exporter,uint256 amount,address to,uint256 nonce,uint64 deadline)");

    IERC20Min public immutable token;
    ObligationRegistry public immutable registry;
    OfferBook public immutable offerBook;
    address public immutable deployer;
    address public lockbox;

    mapping(address => uint256) public liquidity; // financier => unlent pool balance
    mapping(uint256 => uint256) public drawnOf; // obligationId => outstanding principal
    mapping(address => uint256) public outstanding; // exporter => outstanding principal

    event Funded(address indexed financier, uint256 amount, uint256 liquidity);
    event Withdrawn(address indexed financier, uint256 amount, uint256 liquidity);
    event Drawn(address indexed exporter, uint256 amount, address to, uint256 limitAfter);
    event Advanced(uint256 indexed obligationId, address indexed financier, uint256 amount);
    event Repaid(uint256 indexed obligationId, address indexed exporter, uint256 principal);

    error OverLimit(uint256 requested, uint256 available);
    error InsufficientLiquidity(address financier, uint256 needed, uint256 available);
    error InvalidAmount();
    error NotAuthorized(address caller);
    error AlreadyWired();

    constructor(IERC20Min token_, ObligationRegistry registry_, OfferBook offerBook_) {
        token = token_;
        registry = registry_;
        offerBook = offerBook_;
        deployer = msg.sender;
    }

    function wire(address lockbox_) external {
        if (msg.sender != deployer) revert NotAuthorized(msg.sender);
        if (lockbox != address(0)) revert AlreadyWired();
        if (lockbox_ == address(0)) revert NotAuthorized(address(0));
        lockbox = lockbox_;
    }

    // ---------------------------------------------------------------- financier pool (classical token txs)

    function fund(uint256 amount) external {
        if (amount == 0) revert InvalidAmount();
        token.safeTransferFrom(msg.sender, address(this), amount);
        liquidity[msg.sender] += amount;
        emit Funded(msg.sender, amount, liquidity[msg.sender]);
    }

    function withdraw(uint256 amount) external {
        uint256 l = liquidity[msg.sender];
        if (amount == 0 || amount > l) revert InvalidAmount();
        liquidity[msg.sender] = l - amount;
        token.safeTransfer(msg.sender, amount);
        emit Withdrawn(msg.sender, amount, l - amount);
    }

    // ---------------------------------------------------------------- limit and draw

    /// @notice Advance cap of one obligation (0 unless eligible).
    function capOf(uint256 obligationId) public view returns (uint256) {
        if (registry.statusOf(obligationId) != ObligationRegistry.Status.Financed) return 0;
        OfferBook.Accepted memory a = offerBook.accepted(obligationId);
        uint256 cap = uint256(registry.getObligation(obligationId).amount) * a.rateBps / offerBook.BPS();
        return cap < a.maxAmount ? cap : a.maxAmount;
    }

    function limitOf(address exporter) public view returns (uint256) {
        uint256[] memory ids = registry.obligationsOf(exporter);
        uint256 total;
        for (uint256 i; i < ids.length; ++i) {
            total += capOf(ids[i]);
        }
        uint256 out = outstanding[exporter];
        return total > out ? total - out : 0;
    }

    /// @notice Exporter-signed draw (relayed). Reverts OverLimit if `amount` exceeds limitOf(exporter).
    function draw(address exporter, uint256 amount, address to, uint256 nonce, uint64 deadline, bytes calldata sig) external {
        if (amount == 0 || to == address(0)) revert InvalidAmount();
        uint256 limit = limitOf(exporter);
        if (amount > limit) revert OverLimit(amount, limit);
        bytes32 structHash = keccak256(abi.encode(DRAW_TYPEHASH, exporter, amount, to, nonce, deadline));
        _authorize(exporter, DRAW_TYPEHASH, structHash, nonce, deadline, sig);

        // Fill each eligible obligation's headroom in order, debiting the backing financier's pool.
        uint256 remaining = amount;
        uint256[] memory ids = registry.obligationsOf(exporter);
        for (uint256 i; i < ids.length && remaining > 0; ++i) {
            uint256 id = ids[i];
            uint256 cap = capOf(id);
            uint256 d = drawnOf[id];
            if (cap <= d) continue;
            uint256 take = cap - d < remaining ? cap - d : remaining;
            address fin = offerBook.accepted(id).financier;
            uint256 l = liquidity[fin];
            if (l < take) revert InsufficientLiquidity(fin, take, l);
            liquidity[fin] = l - take;
            drawnOf[id] = d + take;
            remaining -= take;
            emit Advanced(id, fin, take);
        }
        // Σ headroom over eligible obligations >= limit, so this only trips if accounting is broken.
        if (remaining != 0) revert OverLimit(amount, amount - remaining);
        outstanding[exporter] += amount;
        token.safeTransfer(to, amount);
        emit Drawn(exporter, amount, to, limit - amount);
    }

    /// @notice Lockbox reports that `principal` of `obligationId` was repaid to the financier.
    function repay(uint256 obligationId, uint256 principal) external {
        if (msg.sender != lockbox) revert NotAuthorized(msg.sender);
        if (principal == 0) return;
        address exporter = registry.getObligation(obligationId).exporter;
        drawnOf[obligationId] -= principal;
        outstanding[exporter] -= principal;
        emit Repaid(obligationId, exporter, principal);
    }
}

// src/Lockbox.sol

/// @title Lockbox — buyer payment and waterfall
/// @notice The buyer (or anyone paying on its behalf) pays the obligation in fUSD. Each payment goes first to the
///         financier, until it has its drawn principal plus fee (principal × feeBps / 10000); the rest goes to
///         the exporter. Partial payments accumulate. When the total paid reaches the obligation amount, the
///         obligation is marked Paid (exactly once) and the controller's outstanding principal is cleared.
/// @dev pay() is a classical EVM tx from the payer, because the token transfer must come from the token holder.
///      On QoreChain that tx is still PQ-authorised: the payer needs a window opened with its hybrid ML-DSA
///      signature (sdk README "EVM authorisation window"; spike S6). Funds are never held: they pass straight
///      through to the financier and the exporter.
contract Lockbox {
    using SafeToken for IERC20Min;

    IERC20Min public immutable token;
    ObligationRegistry public immutable registry;
    OfferBook public immutable offerBook;
    CollateralController public immutable controller;

    mapping(uint256 => uint256) public paidOf; // total paid toward the obligation
    mapping(uint256 => uint256) public paidToFinancier;

    event Payment(uint256 indexed obligationId, address indexed payer, uint256 amount, uint256 toFinancier, uint256 toExporter);
    event Settled(uint256 indexed obligationId, uint256 totalPaid, uint256 financierReceived, uint256 principalCleared);

    error NotFinanced(uint256 obligationId, ObligationRegistry.Status status);
    error Overpayment(uint256 amount, uint256 remaining);
    error InvalidAmount();

    constructor(IERC20Min token_, ObligationRegistry registry_, OfferBook offerBook_, CollateralController controller_) {
        token = token_;
        registry = registry_;
        offerBook = offerBook_;
        controller = controller_;
    }

    /// @notice What the financier is owed in total right now: drawn principal + fee.
    function financierDue(uint256 obligationId) public view returns (uint256) {
        uint256 principal = controller.drawnOf(obligationId);
        return principal + principal * offerBook.accepted(obligationId).feeBps / offerBook.BPS();
    }

    function pay(uint256 obligationId, uint256 amount) external {
        if (amount == 0) revert InvalidAmount();
        ObligationRegistry.Status s = registry.statusOf(obligationId);
        if (s != ObligationRegistry.Status.Financed) revert NotFinanced(obligationId, s);
        ObligationRegistry.Obligation memory o = registry.getObligation(obligationId);
        uint256 paid = paidOf[obligationId];
        uint256 remaining = uint256(o.amount) - paid;
        if (amount > remaining) revert Overpayment(amount, remaining);

        // Waterfall: financier first.
        uint256 due = financierDue(obligationId);
        uint256 finPaid = paidToFinancier[obligationId];
        uint256 owed = due > finPaid ? due - finPaid : 0;
        uint256 toFin = amount < owed ? amount : owed;
        uint256 toExp = amount - toFin;

        paidOf[obligationId] = paid + amount;
        paidToFinancier[obligationId] = finPaid + toFin;
        address financier = offerBook.accepted(obligationId).financier;
        token.safeTransferFrom(msg.sender, financier, toFin);
        token.safeTransferFrom(msg.sender, o.exporter, toExp);
        emit Payment(obligationId, msg.sender, amount, toFin, toExp);

        if (paid + amount == o.amount) {
            uint256 principal = controller.drawnOf(obligationId);
            registry.markPaid(obligationId); // reverts if already Paid: Paid is set exactly once
            controller.repay(obligationId, principal);
            emit Settled(obligationId, paid + amount, finPaid + toFin, principal);
        }
    }
}

// ---------------------------------------------------------------- src/HarbrTestUSD.sol

/// @title HarbrTestUSD — SIMULATED test stablecoin for the HARBR demo (testnet only, no value)
/// @notice Labelled test token, as allowed by the build prompt (must-have 6: "fUSD (or a labelled test token)").
///         Used because faucet fUSD could not be converted from its bank denom to an ERC-20 balance on Diana
///         (MsgConvertCoin fails with "failed to retrieve balance: EVM call unexpected error"; OPEN_QUESTIONS Q7).
///         6 decimals like fUSD; 1 hUSD represents $1 of the worked example. Only the minter (the deployer, the
///         RELAYER demo key) can mint. Not a token launch: no sale, no value, testnet only.
contract HarbrTestUSD {
    string public constant name = "HARBR Test USD (simulated)";
    string public constant symbol = "hUSD";
    uint8 public constant decimals = 6;
    bool public constant SIMULATED = true;

    address public immutable minter;
    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);

    error NotMinter();
    error InsufficientBalance();
    error InsufficientAllowance();
    error ZeroAddress();

    constructor() {
        minter = msg.sender;
    }

    function mint(address to, uint256 amount) external {
        if (msg.sender != minter) revert NotMinter();
        if (to == address(0)) revert ZeroAddress();
        totalSupply += amount;
        balanceOf[to] += amount;
        emit Transfer(address(0), to, amount);
    }

    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount;
        emit Approval(msg.sender, spender, amount);
        return true;
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        _move(msg.sender, to, amount);
        return true;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        uint256 a = allowance[from][msg.sender];
        if (a < amount) revert InsufficientAllowance();
        if (a != type(uint256).max) allowance[from][msg.sender] = a - amount;
        _move(from, to, amount);
        return true;
    }

    function _move(address from, address to, uint256 amount) internal {
        if (to == address(0)) revert ZeroAddress();
        uint256 b = balanceOf[from];
        if (b < amount) revert InsufficientBalance();
        balanceOf[from] = b - amount;
        balanceOf[to] += amount;
        emit Transfer(from, to, amount);
    }
}
