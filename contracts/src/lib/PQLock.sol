// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title PQLock — refuse classical-only token moves from accounts that hold a post-quantum key (v5, Q-Day drill W1)
/// @notice On QoreChain an account with a registered ML-DSA key can still send EVM transactions signed only with its
///         classical secp256k1 key while one of its EVM windows is open. The Q-Day drill (docs/QDAY_DRILL.md, W1)
///         raced such a window and moved the holder's hUSD. Contracts that hold value therefore refuse classical
///         transfer/approve/redeem from a keyed EOA and offer an ML-DSA-authorised route instead (…PQ functions).
/// @dev Reads pqcKeyStatus (0x…0a02, docs.qorechain.io/developer-guide/evm-precompiles). Contracts (code size > 0)
///      are never keyed. Fail-closed: if the precompile call fails or returns short data, an EOA counts as keyed, so
///      the classical route is refused and only the ML-DSA route (which itself fails closed) remains.
library PQLock {
    address internal constant PQC_KEY_STATUS = 0x0000000000000000000000000000000000000a02;

    error UsePQRoute(address account);

    function isKeyedEOA(address a) internal view returns (bool) {
        if (a.code.length != 0) return false;
        (bool ok, bytes memory ret) = PQC_KEY_STATUS.staticcall(abi.encodeWithSignature("pqcKeyStatus(address)", a));
        if (!ok || ret.length < 128) return true; // fail closed
        (bool registered,,,) = abi.decode(ret, (bool, uint8, bytes, bool));
        return registered;
    }

    function requireClassicalAllowed(address a) internal view {
        if (isKeyedEOA(a)) revert UsePQRoute(a);
    }
}
