// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {PQAuth} from "./PQAuth.sol";
import {PQLock} from "./lib/PQLock.sol";

/// @title HarbrTestUSD — SIMULATED test stablecoin for the HARBR demo (testnet only, no value)
/// @notice Labelled test token, as allowed by the build prompt (must-have 6: "fUSD (or a labelled test token)").
///         Used because faucet fUSD could not be converted from its bank denom to an ERC-20 balance on Diana
///         (MsgConvertCoin fails with "failed to retrieve balance: EVM call unexpected error"; OPEN_QUESTIONS Q7).
///         6 decimals like fUSD; 1 hUSD represents $1 of the worked example. Only the minter (the deployer, the
///         RELAYER demo key) can mint. Not a token launch: no sale, no value, testnet only.
///
///         v5 (Q-Day drill, docs/QDAY_DRILL.md): token moves are authorised by ML-DSA-87, never by a classical key alone.
///         - receiveWithPQAuth: a HARBR contract pulls `value` from `from` to ITSELF (msg.sender) with `from`'s ML-DSA
///           signature over (from, to = msg.sender, value, purpose, nonce, deadline). Only the named receiver can use
///           a signature (EIP-3009 "receive" pattern, so front-running cannot redirect it), and `purpose` binds it to
///           one action (e.g. paying one obligation).
///         - transferPQ: send hUSD to anyone with an ML-DSA signature; anyone may deliver it (relayer or own account).
///         - transfer and approve refuse a sender that is an EOA with a registered ML-DSA key (PQLock.UsePQRoute):
///           a stolen secp256k1 key cannot move this account's tokens even inside the holder's own EVM window.
contract HarbrTestUSD is PQAuth {
    string public constant name = "HARBR Test USD (simulated)";
    string public constant symbol = "hUSD";
    uint8 public constant decimals = 6;
    bool public constant SIMULATED = true;

    // Must equal packages/pq INTENT_TYPES (locked by test/IntentTypehashes.t.sol).
    bytes32 public constant RECEIVE_TYPEHASH = keccak256(
        "ReceiveWithAuthorization(address from,address to,uint256 value,bytes32 purpose,uint256 nonce,uint64 deadline)"
    );
    bytes32 public constant TRANSFER_TYPEHASH =
        keccak256("TokenTransfer(address from,address to,uint256 value,uint256 nonce,uint64 deadline)");

    address public immutable minter;
    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);
    event PQAuthorized(address indexed from, address indexed to, uint256 value, bytes32 purpose);

    error NotMinter();
    error InsufficientBalance();
    error InsufficientAllowance();
    error ZeroAddress();

    constructor() {
        minter = msg.sender;
    }

    function mint(address to, uint256 amount) external {
        if (msg.sender != minter) revert NotMinter();
        if (to == address(0)) revert ZeroAddress();
        totalSupply += amount;
        balanceOf[to] += amount;
        emit Transfer(address(0), to, amount);
    }

    // ---------------------------------------------------------------- classical (contracts and unkeyed accounts only)

    function approve(address spender, uint256 amount) external returns (bool) {
        PQLock.requireClassicalAllowed(msg.sender);
        allowance[msg.sender][spender] = amount;
        emit Approval(msg.sender, spender, amount);
        return true;
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        PQLock.requireClassicalAllowed(msg.sender);
        _move(msg.sender, to, amount);
        return true;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        uint256 a = allowance[from][msg.sender];
        if (a < amount) revert InsufficientAllowance();
        if (a != type(uint256).max) allowance[from][msg.sender] = a - amount;
        _move(from, to, amount);
        return true;
    }

    // ---------------------------------------------------------------- ML-DSA-87 authorised

    /// @notice Pull `value` from `from` to the caller, authorised by `from`'s ML-DSA signature for this caller and purpose.
    function receiveWithPQAuth(address from, uint256 value, bytes32 purpose, uint256 nonce, uint64 deadline, bytes calldata sig)
        external
    {
        bytes32 structHash = keccak256(abi.encode(RECEIVE_TYPEHASH, from, msg.sender, value, purpose, nonce, deadline));
        _authorize(from, RECEIVE_TYPEHASH, structHash, nonce, deadline, sig);
        _move(from, msg.sender, value);
        emit PQAuthorized(from, msg.sender, value, purpose);
    }

    /// @notice Move `value` from `from` to `to`, authorised by `from`'s ML-DSA signature. Anyone may deliver it.
    function transferPQ(address from, address to, uint256 value, uint256 nonce, uint64 deadline, bytes calldata sig) external {
        bytes32 structHash = keccak256(abi.encode(TRANSFER_TYPEHASH, from, to, value, nonce, deadline));
        _authorize(from, TRANSFER_TYPEHASH, structHash, nonce, deadline, sig);
        _move(from, to, value);
        emit PQAuthorized(from, to, value, bytes32(0));
    }

    function _move(address from, address to, uint256 amount) internal {
        if (to == address(0)) revert ZeroAddress();
        uint256 b = balanceOf[from];
        if (b < amount) revert InsufficientBalance();
        balanceOf[from] = b - amount;
        balanceOf[to] += amount;
        emit Transfer(from, to, amount);
    }
}
