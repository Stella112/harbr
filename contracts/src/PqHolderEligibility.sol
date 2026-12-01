// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IHolderEligibility} from "./vendor/asset-kit/interfaces/IHolderEligibility.sol";

/// @title PqHolderEligibility — who may hold HARBR pool shares
/// @notice Eligible = the account has an ML-DSA-87 key registered on chain with proven possession
///         (pqcKeyStatus at 0x…0a02, same check as PQAuth). Fails closed if the precompile is inactive.
///         Plugs into the Asset Kit vault's IHolderEligibility hook.
contract PqHolderEligibility is IHolderEligibility {
    address internal constant PQC_KEY_STATUS = 0x0000000000000000000000000000000000000a02;

    function isEligible(address account) external view returns (bool) {
        (bool ok, bytes memory ret) =
            PQC_KEY_STATUS.staticcall(abi.encodeWithSignature("pqcKeyStatus(address)", account));
        if (!ok || ret.length < 128) return false;
        (bool registered, uint8 algorithmId,, bool possessionProven) = abi.decode(ret, (bool, uint8, bytes, bool));
        return registered && algorithmId == 1 && possessionProven;
    }
}
