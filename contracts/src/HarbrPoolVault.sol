// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {QoreChainRwaVault} from "./vendor/asset-kit/vaults/QoreChainRwaVault.sol";
import {IHolderEligibility} from "./vendor/asset-kit/interfaces/IHolderEligibility.sol";
import {PQAuth} from "./PQAuth.sol";

interface IRegistryMilestone {
    function milestoneOf(uint256 id) external view returns (uint8);
}

/// @title HarbrPoolVault — lender pool on the QoreChain Asset Kit ERC-4626 vault (change order 9.4)
/// @notice Financiers deposit hUSD and receive pool shares (Asset Kit QoreChainRwaVault, OpenZeppelin ERC-4626;
///         share receivers must hold a registered ML-DSA key: PqHolderEligibility). The pool acts as a financier:
///         CollateralController and BuyerProgram pull from it for obligations whose accepted offer or program names
///         the pool, within risk limits. Lockbox returns repayments; principal plus fee raises the share price.
///         - totalAssets = idle hUSD + principal lent out.
///         - Withdrawals are limited to idle liquidity (InsufficientLiquidity): the honest behaviour of a credit pool.
///         - Redemptions round down to whole cents; dust stays in the vault.
///         - Risk limits (per exporter, per buyer, single pull, allowed buyers) change only with 2 distinct ML-DSA
///           signatures from the 3-member committee (demo committee keys: AUDITOR, FIN_A, FIN_B).
///         - Offers from the pool are signed by the pool manager's ML-DSA key (a contract cannot sign).
contract HarbrPoolVault is QoreChainRwaVault, PQAuth {
    using SafeERC20 for IERC20;

    /// @dev Must equal packages/pq INTENT_TYPES.SetRisk exactly.
    bytes32 public constant SET_RISK_TYPEHASH = keccak256(
        "SetRisk(uint256 maxPerExporter,uint256 maxPerBuyer,uint256 maxSingle,bytes32 buyersHash,uint256 riskNonce,uint64 deadline)"
    );
    uint256 public constant CENT = 1e4;
    uint8 internal constant MILESTONE_ACCEPTED = 3; // ObligationRegistry.Status.Accepted

    bytes32 public constant KIND_EXPORTER = "exporter";
    bytes32 public constant KIND_BUYER = "buyer";
    bytes32 public constant KIND_SINGLE = "single";
    bytes32 public constant KIND_BUYER_NOT_ALLOWED = "buyerNotAllowed";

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
    address public immutable committee0;
    address public immutable committee1;
    address public immutable committee2;

    address public controller;
    address public buyerProgram;
    address public lockbox;

    Limits public limits;
    uint256 public riskNonce;
    mapping(address => bool) public allowedBuyer;
    uint256 public lent;
    mapping(uint256 => Loan) public loans;
    mapping(address => uint256) public exposureOfExporter;
    mapping(address => uint256) public exposureOfBuyer;

    event RiskSet(uint256 maxPerExporter, uint256 maxPerBuyer, uint256 maxSingle, address signerA, address signerB, uint256 riskNonce);
    event BuyerAllowed(address indexed buyer, bool allowed);
    event Lent(uint256 indexed obligationId, address indexed exporter, address indexed buyer, uint256 amount, address to);
    event Repaid(uint256 indexed obligationId, uint256 amount, uint256 principal, uint256 income);

    error ExposureLimit(bytes32 kind, uint256 wouldBe, uint256 limit);
    error InsufficientLiquidity(uint256 available, uint256 needed);
    error NotAuthorized(address caller);
    error AlreadyWired();
    error NotCommittee(address signer);
    error SameSigner();
    error NotAccepted(uint256 obligationId);
    error LengthMismatch();

    constructor(
        IERC20 asset_,
        IHolderEligibility eligibility_,
        IRegistryMilestone registry_,
        address manager_,
        address[3] memory committee_,
        Limits memory limits_,
        address[] memory allowedBuyers_
    ) QoreChainRwaVault(asset_, "HARBR Pool Share (simulated hUSD)", "hPOOL", eligibility_) {
        registry = registry_;
        manager = manager_;
        deployer = msg.sender;
        committee0 = committee_[0];
        committee1 = committee_[1];
        committee2 = committee_[2];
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

    function idle() public view returns (uint256) {
        return IERC20(asset()).balanceOf(address(this));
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
        emit Repaid(obligationId, amount, p, amount - p);
    }

    // ---------------------------------------------------------------- committee (2-of-3 ML-DSA)

    function setRisk(
        Limits calldata l,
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
        if (!isCommittee(signerA)) revert NotCommittee(signerA);
        if (!isCommittee(signerB)) revert NotCommittee(signerB);
        if (block.timestamp > deadline) revert Expired(deadline);
        uint256 n = riskNonce;
        bytes32 structHash = keccak256(
            abi.encode(SET_RISK_TYPEHASH, l.maxPerExporter, l.maxPerBuyer, l.maxSingle, keccak256(abi.encode(buyers, allowed)), n, deadline)
        );
        bytes32 digest = intentDigest(SET_RISK_TYPEHASH, structHash);
        _verifyPQ(_registeredKey(signerA), digest, sigA);
        _verifyPQ(_registeredKey(signerB), digest, sigB);
        riskNonce = n + 1;
        limits = l;
        for (uint256 i; i < buyers.length; ++i) {
            allowedBuyer[buyers[i]] = allowed[i];
            emit BuyerAllowed(buyers[i], allowed[i]);
        }
        emit RiskSet(l.maxPerExporter, l.maxPerBuyer, l.maxSingle, signerA, signerB, n);
    }

    function isCommittee(address a) public view returns (bool) {
        return a != address(0) && (a == committee0 || a == committee1 || a == committee2);
    }

    /// @notice Price of one whole share (10^decimals base units) in asset base units, for the UI.
    function sharePrice() external view returns (uint256) {
        return totalSupply() == 0 ? 10 ** decimals() : super._convertToAssets(10 ** decimals(), Math.Rounding.Floor);
    }
}
