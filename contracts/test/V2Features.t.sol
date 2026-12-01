// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {HarbrTestBase} from "./utils/HarbrTestBase.sol";
import {PQAuth} from "../src/PQAuth.sol";
import {KeyBinding} from "../src/KeyBinding.sol";
import {ObligationRegistry} from "../src/ObligationRegistry.sol";
import {CollateralController} from "../src/CollateralController.sol";
import {CreditHistory} from "../src/CreditHistory.sol";
import {BuyerProgram} from "../src/BuyerProgram.sol";
import {DisclosureLog} from "../src/DisclosureLog.sol";
import {HarbrPoolVault} from "../src/HarbrPoolVault.sol";
import {PoolCommittee} from "../src/PoolCommittee.sol";

/// @notice One test per invariant from change orders 8.2 and 9.1–9.4 (CLAUDE.md §8, §9).
contract V2FeaturesTest is HarbrTestBase {
    bytes32 constant PID = keccak256("program 1");

    function setUp() public override {
        super.setUp();
        bindAll();
    }

    // ================================================================ 9.1 milestones in the controller

    function test_9_1_limit_changes_at_each_milestone() public {
        uint256 id = register(100 * U);
        assertEq(cc.limitOf(exporter), 0, "Draft: nothing");
        shipOnly(id);
        uint256 o = postOffer(id, finA, 80 * U, 8000, 200, bytes32("s"));
        acceptSigned(exporter, id, o, finA, 80 * U, 8000, 200, bytes32("s"));
        assertEq(cc.milestoneRateOf(id), 6000);
        assertEq(cc.limitOf(exporter), 60 * U, "Shipped 60%");
        confirmBuyerSigned(id, buyer);
        assertEq(cc.milestoneRateOf(id), 8000);
        assertEq(cc.limitOf(exporter), 80 * U, "Accepted 80%");
    }

    function test_9_1_offer_rate_below_milestone_caps_the_limit() public {
        uint256 id = acceptedObligation(exporter, FP_INV001, 100 * U, 90 days);
        uint256 o = postOffer(id, finB, 100 * U, 7000, 100, bytes32("s"));
        acceptSigned(exporter, id, o, finB, 100 * U, 7000, 100, bytes32("s"));
        assertEq(cc.limitOf(exporter), 70 * U, "min(80% milestone, 70% offer)");
    }

    function test_9_1_shipped_offer_above_milestone_is_capped_at_60() public {
        uint256 id = register(100 * U);
        shipOnly(id);
        uint256 o = postOffer(id, finB, 100 * U, 9000, 100, bytes32("s"));
        acceptSigned(exporter, id, o, finB, 100 * U, 9000, 100, bytes32("s"));
        assertEq(cc.limitOf(exporter), 60 * U);
    }

    function test_9_1_overdue_and_disputed_drop_out() public {
        uint256 id = acceptedObligation(exporter, FP_INV001, 100 * U, 90 days);
        uint256 o = postOffer(id, finA, 80 * U, 8000, 200, bytes32("s"));
        acceptSigned(exporter, id, o, finA, 80 * U, 8000, 200, bytes32("s"));
        fundAs(finA, 80 * U);
        drawSigned(exporter, 10 * U);
        vm.warp(reg.getObligation(id).dueDate + GRACE + 1);
        reg.markOverdue(id);
        assertEq(cc.capOf(id), 0);
        assertEq(cc.limitOf(exporter), 0);
    }

    // ================================================================ 9.2 credit history

    function _paidAt(address exp, bytes32 fp, uint64 afterDue) internal returns (uint256 id, uint64 due) {
        id = acceptedObligation(exp, fp, 1 * U, 30 days);
        due = reg.getObligation(id).dueDate;
        vm.warp(due + afterDue);
        payAs(buyer, id, 1 * U);
    }

    function test_9_2_on_time_vs_late_at_the_grace_boundary() public {
        _paidAt(exporter, keccak256("g1"), GRACE); // exactly dueDate + GRACE: on time
        CreditHistory.Record memory r = ch.getRecord(exporter);
        assertEq(r.paidOnTime, 1);
        assertEq(r.paidLate, 0);
        _paidAt(exporter, keccak256("g2"), GRACE + 1); // one second later: late
        r = ch.getRecord(exporter);
        assertEq(r.paidOnTime, 1);
        assertEq(r.paidLate, 1);
        assertEq(r.totalDaysLate, 4, "3 days + 1 s rounds up to 4 days");
    }

    function test_9_2_days_late_counting() public {
        _paidAt(exporter, keccak256("l1"), 10 days);
        _paidAt(exporter, keccak256("l2"), 5 days + 1 hours);
        CreditHistory.Record memory r = ch.getRecord(exporter);
        assertEq(r.paidLate, 2);
        assertEq(r.totalDaysLate, 10 + 6);
        assertEq(r.volumePaid, 2 * 100_000, "cents");
        assertEq(ch.getRecord(buyer).paidLate, 2, "buyer's record too");
    }

    function test_9_2_tier_changes_exactly_at_third_on_time_payment() public {
        paidHistoryObligation(exporter, keccak256("t1"));
        paidHistoryObligation(exporter, keccak256("t2"));
        assertEq(ch.tier(exporter), 0);
        assertEq(ch.boostedRate(exporter, 8000), 8000);
        paidHistoryObligation(exporter, keccak256("t3"));
        assertEq(ch.tier(exporter), 1);
        assertEq(ch.boostedRate(exporter, 8000), 8500);
    }

    function test_9_2_default_drops_to_tier_0() public {
        paidHistoryObligation(exporter, keccak256("t1"));
        paidHistoryObligation(exporter, keccak256("t2"));
        paidHistoryObligation(exporter, keccak256("t3"));
        assertEq(ch.tier(exporter), 1);
        uint256 id = acceptedObligation(exporter, keccak256("bad"), 1 * U, 30 days);
        uint64 due = reg.getObligation(id).dueDate;
        vm.warp(due + GRACE + 1);
        reg.markOverdue(id);
        vm.warp(due + GRACE + DEFAULT_AFTER + 1);
        reg.markDefault(id);
        assertEq(ch.tier(exporter), 0);
    }

    function test_9_2_bonus_never_exceeds_cap() public {
        paidHistoryObligation(exporter, keccak256("t1"));
        paidHistoryObligation(exporter, keccak256("t2"));
        paidHistoryObligation(exporter, keccak256("t3"));
        assertEq(ch.boostedRate(exporter, 8000), 8500);
        assertEq(ch.boostedRate(exporter, 8300), 8500, "+500 would be 8800: capped");
        assertEq(ch.boostedRate(exporter, 9000), 9000, "never raises above a base already over the cap, never lowers it");
        // and in the controller: a 95% offer still gives 85%
        uint256 id = acceptedObligation(exporter, FP_INV001, 100 * U, 90 days);
        uint256 o = postOffer(id, finB, 100 * U, 9500, 100, bytes32("s"));
        acceptSigned(exporter, id, o, finB, 100 * U, 9500, 100, bytes32("s"));
        assertEq(cc.limitOf(exporter), 85 * U);
    }

    function test_9_2_only_authorised_contracts_write() public {
        vm.startPrank(outsider);
        vm.expectRevert(abi.encodeWithSelector(CreditHistory.NotAuthorized.selector, outsider));
        ch.recordPayment(exporter, 1, 0, 1);
        vm.expectRevert(abi.encodeWithSelector(CreditHistory.NotAuthorized.selector, outsider));
        ch.recordDispute(exporter, 1);
        vm.expectRevert(abi.encodeWithSelector(CreditHistory.NotAuthorized.selector, outsider));
        ch.recordDefault(exporter, 1);
        vm.stopPrank();
        vm.expectRevert(CreditHistory.AlreadyWired.selector);
        ch.wire(address(1), address(2));
    }

    function test_9_2_share_history_needs_exporter_signature_and_logs_consent() public {
        bytes32 pack = keccak256("sealed history pack id");
        uint256 n = ch.nonces(exporter);
        uint64 dl = deadline();
        bytes32 sh = keccak256(abi.encode(ch.SHARE_HISTORY_TYPEHASH(), exporter, finB, pack, n, dl));
        bytes32 dg = ch.intentDigest(ch.SHARE_HISTORY_TYPEHASH(), sh);
        bytes memory bad = sign(finB, dg);
        bytes memory good = sign(exporter, dg);
        vm.expectRevert(PQAuth.BadSignature.selector);
        ch.shareHistory(exporter, finB, pack, n, dl, bad);
        vm.expectEmit(true, true, false, true, address(ch));
        emit CreditHistory.HistoryShared(exporter, finB, pack);
        ch.shareHistory(exporter, finB, pack, n, dl, good);
    }

    // ================================================================ 9.3 buyer program

    function _create(address b, address fin, address buyerSigner, address finSigner, uint256 limit) internal {
        uint256 bn = prog.nonces(b);
        uint256 fn = prog.nonces(ob.signerFor(fin));
        uint64 dl = deadline();
        bytes32 th = keccak256("sealed terms");
        BuyerProgram.ProgramTerms memory t = BuyerProgram.ProgramTerms(PID, b, fin, 900, limit, 120, th, bn, fn, dl);
        bytes32 sh = keccak256(abi.encode(prog.CREATE_PROGRAM_TYPEHASH(), PID, b, fin, uint16(900), limit, uint16(120), th, bn, fn, dl));
        bytes32 dg = prog.intentDigest(prog.CREATE_PROGRAM_TYPEHASH(), sh);
        bytes memory bs = sign(buyerSigner, dg);
        bytes memory fs = sign(finSigner, dg);
        _arm();
        prog.createProgram(t, bs, fs);
    }

    function _approve(uint256[] memory ids, address signer) internal {
        uint256 n = prog.nonces(buyer);
        uint64 dl = deadline();
        bytes32 sh = keccak256(abi.encode(prog.APPROVE_PAYABLES_TYPEHASH(), PID, keccak256(abi.encodePacked(ids)), buyer, n, dl));
        bytes memory s = sign(signer, prog.intentDigest(prog.APPROVE_PAYABLES_TYPEHASH(), sh));
        _arm();
        prog.approvePayables(PID, ids, n, dl, s);
    }

    function _one(uint256 id) internal pure returns (uint256[] memory a) {
        a = new uint256[](1);
        a[0] = id;
    }

    function _early(uint256 id, address supplier, address signer) internal {
        uint256 n = prog.nonces(supplier);
        uint64 dl = deadline();
        bytes32 sh = keccak256(abi.encode(prog.EARLY_PAYMENT_TYPEHASH(), id, prog.programOf(id), supplier, n, dl));
        bytes memory s = sign(signer, prog.intentDigest(prog.EARLY_PAYMENT_TYPEHASH(), sh));
        _arm();
        prog.requestEarlyPayment(id, n, dl, s);
    }

    function test_9_3_program_needs_both_signatures() public {
        expectNext(abi.encodeWithSelector(PQAuth.BadSignature.selector));
        _create(buyer, finA, buyer, finB, 500 * U); // wrong financier signature
        expectNext(abi.encodeWithSelector(PQAuth.BadSignature.selector));
        _create(buyer, finA, outsider, finA, 500 * U); // wrong buyer signature
        _create(buyer, finA, buyer, finA, 500 * U);
        assertEq(prog.getProgram(PID).buyer, buyer);
    }

    function test_9_3_approval_rejections() public {
        _create(buyer, finA, buyer, finA, 500 * U);
        // another buyer's invoice: register with a different buyer (supplierB as buyer)
        uint256 n = reg.nonces(exporter);
        uint64 dl = deadline();
        uint64 due = uint64(block.timestamp + 30 days);
        bytes32 fp = keccak256("other buyer");
        bytes32 sh = keccak256(abi.encode(reg.REGISTER_TYPEHASH(), fp, exporter, supplierB, carrier, 10 * U, due, DOC, n, dl));
        uint256 other = reg.registerObligation(fp, exporter, supplierB, carrier, 10 * U, due, DOC, n, dl, sign(exporter, reg.intentDigest(reg.REGISTER_TYPEHASH(), sh)));
        expectNext(abi.encodeWithSelector(BuyerProgram.WrongBuyer.selector, other, supplierB));
        _approve(_one(other), buyer);

        uint256 shippedOnly = registerSigned(exporter, keccak256("shipped only"), 10 * U);
        shipOnly(shippedOnly);
        expectNext(abi.encodeWithSelector(BuyerProgram.NotEligible.selector, shippedOnly, ObligationRegistry.Status.Shipped));
        _approve(_one(shippedOnly), buyer);

        uint256 disputed = acceptedObligation(exporter, keccak256("disputed"), 10 * U, 30 days);
        {
            uint256 dn = reg.nonces(buyer);
            bytes32 dsh = keccak256(abi.encode(reg.MARK_DISPUTED_TYPEHASH(), disputed, buyer, bytes32("r"), dn, dl));
            reg.markDisputed(disputed, buyer, bytes32("r"), dn, dl, sign(buyer, reg.intentDigest(reg.MARK_DISPUTED_TYPEHASH(), dsh)));
        }
        expectNext(abi.encodeWithSelector(BuyerProgram.NotEligible.selector, disputed, ObligationRegistry.Status.Disputed));
        _approve(_one(disputed), buyer);

        uint256 tooLong = acceptedObligation(exporter, keccak256("too long"), 10 * U, 121 days);
        expectNext(abi.encodeWithSelector(BuyerProgram.OverTenor.selector, tooLong, 121, 120));
        _approve(_one(tooLong), buyer);

        uint256 ok = acceptedObligation(exporter, keccak256("ok"), 10 * U, 30 days);
        expectNext(abi.encodeWithSelector(PQAuth.BadSignature.selector));
        _approve(_one(ok), exporter); // only the buyer approves
    }

    function test_9_3_program_limit_holds_across_batches() public {
        _create(buyer, finA, buyer, finA, 100 * U);
        uint256 a = acceptedObligation(exporter, keccak256("a"), 60 * U, 30 days);
        uint256 b = acceptedObligation(supplierB, keccak256("b"), 30 * U, 30 days);
        uint256 c = acceptedObligation(exporter, keccak256("c"), 20 * U, 30 days);
        uint256[] memory first = new uint256[](2);
        (first[0], first[1]) = (a, b);
        _approve(first, buyer);
        assertEq(prog.getProgram(PID).used, 90 * U);
        expectNext(abi.encodeWithSelector(BuyerProgram.ProgramLimit.selector, 110 * U, 100 * U));
        _approve(_one(c), buyer);
        expectNext(abi.encodeWithSelector(BuyerProgram.AlreadyApproved.selector, a, PID));
        _approve(_one(a), buyer);
    }

    function test_9_3_discount_exact_to_the_cent_30_60_90_days() public view {
        assertEq(prog.discountFor(50 * U, 900, 30), 369_860_000, "$369.86");
        assertEq(prog.discountFor(50 * U, 900, 60), 739_720_000, "$739.72");
        assertEq(prog.discountFor(50 * U, 900, 90), 1_109_580_000, "$1,109.58");
        // standalone 18% offer for comparison (UI): $1,479.45
        assertEq(prog.discountFor(50 * U, 1800, 60), 1_479_450_000);
    }

    function test_9_3_no_double_early_payment_and_only_named_supplier() public {
        _create(buyer, finA, buyer, finA, 500 * U);
        fundProgramAs(finA, 100 * U);
        uint256 id = acceptedObligation(exporter, keccak256("e"), 50 * U, 60 days + 1 hours);
        _approve(_one(id), buyer);
        expectNext(abi.encodeWithSelector(PQAuth.BadSignature.selector));
        _early(id, exporter, supplierB); // someone else signs for the supplier
        _early(id, exporter, exporter);
        assertEq(uint8(reg.statusOf(id)), uint8(ObligationRegistry.Status.Financed));
        expectNext(abi.encodeWithSelector(BuyerProgram.AlreadyEarlyPaid.selector, id));
        _early(id, exporter, exporter);
        // a program-financed obligation is not collateral in the controller
        assertEq(cc.capOf(id), 0);
    }

    function test_9_3_unapproved_cannot_take_early_payment() public {
        uint256 id = acceptedObligation(exporter, keccak256("na"), 50 * U, 60 days);
        expectNext(abi.encodeWithSelector(BuyerProgram.NotApproved.selector, id));
        _early(id, exporter, exporter);
    }

    function test_9_3_program_through_the_pool() public {
        depositAs(finA, 100 * U);
        _create(buyer, address(pool), buyer, finA, 500 * U); // pool manager (finA) signs for the pool
        uint256 id = acceptedObligation(exporter, keccak256("p"), 50 * U, 60 days + 1 hours);
        _approve(_one(id), buyer);
        uint256 before = usd.balanceOf(exporter);
        _early(id, exporter, exporter);
        assertEq(usd.balanceOf(exporter) - before, 49_260_280_000);
        assertEq(pool.lent(), 49_260_280_000);
        payAs(buyer, id, 50 * U);
        assertEq(pool.lent(), 0);
        assertEq(pool.totalAssets(), 100 * U + 739_720_000, "discount earned by the pool");
        assertEq(prog.getProgram(PID).used, 0, "limit released at settlement");
    }

    // ================================================================ 9.4 pool

    function _setRisk(HarbrPoolVault.Limits memory l, address[] memory buyers, bool[] memory allowed, address a, address b, address signerA, address signerB)
        internal
    {
        uint64 dl = deadline();
        bytes32 sh = keccak256(
            abi.encode(committee.SET_RISK_TYPEHASH(), l.maxPerExporter, l.maxPerBuyer, l.maxSingle, keccak256(abi.encode(buyers, allowed)), committee.riskNonce(), dl)
        );
        bytes32 dg = committee.intentDigest(committee.SET_RISK_TYPEHASH(), sh);
        bytes memory sa = sign(signerA, dg);
        bytes memory sb = sign(signerB, dg);
        _arm();
        committee.setRisk(l, buyers, allowed, a, b, dl, sa, sb);
    }

    function _poolFinanced(bytes32 fp, address exp, uint256 amount, uint16 rate) internal returns (uint256 id) {
        id = acceptedObligation(exp, fp, amount, 90 days);
        uint256 o = postOffer(id, address(pool), amount, rate, 200, fp);
        acceptSigned(exp, id, o, address(pool), amount, rate, 200, fp);
    }

    function test_9_4_only_committee_changes_limits_with_two_distinct_signatures() public {
        HarbrPoolVault.Limits memory l = HarbrPoolVault.Limits(1, 2, 3);
        address[] memory none = new address[](0);
        bool[] memory noneB = new bool[](0);
        expectNext(abi.encodeWithSelector(PoolCommittee.SameSigner.selector));
        _setRisk(l, none, noneB, auditor, auditor, auditor, auditor);
        expectNext(abi.encodeWithSelector(PoolCommittee.NotCommittee.selector, outsider));
        _setRisk(l, none, noneB, auditor, outsider, auditor, outsider);
        expectNext(abi.encodeWithSelector(PQAuth.BadSignature.selector));
        _setRisk(l, none, noneB, auditor, finB, auditor, finA); // finB named but finA signed
        _setRisk(l, none, noneB, auditor, finB, auditor, finB);
        (uint256 e, uint256 b, uint256 s) = pool.limits();
        assertEq(e + b + s, 6);
        assertEq(committee.riskNonce(), 1);
    }

    function test_9_4_exposure_limit_per_exporter() public {
        depositAs(finA, 300 * U);
        _poolFinanced(keccak256("x1"), exporter, 100 * U, 8000); // 80 exposure
        drawSigned(exporter, 80 * U);
        _poolFinanced(keccak256("x2"), exporter, 100 * U, 8000);
        expectNext(abi.encodeWithSelector(HarbrPoolVault.ExposureLimit.selector, bytes32("exporter"), 110 * U, 100 * U));
        drawSigned(exporter, 30 * U);
    }

    function test_9_4_exposure_limit_per_buyer_and_allowed_buyers() public {
        depositAs(finA, 300 * U);
        _poolFinanced(keccak256("y1"), exporter, 100 * U, 8000);
        drawSigned(exporter, 80 * U);
        _poolFinanced(keccak256("y2"), supplierB, 100 * U, 8000);
        expectNext(abi.encodeWithSelector(HarbrPoolVault.ExposureLimit.selector, bytes32("buyer"), 160 * U, 150 * U));
        drawFor(supplierB, supplierB, 80 * U);
        // committee removes the buyer from the allowed list → any pull refused
        address[] memory buyers = new address[](1);
        bool[] memory allowed = new bool[](1);
        buyers[0] = buyer;
        _setRisk(HarbrPoolVault.Limits(100 * U, 150 * U, 100 * U), buyers, allowed, finA, finB, finA, finB);
        expectNext(abi.encodeWithSelector(HarbrPoolVault.ExposureLimit.selector, bytes32("buyerNotAllowed"), 10 * U, 0));
        drawFor(supplierB, supplierB, 10 * U);
    }

    function test_9_4_withdrawals_limited_by_idle_liquidity() public {
        depositAs(finA, 100 * U);
        _poolFinanced(keccak256("w"), exporter, 100 * U, 8000);
        drawSigned(exporter, 80 * U);
        assertEq(pool.idle(), 20 * U);
        assertEq(pool.maxWithdraw(finA), 20 * U);
        vm.prank(finA);
        vm.expectRevert(abi.encodeWithSelector(HarbrPoolVault.InsufficientLiquidity.selector, 20 * U, 30 * U));
        pool.withdraw(30 * U, finA, finA);
        uint256 shares = pool.balanceOf(finA);
        vm.prank(finA);
        vm.expectRevert(abi.encodeWithSelector(HarbrPoolVault.InsufficientLiquidity.selector, 20 * U, 100 * U));
        pool.redeem(shares, finA, finA);
        vm.prank(finA);
        pool.withdraw(20 * U, finA, finA);
    }

    function test_9_4_pool_funds_only_accepted_obligations() public {
        depositAs(finA, 100 * U);
        uint256 id = register(100 * U);
        shipOnly(id);
        uint256 o = postOffer(id, address(pool), 60 * U, 6000, 200, bytes32("s"));
        acceptSigned(exporter, id, o, address(pool), 60 * U, 6000, 200, bytes32("s"));
        assertEq(cc.limitOf(exporter), 60 * U);
        expectNext(abi.encodeWithSelector(HarbrPoolVault.NotAccepted.selector, id));
        drawSigned(exporter, 10 * U);
    }

    function test_9_4_shares_need_a_registered_pq_key() public {
        keyStatus.set(outsider, false, 0, "", false);
        usd.mint(outsider, 1 * U);
        vm.startPrank(outsider);
        usd.approve(address(pool), 1 * U);
        vm.expectRevert();
        pool.deposit(1 * U, outsider);
        vm.stopPrank();
        assertEq(pool.maxDeposit(outsider), 0);
    }

    function test_9_4_only_modules_lend_and_book_repayments() public {
        vm.startPrank(outsider);
        vm.expectRevert(abi.encodeWithSelector(HarbrPoolVault.NotAuthorized.selector, outsider));
        pool.lend(1, exporter, buyer, 1, outsider);
        vm.expectRevert(abi.encodeWithSelector(HarbrPoolVault.NotAuthorized.selector, outsider));
        pool.onRepayment(1, 1);
        vm.stopPrank();
    }

    // ================================================================ 8.2.1 disclosure tiers

    function _disclose(uint256 id, address from, address to, uint8 kind, uint256 rid, address signer) internal {
        bytes32 env = keccak256(abi.encode("envelope", to, kind));
        uint256 n = dlog.nonces(from);
        uint64 dl = deadline();
        bytes32 sh = keccak256(abi.encode(dlog.DISCLOSE_TYPEHASH(), id, from, to, env, kind, rid, n, dl));
        bytes memory s = sign(signer, dlog.intentDigest(dlog.DISCLOSE_TYPEHASH(), sh));
        _arm();
        dlog.disclose(id, from, to, env, kind, rid, n, dl, s);
    }

    function test_8_2_1_three_tiers_and_full_pack_on_request() public {
        uint256 id = register(100 * U);
        _disclose(id, exporter, buyer, 1, 0, exporter); // FULL
        _disclose(id, exporter, finB, 2, 0, exporter); // SUMMARY
        _disclose(id, exporter, auditor, 3, 0, exporter); // TOTALS
        // auditor asks for the full pack
        uint256 n = dlog.nonces(auditor);
        uint64 dl = deadline();
        bytes32 sh = keccak256(abi.encode(dlog.REQUEST_FULL_TYPEHASH(), id, auditor, bytes32("audit"), n, dl));
        uint256 rid = dlog.requestFullPack(id, auditor, bytes32("audit"), n, dl, sign(auditor, dlog.intentDigest(dlog.REQUEST_FULL_TYPEHASH(), sh)));
        _disclose(id, exporter, auditor, 4, rid, exporter); // FULL_ON_REQUEST fulfils it
        expectNext(abi.encodeWithSelector(DisclosureLog.BadRequest.selector, rid));
        _disclose(id, exporter, auditor, 4, rid, exporter); // only once
    }

    function test_8_2_1_only_parties_disclose_with_their_signature() public {
        uint256 id = register(100 * U);
        expectNext(abi.encodeWithSelector(DisclosureLog.NotAParty.selector, id, finA));
        _disclose(id, finA, buyer, 1, 0, finA);
        expectNext(abi.encodeWithSelector(PQAuth.BadSignature.selector));
        _disclose(id, exporter, buyer, 1, 0, buyer);
        expectNext(abi.encodeWithSelector(DisclosureLog.InvalidKind.selector, 9));
        _disclose(id, exporter, buyer, 9, 0, exporter);
    }

    function test_8_2_2_cannot_disclose_to_an_expired_key() public {
        uint256 id = register(100 * U);
        uint64 vu = uint64(block.timestamp + 1 days);
        bindAsUntil(finB, vu);
        vm.warp(vu + 1);
        expectNext(abi.encodeWithSelector(KeyBinding.KeyExpired.selector, finB, vu));
        _disclose(id, exporter, finB, 2, 0, exporter);
    }

    // ================================================================ 8.2.4 naive control

    function test_8_2_4_naive_registry_finances_the_same_invoice_twice() public {
        vm.prank(exporter);
        uint256 a = naive.register("INV-2026-0001", 100 * U);
        vm.prank(exporter);
        uint256 b = naive.register("INV-2026-0001", 100 * U); // same invoice, new id: accepted
        vm.prank(finA);
        naive.finance(a);
        vm.prank(finB);
        naive.finance(b); // financed twice
        (,,, address fa) = naive.invoices(a);
        (,,, address fb) = naive.invoices(b);
        assertEq(fa, finA);
        assertEq(fb, finB);
        // HARBR refuses the same fingerprint
        uint256 id = register(100 * U);
        expectNext(abi.encodeWithSelector(ObligationRegistry.DuplicateFingerprint.selector, FP_INV001, id));
        registerSignedAs(finB, finB, FP_INV001, 100 * U);
    }

    // ================================================================ Lockbox paths

    function test_lockbox_unfinanced_accepted_pays_exporter_in_full() public {
        uint256 id = acceptedObligation(exporter, FP_INV001, 10 * U, 30 days);
        uint256 before = usd.balanceOf(exporter);
        payAs(buyer, id, 10 * U);
        assertEq(usd.balanceOf(exporter) - before, 10 * U);
        assertEq(uint8(reg.statusOf(id)), uint8(ObligationRegistry.Status.Paid));
    }

    function test_lockbox_refuses_draft_and_shipped() public {
        uint256 id = register(10 * U);
        expectNext(abi.encodeWithSelector(_lbNotPayable(), id, ObligationRegistry.Status.Draft));
        payAs(buyer, id, 1 * U);
        shipOnly(id);
        expectNext(abi.encodeWithSelector(_lbNotPayable(), id, ObligationRegistry.Status.Shipped));
        payAs(buyer, id, 1 * U);
    }

    function _lbNotPayable() internal pure returns (bytes4) {
        return bytes4(keccak256("NotPayable(uint256,uint8)"));
    }
}
