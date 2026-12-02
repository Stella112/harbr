// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice Minimal ERC-20 surface HARBR uses (fUSD on Diana: 0x97143B771D34ddb9130b807b135Ae675A5a963CA, 6 decimals).
interface IERC20Min {
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
    function balanceOf(address who) external view returns (uint256);
    /// @notice v5 HarbrTestUSD: pull `value` from `from` to the caller with `from`'s ML-DSA-87 signature.
    function receiveWithPQAuth(address from, uint256 value, bytes32 purpose, uint256 nonce, uint64 deadline, bytes calldata sig)
        external;
}

/// @notice Transfers that revert unless the token call succeeds and returns true or nothing.
library SafeToken {
    error TokenTransferFailed(address token);

    function safeTransfer(IERC20Min token, address to, uint256 amount) internal {
        if (amount == 0) return;
        (bool ok, bytes memory ret) = address(token).call(abi.encodeCall(IERC20Min.transfer, (to, amount)));
        _check(token, ok, ret);
    }

    function safeTransferFrom(IERC20Min token, address from, address to, uint256 amount) internal {
        if (amount == 0) return;
        (bool ok, bytes memory ret) = address(token).call(abi.encodeCall(IERC20Min.transferFrom, (from, to, amount)));
        _check(token, ok, ret);
    }

    function _check(IERC20Min token, bool ok, bytes memory ret) private view {
        if (!ok || address(token).code.length == 0 || (ret.length != 0 && !abi.decode(ret, (bool)))) {
            revert TokenTransferFailed(address(token));
        }
    }
}
