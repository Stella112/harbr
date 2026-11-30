// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

// src/HarbrTestUSD.sol

/// @title HarbrTestUSD — SIMULATED test stablecoin for the HARBR demo (testnet only, no value)
/// @notice Labelled test token, as allowed by the build prompt (must-have 6: "fUSD (or a labelled test token)").
///         Used because faucet fUSD could not be converted from its bank denom to an ERC-20 balance on Diana
///         (MsgConvertCoin fails with "failed to retrieve balance: EVM call unexpected error"; OPEN_QUESTIONS Q7).
///         6 decimals like fUSD; 1 hUSD represents $1 of the worked example. Only the minter (the deployer, the
///         RELAYER demo key) can mint. Not a token launch: no sale, no value, testnet only.
contract HarbrTestUSD {
    string public constant name = "HARBR Test USD (simulated)";
    string public constant symbol = "hUSD";
    uint8 public constant decimals = 6;
    bool public constant SIMULATED = true;

    address public immutable minter;
    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);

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

    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount;
        emit Approval(msg.sender, spender, amount);
        return true;
    }

    function transfer(address to, uint256 amount) external returns (bool) {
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

    function _move(address from, address to, uint256 amount) internal {
        if (to == address(0)) revert ZeroAddress();
        uint256 b = balanceOf[from];
        if (b < amount) revert InsufficientBalance();
        balanceOf[from] = b - amount;
        balanceOf[to] += amount;
        emit Transfer(from, to, amount);
    }
}

