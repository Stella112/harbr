// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ObligationRegistry} from "./ObligationRegistry.sol";
import {OfferBook} from "./OfferBook.sol";
import {CollateralController} from "./CollateralController.sol";
import {BuyerProgram} from "./BuyerProgram.sol";
import {CreditHistory} from "./CreditHistory.sol";
import {IERC20Min, SafeToken} from "./lib/SafeToken.sol";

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
/// @dev v5: payPQ is the payer's route: an ML-DSA-authorised pull (HarbrTestUSD.receiveWithPQAuth), relayed by
///      anyone, so the payer never opens an EVM window a stolen classical key could race (Q-Day drill W1). The amount
///      is pulled here and paid out in the same call; nothing stays in the Lockbox. pay() remains for contracts.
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
    function _paySyndicate(uint256 id, uint256 toFin, address payer, bool held) internal {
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
            _out(payer, m[i].financier, part[i], held);
            emit MemberPaid(id, m[i].financier, part[i]);
        }
    }

    /// @dev Pays from `payer`'s allowance (classical route) or from tokens this contract already pulled (PQ route).
    function _out(address payer, address to, uint256 amount, bool held) internal {
        if (held) token.safeTransfer(to, amount);
        else token.safeTransferFrom(payer, to, amount);
    }

    /// @notice The purpose a buyer signs to pay `obligationId` (HarbrTestUSD.receiveWithPQAuth): binds the signature
    ///         to this obligation, so it cannot be spent on another one.
    function payPurpose(uint256 obligationId) public pure returns (bytes32) {
        return keccak256(abi.encode("harbr.pay", obligationId));
    }

    /// @notice v5: pay with an ML-DSA-authorised pull (no payer EVM window, so a stolen classical key has none to race).
    ///         The full amount is pulled here first, then the waterfall is paid out from this contract in the same call.
    function payPQ(uint256 obligationId, address from, uint256 amount, uint256 nonce, uint64 deadline, bytes calldata sig) external {
        if (amount == 0) revert InvalidAmount();
        token.receiveWithPQAuth(from, amount, payPurpose(obligationId), nonce, deadline, sig);
        _pay(obligationId, from, amount, true);
    }

    /// @notice Classical route (contracts and accounts without a post-quantum key; keyed accounts cannot approve).
    function pay(uint256 obligationId, uint256 amount) external {
        if (amount == 0) revert InvalidAmount();
        _pay(obligationId, msg.sender, amount, false);
    }

    function _pay(uint256 obligationId, address payer, uint256 amount, bool held) internal {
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
                _paySyndicate(obligationId, toFin, payer, held);
            } else {
                _out(payer, financier, toFin, held);
                if (financier == pool) IPoolRepay(pool).onRepayment(obligationId, toFin);
            }
        }
        _out(payer, o.exporter, toExp, held);
        emit Payment(obligationId, payer, amount, toFin, toExp);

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
