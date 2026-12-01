// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.28;

// Pulls the QoreChain Asset Kit's guard and ERC-3643 compliance module (Apache-2.0, used unmodified) into this
// project's build so their artifacts exist for deployment, as the Asset Kit's own TrexSuiteDeployer does.
import {QoreChainHybridHolderGuard} from "asset-kit/guard/QoreChainHybridHolderGuard.sol";
import {QoreChainHybridHolderModule} from "asset-kit/erc3643/QoreChainHybridHolderModule.sol";
