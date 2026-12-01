// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

// Pulls HARBR's unit-test stand-ins for the QoreChain PQC precompiles (contracts/test/utils/Mocks.sol) into this
// build so the ERC-3643 tests can vm.etch them. Real ML-DSA-87 runs on Diana (scripts/erc3643-deploy.ts).
import {MockPQCVerify, MockPQCKeyStatus} from "harbr-test/utils/Mocks.sol";
