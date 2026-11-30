// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice Unit-test stand-in for the QoreChain pqcVerify precompile (0x…0a01), placed with vm.etch.
///         A "signature" is valid iff it equals keccak256(abi.encode(pubkey, message)). Real ML-DSA-87 is
///         exercised on testnet (spike S2/S6 and the P3 live test); Foundry's EVM does not implement it.
contract MockPQCVerify {
    fallback(bytes calldata data) external returns (bytes memory) {
        (bytes memory pubkey, bytes memory sig, bytes memory message) = abi.decode(data[4:], (bytes, bytes, bytes));
        bool ok = sig.length == 32 && bytes32(sig) == keccak256(abi.encode(pubkey, message));
        return abi.encode(ok);
    }
}

/// @notice Unit-test stand-in for pqcKeyStatus (0x…0a02): a settable key table.
contract MockPQCKeyStatus {
    struct K {
        bool registered;
        uint8 algorithmId;
        bytes pubkey;
        bool possessionProven;
    }

    mapping(address => K) internal keys;

    function set(address a, bool registered, uint8 algorithmId, bytes calldata pubkey, bool possessionProven) external {
        keys[a] = K(registered, algorithmId, pubkey, possessionProven);
    }

    function pqcKeyStatus(address a) external view returns (bool, uint8, bytes memory, bool) {
        K memory k = keys[a];
        return (k.registered, k.algorithmId, k.pubkey, k.possessionProven);
    }
}

/// @notice SIMULATED test token (6 decimals like fUSD). Tests only; the demo uses real fUSD.
contract MockERC20 {
    string public constant name = "HARBR Test USD (simulated, tests only)";
    string public constant symbol = "tUSD";
    uint8 public constant decimals = 6;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
    }

    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount;
        return true;
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        balanceOf[msg.sender] -= amount;
        balanceOf[to] += amount;
        return true;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        allowance[from][msg.sender] -= amount;
        balanceOf[from] -= amount;
        balanceOf[to] += amount;
        return true;
    }
}
