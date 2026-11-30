// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ObligationRegistry} from "./ObligationRegistry.sol";
import {OfferBook} from "./OfferBook.sol";
import {CollateralController} from "./CollateralController.sol";
import {IERC20Min, SafeToken} from "./lib/SafeToken.sol";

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
