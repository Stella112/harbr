// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {PQAuth} from "./PQAuth.sol";
import {ObligationRegistry} from "./ObligationRegistry.sol";
import {OfferBook} from "./OfferBook.sol";
import {CreditHistory} from "./CreditHistory.sol";
import {IERC20Min, SafeToken} from "./lib/SafeToken.sol";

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

    /// @notice v5: the purpose a financier signs for fundPQ (HarbrTestUSD.receiveWithPQAuth).
    bytes32 public constant FUND_PURPOSE = keccak256("harbr.fund");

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

    /// @notice v5: fund with an ML-DSA-authorised pull (no holder EVM window, so a stolen classical key has none to race).
    ///         The signature is checked by the token against `from`'s registered key, for this contract and this purpose.
    function fundPQ(address from, uint256 amount, uint256 nonce, uint64 deadline, bytes calldata sig) external {
        if (amount == 0) revert InvalidAmount();
        token.receiveWithPQAuth(from, amount, FUND_PURPOSE, nonce, deadline, sig);
        liquidity[from] += amount;
        emit Funded(from, amount, liquidity[from]);
    }

    /// @notice Withdraw pays msg.sender only, so a racing classical key cannot redirect it.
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
