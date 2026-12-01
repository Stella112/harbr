// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {HarbrTestBase} from "./utils/HarbrTestBase.sol";
import {PQAuth} from "../src/PQAuth.sol";
import {OfferBook} from "../src/OfferBook.sol";
import {ObligationRegistry} from "../src/ObligationRegistry.sol";

contract OfferBookTest is HarbrTestBase {
    uint256 id;
    uint256 offerA;
    uint256 offerB;

    function setUp() public override {
        super.setUp();
        bindAll();
        id = register(100 * U);
        confirmBoth(id);
        offerA = postOffer(id, finA, 80 * U, 8000, 200, bytes32("saltA"));
        offerB = postOffer(id, finB, 75 * U, 7500, 150, bytes32("saltB"));
    }

    function test_offers_are_posted_sealed() public view {
        assertEq(ob.offersOf(id).length, 2);
        OfferBook.Offer memory a = ob.getOffer(offerA);
        assertEq(a.financier, finA);
        assertEq(a.termsHash, terms(id, finA, 80 * U, 8000, 200, bytes32("saltA")));
    }

    function test_only_exporter_accepts() public {
        expectNext(abi.encodeWithSelector(PQAuth.BadSignature.selector));
        acceptSigned(finA, id, offerA, finA, 80 * U, 8000, 200, bytes32("saltA"));
        expectNext(abi.encodeWithSelector(PQAuth.BadSignature.selector));
        acceptSigned(buyer, id, offerA, finA, 80 * U, 8000, 200, bytes32("saltA"));
        acceptSigned(exporter, id, offerA, finA, 80 * U, 8000, 200, bytes32("saltA"));
        OfferBook.Accepted memory acc = ob.accepted(id);
        assertEq(acc.financier, finA);
        assertEq(acc.rateBps, 8000);
        assertEq(uint8(reg.statusOf(id)), uint8(ObligationRegistry.Status.Financed));
    }

    function test_second_accept_reverts() public {
        acceptSigned(exporter, id, offerA, finA, 80 * U, 8000, 200, bytes32("saltA"));
        expectNext(abi.encodeWithSelector(OfferBook.AlreadyAccepted.selector, id));
        acceptSigned(exporter, id, offerB, finB, 75 * U, 7500, 150, bytes32("saltB"));
    }

    function test_changed_terms_revert_TermsMismatch() public {
        // exporter tries to accept A at a better rate than A offered
        expectNext(abi.encodeWithSelector(OfferBook.TermsMismatch.selector));
        acceptSigned(exporter, id, offerA, finA, 80 * U, 9000, 200, bytes32("saltA"));
        expectNext(abi.encodeWithSelector(OfferBook.TermsMismatch.selector));
        acceptSigned(exporter, id, offerA, finA, 80 * U, 8000, 100, bytes32("saltA"));
        expectNext(abi.encodeWithSelector(OfferBook.TermsMismatch.selector));
        acceptSigned(exporter, id, offerA, finA, 80 * U, 8000, 200, bytes32("wrong salt"));
    }

    function test_offer_on_unconfirmed_obligation_reverts() public {
        uint256 id2 = registerSigned(exporter, keccak256("fp INV-002"), 10 * U);
        expectNext(abi.encodeWithSelector(OfferBook.NotOfferable.selector, id2, ObligationRegistry.Status.Draft));
        postOffer(id2, finA, 8 * U, 8000, 200, bytes32("s"));
    }

    function test_post_needs_financier_signature() public {
        bytes32 th = terms(id, finB, 1, 8000, 0, bytes32("x"));
        uint256 n = ob.nonces(finB);
        uint64 dl = deadline();
        bytes32 sh = keccak256(abi.encode(ob.POST_OFFER_TYPEHASH(), id, bytes32("sealed"), th, finB, n, dl));
        bytes memory forged = sign(finA, ob.intentDigest(ob.POST_OFFER_TYPEHASH(), sh));
        vm.expectRevert(PQAuth.BadSignature.selector);
        ob.postOffer(id, bytes32("sealed"), th, finB, n, dl, forged);
    }

    function test_offer_id_must_belong_to_obligation() public {
        expectNext(abi.encodeWithSelector(OfferBook.UnknownOffer.selector, 99));
        acceptSigned(exporter, id, 99, finA, 80 * U, 8000, 200, bytes32("saltA"));
    }
}
