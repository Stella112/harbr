// SPDX-License-Identifier: MIT
// =====================================================================================================================
// HARBR v4 — quantum-safe trade finance on QoreChain Diana testnet (chain 9800). STAGE 3 AUDIT SOURCE (v4).
// Commit 2f215ef9867e423feab44ac8781f6c8cd0db873b. Solidity 0.8.28, optimizer 200, via_ir, EVM cancun.
// Deployed on Diana (2026-12-02T09:37:28.997Z):
//   HarbrTestUSD           0x59649FA502a70AFE1f4FF9a921f52606fd876779
//   KeyBinding             0x382cEB3548f20579Ae2925fb8Aef6Ff7300974A8
//   PqHolderEligibility    0x9Ffb3ae397a553d7F63B9e7826c4d6d5C93aa82b
//   NaiveInvoiceRegistry   0x3D7Dd0E64c3E602aa2aC211AeF82C40Cbb882D9c
//   CreditHistory          0xBf0cAe232428D26412eFdb6767F309F1BbC794eA
//   ObligationRegistry     0x4e825006388BF0600266fFc334EA2a2b088aED39
//   OfferBook              0x5924C76e7105a38a3280D3B1F9FEce696dC31dB9
//   PoolCommittee          0xD11Dcf4af026E922253614c462EaAA79BB7183A2
//   HarbrPoolVault         0x3a82439eA4A6f55fa93a8ED17cd3cC00f5FcFa82
//   CollateralController   0x5f1eb7a9c8f822e7687156B9290EaE27102f0a1d
//   BuyerProgram           0x04F174394F98FB6bB6872Df9F643E4a644975962
//   Lockbox                0xE816dc2C64259B7B4AA2F708646fbCD46a2c9581
//   DisclosureLog          0xE8730E53e495ccbA4df29F2D3974F7C7441543AF
// Design notes for the reviewer:
//  - Authorisation is ML-DSA-87 (FIPS 204), NOT msg.sender: signed intents are relayed; PQAuth reads the signer's key
//    from the pqcKeyStatus precompile (0x0A02; registered, algorithm 1, possessionProven) and verifies with pqcVerify
//    (0x0A01). An inactive precompile (empty return) fails closed. Nonces sequential per signer; deadlines checked.
//  - Token holders act directly (fund, pay, deposit, redeem): msg.sender is the token owner by necessity.
//  - No admin after deploy: each wire() is deployer-only and one-time. Nothing is upgradeable.
//  - HarbrTestUSD is a SIMULATED test token (testnet only). NaiveInvoiceRegistry is a DELIBERATELY INSECURE weak
//    control used only for a side-by-side demo; it holds no funds.
//  - Stages 1 and 2 (2026-12-01) and their regression tests: docs/AUDIT.md. v3 added credit notes, two-party dispute
//    resolution, carrier delivery, 60/40 syndication, PoolCommittee and the ERC-3643 MultisigAgent (appended).
//  - v4 (2026-12-02) changes four contracts: ObligationRegistry (invoiceKey + IRN uniqueness, checkDuplicate view),
//    CreditHistory (Tier 1 needs allowed buyers and 2 distinct counterparties), HarbrPoolVault (approved carriers,
//    first-loss reserve, writeOff), PoolCommittee (setCarriers). Tests: contracts/test/V4Fixes.t.sol.
//  - OpenZeppelin Contracts v5.5.0 (commit fcbae5394ae8ad52d8e580a3477db99814b9d565) is used unchanged; library files
//    other than ERC4626 are omitted below for size and marked. The Asset Kit vault (Apache-2.0) is vendored unchanged.
// =====================================================================================================================
pragma solidity =0.8.28;

// [omitted: OpenZeppelin v5.5.0 contracts/utils/Context.sol — unchanged library]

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

// [omitted: OpenZeppelin v5.5.0 contracts/utils/introspection/IERC165.sol — unchanged library]

// [omitted: OpenZeppelin v5.5.0 contracts/token/ERC20/IERC20.sol — unchanged library]

// ---------------------------------------------------------------- src/vendor/asset-kit/interfaces/IHolderEligibility.sol
/// @title IHolderEligibility
/// @notice A policy that says whether an address may hold a restricted asset or vault share.
interface IHolderEligibility {
    function isEligible(address account) external view returns (bool);
}

// [omitted: OpenZeppelin v5.5.0 contracts/utils/LowLevelCall.sol — unchanged library]

// ---------------------------------------------------------------- src/NaiveInvoiceRegistry.sol
/// @title NaiveInvoiceRegistry — WEAK CONTROL, deliberately insecure (change order 8.2.4)
/// @notice Shows what HARBR prevents. No fingerprint check, no ML-DSA signatures, trusts msg.sender: the same
///         invoice can be registered again under a new id and financed twice by two financiers. Never use it for
///         anything but the side-by-side comparison in the demo.
contract NaiveInvoiceRegistry {
    string public constant LABEL = "WEAK CONTROL: no duplicate check, trusts msg.sender";

    struct Invoice {
        address submitter;
        string invoiceNumber;
        uint256 amount;
        address financier;
    }

    uint256 public invoiceCount;
    mapping(uint256 => Invoice) public invoices;

    event InvoiceRegistered(uint256 indexed id, address indexed submitter, string invoiceNumber, uint256 amount);
    event InvoiceFinanced(uint256 indexed id, address indexed financier, string invoiceNumber, uint256 amount);

    error AlreadyFinanced(uint256 id);
    error UnknownInvoice(uint256 id);

    function register(string calldata invoiceNumber, uint256 amount) external returns (uint256 id) {
        id = ++invoiceCount;
        invoices[id] = Invoice(msg.sender, invoiceNumber, amount, address(0));
        emit InvoiceRegistered(id, msg.sender, invoiceNumber, amount);
    }

    function finance(uint256 id) external {
        Invoice storage inv = invoices[id];
        if (inv.submitter == address(0)) revert UnknownInvoice(id);
        if (inv.financier != address(0)) revert AlreadyFinanced(id);
        inv.financier = msg.sender;
        emit InvoiceFinanced(id, msg.sender, inv.invoiceNumber, inv.amount);
    }
}

// ---------------------------------------------------------------- src/PQAuth.sol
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

// [omitted: OpenZeppelin v5.5.0 contracts/utils/Panic.sol — unchanged library]

// [omitted: OpenZeppelin v5.5.0 contracts/utils/math/SafeCast.sol — unchanged library]

// ---------------------------------------------------------------- src/lib/SafeToken.sol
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

// [omitted: OpenZeppelin v5.5.0 contracts/interfaces/draft-IERC6093.sol — unchanged library]

// ---------------------------------------------------------------- src/CreditHistory.sol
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


// [omitted: OpenZeppelin v5.5.0 contracts/token/ERC20/extensions/IERC20Metadata.sol — unchanged library]

// ---------------------------------------------------------------- src/KeyBinding.sol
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

// ---------------------------------------------------------------- src/PqHolderEligibility.sol
/// @title PqHolderEligibility — who may hold HARBR pool shares
/// @notice Eligible = the account has an ML-DSA-87 key registered on chain with proven possession
///         (pqcKeyStatus at 0x…0a02, same check as PQAuth). Fails closed if the precompile is inactive.
///         Plugs into the Asset Kit vault's IHolderEligibility hook.
contract PqHolderEligibility is IHolderEligibility {
    address internal constant PQC_KEY_STATUS = 0x0000000000000000000000000000000000000a02;

    function isEligible(address account) external view returns (bool) {
        (bool ok, bytes memory ret) =
            PQC_KEY_STATUS.staticcall(abi.encodeWithSignature("pqcKeyStatus(address)", account));
        if (!ok || ret.length < 128) return false;
        (bool registered, uint8 algorithmId,, bool possessionProven) = abi.decode(ret, (bool, uint8, bytes, bool));
        return registered && algorithmId == 1 && possessionProven;
    }
}

// [omitted: OpenZeppelin v5.5.0 contracts/interfaces/IERC4626.sol — unchanged library]

// [omitted: OpenZeppelin v5.5.0 contracts/utils/math/Math.sol — unchanged library]

// [omitted: OpenZeppelin v5.5.0 contracts/utils/Memory.sol — unchanged library]

// ---------------------------------------------------------------- src/ObligationRegistry.sol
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


// ---------------------------------------------------------------- src/DisclosureLog.sol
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

// [omitted: OpenZeppelin v5.5.0 contracts/token/ERC20/ERC20.sol — unchanged library]

// [omitted: OpenZeppelin v5.5.0 contracts/interfaces/IERC1363.sol — unchanged library]

// ---------------------------------------------------------------- src/OfferBook.sol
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

// ---------------------------------------------------------------- src/BuyerProgram.sol
interface IPool {
    function manager() external view returns (address);
    function lend(uint256 obligationId, address exporter, address buyer, uint256 amount, address to) external;
}

/// @title BuyerProgram — buyer-backed early payment (reverse factoring, change order 9.3)
/// @notice A creditworthy buyer and a financier agree a program (both ML-DSA signatures over the same terms; the
///         full terms are sealed to buyer, financier and auditor with QoreSeal and only their hash is stored). The
///         buyer approves its suppliers' Accepted invoices as irrevocable payables in one signed batch. A supplier
///         can then take early payment at the buyer's rate:
///           discount = face × rateBpsPerYear × daysToDue / (10000 × 365), rounded down to the cent
///         and receives face − discount now. At maturity the buyer pays face into the Lockbox, which repays the
///         financier in full (face = advance + discount earned).
///         Demo numbers: 900 bps/yr, $50,000 due in 60 days → discount $739.72, supplier receives $49,260.28.
///         Signer keys always come from the chain's pqcKeyStatus registry (0x…0a02), never from calldata, so the
///         brief's buyerPubkey / supplierPubkey parameters are not needed.
contract BuyerProgram is PQAuth {
    using SafeToken for IERC20Min;

    // Must equal packages/pq INTENT_TYPES exactly.
    bytes32 public constant CREATE_PROGRAM_TYPEHASH = keccak256(
        "CreateProgram(bytes32 programId,address buyer,address financier,uint16 rateBpsPerYear,uint256 programLimit,uint16 maxTenorDays,bytes32 termsHash,uint256 buyerNonce,uint256 financierNonce,uint64 deadline)"
    );
    bytes32 public constant APPROVE_PAYABLES_TYPEHASH = keccak256(
        "ApprovePayables(bytes32 programId,bytes32 idsHash,address buyer,uint256 nonce,uint64 deadline)"
    );
    bytes32 public constant EARLY_PAYMENT_TYPEHASH = keccak256(
        "RequestEarlyPayment(uint256 obligationId,bytes32 programId,address supplier,uint256 nonce,uint64 deadline)"
    );
    uint256 public constant CENT = 1e4;
    uint256 public constant MAX_BATCH = 32;

    struct Program {
        address buyer;
        address financier;
        uint16 rateBpsPerYear;
        uint16 maxTenorDays;
        uint128 programLimit;
        uint128 used; // face value of approved, unsettled payables
        bytes32 termsHash;
    }

    struct Advance {
        bytes32 programId;
        address financier;
        uint128 advance; // paid to the supplier
        uint128 discount;
        uint64 paidAt;
    }

    struct ProgramTerms {
        bytes32 programId;
        address buyer;
        address financier;
        uint16 rateBpsPerYear;
        uint256 programLimit;
        uint16 maxTenorDays;
        bytes32 termsHash;
        uint256 buyerNonce;
        uint256 financierNonce;
        uint64 deadline;
    }

    IERC20Min public immutable token;
    ObligationRegistry public immutable registry;
    address public immutable pool;
    address public immutable deployer;
    address public lockbox;

    mapping(bytes32 => Program) internal _programs;
    mapping(uint256 => bytes32) public programOf; // obligationId => approving program
    mapping(uint256 => uint256) public approvedFace; // obligationId => face counted against the program limit
    mapping(uint256 => Advance) internal _advances;
    mapping(address => uint256) public liquidity; // financier => unlent balance

    event ProgramCreated(bytes32 indexed programId, address indexed buyer, address indexed financier, uint16 rateBpsPerYear, uint256 programLimit, uint16 maxTenorDays, bytes32 termsHash);
    event PayablesApproved(bytes32 indexed programId, uint256[] obligationIds, uint256 totalFace, uint256 used);
    event EarlyPaid(uint256 indexed obligationId, bytes32 indexed programId, address indexed supplier, uint256 face, uint256 discount, uint256 advance, uint256 daysToDue);
    event Released(uint256 indexed obligationId, bytes32 indexed programId, uint256 face);
    event Funded(address indexed financier, uint256 amount, uint256 liquidity);
    event Withdrawn(address indexed financier, uint256 amount, uint256 liquidity);

    error ProgramExists(bytes32 programId);
    error UnknownProgram(bytes32 programId);
    error InvalidTerms();
    error WrongBuyer(uint256 obligationId, address buyer);
    error NotEligible(uint256 obligationId, ObligationRegistry.Status status);
    error OverTenor(uint256 obligationId, uint256 daysToDue, uint16 maxTenorDays);
    error AlreadyApproved(uint256 obligationId, bytes32 programId);
    error ProgramLimit(uint256 wouldBe, uint256 limit);
    error NotApproved(uint256 obligationId);
    error AlreadyEarlyPaid(uint256 obligationId);
    error InsufficientLiquidity(address financier, uint256 needed, uint256 available);
    error InvalidAmount();
    error NotAuthorized(address caller);
    error AlreadyWired();

    constructor(IERC20Min token_, ObligationRegistry registry_, address pool_) {
        token = token_;
        registry = registry_;
        pool = pool_;
        deployer = msg.sender;
    }

    function wire(address lockbox_) external {
        if (msg.sender != deployer) revert NotAuthorized(msg.sender);
        if (lockbox != address(0)) revert AlreadyWired();
        if (lockbox_ == address(0)) revert NotAuthorized(address(0));
        lockbox = lockbox_;
    }

    // ---------------------------------------------------------------- financier balance (classical token txs)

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

    // ---------------------------------------------------------------- signed actions (relayed)

    /// @notice Needs the buyer's and the financier's (or pool manager's) ML-DSA signatures over the same terms.
    function createProgram(ProgramTerms calldata t, bytes calldata buyerSig, bytes calldata financierSig) external {
        if (t.programId == bytes32(0) || t.termsHash == bytes32(0)) revert InvalidTerms();
        if (_programs[t.programId].buyer != address(0)) revert ProgramExists(t.programId);
        if (t.buyer == address(0) || t.financier == address(0) || t.buyer == t.financier) revert InvalidTerms();
        if (t.rateBpsPerYear == 0 || t.rateBpsPerYear > 10_000 || t.programLimit == 0 || t.programLimit > type(uint128).max) {
            revert InvalidTerms();
        }
        if (t.maxTenorDays == 0) revert InvalidTerms();
        if (block.timestamp > t.deadline) revert Expired(t.deadline);
        bytes32 structHash = keccak256(
            abi.encode(
                CREATE_PROGRAM_TYPEHASH,
                t.programId,
                t.buyer,
                t.financier,
                t.rateBpsPerYear,
                t.programLimit,
                t.maxTenorDays,
                t.termsHash,
                t.buyerNonce,
                t.financierNonce,
                t.deadline
            )
        );
        bytes32 digest = intentDigest(CREATE_PROGRAM_TYPEHASH, structHash);
        address finSigner = _signerFor(t.financier);
        _useNonce(t.buyer, t.buyerNonce);
        _useNonce(finSigner, t.financierNonce);
        _verifyPQ(_registeredKey(t.buyer), digest, buyerSig);
        _verifyPQ(_registeredKey(finSigner), digest, financierSig);

        _programs[t.programId] =
            Program(t.buyer, t.financier, t.rateBpsPerYear, t.maxTenorDays, uint128(t.programLimit), 0, t.termsHash);
        emit ProgramCreated(t.programId, t.buyer, t.financier, t.rateBpsPerYear, t.programLimit, t.maxTenorDays, t.termsHash);
    }

    /// @notice The buyer approves a batch of its Accepted payables (irrevocable). Each must name this buyer, be
    ///         Accepted (so unpaid, undisputed, not yet financed) and due within maxTenorDays.
    function approvePayables(bytes32 programId, uint256[] calldata ids, uint256 nonce, uint64 deadline, bytes calldata sig)
        external
    {
        Program storage p = _get(programId);
        if (ids.length == 0 || ids.length > MAX_BATCH) revert InvalidTerms();
        bytes32 structHash = keccak256(
            abi.encode(APPROVE_PAYABLES_TYPEHASH, programId, keccak256(abi.encodePacked(ids)), p.buyer, nonce, deadline)
        );
        _authorize(p.buyer, APPROVE_PAYABLES_TYPEHASH, structHash, nonce, deadline, sig);

        uint256 total;
        for (uint256 i; i < ids.length; ++i) {
            uint256 id = ids[i];
            ObligationRegistry.Obligation memory o = registry.getObligation(id);
            if (o.buyer != p.buyer) revert WrongBuyer(id, o.buyer);
            if (o.status != ObligationRegistry.Status.Accepted) revert NotEligible(id, o.status);
            if (programOf[id] != bytes32(0)) revert AlreadyApproved(id, programOf[id]);
            uint256 d = daysToDue(o.dueDate);
            if (d > p.maxTenorDays) revert OverTenor(id, d, p.maxTenorDays);
            programOf[id] = programId;
            approvedFace[id] = o.amount;
            total += o.amount;
        }
        uint256 used = uint256(p.used) + total;
        if (used > p.programLimit) revert ProgramLimit(used, p.programLimit);
        p.used = uint128(used);
        emit PayablesApproved(programId, ids, total, used);
    }

    /// @notice The named supplier (the obligation's exporter) takes early payment: face − discount, now.
    function requestEarlyPayment(uint256 obligationId, uint256 nonce, uint64 deadline, bytes calldata sig) external {
        bytes32 programId = programOf[obligationId];
        if (programId == bytes32(0)) revert NotApproved(obligationId);
        if (_advances[obligationId].financier != address(0)) revert AlreadyEarlyPaid(obligationId);
        Program storage p = _programs[programId];
        ObligationRegistry.Obligation memory o = registry.getObligation(obligationId);
        if (o.status != ObligationRegistry.Status.Accepted) revert NotEligible(obligationId, o.status);
        bytes32 structHash =
            keccak256(abi.encode(EARLY_PAYMENT_TYPEHASH, obligationId, programId, o.exporter, nonce, deadline));
        _authorize(o.exporter, EARLY_PAYMENT_TYPEHASH, structHash, nonce, deadline, sig);

        uint256 d = daysToDue(o.dueDate);
        uint256 discount = discountFor(o.amount, p.rateBpsPerYear, d);
        uint256 advance = uint256(o.amount) - discount;
        _advances[obligationId] = Advance(programId, p.financier, uint128(advance), uint128(discount), uint64(block.timestamp));
        registry.markFinanced(obligationId);
        if (p.financier == pool) {
            IPool(pool).lend(obligationId, o.exporter, o.buyer, advance, o.exporter);
        } else {
            uint256 l = liquidity[p.financier];
            if (l < advance) revert InsufficientLiquidity(p.financier, advance, l);
            liquidity[p.financier] = l - advance;
            token.safeTransfer(o.exporter, advance);
        }
        emit EarlyPaid(obligationId, programId, o.exporter, o.amount, discount, advance, d);
    }

    /// @notice Lockbox frees the program limit once an approved payable is settled.
    function release(uint256 obligationId) external {
        if (msg.sender != lockbox) revert NotAuthorized(msg.sender);
        bytes32 programId = programOf[obligationId];
        if (programId == bytes32(0)) return;
        // v3: release the face that was APPROVED (a later credit note may have lowered the obligation's face)
        uint256 face = approvedFace[obligationId];
        Program storage p = _programs[programId];
        p.used = p.used > face ? uint128(p.used - face) : 0;
        emit Released(obligationId, programId, face);
    }

    // ---------------------------------------------------------------- views

    /// @notice Whole days until `dueDate` (rounded down; 0 if due).
    function daysToDue(uint64 dueDate) public view returns (uint256) {
        return dueDate > block.timestamp ? (dueDate - block.timestamp) / 1 days : 0;
    }

    /// @notice face × rate × days / (10000 × 365), rounded down to the cent.
    function discountFor(uint256 face, uint16 rateBpsPerYear, uint256 days_) public pure returns (uint256 d) {
        d = face * rateBpsPerYear * days_ / (10_000 * 365);
        d -= d % CENT;
    }

    function getProgram(bytes32 programId) external view returns (Program memory) {
        return _programs[programId];
    }

    function advanceOf(uint256 obligationId) external view returns (Advance memory) {
        return _advances[obligationId];
    }

    function _get(bytes32 programId) internal view returns (Program storage p) {
        p = _programs[programId];
        if (p.buyer == address(0)) revert UnknownProgram(programId);
    }

    function _signerFor(address financier) internal view returns (address) {
        return financier == pool && pool != address(0) ? IPool(pool).manager() : financier;
    }
}

// [omitted: OpenZeppelin v5.5.0 contracts/token/ERC20/utils/SafeERC20.sol — unchanged library]

// ---------------------------------------------------------------- src/CollateralController.sol
interface IPoolLender {
    function lend(uint256 obligationId, address exporter, address buyer, uint256 amount, address to) external;
}

/// @title CollateralController — on-chain borrowing limit against financed obligations
/// @notice limitOf(exporter) = Σ eligible obligations' advance cap − outstanding, where (change order 9.1/9.2)
///           rate(ob) = min(milestoneRate, offerRate)
///             milestoneRate = SHIPPED_RATE_BPS (6000) after the carrier confirms shipment,
///                             ACCEPTED_RATE_BPS (8000) after the buyer accepts, + 500 for a Tier 1 exporter
///                             (CreditHistory), never above 8500
///           cap(ob) = min(amount × rate / 10000, accepted offer's maxAmount)
///         and eligible = Financed through an accepted offer (not Paid, Disputed or Overdue).
///         Worked example: $100,000 cocoa invoice. Shipped: $60,000 limit, $65,000 reverts, $60,000 ok.
///         Accepted: $80,000; $30,000 drawn → $60,000 reverts OverLimit(60000, 50000), $50,000 ok.
///         Cash: each financier pre-funds its own balance here (approve exact amounts); when the accepted offer is
///         the lender pool's, the draw is pulled from the pool (HarbrPoolVault.lend, within its risk limits).
contract CollateralController is PQAuth {
    using SafeToken for IERC20Min;

    // Must equal packages/pq INTENT_TYPES.Draw exactly (locked by test/IntentVectors.t.sol).
    bytes32 public constant DRAW_TYPEHASH =
        keccak256("Draw(address exporter,uint256 amount,address to,uint256 nonce,uint64 deadline)");

    IERC20Min public immutable token;
    ObligationRegistry public immutable registry;
    OfferBook public immutable offerBook;
    CreditHistory public immutable creditHistory;
    address public immutable pool;
    uint16 public immutable SHIPPED_RATE_BPS;
    uint16 public immutable ACCEPTED_RATE_BPS;
    address public immutable deployer;
    address public lockbox;

    mapping(address => uint256) public liquidity; // financier => unlent balance
    mapping(uint256 => uint256) public drawnOf; // obligationId => outstanding principal
    mapping(address => uint256) public outstanding; // exporter => outstanding principal
    /// @notice v3 syndication: principal each member lender advanced on an obligation.
    mapping(uint256 => mapping(address => uint256)) public drawnBy;

    event Funded(address indexed financier, uint256 amount, uint256 liquidity);
    event Withdrawn(address indexed financier, uint256 amount, uint256 liquidity);
    event Drawn(address indexed exporter, uint256 amount, address to, uint256 limitAfter);
    event Advanced(uint256 indexed obligationId, address indexed financier, uint256 amount);
    event Repaid(uint256 indexed obligationId, address indexed exporter, uint256 principal);
    /// @notice v3 (9.5): a credit note or dispute resolution left outstanding above the limit; draws stay blocked
    ///         (the limit is 0) until repayments cure it.
    event MarginShortfall(address indexed exporter, uint256 amount);

    error OverLimit(uint256 requested, uint256 available);
    error InsufficientLiquidity(address financier, uint256 needed, uint256 available);
    error InvalidAmount();
    error NotAuthorized(address caller);
    error AlreadyWired();

    constructor(
        IERC20Min token_,
        ObligationRegistry registry_,
        OfferBook offerBook_,
        CreditHistory creditHistory_,
        address pool_,
        uint16 shippedRateBps,
        uint16 acceptedRateBps
    ) {
        token = token_;
        registry = registry_;
        offerBook = offerBook_;
        creditHistory = creditHistory_;
        pool = pool_;
        SHIPPED_RATE_BPS = shippedRateBps;
        ACCEPTED_RATE_BPS = acceptedRateBps;
        deployer = msg.sender;
    }

    function wire(address lockbox_) external {
        if (msg.sender != deployer) revert NotAuthorized(msg.sender);
        if (lockbox != address(0)) revert AlreadyWired();
        if (lockbox_ == address(0)) revert NotAuthorized(address(0));
        lockbox = lockbox_;
    }

    // ---------------------------------------------------------------- financier balances (classical token txs)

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

    /// @notice The advance rate the milestone allows for `exporter`'s obligation `obligationId` (before the offer cap).
    function milestoneRateOf(uint256 obligationId) public view returns (uint16) {
        ObligationRegistry.Status m = registry.milestoneOf(obligationId);
        if (m == ObligationRegistry.Status.Accepted) {
            return creditHistory.boostedRate(registry.exporterOf(obligationId), ACCEPTED_RATE_BPS);
        }
        if (m == ObligationRegistry.Status.Shipped) return SHIPPED_RATE_BPS;
        return 0;
    }

    /// @notice Advance cap of one obligation (0 unless eligible).
    function capOf(uint256 obligationId) public view returns (uint256) {
        if (registry.statusOf(obligationId) != ObligationRegistry.Status.Financed) return 0;
        OfferBook.Accepted memory a = offerBook.accepted(obligationId);
        if (a.offerId == 0) return 0; // financed by a buyer program, not an offer: not collateral here
        uint256 rate = milestoneRateOf(obligationId);
        if (a.rateBps < rate) rate = a.rateBps;
        uint256 cap = registry.faceOf(obligationId) * rate / offerBook.BPS();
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

        // Fill each eligible obligation's headroom in order, from the backing financier (or the pool).
        uint256 remaining = amount;
        uint256[] memory ids = registry.obligationsOf(exporter);
        for (uint256 i; i < ids.length && remaining > 0; ++i) {
            uint256 id = ids[i];
            uint256 cap = capOf(id);
            uint256 d = drawnOf[id];
            if (cap <= d) continue;
            uint256 take = cap - d < remaining ? cap - d : remaining;
            address fin = offerBook.accepted(id).financier;
            if (fin == address(offerBook)) {
                _drawSyndicate(id, take);
            } else if (fin == pool) {
                IPoolLender(pool).lend(id, exporter, registry.getObligation(id).buyer, take, address(this));
            } else {
                uint256 l = liquidity[fin];
                if (l < take) revert InsufficientLiquidity(fin, take, l);
                liquidity[fin] = l - take;
            }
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

    /// @dev 9.6: each member funds its share; rounding dust goes to the largest share.
    function _drawSyndicate(uint256 id, uint256 take) internal {
        OfferBook.Member[] memory m = offerBook.syndicateOf(id);
        uint256 given;
        uint256 largest;
        uint256[] memory part = new uint256[](m.length);
        for (uint256 i; i < m.length; ++i) {
            part[i] = take * m[i].shareBps / offerBook.BPS();
            given += part[i];
            if (m[i].shareBps > m[largest].shareBps) largest = i;
        }
        part[largest] += take - given;
        for (uint256 i; i < m.length; ++i) {
            address fin = m[i].financier;
            uint256 l = liquidity[fin];
            if (l < part[i]) revert InsufficientLiquidity(fin, part[i], l);
            liquidity[fin] = l - part[i];
            drawnBy[id][fin] += part[i];
            emit Advanced(id, fin, part[i]);
        }
    }

    /// @notice Registry hook after a credit note or dispute resolution: flags a margin shortfall.
    function checkMargin(address exporter) external {
        if (msg.sender != address(registry)) revert NotAuthorized(msg.sender);
        uint256[] memory ids = registry.obligationsOf(exporter);
        uint256 total;
        for (uint256 i; i < ids.length; ++i) {
            total += capOf(ids[i]);
        }
        uint256 out = outstanding[exporter];
        if (out > total) emit MarginShortfall(exporter, out - total);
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

// ---------------------------------------------------------------- src/Lockbox.sol
interface IPoolRepay {
    function onRepayment(uint256 obligationId, uint256 amount) external;
}

/// @title Lockbox — buyer payment and waterfall
/// @notice The buyer (or anyone paying on its behalf) pays the obligation in hUSD. Each payment goes first to the
///         financier until it has what it is owed; the rest goes to the exporter. Partial payments accumulate.
///         What the financier is owed:
///           - offer financing:   drawn principal + fee (principal × feeBps / 10000)
///           - buyer program:     the full face value (advance + discount earned, change order 9.3)
///           - not financed:      nothing (an Accepted obligation paid directly; still builds credit history)
///         When the financier is the lender pool, its share goes to the pool and is booked there (principal first).
///         When the total paid reaches the obligation amount, the obligation is marked Paid (exactly once), the
///         controller's outstanding principal is cleared, the program limit is released, and the payment is
///         recorded in CreditHistory for both the exporter and the buyer (on time if paid by dueDate + grace).
/// @dev pay() is a classical EVM tx from the payer, because the token transfer must come from the token holder.
///      On QoreChain that tx is still PQ-authorised: the payer needs a window opened with its hybrid ML-DSA
///      signature (sdk README "EVM authorisation window"; spike S6). Funds are never held: they pass straight
///      through to the financier (or pool) and the exporter.
contract Lockbox {
    using SafeToken for IERC20Min;

    IERC20Min public immutable token;
    ObligationRegistry public immutable registry;
    OfferBook public immutable offerBook;
    CollateralController public immutable controller;
    BuyerProgram public immutable buyerProgram;
    CreditHistory public immutable creditHistory;
    address public immutable pool;

    mapping(uint256 => uint256) public paidOf; // total paid toward the obligation
    mapping(uint256 => uint256) public paidToFinancier;
    /// @notice v3 syndication: what each member lender has received for an obligation.
    mapping(uint256 => mapping(address => uint256)) public paidToMember;

    event Payment(uint256 indexed obligationId, address indexed payer, uint256 amount, uint256 toFinancier, uint256 toExporter);
    event MemberPaid(uint256 indexed obligationId, address indexed financier, uint256 amount);
    event Settled(uint256 indexed obligationId, uint256 totalPaid, uint256 financierReceived, uint256 principalCleared, bool onTime);

    error NotPayable(uint256 obligationId, ObligationRegistry.Status status);
    error Overpayment(uint256 amount, uint256 remaining);
    error InvalidAmount();

    constructor(
        IERC20Min token_,
        ObligationRegistry registry_,
        OfferBook offerBook_,
        CollateralController controller_,
        BuyerProgram buyerProgram_,
        CreditHistory creditHistory_,
        address pool_
    ) {
        token = token_;
        registry = registry_;
        offerBook = offerBook_;
        controller = controller_;
        buyerProgram = buyerProgram_;
        creditHistory = creditHistory_;
        pool = pool_;
    }

    /// @notice Who finances `obligationId` and what it is owed in total right now.
    function financierOf(uint256 obligationId) public view returns (address financier, uint256 due) {
        BuyerProgram.Advance memory adv = buyerProgram.advanceOf(obligationId);
        if (adv.financier != address(0)) {
            return (adv.financier, uint256(adv.advance) + adv.discount);
        }
        OfferBook.Accepted memory a = offerBook.accepted(obligationId);
        if (a.offerId != 0 && a.financier == address(offerBook)) {
            // 9.6 syndicate: Σ member principal + member fee
            OfferBook.Member[] memory m = offerBook.syndicateOf(obligationId);
            for (uint256 i; i < m.length; ++i) {
                uint256 p = controller.drawnBy(obligationId, m[i].financier);
                due += p + p * m[i].feeBps / offerBook.BPS();
            }
            return (address(offerBook), due);
        }
        if (a.offerId != 0) {
            uint256 principal = controller.drawnOf(obligationId);
            return (a.financier, principal + principal * a.feeBps / offerBook.BPS());
        }
        return (address(0), 0);
    }

    /// @notice Kept from v1 for clients: the financier's total due.
    function financierDue(uint256 obligationId) external view returns (uint256 due) {
        (, due) = financierOf(obligationId);
    }

    /// @dev 9.6: split `toFin` pro rata by share, capped at what each member is still owed; any remainder (rounding
    ///      dust, or a member already repaid) goes to the members still owed, largest share first.
    function _paySyndicate(uint256 id, uint256 toFin) internal {
        OfferBook.Member[] memory m = offerBook.syndicateOf(id);
        uint256 n = m.length;
        uint256[] memory owed = new uint256[](n);
        uint256[] memory part = new uint256[](n);
        uint256 given;
        for (uint256 i; i < n; ++i) {
            uint256 p = controller.drawnBy(id, m[i].financier);
            uint256 due = p + p * m[i].feeBps / offerBook.BPS();
            uint256 already = paidToMember[id][m[i].financier];
            owed[i] = due > already ? due - already : 0;
            uint256 x = toFin * m[i].shareBps / offerBook.BPS();
            part[i] = x < owed[i] ? x : owed[i];
            given += part[i];
        }
        uint256 rem = toFin - given;
        while (rem != 0) {
            uint256 best = n;
            for (uint256 i; i < n; ++i) {
                if (part[i] < owed[i] && (best == n || m[i].shareBps > m[best].shareBps)) best = i;
            }
            if (best == n) break;
            uint256 room = owed[best] - part[best];
            uint256 add = rem < room ? rem : room;
            part[best] += add;
            rem -= add;
            owed[best] = part[best]; // full
        }
        for (uint256 i; i < n; ++i) {
            if (part[i] == 0) continue;
            paidToMember[id][m[i].financier] += part[i];
            token.safeTransferFrom(msg.sender, m[i].financier, part[i]);
            emit MemberPaid(id, m[i].financier, part[i]);
        }
    }

    function pay(uint256 obligationId, uint256 amount) external {
        if (amount == 0) revert InvalidAmount();
        ObligationRegistry.Status s = registry.statusOf(obligationId);
        if (s != ObligationRegistry.Status.Accepted && s != ObligationRegistry.Status.Financed && s != ObligationRegistry.Status.Overdue) {
            revert NotPayable(obligationId, s);
        }
        ObligationRegistry.Obligation memory o = registry.getObligation(obligationId);
        uint256 paid = paidOf[obligationId];
        uint256 remaining = uint256(o.amount) - paid;
        if (amount > remaining) revert Overpayment(amount, remaining);

        // Waterfall: financier first.
        (address financier, uint256 due) = financierOf(obligationId);
        uint256 finPaid = paidToFinancier[obligationId];
        uint256 owed = due > finPaid ? due - finPaid : 0;
        uint256 toFin = amount < owed ? amount : owed;
        uint256 toExp = amount - toFin;

        paidOf[obligationId] = paid + amount;
        paidToFinancier[obligationId] = finPaid + toFin;
        if (toFin != 0) {
            if (financier == address(offerBook)) {
                _paySyndicate(obligationId, toFin);
            } else {
                token.safeTransferFrom(msg.sender, financier, toFin);
                if (financier == pool) IPoolRepay(pool).onRepayment(obligationId, toFin);
            }
        }
        token.safeTransferFrom(msg.sender, o.exporter, toExp);
        emit Payment(obligationId, msg.sender, amount, toFin, toExp);

        if (paid + amount == o.amount) {
            uint256 principal = controller.drawnOf(obligationId);
            registry.markPaid(obligationId); // reverts if already Paid: Paid is set exactly once
            controller.repay(obligationId, principal);
            buyerProgram.release(obligationId);
            bool onTime = creditHistory.recordPayment(o.exporter, obligationId, o.dueDate, o.amount);
            creditHistory.recordPayment(o.buyer, obligationId, o.dueDate, o.amount);
            emit Settled(obligationId, paid + amount, finPaid + toFin, principal, onTime);
        }
    }
}

// ---------------------------------------------------------------- lib/openzeppelin-contracts/contracts/token/ERC20/extensions/ERC4626.sol
// OpenZeppelin Contracts (last updated v5.5.0) (token/ERC20/extensions/ERC4626.sol)

/**
 * @dev Implementation of the ERC-4626 "Tokenized Vault Standard" as defined in
 * https://eips.ethereum.org/EIPS/eip-4626[ERC-4626].
 *
 * This extension allows the minting and burning of "shares" (represented using the ERC-20 inheritance) in exchange for
 * underlying "assets" through standardized {deposit}, {mint}, {redeem} and {burn} workflows. This contract extends
 * the ERC-20 standard. Any additional extensions included along it would affect the "shares" token represented by this
 * contract and not the "assets" token which is an independent contract.
 *
 * [CAUTION]
 * ====
 * In empty (or nearly empty) ERC-4626 vaults, deposits are at high risk of being stolen through frontrunning
 * with a "donation" to the vault that inflates the price of a share. This is variously known as a donation or inflation
 * attack and is essentially a problem of slippage. Vault deployers can protect against this attack by making an initial
 * deposit of a non-trivial amount of the asset, such that price manipulation becomes infeasible. Withdrawals may
 * similarly be affected by slippage. Users can protect against this attack as well as unexpected slippage in general by
 * verifying the amount received is as expected, using a wrapper that performs these checks such as
 * https://github.com/fei-protocol/ERC4626#erc4626router-and-base[ERC4626Router].
 *
 * Since v4.9, this implementation introduces configurable virtual assets and shares to help developers mitigate that risk.
 * The `_decimalsOffset()` corresponds to an offset in the decimal representation between the underlying asset's decimals
 * and the vault decimals. This offset also determines the rate of virtual shares to virtual assets in the vault, which
 * itself determines the initial exchange rate. While not fully preventing the attack, analysis shows that the default
 * offset (0) makes it non-profitable even if an attacker is able to capture value from multiple user deposits, as a result
 * of the value being captured by the virtual shares (out of the attacker's donation) matching the attacker's expected gains.
 * With a larger offset, the attack becomes orders of magnitude more expensive than it is profitable. More details about the
 * underlying math can be found xref:ROOT:erc4626.adoc#inflation-attack[here].
 *
 * The drawback of this approach is that the virtual shares do capture (a very small) part of the value being accrued
 * to the vault. Also, if the vault experiences losses, the users try to exit the vault, the virtual shares and assets
 * will cause the first user to exit to experience reduced losses in detriment to the last users that will experience
 * bigger losses. Developers willing to revert back to the pre-v4.9 behavior just need to override the
 * `_convertToShares` and `_convertToAssets` functions.
 *
 * To learn more, check out our xref:ROOT:erc4626.adoc[ERC-4626 guide].
 * ====
 *
 * [NOTE]
 * ====
 * When overriding this contract, some elements must be considered:
 *
 * * When overriding the behavior of the deposit or withdraw mechanisms, it is recommended to override the internal
 * functions. Overriding {_deposit} automatically affects both {deposit} and {mint}. Similarly, overriding {_withdraw}
 * automatically affects both {withdraw} and {redeem}. Overall it is not recommended to override the public facing
 * functions since that could lead to inconsistent behaviors between the {deposit} and {mint} or between {withdraw} and
 * {redeem}, which is documented to have lead to loss of funds.
 *
 * * Overrides to the deposit or withdraw mechanism must be reflected in the preview functions as well.
 *
 * * {maxWithdraw} depends on {maxRedeem}. Therefore, overriding {maxRedeem} only is enough. On the other hand,
 * overriding {maxWithdraw} only would have no effect on {maxRedeem}, and could create an inconsistency between the two
 * functions.
 *
 * * If {previewRedeem} is overridden to revert, {maxWithdraw} must be overridden as necessary to ensure it
 * always return successfully.
 * ====
 */
abstract contract ERC4626 is ERC20, IERC4626 {
    using Math for uint256;

    IERC20 private immutable _asset;
    uint8 private immutable _underlyingDecimals;

    /**
     * @dev Attempted to deposit more assets than the max amount for `receiver`.
     */
    error ERC4626ExceededMaxDeposit(address receiver, uint256 assets, uint256 max);

    /**
     * @dev Attempted to mint more shares than the max amount for `receiver`.
     */
    error ERC4626ExceededMaxMint(address receiver, uint256 shares, uint256 max);

    /**
     * @dev Attempted to withdraw more assets than the max amount for `receiver`.
     */
    error ERC4626ExceededMaxWithdraw(address owner, uint256 assets, uint256 max);

    /**
     * @dev Attempted to redeem more shares than the max amount for `receiver`.
     */
    error ERC4626ExceededMaxRedeem(address owner, uint256 shares, uint256 max);

    /**
     * @dev Set the underlying asset contract. This must be an ERC20-compatible contract (ERC-20 or ERC-777).
     */
    constructor(IERC20 asset_) {
        (bool success, uint8 assetDecimals) = _tryGetAssetDecimals(asset_);
        _underlyingDecimals = success ? assetDecimals : 18;
        _asset = asset_;
    }

    /**
     * @dev Attempts to fetch the asset decimals. A return value of false indicates that the attempt failed in some way.
     */
    function _tryGetAssetDecimals(IERC20 asset_) private view returns (bool ok, uint8 assetDecimals) {
        Memory.Pointer ptr = Memory.getFreeMemoryPointer();
        (bool success, bytes32 returnedDecimals, ) = LowLevelCall.staticcallReturn64Bytes(
            address(asset_),
            abi.encodeCall(IERC20Metadata.decimals, ())
        );
        Memory.setFreeMemoryPointer(ptr);

        return
            (success && LowLevelCall.returnDataSize() >= 32 && uint256(returnedDecimals) <= type(uint8).max)
                ? (true, uint8(uint256(returnedDecimals)))
                : (false, 0);
    }

    /**
     * @dev Decimals are computed by adding the decimal offset on top of the underlying asset's decimals. This
     * "original" value is cached during construction of the vault contract. If this read operation fails (e.g., the
     * asset has not been created yet), a default of 18 is used to represent the underlying asset's decimals.
     *
     * See {IERC20Metadata-decimals}.
     */
    function decimals() public view virtual override(IERC20Metadata, ERC20) returns (uint8) {
        return _underlyingDecimals + _decimalsOffset();
    }

    /// @inheritdoc IERC4626
    function asset() public view virtual returns (address) {
        return address(_asset);
    }

    /// @inheritdoc IERC4626
    function totalAssets() public view virtual returns (uint256) {
        return IERC20(asset()).balanceOf(address(this));
    }

    /// @inheritdoc IERC4626
    function convertToShares(uint256 assets) public view virtual returns (uint256) {
        return _convertToShares(assets, Math.Rounding.Floor);
    }

    /// @inheritdoc IERC4626
    function convertToAssets(uint256 shares) public view virtual returns (uint256) {
        return _convertToAssets(shares, Math.Rounding.Floor);
    }

    /// @inheritdoc IERC4626
    function maxDeposit(address) public view virtual returns (uint256) {
        return type(uint256).max;
    }

    /// @inheritdoc IERC4626
    function maxMint(address) public view virtual returns (uint256) {
        return type(uint256).max;
    }

    /// @inheritdoc IERC4626
    function maxWithdraw(address owner) public view virtual returns (uint256) {
        return previewRedeem(maxRedeem(owner));
    }

    /// @inheritdoc IERC4626
    function maxRedeem(address owner) public view virtual returns (uint256) {
        return balanceOf(owner);
    }

    /// @inheritdoc IERC4626
    function previewDeposit(uint256 assets) public view virtual returns (uint256) {
        return _convertToShares(assets, Math.Rounding.Floor);
    }

    /// @inheritdoc IERC4626
    function previewMint(uint256 shares) public view virtual returns (uint256) {
        return _convertToAssets(shares, Math.Rounding.Ceil);
    }

    /// @inheritdoc IERC4626
    function previewWithdraw(uint256 assets) public view virtual returns (uint256) {
        return _convertToShares(assets, Math.Rounding.Ceil);
    }

    /// @inheritdoc IERC4626
    function previewRedeem(uint256 shares) public view virtual returns (uint256) {
        return _convertToAssets(shares, Math.Rounding.Floor);
    }

    /// @inheritdoc IERC4626
    function deposit(uint256 assets, address receiver) public virtual returns (uint256) {
        uint256 maxAssets = maxDeposit(receiver);
        if (assets > maxAssets) {
            revert ERC4626ExceededMaxDeposit(receiver, assets, maxAssets);
        }

        uint256 shares = previewDeposit(assets);
        _deposit(_msgSender(), receiver, assets, shares);

        return shares;
    }

    /// @inheritdoc IERC4626
    function mint(uint256 shares, address receiver) public virtual returns (uint256) {
        uint256 maxShares = maxMint(receiver);
        if (shares > maxShares) {
            revert ERC4626ExceededMaxMint(receiver, shares, maxShares);
        }

        uint256 assets = previewMint(shares);
        _deposit(_msgSender(), receiver, assets, shares);

        return assets;
    }

    /// @inheritdoc IERC4626
    function withdraw(uint256 assets, address receiver, address owner) public virtual returns (uint256) {
        uint256 maxAssets = maxWithdraw(owner);
        if (assets > maxAssets) {
            revert ERC4626ExceededMaxWithdraw(owner, assets, maxAssets);
        }

        uint256 shares = previewWithdraw(assets);
        _withdraw(_msgSender(), receiver, owner, assets, shares);

        return shares;
    }

    /// @inheritdoc IERC4626
    function redeem(uint256 shares, address receiver, address owner) public virtual returns (uint256) {
        uint256 maxShares = maxRedeem(owner);
        if (shares > maxShares) {
            revert ERC4626ExceededMaxRedeem(owner, shares, maxShares);
        }

        uint256 assets = previewRedeem(shares);
        _withdraw(_msgSender(), receiver, owner, assets, shares);

        return assets;
    }

    /**
     * @dev Internal conversion function (from assets to shares) with support for rounding direction.
     */
    function _convertToShares(uint256 assets, Math.Rounding rounding) internal view virtual returns (uint256) {
        return assets.mulDiv(totalSupply() + 10 ** _decimalsOffset(), totalAssets() + 1, rounding);
    }

    /**
     * @dev Internal conversion function (from shares to assets) with support for rounding direction.
     */
    function _convertToAssets(uint256 shares, Math.Rounding rounding) internal view virtual returns (uint256) {
        return shares.mulDiv(totalAssets() + 1, totalSupply() + 10 ** _decimalsOffset(), rounding);
    }

    /**
     * @dev Deposit/mint common workflow.
     */
    function _deposit(address caller, address receiver, uint256 assets, uint256 shares) internal virtual {
        // If asset() is ERC-777, `transferFrom` can trigger a reentrancy BEFORE the transfer happens through the
        // `tokensToSend` hook. On the other hand, the `tokenReceived` hook, that is triggered after the transfer,
        // calls the vault, which is assumed not malicious.
        //
        // Conclusion: we need to do the transfer before we mint so that any reentrancy would happen before the
        // assets are transferred and before the shares are minted, which is a valid state.
        // slither-disable-next-line reentrancy-no-eth
        SafeERC20.safeTransferFrom(IERC20(asset()), caller, address(this), assets);
        _mint(receiver, shares);

        emit Deposit(caller, receiver, assets, shares);
    }

    /**
     * @dev Withdraw/redeem common workflow.
     */
    function _withdraw(
        address caller,
        address receiver,
        address owner,
        uint256 assets,
        uint256 shares
    ) internal virtual {
        if (caller != owner) {
            _spendAllowance(owner, caller, shares);
        }

        // If asset() is ERC-777, `transfer` can trigger a reentrancy AFTER the transfer happens through the
        // `tokensReceived` hook. On the other hand, the `tokensToSend` hook, that is triggered before the transfer,
        // calls the vault, which is assumed not malicious.
        //
        // Conclusion: we need to do the transfer after the burn so that any reentrancy would happen after the
        // shares are burned and after the assets are transferred, which is a valid state.
        _burn(owner, shares);
        SafeERC20.safeTransfer(IERC20(asset()), receiver, assets);

        emit Withdraw(caller, receiver, owner, assets, shares);
    }

    function _decimalsOffset() internal view virtual returns (uint8) {
        return 0;
    }
}

// ---------------------------------------------------------------- src/vendor/asset-kit/vaults/QoreChainRwaVault.sol
/// @title QoreChainRwaVault
/// @notice ERC-4626 vault over a restricted asset (for example a CMTAT or ERC-3643 token), built on the
/// OpenZeppelin implementation. Vault shares are restricted too: every address that RECEIVES shares (by
/// deposit, mint or transfer) must pass `eligibility` (for example {QoreChainHybridHolderGuard}, or a policy
/// that reads the token's identity registry). Without that, shares would be an unrestricted wrapper around
/// a restricted asset. Sending and redeeming are not checked: a holder who lost eligibility can still
/// redeem, and can still transfer to an eligible receiver.
///
/// The vault itself must be allowed to hold the underlying asset: whitelist it in the token's compliance
/// (ERC-3643 identity registry, CMTAT rule) and exempt it in the guard.
contract QoreChainRwaVault is ERC4626 {
    IHolderEligibility public immutable eligibility;

    error QoreChainRwaVault_NotEligible(address account);

    constructor(IERC20 asset_, string memory name_, string memory symbol_, IHolderEligibility eligibility_)
        ERC20(name_, symbol_)
        ERC4626(asset_)
    {
        eligibility = eligibility_;
    }

    /// @dev Checks the receiving side of every share movement; burns (redemptions) are never refused.
    function _update(address from, address to, uint256 value) internal virtual override {
        if (to != address(0) && !eligibility.isEligible(to)) revert QoreChainRwaVault_NotEligible(to);
        super._update(from, to, value);
    }

    /// @dev Zero for a receiver that cannot hold shares.
    function maxDeposit(address receiver) public view virtual override returns (uint256) {
        return eligibility.isEligible(receiver) ? super.maxDeposit(receiver) : 0;
    }

    /// @dev Zero for a receiver that cannot hold shares.
    function maxMint(address receiver) public view virtual override returns (uint256) {
        return eligibility.isEligible(receiver) ? super.maxMint(receiver) : 0;
    }
}

// ---------------------------------------------------------------- src/HarbrPoolVault.sol
interface IRegistryMilestone {
    function milestoneOf(uint256 id) external view returns (uint8);
    function carrierOf(uint256 id) external view returns (address);
    function defaultedOf(uint256 id) external view returns (bool);
}

/// @title HarbrPoolVault — lender pool on the QoreChain Asset Kit ERC-4626 vault (change order 9.4)
/// @notice Financiers deposit hUSD and receive pool shares (Asset Kit QoreChainRwaVault, OpenZeppelin ERC-4626;
///         share receivers must hold a registered ML-DSA key: PqHolderEligibility). The pool acts as a financier:
///         CollateralController and BuyerProgram pull from it for obligations whose accepted offer or program names
///         the pool, within risk limits. Lockbox returns repayments; principal plus fee raises the share price.
///         - totalAssets = idle hUSD + principal lent out.
///         - Withdrawals are limited to idle liquidity (InsufficientLiquidity): the honest behaviour of a credit pool.
///         - Redemptions round down to whole cents; dust stays in the vault.
///         - Risk limits (per exporter, per buyer, single pull, allowed buyers) change only through PoolCommittee
///           (v3: a separate contract; 2 distinct ML-DSA signatures of 3 members — demo keys AUDITOR, FIN_A, FIN_B).
///         - Offers from the pool are signed by the pool manager's ML-DSA key (a contract cannot sign).
///         v4:
///         - Approved carriers: the pool lends only when the obligation's carrier is on a committee-kept list, the same
///           way buyers are approved. This narrows, but cannot remove, the risk of a colluding fake carrier.
///         - First-loss reserve: reserveBps of every repayment's income (fees) is set aside. A defaulted obligation's
///           unpaid principal is written off against the reserve first; only the rest reduces the share price.
///           The reserve is not lendable and not withdrawable: totalAssets = idle (excluding the reserve) + lent.
contract HarbrPoolVault is QoreChainRwaVault {
    using SafeERC20 for IERC20;

    uint256 public constant CENT = 1e4;
    uint8 internal constant MILESTONE_ACCEPTED = 3; // ObligationRegistry.Status.Accepted

    bytes32 public constant KIND_EXPORTER = "exporter";
    bytes32 public constant KIND_BUYER = "buyer";
    bytes32 public constant KIND_SINGLE = "single";
    bytes32 public constant KIND_BUYER_NOT_ALLOWED = "buyerNotAllowed";
    bytes32 public constant KIND_CARRIER_NOT_ALLOWED = "carrierNotAllowed";
    uint16 public constant MAX_RESERVE_BPS = 5000;

    struct Limits {
        uint256 maxPerExporter;
        uint256 maxPerBuyer;
        uint256 maxSingle;
    }

    struct Loan {
        address exporter;
        address buyer;
        uint256 principal;
    }

    IRegistryMilestone public immutable registry;
    address public immutable manager;
    address public immutable deployer;
    /// @notice The PoolCommittee contract: the only caller of applyRisk.
    address public immutable committee;
    /// @notice v4: share of each repayment's income (above principal) that goes to the first-loss reserve.
    uint16 public immutable reserveBps;

    address public controller;
    address public buyerProgram;
    address public lockbox;

    Limits public limits;
    mapping(address => bool) public allowedBuyer;
    uint256 public lent;
    mapping(uint256 => Loan) public loans;
    mapping(address => uint256) public exposureOfExporter;
    mapping(address => uint256) public exposureOfBuyer;
    mapping(address => bool) public allowedCarrier;
    /// @notice v4: first-loss reserve (hUSD held by the vault, excluded from idle() and totalAssets()).
    uint256 public reserve;

    event RiskApplied(uint256 maxPerExporter, uint256 maxPerBuyer, uint256 maxSingle);
    event BuyerAllowed(address indexed buyer, bool allowed);
    event Lent(uint256 indexed obligationId, address indexed exporter, address indexed buyer, uint256 amount, address to);
    event Repaid(uint256 indexed obligationId, uint256 amount, uint256 principal, uint256 income);
    event CarrierAllowed(address indexed carrier, bool allowed);
    event ReserveFunded(uint256 indexed obligationId, uint256 amount, uint256 reserveAfter);
    event WrittenOff(uint256 indexed obligationId, uint256 principal, uint256 coveredByReserve, uint256 lossToLenders);

    error ExposureLimit(bytes32 kind, uint256 wouldBe, uint256 limit);
    error InsufficientLiquidity(uint256 available, uint256 needed);
    error NotAuthorized(address caller);
    error AlreadyWired();
    error NotAccepted(uint256 obligationId);
    error LengthMismatch();
    error NotDefaulted(uint256 obligationId);
    error NothingToWriteOff(uint256 obligationId);
    error InvalidReserveBps(uint16 bps);

    constructor(
        IERC20 asset_,
        IHolderEligibility eligibility_,
        IRegistryMilestone registry_,
        address manager_,
        address committee_,
        Limits memory limits_,
        address[] memory allowedBuyers_,
        address[] memory allowedCarriers_,
        uint16 reserveBps_
    ) QoreChainRwaVault(asset_, "HARBR Pool Share (simulated hUSD)", "hPOOL", eligibility_) {
        if (reserveBps_ > MAX_RESERVE_BPS) revert InvalidReserveBps(reserveBps_);
        reserveBps = reserveBps_;
        for (uint256 i; i < allowedCarriers_.length; ++i) {
            allowedCarrier[allowedCarriers_[i]] = true;
            emit CarrierAllowed(allowedCarriers_[i], true);
        }
        registry = registry_;
        manager = manager_;
        deployer = msg.sender;
        committee = committee_;
        limits = limits_;
        for (uint256 i; i < allowedBuyers_.length; ++i) {
            allowedBuyer[allowedBuyers_[i]] = true;
            emit BuyerAllowed(allowedBuyers_[i], true);
        }
    }

    function wire(address controller_, address buyerProgram_, address lockbox_) external {
        if (msg.sender != deployer) revert NotAuthorized(msg.sender);
        if (controller != address(0)) revert AlreadyWired();
        if (controller_ == address(0) || buyerProgram_ == address(0) || lockbox_ == address(0)) revert NotAuthorized(address(0));
        controller = controller_;
        buyerProgram = buyerProgram_;
        lockbox = lockbox_;
    }

    // ---------------------------------------------------------------- ERC-4626 accounting

    /// @notice Lendable and withdrawable hUSD: the vault's balance minus the first-loss reserve.
    function idle() public view returns (uint256) {
        uint256 bal = IERC20(asset()).balanceOf(address(this));
        return bal > reserve ? bal - reserve : 0;
    }

    function totalAssets() public view override returns (uint256) {
        return idle() + lent;
    }

    function maxWithdraw(address owner) public view override returns (uint256) {
        return Math.min(super.maxWithdraw(owner), idle());
    }

    function maxRedeem(address owner) public view override returns (uint256) {
        uint256 s = super.maxRedeem(owner);
        return previewRedeem(s) <= idle() ? s : _convertToShares(idle(), Math.Rounding.Floor);
    }

    function withdraw(uint256 assets, address receiver, address owner) public override returns (uint256) {
        uint256 i = idle();
        if (assets > i) revert InsufficientLiquidity(i, assets);
        return super.withdraw(assets, receiver, owner);
    }

    function redeem(uint256 shares, address receiver, address owner) public override returns (uint256) {
        uint256 assets = previewRedeem(shares);
        uint256 i = idle();
        if (assets > i) revert InsufficientLiquidity(i, assets);
        return super.redeem(shares, receiver, owner);
    }

    /// @dev Assets paid out for shares round down to whole cents (dust stays in the vault).
    function _convertToAssets(uint256 shares, Math.Rounding rounding) internal view override returns (uint256 a) {
        a = super._convertToAssets(shares, rounding);
        if (rounding == Math.Rounding.Floor || rounding == Math.Rounding.Trunc) a -= a % CENT;
    }

    // ---------------------------------------------------------------- strategy (HARBR modules only)

    /// @notice Pull `amount` for obligation `obligationId` (must be at the Accepted milestone) within risk limits.
    function lend(uint256 obligationId, address exporter, address buyer, uint256 amount, address to) external {
        if (msg.sender != controller && msg.sender != buyerProgram) revert NotAuthorized(msg.sender);
        if (registry.milestoneOf(obligationId) != MILESTONE_ACCEPTED) revert NotAccepted(obligationId);
        Limits memory l = limits;
        if (!allowedBuyer[buyer]) revert ExposureLimit(KIND_BUYER_NOT_ALLOWED, amount, 0);
        if (!allowedCarrier[registry.carrierOf(obligationId)]) revert ExposureLimit(KIND_CARRIER_NOT_ALLOWED, amount, 0);
        if (amount > l.maxSingle) revert ExposureLimit(KIND_SINGLE, amount, l.maxSingle);
        uint256 e = exposureOfExporter[exporter] + amount;
        if (e > l.maxPerExporter) revert ExposureLimit(KIND_EXPORTER, e, l.maxPerExporter);
        uint256 b = exposureOfBuyer[buyer] + amount;
        if (b > l.maxPerBuyer) revert ExposureLimit(KIND_BUYER, b, l.maxPerBuyer);
        uint256 i = idle();
        if (amount > i) revert InsufficientLiquidity(i, amount);

        Loan storage loan = loans[obligationId];
        loan.exporter = exporter;
        loan.buyer = buyer;
        loan.principal += amount;
        exposureOfExporter[exporter] = e;
        exposureOfBuyer[buyer] = b;
        lent += amount;
        IERC20(asset()).safeTransfer(to, amount);
        emit Lent(obligationId, exporter, buyer, amount, to);
    }

    /// @notice Lockbox has just transferred `amount` to the pool for `obligationId`: principal first, rest is income.
    function onRepayment(uint256 obligationId, uint256 amount) external {
        if (msg.sender != lockbox) revert NotAuthorized(msg.sender);
        Loan storage loan = loans[obligationId];
        uint256 p = amount < loan.principal ? amount : loan.principal;
        if (p != 0) {
            loan.principal -= p;
            lent -= p;
            exposureOfExporter[loan.exporter] -= p;
            exposureOfBuyer[loan.buyer] -= p;
        }
        uint256 income = amount - p;
        uint256 toReserve = income * reserveBps / 10_000;
        if (toReserve != 0) {
            reserve += toReserve;
            emit ReserveFunded(obligationId, toReserve, reserve);
        }
        emit Repaid(obligationId, amount, p, income);
    }

    /// @notice v4: anyone may write off a defaulted obligation's unpaid pool principal. The first-loss reserve absorbs
    ///         it first; only the remainder lowers totalAssets (the share price). Exposure is released.
    function writeOff(uint256 obligationId) external {
        if (!registry.defaultedOf(obligationId)) revert NotDefaulted(obligationId);
        Loan storage loan = loans[obligationId];
        uint256 p = loan.principal;
        if (p == 0) revert NothingToWriteOff(obligationId);
        uint256 covered = p < reserve ? p : reserve;
        loan.principal = 0;
        lent -= p;
        exposureOfExporter[loan.exporter] -= p;
        exposureOfBuyer[loan.buyer] -= p;
        reserve -= covered; // that reserve hUSD becomes idle: lenders lose only p - covered
        emit WrittenOff(obligationId, p, covered, p - covered);
    }

    // ---------------------------------------------------------------- risk limits (PoolCommittee only)

    function applyRisk(Limits calldata l, address[] calldata buyers, bool[] calldata allowed) external {
        if (msg.sender != committee) revert NotAuthorized(msg.sender);
        if (buyers.length != allowed.length) revert LengthMismatch();
        limits = l;
        for (uint256 i; i < buyers.length; ++i) {
            allowedBuyer[buyers[i]] = allowed[i];
            emit BuyerAllowed(buyers[i], allowed[i]);
        }
        emit RiskApplied(l.maxPerExporter, l.maxPerBuyer, l.maxSingle);
    }

    /// @notice v4: approved carriers, changed only through PoolCommittee (2 distinct ML-DSA signatures).
    function applyCarriers(address[] calldata carriers, bool[] calldata allowed) external {
        if (msg.sender != committee) revert NotAuthorized(msg.sender);
        if (carriers.length != allowed.length) revert LengthMismatch();
        for (uint256 i; i < carriers.length; ++i) {
            allowedCarrier[carriers[i]] = allowed[i];
            emit CarrierAllowed(carriers[i], allowed[i]);
        }
    }

    /// @notice Price of one whole share (10^decimals base units) in asset base units, for the UI.
    function sharePrice() external view returns (uint256) {
        return totalSupply() == 0 ? 10 ** decimals() : super._convertToAssets(10 ** decimals(), Math.Rounding.Floor);
    }
}


// ---------------------------------------------------------------- src/PoolCommittee.sol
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


// ---------------------------------------------------------------- erc3643/src/MultisigAgent.sol (MIT; deployed per financed receivable as the ONLY agent of an unmodified T-REX v4.1.6 token)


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
