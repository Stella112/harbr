// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {HarbrTestBase} from "./utils/HarbrTestBase.sol";
import {PQAuth} from "../src/PQAuth.sol";
import {PQLock} from "../src/lib/PQLock.sol";
import {HarbrPoolVault} from "../src/HarbrPoolVault.sol";

/// @notice v5 (Q-Day drill W1, docs/QDAY_DRILL.md): token moves are authorised by ML-DSA-87, and a stolen classical
///         key cannot move a keyed account's hUSD or pool shares, even inside the holder's own EVM window.
contract V5PQTokenMovesTest is HarbrTestBase {
    address internal plain = makeAddr("plain-eoa-without-pq-key"); // no key in the registry mock
    address internal thief = makeAddr("q-day-attacker");

    // ------------------------------------------------------------ receiveWithPQAuth binding

    function test_v5_fund_pay_deposit_via_pq_routes() public {
        uint256 id = financedObligation(); // fundAs → cc.fundPQ
        assertEq(cc.liquidity(finA), 80 * U);
        drawSigned(exporter, 80 * U);
        uint256 finBefore = usd.balanceOf(finA);
        uint256 expBefore = usd.balanceOf(exporter);
        payAs(buyer, id, 100 * U); // lb.payPQ
        assertEq(usd.balanceOf(finA) - finBefore, 81_600e6, "financier first: $80,000 + 2% fee");
        assertEq(usd.balanceOf(exporter) - expBefore, 18_400e6, "exporter gets the rest");
        assertEq(usd.balanceOf(address(lb)), 0, "nothing stays in the Lockbox");
        depositAs(finB, 50 * U); // pool.depositPQ
        assertEq(pool.balanceOf(finB), 50 * U * 1e0, "1:1 shares on an empty pool");
    }

    function test_v5_signature_is_for_one_receiver_only() public {
        uint256 id = financedObligation();
        usd.mint(finA, 10 * U);
        // finA signs a fund pull for the controller; someone replays it at the Lockbox
        (uint256 n, uint64 dl, bytes memory s) = receiveSig(finA, address(cc), 10 * U, cc.FUND_PURPOSE());
        vm.expectRevert(PQAuth.BadSignature.selector);
        lb.payPQ(id, finA, 10 * U, n, dl, s);
    }

    function test_v5_signature_is_for_one_purpose_only() public {
        uint256 id = financedObligation();
        usd.mint(buyer, 1 * U);
        // signed to pay obligation `id`; used to pay a different obligation
        (uint256 n, uint64 dl, bytes memory s) = receiveSig(buyer, address(lb), 1 * U, lb.payPurpose(id));
        vm.expectRevert(PQAuth.BadSignature.selector);
        lb.payPQ(id + 1, buyer, 1 * U, n, dl, s);
    }

    function test_v5_wrong_signer_reused_nonce_and_expiry() public {
        usd.mint(finA, 20 * U);
        uint256 n = usd.nonces(finA);
        uint64 dl = deadline();
        bytes32 purpose = cc.FUND_PURPOSE();
        bytes32 sh = keccak256(abi.encode(usd.RECEIVE_TYPEHASH(), finA, address(cc), 10 * U, purpose, n, dl));
        bytes32 digest = usd.intentDigest(usd.RECEIVE_TYPEHASH(), sh);
        bytes memory forged = sign(thief, digest); // the thief signs with its own ML-DSA key for finA's tokens
        bytes memory s = sign(finA, digest);
        vm.expectRevert(PQAuth.BadSignature.selector);
        cc.fundPQ(finA, 10 * U, n, dl, forged);
        // valid once, then the nonce is spent
        cc.fundPQ(finA, 10 * U, n, dl, s);
        vm.expectRevert(abi.encodeWithSelector(PQAuth.WrongNonce.selector, finA, n + 1, n));
        cc.fundPQ(finA, 10 * U, n, dl, s);
        // expired
        (uint256 n2, uint64 dl2, bytes memory s2) = receiveSig(finA, address(cc), 10 * U, purpose);
        vm.warp(dl2 + 1);
        vm.expectRevert(abi.encodeWithSelector(PQAuth.Expired.selector, dl2));
        cc.fundPQ(finA, 10 * U, n2, dl2, s2);
    }

    function test_v5_transferPQ_anyone_delivers_tampering_fails() public {
        usd.mint(finA, 5 * U);
        uint256 n = usd.nonces(finA);
        uint64 dl = deadline();
        bytes memory s = sign(finA, usd.intentDigest(usd.TRANSFER_TYPEHASH(), keccak256(abi.encode(usd.TRANSFER_TYPEHASH(), finA, finB, 2 * U, n, dl))));
        vm.expectRevert(PQAuth.BadSignature.selector);
        usd.transferPQ(finA, thief, 2 * U, n, dl, s); // recipient changed
        vm.prank(outsider);
        usd.transferPQ(finA, finB, 2 * U, n, dl, s);
        assertEq(usd.balanceOf(finB), 2 * U);
        assertEq(usd.balanceOf(finA), 3 * U);
    }

    function test_v5_redeemPQ_pays_the_owner_only() public {
        depositAs(finA, 10 * U);
        uint256 shares = pool.balanceOf(finA);
        uint256 before = usd.balanceOf(finA);
        assertEq(redeemAs(finA, shares), 10 * U);
        assertEq(usd.balanceOf(finA) - before, 10 * U);
        assertEq(pool.balanceOf(finA), 0);
    }

    // ------------------------------------------------------------ Q-Day lock

    /// The attacker holds finA's classical key, so it can send transactions AS finA (vm.prank) inside an open window.
    function test_v5_qday_stolen_classical_key_moves_nothing() public {
        usd.mint(finA, 5 * U);
        depositAs(finA, 5 * U); // mints its own 5
        uint256 shares = pool.balanceOf(finA);
        vm.startPrank(finA);
        vm.expectRevert(abi.encodeWithSelector(PQLock.UsePQRoute.selector, finA));
        usd.transfer(thief, 10 * U);
        vm.expectRevert(abi.encodeWithSelector(PQLock.UsePQRoute.selector, finA));
        usd.approve(thief, type(uint256).max);
        vm.expectRevert(abi.encodeWithSelector(PQLock.UsePQRoute.selector, finA));
        pool.transfer(thief, shares);
        vm.expectRevert(abi.encodeWithSelector(PQLock.UsePQRoute.selector, finA));
        pool.approve(thief, shares);
        vm.expectRevert(abi.encodeWithSelector(PQLock.UsePQRoute.selector, finA));
        pool.redeem(shares, thief, finA);
        vm.expectRevert(abi.encodeWithSelector(PQLock.UsePQRoute.selector, finA));
        pool.withdraw(1 * U, thief, finA);
        vm.stopPrank();
        assertEq(usd.balanceOf(finA), 5 * U, "hUSD untouched");
        assertEq(pool.balanceOf(finA), shares, "shares untouched");
        assertEq(usd.balanceOf(thief), 0);
    }

    function test_v5_accounts_without_a_pq_key_and_contracts_keep_the_classical_route() public {
        usd.mint(plain, 3 * U);
        vm.prank(plain);
        usd.transfer(finB, 1 * U);
        vm.prank(plain);
        usd.approve(address(lb), 1 * U);
        assertEq(usd.allowance(plain, address(lb)), 1 * U);
        // contracts move tokens classically: the waterfall pays out from the Lockbox in test_v5_fund_pay_deposit_via_pq_routes
    }

    function test_v5_lock_fails_closed_when_the_key_registry_is_unavailable() public {
        usd.mint(plain, 1 * U);
        vm.etch(PQC_KEY_STATUS, hex""); // registry inactive: empty data with success
        vm.prank(plain);
        vm.expectRevert(abi.encodeWithSelector(PQLock.UsePQRoute.selector, plain));
        usd.transfer(finB, 1 * U);
    }
}
