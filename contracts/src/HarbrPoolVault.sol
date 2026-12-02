// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {QoreChainRwaVault} from "./vendor/asset-kit/vaults/QoreChainRwaVault.sol";
import {IHolderEligibility} from "./vendor/asset-kit/interfaces/IHolderEligibility.sol";
import {PQAuth} from "./PQAuth.sol";
import {PQLock} from "./lib/PQLock.sol";
import {IERC20Min} from "./lib/SafeToken.sol";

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
///         v5 (Q-Day drill W1, docs/QDAY_DRILL.md): lenders deposit and redeem with ML-DSA-87 (depositPQ, redeemPQ;
///         relayed, no lender EVM window). Classical withdraw/redeem and share transfer/approve are refused for an
///         EOA with a registered post-quantum key (PQLock.UsePQRoute), so a stolen classical key cannot move shares.
contract HarbrPoolVault is QoreChainRwaVault, PQAuth {
    using SafeERC20 for IERC20;

    uint256 public constant CENT = 1e4;
    uint8 internal constant MILESTONE_ACCEPTED = 3; // ObligationRegistry.Status.Accepted

    bytes32 public constant KIND_EXPORTER = "exporter";
    bytes32 public constant KIND_BUYER = "buyer";
    bytes32 public constant KIND_SINGLE = "single";
    bytes32 public constant KIND_BUYER_NOT_ALLOWED = "buyerNotAllowed";
    bytes32 public constant KIND_CARRIER_NOT_ALLOWED = "carrierNotAllowed";
    uint16 public constant MAX_RESERVE_BPS = 5000;
    /// @notice v5: the purpose a lender signs for depositPQ (HarbrTestUSD.receiveWithPQAuth).
    bytes32 public constant DEPOSIT_PURPOSE = keccak256("harbr.pool.deposit");
    // Must equal packages/pq INTENT_TYPES.PoolRedeem (locked by test/IntentTypehashes.t.sol).
    bytes32 public constant POOL_REDEEM_TYPEHASH = keccak256("PoolRedeem(address owner,uint256 shares,uint256 nonce,uint64 deadline)");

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

    // ---------------------------------------------------------------- v5: ML-DSA routes for lenders

    /// @notice Deposit `assets` for `from` with an ML-DSA-authorised pull; shares are minted to `from`.
    function depositPQ(address from, uint256 assets, uint256 nonce, uint64 deadline, bytes calldata sig) external returns (uint256 shares) {
        uint256 maxAssets = maxDeposit(from);
        if (assets > maxAssets) revert ERC4626ExceededMaxDeposit(from, assets, maxAssets);
        shares = previewDeposit(assets); // before the pull, as ERC4626.deposit does
        IERC20Min(asset()).receiveWithPQAuth(from, assets, DEPOSIT_PURPOSE, nonce, deadline, sig);
        _mint(from, shares);
        emit Deposit(from, from, assets, shares);
    }

    /// @notice Redeem `shares` of `owner`, authorised by `owner`'s ML-DSA signature; assets always go to `owner`.
    function redeemPQ(address owner, uint256 shares, uint256 nonce, uint64 deadline, bytes calldata sig) external returns (uint256 assets) {
        _authorize(owner, POOL_REDEEM_TYPEHASH, keccak256(abi.encode(POOL_REDEEM_TYPEHASH, owner, shares, nonce, deadline)), nonce, deadline, sig);
        // same order as the classical redeem: the liquidity rule first, then ERC-4626's own max check
        assets = previewRedeem(shares);
        uint256 i = idle();
        if (assets > i) revert InsufficientLiquidity(i, assets);
        uint256 maxShares = maxRedeem(owner);
        if (shares > maxShares) revert ERC4626ExceededMaxRedeem(owner, shares, maxShares);
        _withdraw(owner, owner, owner, assets, shares);
    }

    // ---------------------------------------------------------------- classical routes (refused for keyed EOAs)

    function transfer(address to, uint256 value) public override(ERC20, IERC20) returns (bool) {
        PQLock.requireClassicalAllowed(msg.sender);
        return super.transfer(to, value);
    }

    function approve(address spender, uint256 value) public override(ERC20, IERC20) returns (bool) {
        PQLock.requireClassicalAllowed(msg.sender);
        return super.approve(spender, value);
    }

    function withdraw(uint256 assets, address receiver, address owner) public override returns (uint256) {
        PQLock.requireClassicalAllowed(msg.sender);
        PQLock.requireClassicalAllowed(owner);
        uint256 i = idle();
        if (assets > i) revert InsufficientLiquidity(i, assets);
        return super.withdraw(assets, receiver, owner);
    }

    function redeem(uint256 shares, address receiver, address owner) public override returns (uint256) {
        PQLock.requireClassicalAllowed(msg.sender);
        PQLock.requireClassicalAllowed(owner);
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
