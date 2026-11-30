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
import {IERC20Min} from "../../src/lib/SafeToken.sol";

/// @notice Deploys and wires HARBR with mocked PQC precompiles and the labelled HarbrTestUSD (6 decimals).
///         Exact worked-example amounts: U = $1,000 = 1e9 base units, so 100 * U = $100,000 (OPEN_QUESTIONS Q7).
abstract contract HarbrTestBase is Test {
    address internal constant PQC_VERIFY = 0x0000000000000000000000000000000000000a01;
    address internal constant PQC_KEY_STATUS = 0x0000000000000000000000000000000000000a02;
    uint256 internal constant U = 1_000e6; // $1,000 in hUSD base units (6 decimals)

    address internal exporter = makeAddr("exporter");
    address internal buyer = makeAddr("buyer");
    address internal carrier = makeAddr("carrier");
    address internal finA = makeAddr("financierA");
    address internal finB = makeAddr("financierB");
    address internal auditor = makeAddr("auditor");
    address internal outsider = makeAddr("outsider");
    address internal relayer = makeAddr("relayer");

    MockPQCKeyStatus internal keyStatus = MockPQCKeyStatus(PQC_KEY_STATUS);
    HarbrTestUSD internal usd;
    KeyBinding internal kb;
    ObligationRegistry internal reg;
    OfferBook internal ob;
    CollateralController internal cc;
    Lockbox internal lb;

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
        address[8] memory all = [exporter, buyer, carrier, finA, finB, auditor, outsider, relayer];
        for (uint256 i; i < all.length; ++i) {
            keyStatus.set(all[i], true, 1, pk(all[i]), true);
        }

        usd = new HarbrTestUSD(); // this test contract is the minter
        kb = new KeyBinding();
        reg = new ObligationRegistry(kb);
        ob = new OfferBook(reg);
        cc = new CollateralController(IERC20Min(address(usd)), reg, ob);
        lb = new Lockbox(IERC20Min(address(usd)), reg, ob, cc);
        reg.wire(address(ob), address(lb));
        cc.wire(address(lb));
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
        bytes32 kem = keccak256(abi.encodePacked("kem:", who));
        uint256 n = kb.nonces(who);
        uint64 dl = deadline();
        bytes32 sh = keccak256(abi.encode(kb.BIND_KEY_TYPEHASH(), who, kem, keccak256(pk(who)), n, dl));
        _arm();
        vm.prank(relayer);
        kb.bind(who, kem, n, dl, sign(who, kb.intentDigest(kb.BIND_KEY_TYPEHASH(), sh)));
    }

    function bindAll() internal {
        bindAs(exporter);
        bindAs(buyer);
        bindAs(carrier);
        bindAs(finA);
        bindAs(finB);
        bindAs(auditor);
    }

    function registerSigned(address signer, bytes32 fp, uint256 amount) internal returns (uint256) {
        return registerSignedAs(signer, exporter, fp, amount);
    }

    function registerSignedAs(address signer, address exp, bytes32 fp, uint256 amount) internal returns (uint256) {
        uint256 n = reg.nonces(exp);
        uint64 dl = deadline();
        uint64 due = uint64(block.timestamp + 90 days);
        bytes32 sh = keccak256(abi.encode(reg.REGISTER_TYPEHASH(), fp, exp, buyer, carrier, amount, due, DOC, n, dl));
        bytes memory s = sign(signer, reg.intentDigest(reg.REGISTER_TYPEHASH(), sh));
        _arm();
        vm.prank(relayer);
        return reg.registerObligation(fp, exp, buyer, carrier, amount, due, DOC, n, dl, s);
    }

    function register(uint256 amount) internal returns (uint256) {
        return registerSigned(exporter, FP_INV001, amount);
    }

    function confirmBuyerSigned(uint256 id, address signer) internal {
        uint256 n = reg.nonces(buyer);
        uint64 dl = deadline();
        bytes32 sh = keccak256(abi.encode(reg.CONFIRM_BUYER_TYPEHASH(), id, reg.getObligation(id).fingerprint, DOC, buyer, n, dl));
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

    function confirmBoth(uint256 id) internal {
        confirmBuyerSigned(id, buyer);
        confirmShipmentSigned(id, carrier);
    }

    function terms(uint256 id, address fin, uint256 maxAmount, uint16 rate, uint16 fee, bytes32 salt) internal pure returns (bytes32) {
        return keccak256(abi.encode(id, fin, maxAmount, rate, fee, salt));
    }

    function postOffer(uint256 id, address fin, uint256 maxAmount, uint16 rate, uint16 fee, bytes32 salt) internal returns (uint256) {
        bytes32 th = terms(id, fin, maxAmount, rate, fee, salt);
        bytes32 sealedHash = keccak256(abi.encodePacked("sealed offer container:", fin));
        uint256 n = ob.nonces(fin);
        uint64 dl = deadline();
        bytes32 sh = keccak256(abi.encode(ob.POST_OFFER_TYPEHASH(), id, sealedHash, th, fin, n, dl));
        bytes memory s = sign(fin, ob.intentDigest(ob.POST_OFFER_TYPEHASH(), sh));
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
        uint256 n = ob.nonces(exporter);
        uint64 dl = deadline();
        bytes32 sh = keccak256(abi.encode(ob.ACCEPT_OFFER_TYPEHASH(), id, offerId, th, rate, fee, exporter, n, dl));
        bytes memory s = sign(signer, ob.intentDigest(ob.ACCEPT_OFFER_TYPEHASH(), sh));
        fin; // financier is implied by the offer
        _arm();
        vm.prank(relayer);
        ob.acceptOffer(id, offerId, th, rate, fee, maxAmount, salt, n, dl, s);
    }

    function fundAs(address fin, uint256 amount) internal {
        usd.mint(fin, amount);
        vm.startPrank(fin);
        usd.approve(address(cc), amount); // exact amount only
        cc.fund(amount);
        vm.stopPrank();
    }

    function drawSigned(address signer, uint256 amount) internal {
        uint256 n = cc.nonces(exporter);
        uint64 dl = deadline();
        bytes32 sh = keccak256(abi.encode(cc.DRAW_TYPEHASH(), exporter, amount, exporter, n, dl));
        bytes memory s = sign(signer, cc.intentDigest(cc.DRAW_TYPEHASH(), sh));
        _arm();
        vm.prank(relayer);
        cc.draw(exporter, amount, exporter, n, dl, s);
    }

    function payAs(address payer, uint256 id, uint256 amount) internal {
        usd.mint(payer, amount);
        vm.startPrank(payer);
        usd.approve(address(lb), amount); // exact amount only
        _arm();
        lb.pay(id, amount);
        vm.stopPrank();
    }

    /// @dev Bound parties, $100k obligation confirmed, financier A's 80% / 2% offer accepted, A funded 80.
    function financedObligation() internal returns (uint256 id) {
        bindAll();
        id = register(100 * U);
        confirmBoth(id);
        uint256 offerId = postOffer(id, finA, 80 * U, 8000, 200, bytes32("saltA"));
        acceptSigned(exporter, id, offerId, finA, 80 * U, 8000, 200, bytes32("saltA"));
        fundAs(finA, 80 * U);
    }
}
