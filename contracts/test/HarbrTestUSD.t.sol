// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {HarbrTestUSD} from "../src/HarbrTestUSD.sol";
import {MockPQCKeyStatus} from "./utils/Mocks.sol";

contract HarbrTestUSDTest is Test {
    HarbrTestUSD t;
    address a = makeAddr("a");
    address b = makeAddr("b");

    function setUp() public {
        t = new HarbrTestUSD();
        // v5: transfer/approve read the key registry; a and b have no post-quantum key (the classical route is open)
        vm.etch(address(0x0a02), address(new MockPQCKeyStatus()).code);
    }

    function test_labelled_and_6_decimals() public view {
        assertEq(t.decimals(), 6);
        assertTrue(t.SIMULATED());
        assertEq(t.symbol(), "hUSD");
    }

    function test_only_minter_mints() public {
        t.mint(a, 100);
        assertEq(t.balanceOf(a), 100);
        assertEq(t.totalSupply(), 100);
        vm.prank(a);
        vm.expectRevert(HarbrTestUSD.NotMinter.selector);
        t.mint(a, 1);
    }

    function test_transfer_and_exact_allowance() public {
        t.mint(a, 100);
        vm.prank(a);
        t.approve(b, 60);
        vm.prank(b);
        t.transferFrom(a, b, 60);
        assertEq(t.allowance(a, b), 0);
        assertEq(t.balanceOf(b), 60);
        vm.prank(b);
        vm.expectRevert(HarbrTestUSD.InsufficientAllowance.selector);
        t.transferFrom(a, b, 1);
        vm.prank(a);
        vm.expectRevert(HarbrTestUSD.InsufficientBalance.selector);
        t.transfer(b, 41);
    }
}
