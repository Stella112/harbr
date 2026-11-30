// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title PQProbe — Phase 0 spike S2/S6 (evidence only, not a HARBR product contract)
/// @notice Calls the QoreChain pqcVerify precompile and records the result and gas used.
/// @dev Interface from https://docs.qorechain.io/developer-guide/evm-precompiles (IQorePQC.sol):
///      function pqcVerify(bytes pubkey, bytes signature, bytes message) external view returns (bool valid);
///      Gas 25,000 + 8/byte of input. An inactive precompile returns empty data with success, so the
///      return length is checked (same page).
contract PQProbe {
    address internal constant PQC_VERIFY = 0x0000000000000000000000000000000000000a01;

    event Probed(address indexed caller, bool ok, uint256 precompileGas, bytes32 messageHash);

    bool public lastOk;
    uint256 public probes;

    function verify(bytes calldata pubkey, bytes calldata signature, bytes calldata message)
        public
        view
        returns (bool ok, uint256 gasUsed)
    {
        uint256 g0 = gasleft();
        (bool success, bytes memory ret) =
            PQC_VERIFY.staticcall(abi.encodeWithSignature("pqcVerify(bytes,bytes,bytes)", pubkey, signature, message));
        gasUsed = g0 - gasleft();
        ok = success && ret.length == 32 && abi.decode(ret, (bool));
    }

    /// @notice State-changing probe so the call is a real transaction with a hash (used through a scoped window).
    function probe(bytes calldata pubkey, bytes calldata signature, bytes calldata message) external returns (bool ok) {
        uint256 gasUsed;
        (ok, gasUsed) = verify(pubkey, signature, message);
        lastOk = ok;
        probes++;
        emit Probed(msg.sender, ok, gasUsed, keccak256(message));
    }
}
