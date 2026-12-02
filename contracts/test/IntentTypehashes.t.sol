// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {HarbrTestBase} from "./utils/HarbrTestBase.sol";

/// @notice Every typehash constant in the contracts equals the typehash packages/pq computes from INTENT_TYPES
///         (fixtures/intents.vectors.json). IntentVectors.t.sol checks the encoding; this closes the loop to the
///         deployed constants (found missing in phase B: a stale TS BindKey string would otherwise pass).
contract IntentTypehashesTest is HarbrTestBase {
    string json;

    function setUp() public override {
        super.setUp();
        json = vm.readFile(string.concat(vm.projectRoot(), "/../fixtures/intents.vectors.json"));
    }

    function _th(string memory name) internal view returns (bytes32) {
        return vm.parseJsonBytes32(json, string.concat(".intents.", name, ".typehash"));
    }

    function test_contract_typehashes_equal_packages_pq() public view {
        assertEq(kb.BIND_KEY_TYPEHASH(), _th("BindKey"), "BindKey");
        assertEq(reg.REGISTER_TYPEHASH(), _th("RegisterObligation"), "RegisterObligation");
        assertEq(reg.CONFIRM_BUYER_TYPEHASH(), _th("ConfirmByBuyer"), "ConfirmByBuyer");
        assertEq(reg.CONFIRM_SHIPMENT_TYPEHASH(), _th("ConfirmShipment"), "ConfirmShipment");
        assertEq(reg.MARK_DISPUTED_TYPEHASH(), _th("MarkDisputed"), "MarkDisputed");
        assertEq(ob.POST_OFFER_TYPEHASH(), _th("PostOffer"), "PostOffer");
        assertEq(ob.ACCEPT_OFFER_TYPEHASH(), _th("AcceptOffer"), "AcceptOffer");
        assertEq(cc.DRAW_TYPEHASH(), _th("Draw"), "Draw");
        assertEq(ch.SHARE_HISTORY_TYPEHASH(), _th("ShareHistory"), "ShareHistory");
        assertEq(prog.CREATE_PROGRAM_TYPEHASH(), _th("CreateProgram"), "CreateProgram");
        assertEq(prog.APPROVE_PAYABLES_TYPEHASH(), _th("ApprovePayables"), "ApprovePayables");
        assertEq(prog.EARLY_PAYMENT_TYPEHASH(), _th("RequestEarlyPayment"), "RequestEarlyPayment");
        assertEq(committee.SET_RISK_TYPEHASH(), _th("SetRisk"), "SetRisk");
        assertEq(committee.SET_CARRIERS_TYPEHASH(), _th("SetCarriers"), "SetCarriers");
        assertEq(dlog.DISCLOSE_TYPEHASH(), _th("Disclose"), "Disclose");
        assertEq(dlog.REQUEST_FULL_TYPEHASH(), _th("RequestFullPack"), "RequestFullPack");
        assertEq(reg.CONFIRM_DELIVERY_TYPEHASH(), _th("ConfirmDelivery"), "ConfirmDelivery");
        assertEq(reg.CREDIT_NOTE_TYPEHASH(), _th("IssueCreditNote"), "IssueCreditNote");
        assertEq(reg.RESOLVE_DISPUTE_TYPEHASH(), _th("ResolveDispute"), "ResolveDispute");
        assertEq(ob.ACCEPT_SYNDICATE_TYPEHASH(), _th("AcceptSyndicate"), "AcceptSyndicate");
        // v5: four relayed names share the token's ReceiveWithAuthorization struct
        assertEq(usd.RECEIVE_TYPEHASH(), _th("FundCredit"), "FundCredit");
        assertEq(usd.RECEIVE_TYPEHASH(), _th("FundProgram"), "FundProgram");
        assertEq(usd.RECEIVE_TYPEHASH(), _th("PayInvoice"), "PayInvoice");
        assertEq(usd.RECEIVE_TYPEHASH(), _th("PoolDeposit"), "PoolDeposit");
        assertEq(usd.TRANSFER_TYPEHASH(), _th("TokenTransfer"), "TokenTransfer");
        assertEq(pool.POOL_REDEEM_TYPEHASH(), _th("PoolRedeem"), "PoolRedeem");
    }
}
