// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {HarbrTestBase} from "./utils/HarbrTestBase.sol";
import {Lockbox} from "../src/Lockbox.sol";
import {ObligationRegistry} from "../src/ObligationRegistry.sol";

contract LockboxTest is HarbrTestBase {
    uint256 id;

    function setUp() public override {
        super.setUp();
        id = financedObligation(); // 80% rate, 2% fee (200 bps)
        drawSigned(exporter, 80 * U);
    }

    function test_waterfall_financier_first_then_exporter() public {
        uint256 expBefore = usd.balanceOf(exporter); // 80 drawn
        assertEq(lb.financierDue(id), 81_600 * 1e6, "$80,000 + 2% fee = $81,600");
        payAs(buyer, id, 100 * U);
        assertEq(usd.balanceOf(finA), 81_600 * 1e6, "financier repaid principal + fee");
        assertEq(usd.balanceOf(exporter) - expBefore, 18_400 * 1e6, "exporter gets the rest");
        assertEq(uint8(reg.statusOf(id)), uint8(ObligationRegistry.Status.Paid));
        assertEq(cc.outstanding(exporter), 0);
        assertEq(cc.drawnOf(id), 0);
        assertEq(usd.balanceOf(address(lb)), 0, "lockbox never holds funds");
    }

    function test_partial_payment_pays_financier_first() public {
        uint256 expBefore = usd.balanceOf(exporter);
        payAs(buyer, id, 50 * U);
        assertEq(usd.balanceOf(finA), 50 * U, "all of a partial payment goes to the financier");
        assertEq(usd.balanceOf(exporter), expBefore);
        assertEq(uint8(reg.statusOf(id)), uint8(ObligationRegistry.Status.Financed));
        payAs(buyer, id, 40 * U); // financier owed 31.6 more → 31.6 to A, 8.4 to exporter
        assertEq(usd.balanceOf(finA), 81_600 * 1e6);
        assertEq(usd.balanceOf(exporter) - expBefore, 8_400 * 1e6);
        payAs(buyer, id, 10 * U);
        assertEq(usd.balanceOf(exporter) - expBefore, 18_400 * 1e6);
        assertEq(uint8(reg.statusOf(id)), uint8(ObligationRegistry.Status.Paid));
    }

    function test_paid_set_once() public {
        payAs(buyer, id, 100 * U);
        expectNext(abi.encodeWithSelector(Lockbox.NotFinanced.selector, id, ObligationRegistry.Status.Paid));
        payAs(buyer, id, 1);
    }

    function test_overpayment_reverts() public {
        payAs(buyer, id, 60 * U);
        usd.mint(buyer, 41 * U);
        vm.startPrank(buyer);
        usd.approve(address(lb), 41 * U);
        vm.expectRevert(abi.encodeWithSelector(Lockbox.Overpayment.selector, 41 * U, 40 * U));
        lb.pay(id, 41 * U);
        vm.stopPrank();
    }

    function test_payment_on_disputed_obligation_reverts() public {
        uint256 n = reg.nonces(exporter);
        uint64 dl = deadline();
        bytes32 sh = keccak256(abi.encode(reg.MARK_DISPUTED_TYPEHASH(), id, exporter, bytes32("r"), n, dl));
        reg.markDisputed(id, exporter, bytes32("r"), n, dl, sign(exporter, reg.intentDigest(reg.MARK_DISPUTED_TYPEHASH(), sh)));
        usd.mint(buyer, 1 * U);
        vm.startPrank(buyer);
        usd.approve(address(lb), 1 * U);
        vm.expectRevert(abi.encodeWithSelector(Lockbox.NotFinanced.selector, id, ObligationRegistry.Status.Disputed));
        lb.pay(id, 1 * U);
        vm.stopPrank();
    }

    function test_no_draw_means_exporter_gets_everything() public {
        // fresh obligation with an accepted offer but nothing drawn
        uint256 id2 = registerSigned(exporter, keccak256("fp INV-005"), 10 * U);
        confirmBoth(id2);
        uint256 o = postOffer(id2, finB, 8 * U, 8000, 200, bytes32("s"));
        acceptSigned(exporter, id2, o, finB, 8 * U, 8000, 200, bytes32("s"));
        uint256 before = usd.balanceOf(exporter);
        payAs(buyer, id2, 10 * U);
        assertEq(usd.balanceOf(exporter) - before, 10 * U);
        assertEq(usd.balanceOf(finB), 0);
    }
}
