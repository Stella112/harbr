// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";

/// @notice Locks the HARBR intent encoding before the P2 contracts: recomputes every intent's typehash,
///         structHash and digest from fixtures/intents.vectors.json (written by packages/pq with viem)
///         and requires byte equality. Also checks the TS fingerprint normalisation vectors.
contract IntentVectorsTest is Test {
    string json;
    uint256 chainId;
    address verifyingContract;

    function setUp() public {
        json = vm.readFile(string.concat(vm.projectRoot(), "/../fixtures/intents.vectors.json"));
        chainId = vm.parseJsonUint(json, ".chainId");
        verifyingContract = vm.parseJsonAddress(json, ".verifyingContract");
    }

    // --- helpers -------------------------------------------------------------------------------------------
    function _p(string memory name, string memory field) internal pure returns (string memory) {
        return string.concat(".intents.", name, ".values.", field);
    }

    function _b32(string memory n, string memory f) internal view returns (bytes32) {
        return vm.parseJsonBytes32(json, _p(n, f));
    }

    function _addr(string memory n, string memory f) internal view returns (address) {
        return vm.parseJsonAddress(json, _p(n, f));
    }

    function _uint(string memory n, string memory f) internal view returns (uint256) {
        return vm.parseJsonUint(json, _p(n, f));
    }

    function _check(string memory name, bytes memory encodedFields) internal view {
        string memory base = string.concat(".intents.", name);
        bytes32 th = keccak256(bytes(vm.parseJsonString(json, string.concat(base, ".typeString"))));
        assertEq(th, vm.parseJsonBytes32(json, string.concat(base, ".typehash")), string.concat(name, " typehash"));
        bytes32 sh = keccak256(abi.encodePacked(abi.encode(th), encodedFields));
        assertEq(sh, vm.parseJsonBytes32(json, string.concat(base, ".structHash")), string.concat(name, " structHash"));
        bytes32 d = keccak256(abi.encode(keccak256("HARBR"), chainId, verifyingContract, th, sh));
        assertEq(d, vm.parseJsonBytes32(json, string.concat(base, ".digest")), string.concat(name, " digest"));
    }

    // abi.encode of static types concatenates 32-byte words, so encode(th) ++ encode(fields) == encode(th, fields).

    function test_BindKey() public view {
        string memory n = "BindKey";
        _check(n, abi.encode(_addr(n, "party"), _b32(n, "kemKeyHash"), _b32(n, "dsaPubkeyHash"), uint64(_uint(n, "validUntil")), _uint(n, "nonce"), uint64(_uint(n, "deadline"))));
    }

    function test_RegisterObligation() public view {
        string memory n = "RegisterObligation";
        _check(
            n,
            abi.encode(
                _b32(n, "fingerprint"),
                _b32(n, "invoiceKey"),
                _b32(n, "irnHash"),
                _addr(n, "exporter"),
                _addr(n, "buyer"),
                _addr(n, "carrier"),
                _uint(n, "amount"),
                uint64(_uint(n, "dueDate")),
                _b32(n, "docHash"),
                _uint(n, "nonce"),
                uint64(_uint(n, "deadline"))
            )
        );
    }

    function test_ConfirmByBuyer() public view {
        string memory n = "ConfirmByBuyer";
        _check(n, abi.encode(_uint(n, "obligationId"), _b32(n, "fingerprint"), _b32(n, "docHash"), _addr(n, "buyer"), _uint(n, "nonce"), uint64(_uint(n, "deadline"))));
    }

    function test_ConfirmShipment() public view {
        string memory n = "ConfirmShipment";
        _check(n, abi.encode(_uint(n, "obligationId"), _b32(n, "fingerprint"), _b32(n, "blHash"), _addr(n, "carrier"), _uint(n, "nonce"), uint64(_uint(n, "deadline"))));
    }

    function test_MarkDisputed() public view {
        string memory n = "MarkDisputed";
        _check(n, abi.encode(_uint(n, "obligationId"), _addr(n, "party"), _b32(n, "reasonHash"), _uint(n, "nonce"), uint64(_uint(n, "deadline"))));
    }

    function test_PostOffer() public view {
        string memory n = "PostOffer";
        _check(n, abi.encode(_uint(n, "obligationId"), _b32(n, "sealedOfferHash"), _b32(n, "termsHash"), _addr(n, "financier"), _uint(n, "nonce"), uint64(_uint(n, "deadline"))));
    }

    function test_AcceptOffer() public view {
        string memory n = "AcceptOffer";
        _check(
            n,
            abi.encode(
                _uint(n, "obligationId"),
                _uint(n, "offerId"),
                _b32(n, "termsHash"),
                uint16(_uint(n, "rateBps")),
                uint16(_uint(n, "feeBps")),
                _addr(n, "exporter"),
                _uint(n, "nonce"),
                uint64(_uint(n, "deadline"))
            )
        );
    }

    function test_Draw() public view {
        string memory n = "Draw";
        _check(n, abi.encode(_addr(n, "exporter"), _uint(n, "amount"), _addr(n, "to"), _uint(n, "nonce"), uint64(_uint(n, "deadline"))));
    }

    // ---- v2 intents (change orders 8, 9) ----

    function test_ShareHistory() public view {
        string memory n = "ShareHistory";
        _check(n, abi.encode(_addr(n, "exporter"), _addr(n, "lender"), _b32(n, "packHash"), _uint(n, "nonce"), uint64(_uint(n, "deadline"))));
    }

    function test_CreateProgram() public view {
        string memory n = "CreateProgram";
        bytes memory a = abi.encode(_b32(n, "programId"), _addr(n, "buyer"), _addr(n, "financier"), uint16(_uint(n, "rateBpsPerYear")), _uint(n, "programLimit"));
        bytes memory b = abi.encode(uint16(_uint(n, "maxTenorDays")), _b32(n, "termsHash"), _uint(n, "buyerNonce"), _uint(n, "financierNonce"), uint64(_uint(n, "deadline")));
        _check(n, bytes.concat(a, b));
    }

    function test_ApprovePayables() public view {
        string memory n = "ApprovePayables";
        _check(n, abi.encode(_b32(n, "programId"), _b32(n, "idsHash"), _addr(n, "buyer"), _uint(n, "nonce"), uint64(_uint(n, "deadline"))));
    }

    function test_RequestEarlyPayment() public view {
        string memory n = "RequestEarlyPayment";
        _check(n, abi.encode(_uint(n, "obligationId"), _b32(n, "programId"), _addr(n, "supplier"), _uint(n, "nonce"), uint64(_uint(n, "deadline"))));
    }

    function test_SetRisk() public view {
        string memory n = "SetRisk";
        _check(n, abi.encode(_uint(n, "maxPerExporter"), _uint(n, "maxPerBuyer"), _uint(n, "maxSingle"), _b32(n, "buyersHash"), _uint(n, "riskNonce"), uint64(_uint(n, "deadline"))));
    }

    function test_SetCarriers() public view {
        string memory n = "SetCarriers";
        _check(n, abi.encode(_b32(n, "carriersHash"), _uint(n, "riskNonce"), uint64(_uint(n, "deadline"))));
    }

    function test_Disclose() public view {
        string memory n = "Disclose";
        bytes memory a = abi.encode(_uint(n, "obligationId"), _addr(n, "from"), _addr(n, "to"), _b32(n, "envelopeHash"));
        bytes memory b = abi.encode(uint8(_uint(n, "kind")), _uint(n, "requestId"), _uint(n, "nonce"), uint64(_uint(n, "deadline")));
        _check(n, bytes.concat(a, b));
    }

    function test_RequestFullPack() public view {
        string memory n = "RequestFullPack";
        _check(n, abi.encode(_uint(n, "obligationId"), _addr(n, "requester"), _b32(n, "reasonHash"), _uint(n, "nonce"), uint64(_uint(n, "deadline"))));
    }

    // ---- v3 intents ----

    function test_ConfirmDelivery() public view {
        string memory n = "ConfirmDelivery";
        _check(n, abi.encode(_uint(n, "obligationId"), _b32(n, "fingerprint"), _b32(n, "podHash"), _addr(n, "carrier"), _uint(n, "nonce"), uint64(_uint(n, "deadline"))));
    }

    function test_IssueCreditNote() public view {
        string memory n = "IssueCreditNote";
        _check(n, abi.encode(_uint(n, "obligationId"), _uint(n, "amount"), _b32(n, "reasonHash"), _uint(n, "sellerNonce"), _uint(n, "buyerNonce"), uint64(_uint(n, "deadline"))));
    }

    function test_ResolveDispute() public view {
        string memory n = "ResolveDispute";
        bytes memory a = abi.encode(_uint(n, "obligationId"), uint8(_uint(n, "outcome")), _uint(n, "amountAdjust"), _b32(n, "resolutionHash"));
        bytes memory b = abi.encode(_uint(n, "sellerNonce"), _uint(n, "buyerNonce"), uint64(_uint(n, "deadline")));
        _check(n, bytes.concat(a, b));
    }

    function test_AcceptSyndicate() public view {
        string memory n = "AcceptSyndicate";
        _check(n, abi.encode(_uint(n, "obligationId"), _b32(n, "revealsHash"), _addr(n, "exporter"), _uint(n, "nonce"), uint64(_uint(n, "deadline"))));
    }

    function test_irn_feeds_the_fingerprint_after_normalisation() public view {
        bytes32 a = vm.parseJsonBytes32(json, ".fingerprints['INV-003 irn']");
        bytes32 b = vm.parseJsonBytes32(json, ".fingerprints['INV-003 IRN']");
        bytes32 c = vm.parseJsonBytes32(json, ".fingerprints['INV-003']");
        assertEq(a, b, "IRN normalised (trim, upper-case)");
        assertTrue(a != c, "with vs without IRN differ");
    }

    function test_fingerprint_normalisation_vectors() public view {
        bytes32 a = vm.parseJsonBytes32(json, ".fingerprints['INV-001 ']");
        bytes32 b = vm.parseJsonBytes32(json, ".fingerprints['inv-001']");
        bytes32 c = vm.parseJsonBytes32(json, ".fingerprints['INV-002']");
        assertEq(a, b, "INV-001 vs inv-001");
        assertTrue(a != c, "different invoice must differ");
    }
}
