// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {HarbrTestBase} from "./utils/HarbrTestBase.sol";
import {PQAuth} from "../src/PQAuth.sol";
import {ObligationRegistry} from "../src/ObligationRegistry.sol";
import {OfferBook} from "../src/OfferBook.sol";
import {CollateralController} from "../src/CollateralController.sol";
import {Lockbox} from "../src/Lockbox.sol";
import {BuyerProgram} from "../src/BuyerProgram.sol";

/// @notice One test per v3 invariant (description 5.9 / change orders 9.5, 9.6): carrier delivery, credit notes and
///         margin shortfall, disputes with sealed evidence and two-party resolution, 60/40 syndication.
contract V3FeaturesTest is HarbrTestBase {
    function setUp() public override {
        super.setUp();
        bindAll();
    }

    // ------------------------------------------------------------ helpers

    function _delivery(uint256 id, address signer) internal {
        bytes32 pod = keccak256("sealed proof of delivery id");
        uint256 n = reg.nonces(carrier);
        uint64 dl = deadline();
        bytes32 sh = keccak256(abi.encode(reg.CONFIRM_DELIVERY_TYPEHASH(), id, reg.getObligation(id).fingerprint, pod, carrier, n, dl));
        bytes memory s = sign(signer, reg.intentDigest(reg.CONFIRM_DELIVERY_TYPEHASH(), sh));
        _arm();
        reg.confirmDelivery(id, pod, n, dl, s);
    }

    function _creditNote(uint256 id, uint256 amount, address sellerSigner, address buyerSigner) internal {
        bytes32 reason = keccak256("sealed credit note id: damaged bags");
        uint256 sn = reg.nonces(exporter);
        uint256 bn = reg.nonces(buyer);
        uint64 dl = deadline();
        bytes32 sh = keccak256(abi.encode(reg.CREDIT_NOTE_TYPEHASH(), id, amount, reason, sn, bn, dl));
        bytes32 dg = reg.intentDigest(reg.CREDIT_NOTE_TYPEHASH(), sh);
        bytes memory s1 = sign(sellerSigner, dg);
        bytes memory s2 = sign(buyerSigner, dg);
        _arm();
        reg.issueCreditNote(id, amount, reason, sn, bn, dl, s1, s2);
    }

    function _dispute(uint256 id) internal {
        bytes32 evidence = keccak256("sealed evidence envelope id (to exporter, financier, auditor)");
        uint256 n = reg.nonces(buyer);
        uint64 dl = deadline();
        bytes32 sh = keccak256(abi.encode(reg.MARK_DISPUTED_TYPEHASH(), id, buyer, evidence, n, dl));
        reg.markDisputed(id, buyer, evidence, n, dl, sign(buyer, reg.intentDigest(reg.MARK_DISPUTED_TYPEHASH(), sh)));
    }

    function _resolve(uint256 id, uint8 outcome, uint256 adjust, address sellerSigner, address buyerSigner) internal {
        bytes32 res = keccak256("sealed resolution id");
        uint256 sn = reg.nonces(exporter);
        uint256 bn = reg.nonces(buyer);
        uint64 dl = deadline();
        bytes32 sh = keccak256(abi.encode(reg.RESOLVE_DISPUTE_TYPEHASH(), id, outcome, adjust, res, sn, bn, dl));
        bytes32 dg = reg.intentDigest(reg.RESOLVE_DISPUTE_TYPEHASH(), sh);
        bytes memory s1 = sign(sellerSigner, dg);
        bytes memory s2 = sign(buyerSigner, dg);
        _arm();
        reg.resolveDispute(id, outcome, adjust, res, sn, bn, dl, s1, s2);
    }

    function _financed(bytes32 fp, uint256 face) internal returns (uint256 id) {
        id = acceptedObligation(exporter, fp, face, 90 days);
        uint256 o = postOffer(id, finA, face, 8000, 200, fp);
        acceptSigned(exporter, id, o, finA, face, 8000, 200, fp);
        fundAs(finA, face);
    }

    function _reveals(uint256 id, uint256 oA, uint256 oB, uint16 shareA, uint16 shareB) internal pure returns (OfferBook.Reveal[] memory r) {
        id;
        r = new OfferBook.Reveal[](2);
        r[0] = OfferBook.Reveal(oA, 8000, 200, 100 * U, bytes32("sA"), shareA);
        r[1] = OfferBook.Reveal(oB, 8000, 200, 100 * U, bytes32("sB"), shareB);
    }

    function _acceptSyndicate(uint256 id, OfferBook.Reveal[] memory r, address signer) internal {
        uint256 n = ob.nonces(exporter);
        uint64 dl = deadline();
        bytes32 sh = keccak256(abi.encode(ob.ACCEPT_SYNDICATE_TYPEHASH(), id, keccak256(abi.encode(r)), exporter, n, dl));
        bytes memory s = sign(signer, ob.intentDigest(ob.ACCEPT_SYNDICATE_TYPEHASH(), sh));
        _arm();
        ob.acceptSyndicate(id, r, n, dl, s);
    }

    function _syndicated() internal returns (uint256 id) {
        id = acceptedObligation(exporter, FP_INV001, 100 * U, 90 days);
        uint256 oA = postOffer(id, finA, 100 * U, 8000, 200, bytes32("sA"));
        uint256 oB = postOffer(id, finB, 100 * U, 8000, 200, bytes32("sB"));
        _acceptSyndicate(id, _reveals(id, oA, oB, 6000, 4000), exporter);
        fundAs(finA, 100 * U);
        fundAs(finB, 100 * U);
    }

    // ------------------------------------------------------------ carrier delivery

    function test_delivery_needs_carrier_signature_after_shipment_once() public {
        uint256 id = register(100 * U);
        expectNext(abi.encodeWithSelector(ObligationRegistry.NotShipped.selector, id));
        _delivery(id, carrier);
        shipOnly(id);
        expectNext(abi.encodeWithSelector(PQAuth.BadSignature.selector));
        _delivery(id, buyer);
        _delivery(id, carrier);
        assertTrue(reg.getObligation(id).delivered);
        expectNext(abi.encodeWithSelector(ObligationRegistry.AlreadyConfirmed.selector, id));
        _delivery(id, carrier);
    }

    // ------------------------------------------------------------ credit notes

    function test_credit_note_needs_both_signatures_and_reduces_face_and_limit() public {
        uint256 id = _financed(FP_INV001, 100 * U);
        assertEq(cc.limitOf(exporter), 80 * U);
        expectNext(abi.encodeWithSelector(PQAuth.BadSignature.selector));
        _creditNote(id, 10 * U, exporter, exporter); // buyer did not sign
        expectNext(abi.encodeWithSelector(PQAuth.BadSignature.selector));
        _creditNote(id, 10 * U, buyer, buyer); // seller did not sign
        _creditNote(id, 10 * U, exporter, buyer);
        assertEq(reg.getObligation(id).amount, 90 * U);
        assertEq(reg.getObligation(id).creditNotes, 10 * U);
        assertEq(cc.limitOf(exporter), 72 * U, "limit recalculates at once: $90k x 80%");
    }

    function test_credit_note_creates_margin_shortfall_and_blocks_draws() public {
        uint256 id = _financed(FP_INV001, 100 * U);
        drawSigned(exporter, 80 * U); // fully drawn
        vm.expectEmit(true, false, false, true, address(cc));
        emit CollateralController.MarginShortfall(exporter, 16 * U); // 80 - (80 x 80%)
        _creditNote(id, 20 * U, exporter, buyer);
        assertEq(cc.limitOf(exporter), 0);
        expectNext(abi.encodeWithSelector(CollateralController.OverLimit.selector, 1, 0));
        drawSigned(exporter, 1);
    }

    function test_credit_note_cannot_exceed_unpaid_face() public {
        uint256 id = _financed(FP_INV001, 100 * U);
        payAs(buyer, id, 60 * U);
        // face 100, paid 60 → max credit leaves face > paid: 100 - 60 - 1 base unit
        uint256 maxAllowed = 40 * U - 1;
        expectNext(abi.encodeWithSelector(ObligationRegistry.CreditTooLarge.selector, id, 40 * U, maxAllowed));
        _creditNote(id, 40 * U, exporter, buyer);
    }

    // ------------------------------------------------------------ disputes with sealed evidence + resolution

    function test_dispute_removes_from_limit_and_resume_restores_with_adjustment() public {
        uint256 id = _financed(FP_INV001, 100 * U);
        _dispute(id);
        assertEq(uint8(reg.statusOf(id)), uint8(ObligationRegistry.Status.Disputed));
        assertEq(reg.getObligation(id).disputeReasonHash, keccak256("sealed evidence envelope id (to exporter, financier, auditor)"));
        assertEq(cc.limitOf(exporter), 0, "disputed obligation leaves the limit");
        assertEq(ch.getRecord(buyer).disputed, 1);
        expectNext(abi.encodeWithSelector(PQAuth.BadSignature.selector));
        _resolve(id, 1, 5 * U, exporter, exporter); // one-sided resolution refused
        _resolve(id, 1, 5 * U, exporter, buyer); // resume, $5k off
        assertEq(uint8(reg.statusOf(id)), uint8(ObligationRegistry.Status.Financed), "back to the pre-dispute state");
        assertEq(reg.getObligation(id).amount, 95 * U);
        assertEq(cc.limitOf(exporter), 76 * U);
    }

    function test_dispute_cancel_is_final() public {
        uint256 id = _financed(FP_INV001, 100 * U);
        _dispute(id);
        _resolve(id, 2, 0, exporter, buyer);
        assertEq(uint8(reg.statusOf(id)), uint8(ObligationRegistry.Status.Cancelled));
        assertEq(cc.limitOf(exporter), 0);
        expectNext(abi.encodeWithSelector(_lbNotPayable(), id, ObligationRegistry.Status.Cancelled));
        payAs(buyer, id, 1 * U);
        expectNext(
            abi.encodeWithSelector(
                ObligationRegistry.InvalidTransition.selector, id, ObligationRegistry.Status.Cancelled, ObligationRegistry.Status.Disputed
            )
        );
        _resolve(id, 1, 0, exporter, buyer);
    }

    function test_resolve_rejects_bad_outcome_and_non_disputed() public {
        uint256 id = _financed(FP_INV001, 100 * U);
        expectNext(
            abi.encodeWithSelector(
                ObligationRegistry.InvalidTransition.selector, id, ObligationRegistry.Status.Financed, ObligationRegistry.Status.Disputed
            )
        );
        _resolve(id, 1, 0, exporter, buyer);
        _dispute(id);
        expectNext(abi.encodeWithSelector(ObligationRegistry.InvalidOutcome.selector, 7));
        _resolve(id, 7, 0, exporter, buyer);
    }

    // ------------------------------------------------------------ syndication (9.6)

    function test_syndicate_60_40_exact_numbers() public {
        uint256 id = _syndicated();
        assertTrue(ob.isSyndicated(id));
        drawSigned(exporter, 60 * U);
        assertEq(cc.drawnBy(id, finA), 36 * U, "A funds $36,000");
        assertEq(cc.drawnBy(id, finB), 24 * U, "B funds $24,000");
        uint256 a0 = usd.balanceOf(finA);
        uint256 b0 = usd.balanceOf(finB);
        uint256 e0 = usd.balanceOf(exporter);
        payAs(buyer, id, 100 * U);
        assertEq(usd.balanceOf(finA) - a0, 36_720 * 1e6, "A gets $36,720");
        assertEq(usd.balanceOf(finB) - b0, 24_480 * 1e6, "B gets $24,480");
        assertEq(usd.balanceOf(exporter) - e0, 38_800 * 1e6);
        assertEq(uint8(reg.statusOf(id)), uint8(ObligationRegistry.Status.Paid));
    }

    function test_syndicate_partial_payment_is_pro_rata() public {
        uint256 id = _syndicated();
        drawSigned(exporter, 60 * U);
        uint256 a0 = usd.balanceOf(finA);
        uint256 b0 = usd.balanceOf(finB);
        payAs(buyer, id, 30_600 * 1e6); // half of the $61,200 due
        assertEq(usd.balanceOf(finA) - a0, 18_360 * 1e6);
        assertEq(usd.balanceOf(finB) - b0, 12_240 * 1e6);
    }

    function test_syndicate_shares_must_sum_to_100_and_only_exporter_accepts() public {
        uint256 id = acceptedObligation(exporter, FP_INV001, 100 * U, 90 days);
        uint256 oA = postOffer(id, finA, 100 * U, 8000, 200, bytes32("sA"));
        uint256 oB = postOffer(id, finB, 100 * U, 8000, 200, bytes32("sB"));
        expectNext(abi.encodeWithSelector(OfferBook.BadSyndicate.selector, "shares"));
        _acceptSyndicate(id, _reveals(id, oA, oB, 6000, 3000), exporter);
        expectNext(abi.encodeWithSelector(PQAuth.BadSignature.selector));
        _acceptSyndicate(id, _reveals(id, oA, oB, 6000, 4000), finA);
        // a revealed term that does not match the commitment
        OfferBook.Reveal[] memory r = _reveals(id, oA, oB, 6000, 4000);
        r[1].feeBps = 100;
        expectNext(abi.encodeWithSelector(OfferBook.TermsMismatch.selector));
        _acceptSyndicate(id, r, exporter);
    }

    function test_syndicate_rounding_dust_goes_to_largest_share() public {
        uint256 id = _syndicated();
        drawSigned(exporter, 60 * U + 1); // 1 base unit of dust
        assertEq(cc.drawnBy(id, finA) + cc.drawnBy(id, finB), 60 * U + 1);
        assertEq(cc.drawnBy(id, finA), 36 * U + 1, "dust to the 60% member");
    }

    // ------------------------------------------------------------ program limit after a credit note

    function test_program_release_uses_the_approved_face() public {
        bytes32 pid = keccak256("p3");
        uint256 bn = prog.nonces(buyer);
        uint256 fn = prog.nonces(finA);
        uint64 dl = deadline();
        bytes32 th = keccak256("t");
        bytes32 sh = keccak256(abi.encode(prog.CREATE_PROGRAM_TYPEHASH(), pid, buyer, finA, uint16(900), 500 * U, uint16(120), th, bn, fn, dl));
        bytes32 dg = prog.intentDigest(prog.CREATE_PROGRAM_TYPEHASH(), sh);
        prog.createProgram(BuyerProgram.ProgramTerms(pid, buyer, finA, 900, 500 * U, 120, th, bn, fn, dl), sign(buyer, dg), sign(finA, dg));
        uint256 id = acceptedObligation(exporter, FP_INV001, 50 * U, 60 days);
        uint256[] memory ids = new uint256[](1);
        ids[0] = id;
        uint256 n = prog.nonces(buyer);
        bytes32 ash = keccak256(abi.encode(prog.APPROVE_PAYABLES_TYPEHASH(), pid, keccak256(abi.encodePacked(ids)), buyer, n, dl));
        prog.approvePayables(pid, ids, n, dl, sign(buyer, prog.intentDigest(prog.APPROVE_PAYABLES_TYPEHASH(), ash)));
        assertEq(prog.getProgram(pid).used, 50 * U);
        _creditNote(id, 10 * U, exporter, buyer); // face now $40k
        payAs(buyer, id, 40 * U);
        assertEq(prog.getProgram(pid).used, 0, "releases the $50k that was approved, not the reduced face");
    }

    function _lbNotPayable() internal pure returns (bytes4) {
        return Lockbox.NotPayable.selector;
    }
}
