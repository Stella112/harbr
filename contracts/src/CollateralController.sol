// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {PQAuth} from "./PQAuth.sol";
import {ObligationRegistry} from "./ObligationRegistry.sol";
import {OfferBook} from "./OfferBook.sol";
import {IERC20Min, SafeToken} from "./lib/SafeToken.sol";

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
