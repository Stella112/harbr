// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test, console} from "forge-std/Test.sol";

/// @notice Checks whether a Foundry fork of Diana executes QoreChain's custom precompiles. Opt-in:
///   HARBR_FORK=true forge test --match-contract ForkPrecompileCheck --fork-url diana -vv
/// RELAYER (0xdad7…Fd6B) has a registered ML-DSA-87 key on chain (spike S4), so the real precompile answers
/// registered=true. If the fork's local EVM lacks the precompile, the call returns empty data.
contract ForkPrecompileCheckTest is Test {
    address constant PQC_KEY_STATUS = 0x0000000000000000000000000000000000000a02;
    address constant RELAYER = 0xdad74F947a76C30dEa4aAB69c95BF56E2fd9Fd6B;

    function test_fork_keystatus_precompile() public {
        if (!vm.envOr("HARBR_FORK", false)) return; // skipped in the normal (offline) run
        (bool ok, bytes memory ret) = PQC_KEY_STATUS.staticcall(abi.encodeWithSignature("pqcKeyStatus(address)", RELAYER));
        console.log("call ok:", ok);
        console.log("return bytes:", ret.length);
        console.log("code size at 0x0a02:", PQC_KEY_STATUS.code.length);
    }
}
