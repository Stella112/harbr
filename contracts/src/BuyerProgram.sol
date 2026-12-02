// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {PQAuth} from "./PQAuth.sol";
import {ObligationRegistry} from "./ObligationRegistry.sol";
import {IERC20Min, SafeToken} from "./lib/SafeToken.sol";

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

    /// @notice v5: the purpose a financier signs for fundPQ (HarbrTestUSD.receiveWithPQAuth).
    bytes32 public constant FUND_PURPOSE = keccak256("harbr.program.fund");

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

    /// @notice v5: fund with an ML-DSA-authorised pull (no holder EVM window).
    function fundPQ(address from, uint256 amount, uint256 nonce, uint64 deadline, bytes calldata sig) external {
        if (amount == 0) revert InvalidAmount();
        token.receiveWithPQAuth(from, amount, FUND_PURPOSE, nonce, deadline, sig);
        liquidity[from] += amount;
        emit Funded(from, amount, liquidity[from]);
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
