// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";

/// @notice Spike S10: Solidity recomputes the HARBR intent digest from fixtures/vectors.json
///         (written by spikes/lab/s10-vectors.ts with viem) and must match byte for byte.
contract S10EncodingTest is Test {
    string json;

    function setUp() public {
        json = vm.readFile(string.concat(vm.projectRoot(), "/../fixtures/vectors.json"));
    }

    function test_typehash_matches_ts() public view {
        bytes32 th = keccak256(bytes(vm.parseJsonString(json, ".typeString")));
        assertEq(th, vm.parseJsonBytes32(json, ".typehash"));
    }

    function test_fingerprint_normalised_matches_ts() public view {
        // invoice number normalised in TS: " inv-001 " -> "INV-001"
        assertEq(vm.parseJsonString(json, ".fingerprintInputs.invoiceNumberNorm"), "INV-001");
        bytes32 fp = keccak256(
            abi.encode(
                keccak256("SELLER-ID-FICTIONAL"),
                keccak256("BUYER-ID-FICTIONAL"),
                "INV-001",
                uint256(10_000_000),
                "USD",
                "2026-11-30"
            )
        );
        assertEq(fp, vm.parseJsonBytes32(json, ".fields.fingerprint"));
    }

    function test_digest_matches_ts() public view {
        bytes32 typehash = keccak256(bytes(vm.parseJsonString(json, ".typeString")));
        bytes32 structHash = keccak256(
            abi.encode(
                typehash,
                vm.parseJsonBytes32(json, ".fields.fingerprint"),
                vm.parseJsonAddress(json, ".fields.exporter"),
                vm.parseJsonAddress(json, ".fields.buyer"),
                vm.parseJsonAddress(json, ".fields.carrier"),
                vm.parseJsonUint(json, ".fields.amount"),
                uint64(vm.parseJsonUint(json, ".fields.dueDate")),
                vm.parseJsonBytes32(json, ".fields.docHash"),
                vm.parseJsonUint(json, ".fields.nonce"),
                uint64(vm.parseJsonUint(json, ".fields.deadline"))
            )
        );
        assertEq(structHash, vm.parseJsonBytes32(json, ".structHash"), "structHash");

        bytes32 digest = keccak256(
            abi.encode(
                keccak256("HARBR"),
                vm.parseJsonUint(json, ".chainId"),
                vm.parseJsonAddress(json, ".verifyingContract"),
                typehash,
                structHash
            )
        );
        assertEq(digest, vm.parseJsonBytes32(json, ".digest"), "digest");
    }
}
