// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {HarbrTestBase} from "./utils/HarbrTestBase.sol";
import {PQAuth} from "../src/PQAuth.sol";
import {ObligationRegistry} from "../src/ObligationRegistry.sol";
import {CollateralController} from "../src/CollateralController.sol";

/// @notice The demo scenarios (CLAUDE.md §3) in order, end to end, with the worked-example numbers at demo
///         exact amounts in labelled HarbrTestUSD (1 hUSD = $1). Scenario 2 (financier opens docs client-side, outsider fails) is
///         off-chain: covered by packages/seal tests and the live vault smoke test (BUILD_LOG, P1).
contract ScenariosTest is HarbrTestBase {
    function test_demo_scenarios_1_to_8() public {
        bindAll();

        // 1. Exporter registers the $100k cocoa invoice (sealed docs' id as docHash); buyer and carrier confirm.
        uint256 id = register(100 * U);
        confirmBuyerSigned(id, buyer);
        confirmShipmentSigned(id, carrier);
        assertEq(uint8(reg.statusOf(id)), uint8(ObligationRegistry.Status.Confirmed), "1: Confirmed");

        // 3. Financier B registers the same invoice under a new id → duplicate fingerprint.
        expectNext(abi.encodeWithSelector(ObligationRegistry.DuplicateFingerprint.selector, FP_INV001, id));
        registerSignedAs(finB, finB, FP_INV001, 100 * U);

        // 4. Sealed offers from A (80%, 2%) and B (75%, 1.5%); exporter accepts A → terms hash on chain.
        uint256 offerA = postOffer(id, finA, 80 * U, 8000, 200, bytes32("saltA"));
        postOffer(id, finB, 75 * U, 7500, 150, bytes32("saltB"));
        acceptSigned(exporter, id, offerA, finA, 80 * U, 8000, 200, bytes32("saltA"));
        assertEq(ob.accepted(id).termsHash, terms(id, finA, 80 * U, 8000, 200, bytes32("saltA")), "4: terms hash");
        assertEq(uint8(reg.statusOf(id)), uint8(ObligationRegistry.Status.Financed));
        fundAs(finA, 80 * U);

        // 5. Draw $30k ok; $60k reverts over limit.
        drawSigned(exporter, 30 * U);
        expectNext(abi.encodeWithSelector(CollateralController.OverLimit.selector, 60 * U, 50 * U));
        drawSigned(exporter, 60 * U);

        // 6. Draw $50k succeeds; limit fully used.
        drawSigned(exporter, 50 * U);
        assertEq(cc.limitOf(exporter), 0, "6: limit used");

        // 7. Forged buyer confirmation → bad signature (new invoice; exporter signs as if it were the buyer).
        uint256 id2 = registerSigned(exporter, keccak256("fp INV-009"), 10 * U);
        expectNext(abi.encodeWithSelector(PQAuth.BadSignature.selector));
        confirmBuyerSigned(id2, exporter);

        // 8. Buyer pays $100k into the lockbox: financier repaid first ($80,000 + 2% = $81,600), exporter gets $18,400, Paid.
        uint256 expBefore = usd.balanceOf(exporter);
        payAs(buyer, id, 100 * U);
        assertEq(usd.balanceOf(finA), 81_600 * 1e6, "8: financier first");
        assertEq(usd.balanceOf(exporter) - expBefore, 18_400 * 1e6, "8: exporter rest");
        assertEq(uint8(reg.statusOf(id)), uint8(ObligationRegistry.Status.Paid), "8: Paid");
    }
}
