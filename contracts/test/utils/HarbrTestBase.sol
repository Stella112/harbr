// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {MockPQCVerify, MockPQCKeyStatus} from "./Mocks.sol";
import {HarbrTestUSD} from "../../src/HarbrTestUSD.sol";
import {KeyBinding} from "../../src/KeyBinding.sol";
import {ObligationRegistry} from "../../src/ObligationRegistry.sol";
import {OfferBook} from "../../src/OfferBook.sol";
import {CollateralController} from "../../src/CollateralController.sol";
import {Lockbox} from "../../src/Lockbox.sol";
import {CreditHistory, IAllowedBuyers} from "../../src/CreditHistory.sol";
import {BuyerProgram} from "../../src/BuyerProgram.sol";
import {DisclosureLog} from "../../src/DisclosureLog.sol";
import {NaiveInvoiceRegistry} from "../../src/NaiveInvoiceRegistry.sol";
import {HarbrPoolVault, IRegistryMilestone} from "../../src/HarbrPoolVault.sol";
import {PqHolderEligibility} from "../../src/PqHolderEligibility.sol";
import {PoolCommittee} from "../../src/PoolCommittee.sol";
import {IERC20Min} from "../../src/lib/SafeToken.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

/// @notice Deploys and wires HARBR v2 with mocked PQC precompiles and the labelled HarbrTestUSD (6 decimals).
///         Exact worked-example amounts: U = $1,000 = 1e9 base units, so 100 * U = $100,000 (OPEN_QUESTIONS Q7).
abstract contract HarbrTestBase is Test {
    address internal constant PQC_VERIFY = 0x0000000000000000000000000000000000000a01;
    address internal constant PQC_KEY_STATUS = 0x0000000000000000000000000000000000000a02;
    uint256 internal constant U = 1_000e6; // $1,000 in hUSD base units (6 decimals)
    uint256 internal constant CENT = 1e4;

    uint64 internal constant GRACE = 3 days;
    uint64 internal constant DEFAULT_AFTER = 7 days;
    uint16 internal constant SHIPPED_BPS = 6000;
    uint16 internal constant ACCEPTED_BPS = 8000;
    /// @dev 0 keeps the change-order 9.4 share numbers exact; V4Fixes.t.sol overrides it with a 10% reserve.
    uint16 internal POOL_RESERVE_BPS = 0;

    address internal exporter = makeAddr("exporter");
    address internal buyer = makeAddr("buyer");
    address internal carrier = makeAddr("carrier");
    address internal finA = makeAddr("financierA");
    address internal finB = makeAddr("financierB");
    address internal auditor = makeAddr("auditor");
    address internal outsider = makeAddr("outsider");
    address internal relayer = makeAddr("relayer");
    address internal supplierB = makeAddr("supplierB");
    /// @dev v4: a second allowed buyer, so demo history has 2 distinct counterparties (Tier 1 wash-trading guard).
    address internal buyer2 = makeAddr("buyer2");
    uint256 internal histCount;

    MockPQCKeyStatus internal keyStatus = MockPQCKeyStatus(PQC_KEY_STATUS);
    HarbrTestUSD internal usd;
    KeyBinding internal kb;
    ObligationRegistry internal reg;
    OfferBook internal ob;
    CollateralController internal cc;
    Lockbox internal lb;
    CreditHistory internal ch;
    BuyerProgram internal prog;
    DisclosureLog internal dlog;
    NaiveInvoiceRegistry internal naive;
    HarbrPoolVault internal pool;
    PoolCommittee internal committee;

    bytes32 internal constant FP_INV001 = keccak256("fingerprint:INV-001 (fictional cocoa invoice)");
    bytes32 internal constant DOC = keccak256("sha256 id of sealed invoice container");
    bytes32 internal constant BL = keccak256("sha256 id of sealed bill of lading");

    bytes internal pendingRevert;

    /// @dev Arm an expected revert for the NEXT state-changing call a helper makes (helpers make view calls
    ///      first, which would otherwise consume a plain vm.expectRevert).
    function expectNext(bytes memory err) internal {
        pendingRevert = err;
    }

    function _arm() internal {
        if (pendingRevert.length != 0) {
            vm.expectRevert(pendingRevert);
            delete pendingRevert;
        }
    }

    function setUp() public virtual {
        vm.warp(1_798_675_200); // 2026-12-31, any fixed time
        vm.etch(PQC_VERIFY, address(new MockPQCVerify()).code);
        vm.etch(PQC_KEY_STATUS, address(new MockPQCKeyStatus()).code);
        address[10] memory all = [exporter, buyer, carrier, finA, finB, auditor, outsider, relayer, supplierB, buyer2];
        for (uint256 i; i < all.length; ++i) {
            keyStatus.set(all[i], true, 1, pk(all[i]), true);
        }

        usd = new HarbrTestUSD(); // this test contract is the minter
        kb = new KeyBinding();
        ch = new CreditHistory(GRACE);
        reg = new ObligationRegistry(kb, ch, DEFAULT_AFTER);
        ob = new OfferBook(reg);
        committee = new PoolCommittee([auditor, finA, finB]); // 2-of-3 risk committee (demo keys)
        address[] memory allowed = new address[](2);
        allowed[0] = buyer;
        allowed[1] = buyer2;
        pool = new HarbrPoolVault(
            IERC20(address(usd)),
            new PqHolderEligibility(),
            IRegistryMilestone(address(reg)),
            finA, // pool manager key (demo: Financier A's desk)
            address(committee),
            HarbrPoolVault.Limits(100 * U, 150 * U, 100 * U),
            allowed,
            _oneAddr(carrier),
            POOL_RESERVE_BPS
        );
        cc = new CollateralController(IERC20Min(address(usd)), reg, ob, ch, address(pool), SHIPPED_BPS, ACCEPTED_BPS);
        prog = new BuyerProgram(IERC20Min(address(usd)), reg, address(pool));
        lb = new Lockbox(IERC20Min(address(usd)), reg, ob, cc, prog, ch, address(pool));
        dlog = new DisclosureLog(reg);
        naive = new NaiveInvoiceRegistry();
        reg.wire(address(ob), address(lb), address(prog), address(cc));
        committee.wire(pool);
        ob.wire(address(pool));
        cc.wire(address(lb));
        ch.wire(address(lb), address(reg), IAllowedBuyers(address(pool)));
        prog.wire(address(lb));
        pool.wire(address(cc), address(prog), address(lb));
    }

    function _oneAddr(address a) internal pure returns (address[] memory r) {
        r = new address[](1);
        r[0] = a;
    }

    // ------------------------------------------------------------ mock ML-DSA

    function pk(address who) internal pure returns (bytes memory) {
        return abi.encodePacked("mock-mldsa87-pk:", who);
    }

    /// @dev Mock signature by `who` over a 32-byte digest (see MockPQCVerify).
    function sign(address who, bytes32 digest) internal pure returns (bytes memory) {
        return abi.encodePacked(keccak256(abi.encode(pk(who), abi.encodePacked(digest))));
    }

    function deadline() internal view returns (uint64) {
        return uint64(block.timestamp + 1 hours);
    }

    // ------------------------------------------------------------ flows (all signed calls submitted by the relayer)

    function bindAs(address who) internal {
        bindAsUntil(who, uint64(block.timestamp + 365 days));
    }

    function bindAsUntil(address who, uint64 validUntil) internal {
        bytes32 kem = keccak256(abi.encodePacked("kem:", who));
        uint256 n = kb.nonces(who);
        uint64 dl = deadline();
        bytes32 sh = keccak256(abi.encode(kb.BIND_KEY_TYPEHASH(), who, kem, keccak256(pk(who)), validUntil, n, dl));
        _arm();
        vm.prank(relayer);
        kb.bind(who, kem, validUntil, n, dl, sign(who, kb.intentDigest(kb.BIND_KEY_TYPEHASH(), sh)));
    }

    function bindAll() internal {
        bindAs(exporter);
        bindAs(buyer);
        bindAs(carrier);
        bindAs(finA);
        bindAs(finB);
        bindAs(auditor);
        bindAs(supplierB);
        bindAs(buyer2);
    }

    function registerSigned(address signer, bytes32 fp, uint256 amount) internal returns (uint256) {
        return registerSignedAs(signer, exporter, fp, amount);
    }

    function registerSignedAs(address signer, address exp, bytes32 fp, uint256 amount) internal returns (uint256) {
        return registerDue(signer, exp, fp, amount, uint64(block.timestamp + 90 days));
    }

    function registerDue(address signer, address exp, bytes32 fp, uint256 amount, uint64 due) internal returns (uint256) {
        return registerKeys(signer, exp, buyer, fp, ikOf(fp), bytes32(0), amount, due);
    }

    /// @dev Test invoice key: one per fingerprint unless a test sets it explicitly (split-invoice tests).
    function ikOf(bytes32 fp) internal pure returns (bytes32) {
        return keccak256(abi.encode("invoiceKey:", fp));
    }

    function registerKeys(address signer, address exp, address buy, bytes32 fp, bytes32 ik, bytes32 irn, uint256 amount, uint64 due)
        internal
        returns (uint256)
    {
        uint256 n = reg.nonces(exp);
        uint64 dl = deadline();
        bytes32 sh = keccak256(abi.encode(reg.REGISTER_TYPEHASH(), fp, ik, irn, exp, buy, carrier, amount, due, DOC, n, dl));
        bytes memory s = sign(signer, reg.intentDigest(reg.REGISTER_TYPEHASH(), sh));
        _arm();
        vm.prank(relayer);
        return reg.registerObligation(fp, ik, irn, exp, buy, carrier, amount, due, DOC, n, dl, s);
    }

    function register(uint256 amount) internal returns (uint256) {
        return registerSigned(exporter, FP_INV001, amount);
    }

    function confirmBuyerSigned(uint256 id, address signer) internal {
        address b = reg.getObligation(id).buyer;
        uint256 n = reg.nonces(b);
        uint64 dl = deadline();
        bytes32 sh = keccak256(abi.encode(reg.CONFIRM_BUYER_TYPEHASH(), id, reg.getObligation(id).fingerprint, DOC, b, n, dl));
        bytes memory s = sign(signer, reg.intentDigest(reg.CONFIRM_BUYER_TYPEHASH(), sh));
        _arm();
        vm.prank(relayer);
        reg.confirmByBuyer(id, n, dl, s);
    }

    function confirmShipmentSigned(uint256 id, address signer) internal {
        uint256 n = reg.nonces(carrier);
        uint64 dl = deadline();
        bytes32 sh = keccak256(abi.encode(reg.CONFIRM_SHIPMENT_TYPEHASH(), id, reg.getObligation(id).fingerprint, BL, carrier, n, dl));
        bytes memory s = sign(signer, reg.intentDigest(reg.CONFIRM_SHIPMENT_TYPEHASH(), sh));
        _arm();
        vm.prank(relayer);
        reg.confirmShipment(id, BL, n, dl, s);
    }

    /// @dev v2 order: carrier ships (Shipped, 60%), then buyer accepts (Accepted, 80%).
    function confirmBoth(uint256 id) internal {
        confirmShipmentSigned(id, carrier);
        confirmBuyerSigned(id, buyer);
    }

    function shipOnly(uint256 id) internal {
        confirmShipmentSigned(id, carrier);
    }

    function terms(uint256 id, address fin, uint256 maxAmount, uint16 rate, uint16 fee, bytes32 salt) internal pure returns (bytes32) {
        return keccak256(abi.encode(id, fin, maxAmount, rate, fee, salt));
    }

    function postOffer(uint256 id, address fin, uint256 maxAmount, uint16 rate, uint16 fee, bytes32 salt) internal returns (uint256) {
        bytes32 th = terms(id, fin, maxAmount, rate, fee, salt);
        bytes32 sealedHash = keccak256(abi.encodePacked("sealed offer container:", fin, id));
        address signer = ob.signerFor(fin);
        uint256 n = ob.nonces(signer);
        uint64 dl = deadline();
        bytes32 sh = keccak256(abi.encode(ob.POST_OFFER_TYPEHASH(), id, sealedHash, th, fin, n, dl));
        bytes memory s = sign(signer, ob.intentDigest(ob.POST_OFFER_TYPEHASH(), sh));
        _arm();
        vm.prank(relayer);
        return ob.postOffer(id, sealedHash, th, fin, n, dl, s);
    }

    function acceptSigned(
        address signer,
        uint256 id,
        uint256 offerId,
        address fin,
        uint256 maxAmount,
        uint16 rate,
        uint16 fee,
        bytes32 salt
    ) internal {
        bytes32 th = ob.getOffer(offerId).termsHash;
        address exp = reg.getObligation(id).exporter;
        uint256 n = ob.nonces(exp);
        uint64 dl = deadline();
        bytes32 sh = keccak256(abi.encode(ob.ACCEPT_OFFER_TYPEHASH(), id, offerId, th, rate, fee, exp, n, dl));
        bytes memory s = sign(signer, ob.intentDigest(ob.ACCEPT_OFFER_TYPEHASH(), sh));
        fin; // financier is implied by the offer
        _arm();
        vm.prank(relayer);
        ob.acceptOffer(id, offerId, th, rate, fee, maxAmount, salt, n, dl, s);
    }

    /// @dev v5: `from`'s mock ML-DSA signature for HarbrTestUSD.receiveWithPQAuth to receiver `to` for `purpose`.
    function receiveSig(address from, address to, uint256 value, bytes32 purpose) internal view returns (uint256 n, uint64 dl, bytes memory s) {
        n = usd.nonces(from);
        dl = deadline();
        bytes32 sh = keccak256(abi.encode(usd.RECEIVE_TYPEHASH(), from, to, value, purpose, n, dl));
        s = sign(from, usd.intentDigest(usd.RECEIVE_TYPEHASH(), sh));
    }

    /// @dev v5: funding is an ML-DSA-authorised pull relayed by anyone (no classical approve from a keyed account).
    function fundAs(address fin, uint256 amount) internal {
        usd.mint(fin, amount);
        (uint256 n, uint64 dl, bytes memory s) = receiveSig(fin, address(cc), amount, cc.FUND_PURPOSE());
        vm.prank(relayer);
        cc.fundPQ(fin, amount, n, dl, s);
    }

    function drawSigned(address signer, uint256 amount) internal {
        drawFor(signer, exporter, amount);
    }

    function drawFor(address signer, address exp, uint256 amount) internal {
        uint256 n = cc.nonces(exp);
        uint64 dl = deadline();
        bytes32 sh = keccak256(abi.encode(cc.DRAW_TYPEHASH(), exp, amount, exp, n, dl));
        bytes memory s = sign(signer, cc.intentDigest(cc.DRAW_TYPEHASH(), sh));
        _arm();
        vm.prank(relayer);
        cc.draw(exp, amount, exp, n, dl, s);
    }

    function payAs(address payer, uint256 id, uint256 amount) internal {
        usd.mint(payer, amount);
        (uint256 n, uint64 dl, bytes memory s) = receiveSig(payer, address(lb), amount, lb.payPurpose(id));
        _arm();
        vm.prank(relayer);
        lb.payPQ(id, payer, amount, n, dl, s);
    }

    /// @dev Bound parties, $100k obligation shipped and accepted, financier A's 80% / 2% offer accepted, A funded 80.
    function financedObligation() internal returns (uint256 id) {
        bindAll();
        id = register(100 * U);
        confirmBoth(id);
        uint256 offerId = postOffer(id, finA, 80 * U, 8000, 200, bytes32("saltA"));
        acceptSigned(exporter, id, offerId, finA, 80 * U, 8000, 200, bytes32("saltA"));
        fundAs(finA, 80 * U);
    }

    // ------------------------------------------------------------ v2 helpers

    function depositAs(address who, uint256 amount) internal {
        usd.mint(who, amount);
        (uint256 n, uint64 dl, bytes memory s) = receiveSig(who, address(pool), amount, pool.DEPOSIT_PURPOSE());
        vm.prank(relayer);
        pool.depositPQ(who, amount, n, dl, s);
    }

    /// @dev v5: redeem with the owner's ML-DSA signature (assets always go to the owner).
    function redeemAs(address owner, uint256 shares) internal returns (uint256) {
        uint256 n = pool.nonces(owner);
        uint64 dl = deadline();
        bytes memory s = sign(owner, pool.intentDigest(pool.POOL_REDEEM_TYPEHASH(), keccak256(abi.encode(pool.POOL_REDEEM_TYPEHASH(), owner, shares, n, dl))));
        _arm();
        vm.prank(relayer);
        return pool.redeemPQ(owner, shares, n, dl, s);
    }

    function fundProgramAs(address fin, uint256 amount) internal {
        usd.mint(fin, amount);
        (uint256 n, uint64 dl, bytes memory s) = receiveSig(fin, address(prog), amount, prog.FUND_PURPOSE());
        vm.prank(relayer);
        prog.fundPQ(fin, amount, n, dl, s);
    }

    /// @dev Register (due in `dueIn`), ship and accept an obligation for `exp`.
    function acceptedObligation(address exp, bytes32 fp, uint256 amount, uint64 dueIn) internal returns (uint256 id) {
        id = registerDue(exp, exp, fp, amount, uint64(block.timestamp) + dueIn);
        confirmBoth(id);
    }

    /// @dev Pays an Accepted (unfinanced) obligation in full, on time: builds credit history.
    ///      v4: alternates buyer / buyer2 (both allowed), so three payments come from two distinct buyers.
    function paidHistoryObligation(address exp, bytes32 fp) internal returns (uint256 id) {
        address b = histCount++ % 2 == 0 ? buyer : buyer2;
        id = registerKeys(exp, exp, b, fp, ikOf(fp), bytes32(0), 1 * U, uint64(block.timestamp) + 30 days);
        confirmShipmentSigned(id, carrier);
        confirmBuyerSigned(id, b);
        payAs(b, id, 1 * U);
    }
}
