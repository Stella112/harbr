// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {HarbrTestBase} from "./utils/HarbrTestBase.sol";
import {PQAuth} from "../src/PQAuth.sol";
import {CollateralController} from "../src/CollateralController.sol";

/// @notice The worked example exactly (CLAUDE.md §3), at demo scale 1:1000: $100,000 → 100 units.
contract CollateralControllerTest is HarbrTestBase {
    uint256 id;

    function setUp() public override {
        super.setUp();
        id = financedObligation(); // 100 at 80% (financier A), A funded 80
    }

    function test_worked_example_exact() public {
        assertEq(cc.limitOf(exporter), 80 * U, "$100k x 80% = $80k");
        drawSigned(exporter, 30 * U);
        assertEq(cc.limitOf(exporter), 50 * U, "after $30k");
        expectNext(abi.encodeWithSelector(CollateralController.OverLimit.selector, 60 * U, 50 * U));
        drawSigned(exporter, 60 * U);
        drawSigned(exporter, 50 * U);
        assertEq(cc.limitOf(exporter), 0, "limit fully used");
        assertEq(usd.balanceOf(exporter), 80 * U);
        assertEq(cc.outstanding(exporter), 80 * U);
        assertEq(cc.drawnOf(id), 80 * U);
        assertEq(cc.liquidity(finA), 0);
        expectNext(abi.encodeWithSelector(CollateralController.OverLimit.selector, 1, 0));
        drawSigned(exporter, 1);
    }

    function test_draw_needs_exporter_signature() public {
        expectNext(abi.encodeWithSelector(PQAuth.BadSignature.selector));
        drawSigned(outsider, 10 * U);
    }

    function test_disputed_obligation_drops_out_of_limit() public {
        drawSigned(exporter, 30 * U);
        uint256 n = reg.nonces(buyer);
        uint64 dl = deadline();
        bytes32 sh = keccak256(abi.encode(reg.MARK_DISPUTED_TYPEHASH(), id, buyer, bytes32("r"), n, dl));
        reg.markDisputed(id, buyer, bytes32("r"), n, dl, sign(buyer, reg.intentDigest(reg.MARK_DISPUTED_TYPEHASH(), sh)));
        assertEq(cc.capOf(id), 0);
        assertEq(cc.limitOf(exporter), 0);
        expectNext(abi.encodeWithSelector(CollateralController.OverLimit.selector, 1 * U, 0));
        drawSigned(exporter, 1 * U);
    }

    function test_paid_obligation_drops_out_of_limit() public {
        drawSigned(exporter, 30 * U);
        payAs(buyer, id, 100 * U);
        assertEq(cc.capOf(id), 0);
        assertEq(cc.outstanding(exporter), 0);
        assertEq(cc.limitOf(exporter), 0);
    }

    function test_unfinanced_obligation_does_not_count() public {
        uint256 id2 = registerSigned(exporter, keccak256("fp INV-002"), 50 * U);
        confirmBoth(id2); // confirmed but no accepted offer → no advance rate → not eligible
        assertEq(cc.capOf(id2), 0);
        assertEq(cc.limitOf(exporter), 80 * U);
    }

    function test_insufficient_liquidity_reverts() public {
        vm.prank(finA);
        cc.withdraw(60 * U); // A keeps only 20 in the pool
        expectNext(abi.encodeWithSelector(CollateralController.InsufficientLiquidity.selector, finA, 30 * U, 20 * U));
        drawSigned(exporter, 30 * U);
    }

    function test_offer_maxAmount_caps_the_advance() public {
        uint256 id2 = registerSigned(exporter, keccak256("fp INV-003"), 100 * U);
        confirmBoth(id2);
        uint256 o = postOffer(id2, finB, 40 * U, 9000, 100, bytes32("sB")); // 90% but capped at 40
        acceptSigned(exporter, id2, o, finB, 40 * U, 9000, 100, bytes32("sB"));
        assertEq(cc.capOf(id2), 40 * U);
        assertEq(cc.limitOf(exporter), 120 * U);
    }

    function test_draw_spans_obligations_and_financiers() public {
        uint256 id2 = registerSigned(exporter, keccak256("fp INV-004"), 50 * U);
        confirmBoth(id2);
        uint256 o = postOffer(id2, finB, 40 * U, 8000, 100, bytes32("sB"));
        acceptSigned(exporter, id2, o, finB, 40 * U, 8000, 100, bytes32("sB"));
        fundAs(finB, 40 * U);
        drawSigned(exporter, 100 * U); // 80 from A (obligation 1) + 20 from B (obligation 2)
        assertEq(cc.drawnOf(id), 80 * U);
        assertEq(cc.drawnOf(id2), 20 * U);
        assertEq(cc.liquidity(finB), 20 * U);
        assertEq(cc.limitOf(exporter), 20 * U);
    }

    function test_only_lockbox_repays() public {
        vm.expectRevert(abi.encodeWithSelector(CollateralController.NotAuthorized.selector, address(this)));
        cc.repay(id, 1);
    }
}
