// SPDX-License-Identifier: MIT
// =====================================================================================================================
// HARBR v3 — quantum-safe trade finance on QoreChain Diana testnet (chain 9800). STAGE 2 AUDIT SOURCE (complete, compiles stand-alone).
// Commit d289c55f2e113f466b343a2632624dbe65fb255b. Solidity 0.8.28, optimizer 200, via_ir, EVM cancun.
// Deployed on Diana (2026-12-01T19:41:48.414Z):
//   HarbrTestUSD           0x59649FA502a70AFE1f4FF9a921f52606fd876779
//   KeyBinding             0x382cEB3548f20579Ae2925fb8Aef6Ff7300974A8
//   PqHolderEligibility    0x9Ffb3ae397a553d7F63B9e7826c4d6d5C93aa82b
//   NaiveInvoiceRegistry   0x3D7Dd0E64c3E602aa2aC211AeF82C40Cbb882D9c
//   CreditHistory          0x0E01d6BE4c5A7856E4f253677777da34f42fDe2c
//   ObligationRegistry     0x872591FF77C005039b9c4f0bAd446788718c2e63
//   OfferBook              0xe93F84F7f6D3212080602d3370B661b273748B26
//   PoolCommittee          0x30c1014062003578c6B6bDdA0Efdd8e4d5b01093
//   HarbrPoolVault         0x54d29F8e6a07fab11AF657ad528608B270653aB2
//   CollateralController   0x68a1605552F74B88BbBB49069d3B17EA8942cA72
//   BuyerProgram           0xc47146040fC94ceDC02259A3686aE31BB781c8e7
//   Lockbox                0x6D0509bf468Ab75C4009B056d47a29B1CE296FBF
//   DisclosureLog          0x3a5563ACa1C546E64493d6dB60f9a470086047Ff
// Design notes for the reviewer:
//  - Authorisation is ML-DSA-87 (FIPS 204), NOT msg.sender: signed intents are relayed; PQAuth reads the signer's key
//    from the pqcKeyStatus precompile (0x0A02; registered, algorithm 1, possessionProven) and verifies with pqcVerify
//    (0x0A01). An inactive precompile (empty return) fails closed. Nonces sequential per signer; deadlines checked.
//  - Token holders act directly (fund, pay, deposit, redeem): msg.sender is the token owner by necessity.
//  - No admin after deploy: each wire() is deployer-only and one-time. Nothing is upgradeable.
//  - HarbrTestUSD is a SIMULATED test token (testnet only). NaiveInvoiceRegistry is a DELIBERATELY INSECURE weak
//    control used only for a side-by-side demo; it holds no funds.
//  - Stages 1 and 2 (2026-12-01) and their regression tests: docs/AUDIT.md. v3 adds credit notes, two-party dispute
//    resolution, carrier delivery, 60/40 syndication, PoolCommittee, and (appended) the ERC-3643 MultisigAgent.
//  - OpenZeppelin Contracts v5.5.0 (commit fcbae5394ae8ad52d8e580a3477db99814b9d565) is used unchanged; included in full
//    below. The Asset Kit vault (Apache-2.0) is vendored unchanged.
// =====================================================================================================================
pragma solidity =0.8.28;

// lib/openzeppelin-contracts/contracts/utils/Context.sol

// OpenZeppelin Contracts (last updated v5.0.1) (utils/Context.sol)

/**
 * @dev Provides information about the current execution context, including the
 * sender of the transaction and its data. While these are generally available
 * via msg.sender and msg.data, they should not be accessed in such a direct
 * manner, since when dealing with meta-transactions the account sending and
 * paying for execution may not be the actual sender (as far as an application
 * is concerned).
 *
 * This contract is only required for intermediate, library-like contracts.
 */
abstract contract Context {
    function _msgSender() internal view virtual returns (address) {
        return msg.sender;
    }

    function _msgData() internal view virtual returns (bytes calldata) {
        return msg.data;
    }

    function _contextSuffixLength() internal view virtual returns (uint256) {
        return 0;
    }
}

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

// lib/openzeppelin-contracts/contracts/utils/introspection/IERC165.sol

// OpenZeppelin Contracts (last updated v5.4.0) (utils/introspection/IERC165.sol)

/**
 * @dev Interface of the ERC-165 standard, as defined in the
 * https://eips.ethereum.org/EIPS/eip-165[ERC].
 *
 * Implementers can declare support of contract interfaces, which can then be
 * queried by others ({ERC165Checker}).
 *
 * For an implementation, see {ERC165}.
 */
interface IERC165 {
    /**
     * @dev Returns true if this contract implements the interface defined by
     * `interfaceId`. See the corresponding
     * https://eips.ethereum.org/EIPS/eip-165#how-interfaces-are-identified[ERC section]
     * to learn more about how these ids are created.
     *
     * This function call must use less than 30 000 gas.
     */
    function supportsInterface(bytes4 interfaceId) external view returns (bool);
}

// lib/openzeppelin-contracts/contracts/token/ERC20/IERC20.sol

// OpenZeppelin Contracts (last updated v5.4.0) (token/ERC20/IERC20.sol)

/**
 * @dev Interface of the ERC-20 standard as defined in the ERC.
 */
interface IERC20 {
    /**
     * @dev Emitted when `value` tokens are moved from one account (`from`) to
     * another (`to`).
     *
     * Note that `value` may be zero.
     */
    event Transfer(address indexed from, address indexed to, uint256 value);

    /**
     * @dev Emitted when the allowance of a `spender` for an `owner` is set by
     * a call to {approve}. `value` is the new allowance.
     */
    event Approval(address indexed owner, address indexed spender, uint256 value);

    /**
     * @dev Returns the value of tokens in existence.
     */
    function totalSupply() external view returns (uint256);

    /**
     * @dev Returns the value of tokens owned by `account`.
     */
    function balanceOf(address account) external view returns (uint256);

    /**
     * @dev Moves a `value` amount of tokens from the caller's account to `to`.
     *
     * Returns a boolean value indicating whether the operation succeeded.
     *
     * Emits a {Transfer} event.
     */
    function transfer(address to, uint256 value) external returns (bool);

    /**
     * @dev Returns the remaining number of tokens that `spender` will be
     * allowed to spend on behalf of `owner` through {transferFrom}. This is
     * zero by default.
     *
     * This value changes when {approve} or {transferFrom} are called.
     */
    function allowance(address owner, address spender) external view returns (uint256);

    /**
     * @dev Sets a `value` amount of tokens as the allowance of `spender` over the
     * caller's tokens.
     *
     * Returns a boolean value indicating whether the operation succeeded.
     *
     * IMPORTANT: Beware that changing an allowance with this method brings the risk
     * that someone may use both the old and the new allowance by unfortunate
     * transaction ordering. One possible solution to mitigate this race
     * condition is to first reduce the spender's allowance to 0 and set the
     * desired value afterwards:
     * https://github.com/ethereum/EIPs/issues/20#issuecomment-263524729
     *
     * Emits an {Approval} event.
     */
    function approve(address spender, uint256 value) external returns (bool);

    /**
     * @dev Moves a `value` amount of tokens from `from` to `to` using the
     * allowance mechanism. `value` is then deducted from the caller's
     * allowance.
     *
     * Returns a boolean value indicating whether the operation succeeded.
     *
     * Emits a {Transfer} event.
     */
    function transferFrom(address from, address to, uint256 value) external returns (bool);
}

// src/vendor/asset-kit/interfaces/IHolderEligibility.sol

/// @title IHolderEligibility
/// @notice A policy that says whether an address may hold a restricted asset or vault share.
interface IHolderEligibility {
    function isEligible(address account) external view returns (bool);
}

// lib/openzeppelin-contracts/contracts/utils/LowLevelCall.sol

// OpenZeppelin Contracts (last updated v5.5.0) (utils/LowLevelCall.sol)

/**
 * @dev Library of low level call functions that implement different calling strategies to deal with the return data.
 *
 * WARNING: Using this library requires an advanced understanding of Solidity and how the EVM works. It is recommended
 * to use the {Address} library instead.
 */
library LowLevelCall {
    /// @dev Performs a Solidity function call using a low level `call` and ignoring the return data.
    function callNoReturn(address target, bytes memory data) internal returns (bool success) {
        return callNoReturn(target, 0, data);
    }

    /// @dev Same as {callNoReturn}, but allows to specify the value to be sent in the call.
    function callNoReturn(address target, uint256 value, bytes memory data) internal returns (bool success) {
        assembly ("memory-safe") {
            success := call(gas(), target, value, add(data, 0x20), mload(data), 0x00, 0x00)
        }
    }

    /// @dev Performs a Solidity function call using a low level `call` and returns the first 64 bytes of the result
    /// in the scratch space of memory. Useful for functions that return a tuple of single-word values.
    ///
    /// WARNING: Do not assume that the results are zero if `success` is false. Memory can be already allocated
    /// and this function doesn't zero it out.
    function callReturn64Bytes(
        address target,
        bytes memory data
    ) internal returns (bool success, bytes32 result1, bytes32 result2) {
        return callReturn64Bytes(target, 0, data);
    }

    /// @dev Same as {callReturnBytes32Pair}, but allows to specify the value to be sent in the call.
    function callReturn64Bytes(
        address target,
        uint256 value,
        bytes memory data
    ) internal returns (bool success, bytes32 result1, bytes32 result2) {
        assembly ("memory-safe") {
            success := call(gas(), target, value, add(data, 0x20), mload(data), 0x00, 0x40)
            result1 := mload(0x00)
            result2 := mload(0x20)
        }
    }

    /// @dev Performs a Solidity function call using a low level `staticcall` and ignoring the return data.
    function staticcallNoReturn(address target, bytes memory data) internal view returns (bool success) {
        assembly ("memory-safe") {
            success := staticcall(gas(), target, add(data, 0x20), mload(data), 0x00, 0x00)
        }
    }

    /// @dev Performs a Solidity function call using a low level `staticcall` and returns the first 64 bytes of the result
    /// in the scratch space of memory. Useful for functions that return a tuple of single-word values.
    ///
    /// WARNING: Do not assume that the results are zero if `success` is false. Memory can be already allocated
    /// and this function doesn't zero it out.
    function staticcallReturn64Bytes(
        address target,
        bytes memory data
    ) internal view returns (bool success, bytes32 result1, bytes32 result2) {
        assembly ("memory-safe") {
            success := staticcall(gas(), target, add(data, 0x20), mload(data), 0x00, 0x40)
            result1 := mload(0x00)
            result2 := mload(0x20)
        }
    }

    /// @dev Performs a Solidity function call using a low level `delegatecall` and ignoring the return data.
    function delegatecallNoReturn(address target, bytes memory data) internal returns (bool success) {
        assembly ("memory-safe") {
            success := delegatecall(gas(), target, add(data, 0x20), mload(data), 0x00, 0x00)
        }
    }

    /// @dev Performs a Solidity function call using a low level `delegatecall` and returns the first 64 bytes of the result
    /// in the scratch space of memory. Useful for functions that return a tuple of single-word values.
    ///
    /// WARNING: Do not assume that the results are zero if `success` is false. Memory can be already allocated
    /// and this function doesn't zero it out.
    function delegatecallReturn64Bytes(
        address target,
        bytes memory data
    ) internal returns (bool success, bytes32 result1, bytes32 result2) {
        assembly ("memory-safe") {
            success := delegatecall(gas(), target, add(data, 0x20), mload(data), 0x00, 0x40)
            result1 := mload(0x00)
            result2 := mload(0x20)
        }
    }

    /// @dev Returns the size of the return data buffer.
    function returnDataSize() internal pure returns (uint256 size) {
        assembly ("memory-safe") {
            size := returndatasize()
        }
    }

    /// @dev Returns a buffer containing the return data from the last call.
    function returnData() internal pure returns (bytes memory result) {
        assembly ("memory-safe") {
            result := mload(0x40)
            mstore(result, returndatasize())
            returndatacopy(add(result, 0x20), 0x00, returndatasize())
            mstore(0x40, add(result, add(0x20, returndatasize())))
        }
    }

    /// @dev Revert with the return data from the last call.
    function bubbleRevert() internal pure {
        assembly ("memory-safe") {
            let fmp := mload(0x40)
            returndatacopy(fmp, 0x00, returndatasize())
            revert(fmp, returndatasize())
        }
    }

    function bubbleRevert(bytes memory returndata) internal pure {
        assembly ("memory-safe") {
            revert(add(returndata, 0x20), mload(returndata))
        }
    }
}

// src/NaiveInvoiceRegistry.sol

/// @title NaiveInvoiceRegistry — WEAK CONTROL, deliberately insecure (change order 8.2.4)
/// @notice Shows what HARBR prevents. No fingerprint check, no ML-DSA signatures, trusts msg.sender: the same
///         invoice can be registered again under a new id and financed twice by two financiers. Never use it for
///         anything but the side-by-side comparison in the demo.
contract NaiveInvoiceRegistry {
    string public constant LABEL = "WEAK CONTROL: no duplicate check, trusts msg.sender";

    struct Invoice {
        address submitter;
        string invoiceNumber;
        uint256 amount;
        address financier;
    }

    uint256 public invoiceCount;
    mapping(uint256 => Invoice) public invoices;

    event InvoiceRegistered(uint256 indexed id, address indexed submitter, string invoiceNumber, uint256 amount);
    event InvoiceFinanced(uint256 indexed id, address indexed financier, string invoiceNumber, uint256 amount);

    error AlreadyFinanced(uint256 id);
    error UnknownInvoice(uint256 id);

    function register(string calldata invoiceNumber, uint256 amount) external returns (uint256 id) {
        id = ++invoiceCount;
        invoices[id] = Invoice(msg.sender, invoiceNumber, amount, address(0));
        emit InvoiceRegistered(id, msg.sender, invoiceNumber, amount);
    }

    function finance(uint256 id) external {
        Invoice storage inv = invoices[id];
        if (inv.submitter == address(0)) revert UnknownInvoice(id);
        if (inv.financier != address(0)) revert AlreadyFinanced(id);
        inv.financier = msg.sender;
        emit InvoiceFinanced(id, msg.sender, inv.invoiceNumber, inv.amount);
    }
}

// src/PQAuth.sol

/// @title PQAuth — ML-DSA-87 authorisation for HARBR intents
/// @notice Every sensitive action carries an app-level ML-DSA-87 signature; EVM transactions themselves are
///         classically signed and submitted by a relayer (prompt §5).
/// @dev Precompiles (https://docs.qorechain.io/developer-guide/evm-precompiles, read 2026-11-30):
///        0x…0a01 pqcVerify(bytes pubkey, bytes signature, bytes message) view returns (bool valid)
///                gas 25,000 + 8/byte; measured ~108.6k in-contract on testnet (spike S2/S6)
///        0x…0a02 pqcKeyStatus(address) view returns (bool registered, uint8 algorithmId, bytes pubkey,
///                bool possessionProven); algorithmId 1 = ML-DSA-87. Docs: rely on a key only when
///                possessionProven. An inactive precompile returns empty data with success: treated as failure.
///      The signer's key is ALWAYS read from the chain's registry (0x…0a02), never taken from calldata.
///      Digest (identical to packages/pq intentDigest, locked by test/IntentVectors.t.sol):
///        keccak256(abi.encode(keccak256("HARBR"), block.chainid, address(this), TYPEHASH, structHash))
abstract contract PQAuth {
    address internal constant PQC_VERIFY = 0x0000000000000000000000000000000000000a01;
    address internal constant PQC_KEY_STATUS = 0x0000000000000000000000000000000000000a02;
    uint8 internal constant ALG_ML_DSA_87 = 1;
    bytes32 public constant NAME_HASH = keccak256("HARBR");

    /// @notice Next expected nonce per signer (sequential, per contract).
    mapping(address => uint256) public nonces;

    error BadSignature();
    error KeyNotRegistered(address signer);
    error PossessionNotProven(address signer);
    error WrongNonce(address signer, uint256 expected, uint256 got);
    error Expired(uint64 deadline);

    /// @notice The 32-byte message a signer signs for `structHash` of intent `typehash` on this contract.
    function intentDigest(bytes32 typehash, bytes32 structHash) public view returns (bytes32) {
        return keccak256(abi.encode(NAME_HASH, block.chainid, address(this), typehash, structHash));
    }

    /// @dev Deadline, then nonce, then ML-DSA signature against the signer's registered key. Reverts on failure.
    function _authorize(
        address signer,
        bytes32 typehash,
        bytes32 structHash,
        uint256 nonce,
        uint64 deadline,
        bytes calldata sig
    ) internal {
        _authorizeWithKey(signer, _registeredKey(signer), typehash, structHash, nonce, deadline, sig);
    }

    function _authorizeWithKey(
        address signer,
        bytes memory pubkey,
        bytes32 typehash,
        bytes32 structHash,
        uint256 nonce,
        uint64 deadline,
        bytes calldata sig
    ) internal {
        if (block.timestamp > deadline) revert Expired(deadline);
        _useNonce(signer, nonce);
        _verifyPQ(pubkey, intentDigest(typehash, structHash), sig);
    }

    function _useNonce(address signer, uint256 nonce) internal {
        uint256 expected = nonces[signer];
        if (nonce != expected) revert WrongNonce(signer, expected, nonce);
        nonces[signer] = expected + 1;
    }

    /// @dev The ML-DSA-87 key registered on chain for `signer`, with proven possession.
    function _registeredKey(address signer) internal view returns (bytes memory pubkey) {
        (bool ok, bytes memory ret) =
            PQC_KEY_STATUS.staticcall(abi.encodeWithSignature("pqcKeyStatus(address)", signer));
        if (!ok || ret.length < 128) revert KeyNotRegistered(signer);
        bool registered;
        uint8 algorithmId;
        bool possessionProven;
        (registered, algorithmId, pubkey, possessionProven) = abi.decode(ret, (bool, uint8, bytes, bool));
        if (!registered || algorithmId != ALG_ML_DSA_87 || pubkey.length == 0) revert KeyNotRegistered(signer);
        if (!possessionProven) revert PossessionNotProven(signer);
    }

    function _verifyPQ(bytes memory pubkey, bytes32 digest, bytes calldata sig) internal view {
        (bool ok, bytes memory ret) = PQC_VERIFY.staticcall(
            abi.encodeWithSignature("pqcVerify(bytes,bytes,bytes)", pubkey, sig, abi.encodePacked(digest))
        );
        if (!ok || ret.length != 32 || !abi.decode(ret, (bool))) revert BadSignature();
    }
}

// lib/openzeppelin-contracts/contracts/utils/Panic.sol

// OpenZeppelin Contracts (last updated v5.1.0) (utils/Panic.sol)

/**
 * @dev Helper library for emitting standardized panic codes.
 *
 * ```solidity
 * contract Example {
 *      using Panic for uint256;
 *
 *      // Use any of the declared internal constants
 *      function foo() { Panic.GENERIC.panic(); }
 *
 *      // Alternatively
 *      function foo() { Panic.panic(Panic.GENERIC); }
 * }
 * ```
 *
 * Follows the list from https://github.com/ethereum/solidity/blob/v0.8.24/libsolutil/ErrorCodes.h[libsolutil].
 *
 * _Available since v5.1._
 */
// slither-disable-next-line unused-state
library Panic {
    /// @dev generic / unspecified error
    uint256 internal constant GENERIC = 0x00;
    /// @dev used by the assert() builtin
    uint256 internal constant ASSERT = 0x01;
    /// @dev arithmetic underflow or overflow
    uint256 internal constant UNDER_OVERFLOW = 0x11;
    /// @dev division or modulo by zero
    uint256 internal constant DIVISION_BY_ZERO = 0x12;
    /// @dev enum conversion error
    uint256 internal constant ENUM_CONVERSION_ERROR = 0x21;
    /// @dev invalid encoding in storage
    uint256 internal constant STORAGE_ENCODING_ERROR = 0x22;
    /// @dev empty array pop
    uint256 internal constant EMPTY_ARRAY_POP = 0x31;
    /// @dev array out of bounds access
    uint256 internal constant ARRAY_OUT_OF_BOUNDS = 0x32;
    /// @dev resource error (too large allocation or too large array)
    uint256 internal constant RESOURCE_ERROR = 0x41;
    /// @dev calling invalid internal function
    uint256 internal constant INVALID_INTERNAL_FUNCTION = 0x51;

    /// @dev Reverts with a panic code. Recommended to use with
    /// the internal constants with predefined codes.
    function panic(uint256 code) internal pure {
        assembly ("memory-safe") {
            mstore(0x00, 0x4e487b71)
            mstore(0x20, code)
            revert(0x1c, 0x24)
        }
    }
}

// lib/openzeppelin-contracts/contracts/utils/math/SafeCast.sol

// OpenZeppelin Contracts (last updated v5.1.0) (utils/math/SafeCast.sol)
// This file was procedurally generated from scripts/generate/templates/SafeCast.js.

/**
 * @dev Wrappers over Solidity's uintXX/intXX/bool casting operators with added overflow
 * checks.
 *
 * Downcasting from uint256/int256 in Solidity does not revert on overflow. This can
 * easily result in undesired exploitation or bugs, since developers usually
 * assume that overflows raise errors. `SafeCast` restores this intuition by
 * reverting the transaction when such an operation overflows.
 *
 * Using this library instead of the unchecked operations eliminates an entire
 * class of bugs, so it's recommended to use it always.
 */
library SafeCast {
    /**
     * @dev Value doesn't fit in an uint of `bits` size.
     */
    error SafeCastOverflowedUintDowncast(uint8 bits, uint256 value);

    /**
     * @dev An int value doesn't fit in an uint of `bits` size.
     */
    error SafeCastOverflowedIntToUint(int256 value);

    /**
     * @dev Value doesn't fit in an int of `bits` size.
     */
    error SafeCastOverflowedIntDowncast(uint8 bits, int256 value);

    /**
     * @dev An uint value doesn't fit in an int of `bits` size.
     */
    error SafeCastOverflowedUintToInt(uint256 value);

    /**
     * @dev Returns the downcasted uint248 from uint256, reverting on
     * overflow (when the input is greater than largest uint248).
     *
     * Counterpart to Solidity's `uint248` operator.
     *
     * Requirements:
     *
     * - input must fit into 248 bits
     */
    function toUint248(uint256 value) internal pure returns (uint248) {
        if (value > type(uint248).max) {
            revert SafeCastOverflowedUintDowncast(248, value);
        }
        return uint248(value);
    }

    /**
     * @dev Returns the downcasted uint240 from uint256, reverting on
     * overflow (when the input is greater than largest uint240).
     *
     * Counterpart to Solidity's `uint240` operator.
     *
     * Requirements:
     *
     * - input must fit into 240 bits
     */
    function toUint240(uint256 value) internal pure returns (uint240) {
        if (value > type(uint240).max) {
            revert SafeCastOverflowedUintDowncast(240, value);
        }
        return uint240(value);
    }

    /**
     * @dev Returns the downcasted uint232 from uint256, reverting on
     * overflow (when the input is greater than largest uint232).
     *
     * Counterpart to Solidity's `uint232` operator.
     *
     * Requirements:
     *
     * - input must fit into 232 bits
     */
    function toUint232(uint256 value) internal pure returns (uint232) {
        if (value > type(uint232).max) {
            revert SafeCastOverflowedUintDowncast(232, value);
        }
        return uint232(value);
    }

    /**
     * @dev Returns the downcasted uint224 from uint256, reverting on
     * overflow (when the input is greater than largest uint224).
     *
     * Counterpart to Solidity's `uint224` operator.
     *
     * Requirements:
     *
     * - input must fit into 224 bits
     */
    function toUint224(uint256 value) internal pure returns (uint224) {
        if (value > type(uint224).max) {
            revert SafeCastOverflowedUintDowncast(224, value);
        }
        return uint224(value);
    }

    /**
     * @dev Returns the downcasted uint216 from uint256, reverting on
     * overflow (when the input is greater than largest uint216).
     *
     * Counterpart to Solidity's `uint216` operator.
     *
     * Requirements:
     *
     * - input must fit into 216 bits
     */
    function toUint216(uint256 value) internal pure returns (uint216) {
        if (value > type(uint216).max) {
            revert SafeCastOverflowedUintDowncast(216, value);
        }
        return uint216(value);
    }

    /**
     * @dev Returns the downcasted uint208 from uint256, reverting on
     * overflow (when the input is greater than largest uint208).
     *
     * Counterpart to Solidity's `uint208` operator.
     *
     * Requirements:
     *
     * - input must fit into 208 bits
     */
    function toUint208(uint256 value) internal pure returns (uint208) {
        if (value > type(uint208).max) {
            revert SafeCastOverflowedUintDowncast(208, value);
        }
        return uint208(value);
    }

    /**
     * @dev Returns the downcasted uint200 from uint256, reverting on
     * overflow (when the input is greater than largest uint200).
     *
     * Counterpart to Solidity's `uint200` operator.
     *
     * Requirements:
     *
     * - input must fit into 200 bits
     */
    function toUint200(uint256 value) internal pure returns (uint200) {
        if (value > type(uint200).max) {
            revert SafeCastOverflowedUintDowncast(200, value);
        }
        return uint200(value);
    }

    /**
     * @dev Returns the downcasted uint192 from uint256, reverting on
     * overflow (when the input is greater than largest uint192).
     *
     * Counterpart to Solidity's `uint192` operator.
     *
     * Requirements:
     *
     * - input must fit into 192 bits
     */
    function toUint192(uint256 value) internal pure returns (uint192) {
        if (value > type(uint192).max) {
            revert SafeCastOverflowedUintDowncast(192, value);
        }
        return uint192(value);
    }

    /**
     * @dev Returns the downcasted uint184 from uint256, reverting on
     * overflow (when the input is greater than largest uint184).
     *
     * Counterpart to Solidity's `uint184` operator.
     *
     * Requirements:
     *
     * - input must fit into 184 bits
     */
    function toUint184(uint256 value) internal pure returns (uint184) {
        if (value > type(uint184).max) {
            revert SafeCastOverflowedUintDowncast(184, value);
        }
        return uint184(value);
    }

    /**
     * @dev Returns the downcasted uint176 from uint256, reverting on
     * overflow (when the input is greater than largest uint176).
     *
     * Counterpart to Solidity's `uint176` operator.
     *
     * Requirements:
     *
     * - input must fit into 176 bits
     */
    function toUint176(uint256 value) internal pure returns (uint176) {
        if (value > type(uint176).max) {
            revert SafeCastOverflowedUintDowncast(176, value);
        }
        return uint176(value);
    }

    /**
     * @dev Returns the downcasted uint168 from uint256, reverting on
     * overflow (when the input is greater than largest uint168).
     *
     * Counterpart to Solidity's `uint168` operator.
     *
     * Requirements:
     *
     * - input must fit into 168 bits
     */
    function toUint168(uint256 value) internal pure returns (uint168) {
        if (value > type(uint168).max) {
            revert SafeCastOverflowedUintDowncast(168, value);
        }
        return uint168(value);
    }

    /**
     * @dev Returns the downcasted uint160 from uint256, reverting on
     * overflow (when the input is greater than largest uint160).
     *
     * Counterpart to Solidity's `uint160` operator.
     *
     * Requirements:
     *
     * - input must fit into 160 bits
     */
    function toUint160(uint256 value) internal pure returns (uint160) {
        if (value > type(uint160).max) {
            revert SafeCastOverflowedUintDowncast(160, value);
        }
        return uint160(value);
    }

    /**
     * @dev Returns the downcasted uint152 from uint256, reverting on
     * overflow (when the input is greater than largest uint152).
     *
     * Counterpart to Solidity's `uint152` operator.
     *
     * Requirements:
     *
     * - input must fit into 152 bits
     */
    function toUint152(uint256 value) internal pure returns (uint152) {
        if (value > type(uint152).max) {
            revert SafeCastOverflowedUintDowncast(152, value);
        }
        return uint152(value);
    }

    /**
     * @dev Returns the downcasted uint144 from uint256, reverting on
     * overflow (when the input is greater than largest uint144).
     *
     * Counterpart to Solidity's `uint144` operator.
     *
     * Requirements:
     *
     * - input must fit into 144 bits
     */
    function toUint144(uint256 value) internal pure returns (uint144) {
        if (value > type(uint144).max) {
            revert SafeCastOverflowedUintDowncast(144, value);
        }
        return uint144(value);
    }

    /**
     * @dev Returns the downcasted uint136 from uint256, reverting on
     * overflow (when the input is greater than largest uint136).
     *
     * Counterpart to Solidity's `uint136` operator.
     *
     * Requirements:
     *
     * - input must fit into 136 bits
     */
    function toUint136(uint256 value) internal pure returns (uint136) {
        if (value > type(uint136).max) {
            revert SafeCastOverflowedUintDowncast(136, value);
        }
        return uint136(value);
    }

    /**
     * @dev Returns the downcasted uint128 from uint256, reverting on
     * overflow (when the input is greater than largest uint128).
     *
     * Counterpart to Solidity's `uint128` operator.
     *
     * Requirements:
     *
     * - input must fit into 128 bits
     */
    function toUint128(uint256 value) internal pure returns (uint128) {
        if (value > type(uint128).max) {
            revert SafeCastOverflowedUintDowncast(128, value);
        }
        return uint128(value);
    }

    /**
     * @dev Returns the downcasted uint120 from uint256, reverting on
     * overflow (when the input is greater than largest uint120).
     *
     * Counterpart to Solidity's `uint120` operator.
     *
     * Requirements:
     *
     * - input must fit into 120 bits
     */
    function toUint120(uint256 value) internal pure returns (uint120) {
        if (value > type(uint120).max) {
            revert SafeCastOverflowedUintDowncast(120, value);
        }
        return uint120(value);
    }

    /**
     * @dev Returns the downcasted uint112 from uint256, reverting on
     * overflow (when the input is greater than largest uint112).
     *
     * Counterpart to Solidity's `uint112` operator.
     *
     * Requirements:
     *
     * - input must fit into 112 bits
     */
    function toUint112(uint256 value) internal pure returns (uint112) {
        if (value > type(uint112).max) {
            revert SafeCastOverflowedUintDowncast(112, value);
        }
        return uint112(value);
    }

    /**
     * @dev Returns the downcasted uint104 from uint256, reverting on
     * overflow (when the input is greater than largest uint104).
     *
     * Counterpart to Solidity's `uint104` operator.
     *
     * Requirements:
     *
     * - input must fit into 104 bits
     */
    function toUint104(uint256 value) internal pure returns (uint104) {
        if (value > type(uint104).max) {
            revert SafeCastOverflowedUintDowncast(104, value);
        }
        return uint104(value);
    }

    /**
     * @dev Returns the downcasted uint96 from uint256, reverting on
     * overflow (when the input is greater than largest uint96).
     *
     * Counterpart to Solidity's `uint96` operator.
     *
     * Requirements:
     *
     * - input must fit into 96 bits
     */
    function toUint96(uint256 value) internal pure returns (uint96) {
        if (value > type(uint96).max) {
            revert SafeCastOverflowedUintDowncast(96, value);
        }
        return uint96(value);
    }

    /**
     * @dev Returns the downcasted uint88 from uint256, reverting on
     * overflow (when the input is greater than largest uint88).
     *
     * Counterpart to Solidity's `uint88` operator.
     *
     * Requirements:
     *
     * - input must fit into 88 bits
     */
    function toUint88(uint256 value) internal pure returns (uint88) {
        if (value > type(uint88).max) {
            revert SafeCastOverflowedUintDowncast(88, value);
        }
        return uint88(value);
    }

    /**
     * @dev Returns the downcasted uint80 from uint256, reverting on
     * overflow (when the input is greater than largest uint80).
     *
     * Counterpart to Solidity's `uint80` operator.
     *
     * Requirements:
     *
     * - input must fit into 80 bits
     */
    function toUint80(uint256 value) internal pure returns (uint80) {
        if (value > type(uint80).max) {
            revert SafeCastOverflowedUintDowncast(80, value);
        }
        return uint80(value);
    }

    /**
     * @dev Returns the downcasted uint72 from uint256, reverting on
     * overflow (when the input is greater than largest uint72).
     *
     * Counterpart to Solidity's `uint72` operator.
     *
     * Requirements:
     *
     * - input must fit into 72 bits
     */
    function toUint72(uint256 value) internal pure returns (uint72) {
        if (value > type(uint72).max) {
            revert SafeCastOverflowedUintDowncast(72, value);
        }
        return uint72(value);
    }

    /**
     * @dev Returns the downcasted uint64 from uint256, reverting on
     * overflow (when the input is greater than largest uint64).
     *
     * Counterpart to Solidity's `uint64` operator.
     *
     * Requirements:
     *
     * - input must fit into 64 bits
     */
    function toUint64(uint256 value) internal pure returns (uint64) {
        if (value > type(uint64).max) {
            revert SafeCastOverflowedUintDowncast(64, value);
        }
        return uint64(value);
    }

    /**
     * @dev Returns the downcasted uint56 from uint256, reverting on
     * overflow (when the input is greater than largest uint56).
     *
     * Counterpart to Solidity's `uint56` operator.
     *
     * Requirements:
     *
     * - input must fit into 56 bits
     */
    function toUint56(uint256 value) internal pure returns (uint56) {
        if (value > type(uint56).max) {
            revert SafeCastOverflowedUintDowncast(56, value);
        }
        return uint56(value);
    }

    /**
     * @dev Returns the downcasted uint48 from uint256, reverting on
     * overflow (when the input is greater than largest uint48).
     *
     * Counterpart to Solidity's `uint48` operator.
     *
     * Requirements:
     *
     * - input must fit into 48 bits
     */
    function toUint48(uint256 value) internal pure returns (uint48) {
        if (value > type(uint48).max) {
            revert SafeCastOverflowedUintDowncast(48, value);
        }
        return uint48(value);
    }

    /**
     * @dev Returns the downcasted uint40 from uint256, reverting on
     * overflow (when the input is greater than largest uint40).
     *
     * Counterpart to Solidity's `uint40` operator.
     *
     * Requirements:
     *
     * - input must fit into 40 bits
     */
    function toUint40(uint256 value) internal pure returns (uint40) {
        if (value > type(uint40).max) {
            revert SafeCastOverflowedUintDowncast(40, value);
        }
        return uint40(value);
    }

    /**
     * @dev Returns the downcasted uint32 from uint256, reverting on
     * overflow (when the input is greater than largest uint32).
     *
     * Counterpart to Solidity's `uint32` operator.
     *
     * Requirements:
     *
     * - input must fit into 32 bits
     */
    function toUint32(uint256 value) internal pure returns (uint32) {
        if (value > type(uint32).max) {
            revert SafeCastOverflowedUintDowncast(32, value);
        }
        return uint32(value);
    }

    /**
     * @dev Returns the downcasted uint24 from uint256, reverting on
     * overflow (when the input is greater than largest uint24).
     *
     * Counterpart to Solidity's `uint24` operator.
     *
     * Requirements:
     *
     * - input must fit into 24 bits
     */
    function toUint24(uint256 value) internal pure returns (uint24) {
        if (value > type(uint24).max) {
            revert SafeCastOverflowedUintDowncast(24, value);
        }
        return uint24(value);
    }

    /**
     * @dev Returns the downcasted uint16 from uint256, reverting on
     * overflow (when the input is greater than largest uint16).
     *
     * Counterpart to Solidity's `uint16` operator.
     *
     * Requirements:
     *
     * - input must fit into 16 bits
     */
    function toUint16(uint256 value) internal pure returns (uint16) {
        if (value > type(uint16).max) {
            revert SafeCastOverflowedUintDowncast(16, value);
        }
        return uint16(value);
    }

    /**
     * @dev Returns the downcasted uint8 from uint256, reverting on
     * overflow (when the input is greater than largest uint8).
     *
     * Counterpart to Solidity's `uint8` operator.
     *
     * Requirements:
     *
     * - input must fit into 8 bits
     */
    function toUint8(uint256 value) internal pure returns (uint8) {
        if (value > type(uint8).max) {
            revert SafeCastOverflowedUintDowncast(8, value);
        }
        return uint8(value);
    }

    /**
     * @dev Converts a signed int256 into an unsigned uint256.
     *
     * Requirements:
     *
     * - input must be greater than or equal to 0.
     */
    function toUint256(int256 value) internal pure returns (uint256) {
        if (value < 0) {
            revert SafeCastOverflowedIntToUint(value);
        }
        return uint256(value);
    }

    /**
     * @dev Returns the downcasted int248 from int256, reverting on
     * overflow (when the input is less than smallest int248 or
     * greater than largest int248).
     *
     * Counterpart to Solidity's `int248` operator.
     *
     * Requirements:
     *
     * - input must fit into 248 bits
     */
    function toInt248(int256 value) internal pure returns (int248 downcasted) {
        downcasted = int248(value);
        if (downcasted != value) {
            revert SafeCastOverflowedIntDowncast(248, value);
        }
    }

    /**
     * @dev Returns the downcasted int240 from int256, reverting on
     * overflow (when the input is less than smallest int240 or
     * greater than largest int240).
     *
     * Counterpart to Solidity's `int240` operator.
     *
     * Requirements:
     *
     * - input must fit into 240 bits
     */
    function toInt240(int256 value) internal pure returns (int240 downcasted) {
        downcasted = int240(value);
        if (downcasted != value) {
            revert SafeCastOverflowedIntDowncast(240, value);
        }
    }

    /**
     * @dev Returns the downcasted int232 from int256, reverting on
     * overflow (when the input is less than smallest int232 or
     * greater than largest int232).
     *
     * Counterpart to Solidity's `int232` operator.
     *
     * Requirements:
     *
     * - input must fit into 232 bits
     */
    function toInt232(int256 value) internal pure returns (int232 downcasted) {
        downcasted = int232(value);
        if (downcasted != value) {
            revert SafeCastOverflowedIntDowncast(232, value);
        }
    }

    /**
     * @dev Returns the downcasted int224 from int256, reverting on
     * overflow (when the input is less than smallest int224 or
     * greater than largest int224).
     *
     * Counterpart to Solidity's `int224` operator.
     *
     * Requirements:
     *
     * - input must fit into 224 bits
     */
    function toInt224(int256 value) internal pure returns (int224 downcasted) {
        downcasted = int224(value);
        if (downcasted != value) {
            revert SafeCastOverflowedIntDowncast(224, value);
        }
    }

    /**
     * @dev Returns the downcasted int216 from int256, reverting on
     * overflow (when the input is less than smallest int216 or
     * greater than largest int216).
     *
     * Counterpart to Solidity's `int216` operator.
     *
     * Requirements:
     *
     * - input must fit into 216 bits
     */
    function toInt216(int256 value) internal pure returns (int216 downcasted) {
        downcasted = int216(value);
        if (downcasted != value) {
            revert SafeCastOverflowedIntDowncast(216, value);
        }
    }

    /**
     * @dev Returns the downcasted int208 from int256, reverting on
     * overflow (when the input is less than smallest int208 or
     * greater than largest int208).
     *
     * Counterpart to Solidity's `int208` operator.
     *
     * Requirements:
     *
     * - input must fit into 208 bits
     */
    function toInt208(int256 value) internal pure returns (int208 downcasted) {
        downcasted = int208(value);
        if (downcasted != value) {
            revert SafeCastOverflowedIntDowncast(208, value);
        }
    }

    /**
     * @dev Returns the downcasted int200 from int256, reverting on
     * overflow (when the input is less than smallest int200 or
     * greater than largest int200).
     *
     * Counterpart to Solidity's `int200` operator.
     *
     * Requirements:
     *
     * - input must fit into 200 bits
     */
    function toInt200(int256 value) internal pure returns (int200 downcasted) {
        downcasted = int200(value);
        if (downcasted != value) {
            revert SafeCastOverflowedIntDowncast(200, value);
        }
    }

    /**
     * @dev Returns the downcasted int192 from int256, reverting on
     * overflow (when the input is less than smallest int192 or
     * greater than largest int192).
     *
     * Counterpart to Solidity's `int192` operator.
     *
     * Requirements:
     *
     * - input must fit into 192 bits
     */
    function toInt192(int256 value) internal pure returns (int192 downcasted) {
        downcasted = int192(value);
        if (downcasted != value) {
            revert SafeCastOverflowedIntDowncast(192, value);
        }
    }

    /**
     * @dev Returns the downcasted int184 from int256, reverting on
     * overflow (when the input is less than smallest int184 or
     * greater than largest int184).
     *
     * Counterpart to Solidity's `int184` operator.
     *
     * Requirements:
     *
     * - input must fit into 184 bits
     */
    function toInt184(int256 value) internal pure returns (int184 downcasted) {
        downcasted = int184(value);
        if (downcasted != value) {
            revert SafeCastOverflowedIntDowncast(184, value);
        }
    }

    /**
     * @dev Returns the downcasted int176 from int256, reverting on
     * overflow (when the input is less than smallest int176 or
     * greater than largest int176).
     *
     * Counterpart to Solidity's `int176` operator.
     *
     * Requirements:
     *
     * - input must fit into 176 bits
     */
    function toInt176(int256 value) internal pure returns (int176 downcasted) {
        downcasted = int176(value);
        if (downcasted != value) {
            revert SafeCastOverflowedIntDowncast(176, value);
        }
    }

    /**
     * @dev Returns the downcasted int168 from int256, reverting on
     * overflow (when the input is less than smallest int168 or
     * greater than largest int168).
     *
     * Counterpart to Solidity's `int168` operator.
     *
     * Requirements:
     *
     * - input must fit into 168 bits
     */
    function toInt168(int256 value) internal pure returns (int168 downcasted) {
        downcasted = int168(value);
        if (downcasted != value) {
            revert SafeCastOverflowedIntDowncast(168, value);
        }
    }

    /**
     * @dev Returns the downcasted int160 from int256, reverting on
     * overflow (when the input is less than smallest int160 or
     * greater than largest int160).
     *
     * Counterpart to Solidity's `int160` operator.
     *
     * Requirements:
     *
     * - input must fit into 160 bits
     */
    function toInt160(int256 value) internal pure returns (int160 downcasted) {
        downcasted = int160(value);
        if (downcasted != value) {
            revert SafeCastOverflowedIntDowncast(160, value);
        }
    }

    /**
     * @dev Returns the downcasted int152 from int256, reverting on
     * overflow (when the input is less than smallest int152 or
     * greater than largest int152).
     *
     * Counterpart to Solidity's `int152` operator.
     *
     * Requirements:
     *
     * - input must fit into 152 bits
     */
    function toInt152(int256 value) internal pure returns (int152 downcasted) {
        downcasted = int152(value);
        if (downcasted != value) {
            revert SafeCastOverflowedIntDowncast(152, value);
        }
    }

    /**
     * @dev Returns the downcasted int144 from int256, reverting on
     * overflow (when the input is less than smallest int144 or
     * greater than largest int144).
     *
     * Counterpart to Solidity's `int144` operator.
     *
     * Requirements:
     *
     * - input must fit into 144 bits
     */
    function toInt144(int256 value) internal pure returns (int144 downcasted) {
        downcasted = int144(value);
        if (downcasted != value) {
            revert SafeCastOverflowedIntDowncast(144, value);
        }
    }

    /**
     * @dev Returns the downcasted int136 from int256, reverting on
     * overflow (when the input is less than smallest int136 or
     * greater than largest int136).
     *
     * Counterpart to Solidity's `int136` operator.
     *
     * Requirements:
     *
     * - input must fit into 136 bits
     */
    function toInt136(int256 value) internal pure returns (int136 downcasted) {
        downcasted = int136(value);
        if (downcasted != value) {
            revert SafeCastOverflowedIntDowncast(136, value);
        }
    }

    /**
     * @dev Returns the downcasted int128 from int256, reverting on
     * overflow (when the input is less than smallest int128 or
     * greater than largest int128).
     *
     * Counterpart to Solidity's `int128` operator.
     *
     * Requirements:
     *
     * - input must fit into 128 bits
     */
    function toInt128(int256 value) internal pure returns (int128 downcasted) {
        downcasted = int128(value);
        if (downcasted != value) {
            revert SafeCastOverflowedIntDowncast(128, value);
        }
    }

    /**
     * @dev Returns the downcasted int120 from int256, reverting on
     * overflow (when the input is less than smallest int120 or
     * greater than largest int120).
     *
     * Counterpart to Solidity's `int120` operator.
     *
     * Requirements:
     *
     * - input must fit into 120 bits
     */
    function toInt120(int256 value) internal pure returns (int120 downcasted) {
        downcasted = int120(value);
        if (downcasted != value) {
            revert SafeCastOverflowedIntDowncast(120, value);
        }
    }

    /**
     * @dev Returns the downcasted int112 from int256, reverting on
     * overflow (when the input is less than smallest int112 or
     * greater than largest int112).
     *
     * Counterpart to Solidity's `int112` operator.
     *
     * Requirements:
     *
     * - input must fit into 112 bits
     */
    function toInt112(int256 value) internal pure returns (int112 downcasted) {
        downcasted = int112(value);
        if (downcasted != value) {
            revert SafeCastOverflowedIntDowncast(112, value);
        }
    }

    /**
     * @dev Returns the downcasted int104 from int256, reverting on
     * overflow (when the input is less than smallest int104 or
     * greater than largest int104).
     *
     * Counterpart to Solidity's `int104` operator.
     *
     * Requirements:
     *
     * - input must fit into 104 bits
     */
    function toInt104(int256 value) internal pure returns (int104 downcasted) {
        downcasted = int104(value);
        if (downcasted != value) {
            revert SafeCastOverflowedIntDowncast(104, value);
        }
    }

    /**
     * @dev Returns the downcasted int96 from int256, reverting on
     * overflow (when the input is less than smallest int96 or
     * greater than largest int96).
     *
     * Counterpart to Solidity's `int96` operator.
     *
     * Requirements:
     *
     * - input must fit into 96 bits
     */
    function toInt96(int256 value) internal pure returns (int96 downcasted) {
        downcasted = int96(value);
        if (downcasted != value) {
            revert SafeCastOverflowedIntDowncast(96, value);
        }
    }

    /**
     * @dev Returns the downcasted int88 from int256, reverting on
     * overflow (when the input is less than smallest int88 or
     * greater than largest int88).
     *
     * Counterpart to Solidity's `int88` operator.
     *
     * Requirements:
     *
     * - input must fit into 88 bits
     */
    function toInt88(int256 value) internal pure returns (int88 downcasted) {
        downcasted = int88(value);
        if (downcasted != value) {
            revert SafeCastOverflowedIntDowncast(88, value);
        }
    }

    /**
     * @dev Returns the downcasted int80 from int256, reverting on
     * overflow (when the input is less than smallest int80 or
     * greater than largest int80).
     *
     * Counterpart to Solidity's `int80` operator.
     *
     * Requirements:
     *
     * - input must fit into 80 bits
     */
    function toInt80(int256 value) internal pure returns (int80 downcasted) {
        downcasted = int80(value);
        if (downcasted != value) {
            revert SafeCastOverflowedIntDowncast(80, value);
        }
    }

    /**
     * @dev Returns the downcasted int72 from int256, reverting on
     * overflow (when the input is less than smallest int72 or
     * greater than largest int72).
     *
     * Counterpart to Solidity's `int72` operator.
     *
     * Requirements:
     *
     * - input must fit into 72 bits
     */
    function toInt72(int256 value) internal pure returns (int72 downcasted) {
        downcasted = int72(value);
        if (downcasted != value) {
            revert SafeCastOverflowedIntDowncast(72, value);
        }
    }

    /**
     * @dev Returns the downcasted int64 from int256, reverting on
     * overflow (when the input is less than smallest int64 or
     * greater than largest int64).
     *
     * Counterpart to Solidity's `int64` operator.
     *
     * Requirements:
     *
     * - input must fit into 64 bits
     */
    function toInt64(int256 value) internal pure returns (int64 downcasted) {
        downcasted = int64(value);
        if (downcasted != value) {
            revert SafeCastOverflowedIntDowncast(64, value);
        }
    }

    /**
     * @dev Returns the downcasted int56 from int256, reverting on
     * overflow (when the input is less than smallest int56 or
     * greater than largest int56).
     *
     * Counterpart to Solidity's `int56` operator.
     *
     * Requirements:
     *
     * - input must fit into 56 bits
     */
    function toInt56(int256 value) internal pure returns (int56 downcasted) {
        downcasted = int56(value);
        if (downcasted != value) {
            revert SafeCastOverflowedIntDowncast(56, value);
        }
    }

    /**
     * @dev Returns the downcasted int48 from int256, reverting on
     * overflow (when the input is less than smallest int48 or
     * greater than largest int48).
     *
     * Counterpart to Solidity's `int48` operator.
     *
     * Requirements:
     *
     * - input must fit into 48 bits
     */
    function toInt48(int256 value) internal pure returns (int48 downcasted) {
        downcasted = int48(value);
        if (downcasted != value) {
            revert SafeCastOverflowedIntDowncast(48, value);
        }
    }

    /**
     * @dev Returns the downcasted int40 from int256, reverting on
     * overflow (when the input is less than smallest int40 or
     * greater than largest int40).
     *
     * Counterpart to Solidity's `int40` operator.
     *
     * Requirements:
     *
     * - input must fit into 40 bits
     */
    function toInt40(int256 value) internal pure returns (int40 downcasted) {
        downcasted = int40(value);
        if (downcasted != value) {
            revert SafeCastOverflowedIntDowncast(40, value);
        }
    }

    /**
     * @dev Returns the downcasted int32 from int256, reverting on
     * overflow (when the input is less than smallest int32 or
     * greater than largest int32).
     *
     * Counterpart to Solidity's `int32` operator.
     *
     * Requirements:
     *
     * - input must fit into 32 bits
     */
    function toInt32(int256 value) internal pure returns (int32 downcasted) {
        downcasted = int32(value);
        if (downcasted != value) {
            revert SafeCastOverflowedIntDowncast(32, value);
        }
    }

    /**
     * @dev Returns the downcasted int24 from int256, reverting on
     * overflow (when the input is less than smallest int24 or
     * greater than largest int24).
     *
     * Counterpart to Solidity's `int24` operator.
     *
     * Requirements:
     *
     * - input must fit into 24 bits
     */
    function toInt24(int256 value) internal pure returns (int24 downcasted) {
        downcasted = int24(value);
        if (downcasted != value) {
            revert SafeCastOverflowedIntDowncast(24, value);
        }
    }

    /**
     * @dev Returns the downcasted int16 from int256, reverting on
     * overflow (when the input is less than smallest int16 or
     * greater than largest int16).
     *
     * Counterpart to Solidity's `int16` operator.
     *
     * Requirements:
     *
     * - input must fit into 16 bits
     */
    function toInt16(int256 value) internal pure returns (int16 downcasted) {
        downcasted = int16(value);
        if (downcasted != value) {
            revert SafeCastOverflowedIntDowncast(16, value);
        }
    }

    /**
     * @dev Returns the downcasted int8 from int256, reverting on
     * overflow (when the input is less than smallest int8 or
     * greater than largest int8).
     *
     * Counterpart to Solidity's `int8` operator.
     *
     * Requirements:
     *
     * - input must fit into 8 bits
     */
    function toInt8(int256 value) internal pure returns (int8 downcasted) {
        downcasted = int8(value);
        if (downcasted != value) {
            revert SafeCastOverflowedIntDowncast(8, value);
        }
    }

    /**
     * @dev Converts an unsigned uint256 into a signed int256.
     *
     * Requirements:
     *
     * - input must be less than or equal to maxInt256.
     */
    function toInt256(uint256 value) internal pure returns (int256) {
        // Note: Unsafe cast below is okay because `type(int256).max` is guaranteed to be positive
        if (value > uint256(type(int256).max)) {
            revert SafeCastOverflowedUintToInt(value);
        }
        return int256(value);
    }

    /**
     * @dev Cast a boolean (false or true) to a uint256 (0 or 1) with no jump.
     */
    function toUint(bool b) internal pure returns (uint256 u) {
        assembly ("memory-safe") {
            u := iszero(iszero(b))
        }
    }
}

// src/lib/SafeToken.sol

/// @notice Minimal ERC-20 surface HARBR uses (fUSD on Diana: 0x97143B771D34ddb9130b807b135Ae675A5a963CA, 6 decimals).
interface IERC20Min {
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
    function balanceOf(address who) external view returns (uint256);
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

// lib/openzeppelin-contracts/contracts/interfaces/draft-IERC6093.sol

// OpenZeppelin Contracts (last updated v5.5.0) (interfaces/draft-IERC6093.sol)

/**
 * @dev Standard ERC-20 Errors
 * Interface of the https://eips.ethereum.org/EIPS/eip-6093[ERC-6093] custom errors for ERC-20 tokens.
 */
interface IERC20Errors {
    /**
     * @dev Indicates an error related to the current `balance` of a `sender`. Used in transfers.
     * @param sender Address whose tokens are being transferred.
     * @param balance Current balance for the interacting account.
     * @param needed Minimum amount required to perform a transfer.
     */
    error ERC20InsufficientBalance(address sender, uint256 balance, uint256 needed);

    /**
     * @dev Indicates a failure with the token `sender`. Used in transfers.
     * @param sender Address whose tokens are being transferred.
     */
    error ERC20InvalidSender(address sender);

    /**
     * @dev Indicates a failure with the token `receiver`. Used in transfers.
     * @param receiver Address to which tokens are being transferred.
     */
    error ERC20InvalidReceiver(address receiver);

    /**
     * @dev Indicates a failure with the `spender`’s `allowance`. Used in transfers.
     * @param spender Address that may be allowed to operate on tokens without being their owner.
     * @param allowance Amount of tokens a `spender` is allowed to operate with.
     * @param needed Minimum amount required to perform a transfer.
     */
    error ERC20InsufficientAllowance(address spender, uint256 allowance, uint256 needed);

    /**
     * @dev Indicates a failure with the `approver` of a token to be approved. Used in approvals.
     * @param approver Address initiating an approval operation.
     */
    error ERC20InvalidApprover(address approver);

    /**
     * @dev Indicates a failure with the `spender` to be approved. Used in approvals.
     * @param spender Address that may be allowed to operate on tokens without being their owner.
     */
    error ERC20InvalidSpender(address spender);
}

/**
 * @dev Standard ERC-721 Errors
 * Interface of the https://eips.ethereum.org/EIPS/eip-6093[ERC-6093] custom errors for ERC-721 tokens.
 */
interface IERC721Errors {
    /**
     * @dev Indicates that an address can't be an owner. For example, `address(0)` is a forbidden owner in ERC-721.
     * Used in balance queries.
     * @param owner Address of the current owner of a token.
     */
    error ERC721InvalidOwner(address owner);

    /**
     * @dev Indicates a `tokenId` whose `owner` is the zero address.
     * @param tokenId Identifier number of a token.
     */
    error ERC721NonexistentToken(uint256 tokenId);

    /**
     * @dev Indicates an error related to the ownership over a particular token. Used in transfers.
     * @param sender Address whose tokens are being transferred.
     * @param tokenId Identifier number of a token.
     * @param owner Address of the current owner of a token.
     */
    error ERC721IncorrectOwner(address sender, uint256 tokenId, address owner);

    /**
     * @dev Indicates a failure with the token `sender`. Used in transfers.
     * @param sender Address whose tokens are being transferred.
     */
    error ERC721InvalidSender(address sender);

    /**
     * @dev Indicates a failure with the token `receiver`. Used in transfers.
     * @param receiver Address to which tokens are being transferred.
     */
    error ERC721InvalidReceiver(address receiver);

    /**
     * @dev Indicates a failure with the `operator`’s approval. Used in transfers.
     * @param operator Address that may be allowed to operate on tokens without being their owner.
     * @param tokenId Identifier number of a token.
     */
    error ERC721InsufficientApproval(address operator, uint256 tokenId);

    /**
     * @dev Indicates a failure with the `approver` of a token to be approved. Used in approvals.
     * @param approver Address initiating an approval operation.
     */
    error ERC721InvalidApprover(address approver);

    /**
     * @dev Indicates a failure with the `operator` to be approved. Used in approvals.
     * @param operator Address that may be allowed to operate on tokens without being their owner.
     */
    error ERC721InvalidOperator(address operator);
}

/**
 * @dev Standard ERC-1155 Errors
 * Interface of the https://eips.ethereum.org/EIPS/eip-6093[ERC-6093] custom errors for ERC-1155 tokens.
 */
interface IERC1155Errors {
    /**
     * @dev Indicates an error related to the current `balance` of a `sender`. Used in transfers.
     * @param sender Address whose tokens are being transferred.
     * @param balance Current balance for the interacting account.
     * @param needed Minimum amount required to perform a transfer.
     * @param tokenId Identifier number of a token.
     */
    error ERC1155InsufficientBalance(address sender, uint256 balance, uint256 needed, uint256 tokenId);

    /**
     * @dev Indicates a failure with the token `sender`. Used in transfers.
     * @param sender Address whose tokens are being transferred.
     */
    error ERC1155InvalidSender(address sender);

    /**
     * @dev Indicates a failure with the token `receiver`. Used in transfers.
     * @param receiver Address to which tokens are being transferred.
     */
    error ERC1155InvalidReceiver(address receiver);

    /**
     * @dev Indicates a failure with the `operator`’s approval. Used in transfers.
     * @param operator Address that may be allowed to operate on tokens without being their owner.
     * @param owner Address of the current owner of a token.
     */
    error ERC1155MissingApprovalForAll(address operator, address owner);

    /**
     * @dev Indicates a failure with the `approver` of a token to be approved. Used in approvals.
     * @param approver Address initiating an approval operation.
     */
    error ERC1155InvalidApprover(address approver);

    /**
     * @dev Indicates a failure with the `operator` to be approved. Used in approvals.
     * @param operator Address that may be allowed to operate on tokens without being their owner.
     */
    error ERC1155InvalidOperator(address operator);

    /**
     * @dev Indicates an array length mismatch between ids and values in a safeBatchTransferFrom operation.
     * Used in batch transfers.
     * @param idsLength Length of the array of token identifiers
     * @param valuesLength Length of the array of token amounts
     */
    error ERC1155InvalidArrayLength(uint256 idsLength, uint256 valuesLength);
}

// src/CreditHistory.sol

/// @title CreditHistory — portable, on-chain repayment record per party (change order 9.2)
/// @notice Written only by Lockbox (payments) and ObligationRegistry (disputes, defaults). Public numbers only:
///         the underlying invoices stay sealed. An exporter shares the details with a lender by sealing a summary
///         pack to it with QoreSeal (client side) and logging the pack's hash here with its ML-DSA signature
///         (shareHistory → HistoryShared), so consent is on chain.
///         Tier 1 = at least 3 on-time payments and no default → +500 bps on the Accepted milestone advance rate,
///         capped at 8500 bps. Tier 0 = everything else.
contract CreditHistory is PQAuth {
    /// @dev Must equal packages/pq INTENT_TYPES.ShareHistory exactly.
    bytes32 public constant SHARE_HISTORY_TYPEHASH =
        keccak256("ShareHistory(address exporter,address lender,bytes32 packHash,uint256 nonce,uint64 deadline)");

    uint16 public constant TIER1_MIN_ON_TIME = 3;
    uint16 public constant TIER1_BONUS_BPS = 500;
    uint16 public constant MAX_ADVANCE_BPS = 8500;
    uint256 public constant CENT = 1e4; // token has 6 decimals: 1 cent = 10^4 base units

    struct Record {
        uint32 paidOnTime;
        uint32 paidLate;
        uint64 totalDaysLate;
        uint32 defaulted;
        uint32 disputed;
        uint128 volumePaid; // cents
        uint64 firstActivityAt;
        uint64 lastActivityAt;
    }

    /// @notice Seconds after the due date that still count as on time (GRACE in .env; short for the demo).
    uint64 public immutable grace;
    address public immutable deployer;
    address public lockbox;
    address public registry;

    mapping(address => Record) internal _records;

    event PaymentRecorded(address indexed party, uint256 indexed obligationId, bool onTime, uint64 daysLate, uint256 cents);
    event DisputeRecorded(address indexed party, uint256 indexed obligationId);
    event DefaultRecorded(address indexed party, uint256 indexed obligationId);
    event HistoryShared(address indexed exporter, address indexed lender, bytes32 packHash);

    error NotAuthorized(address caller);
    error AlreadyWired();
    error InvalidHash();

    constructor(uint64 grace_) {
        grace = grace_;
        deployer = msg.sender;
    }

    function wire(address lockbox_, address registry_) external {
        if (msg.sender != deployer) revert NotAuthorized(msg.sender);
        if (lockbox != address(0)) revert AlreadyWired();
        if (lockbox_ == address(0) || registry_ == address(0)) revert NotAuthorized(address(0));
        lockbox = lockbox_;
        registry = registry_;
    }

    // ---------------------------------------------------------------- writers

    /// @notice Lockbox records a full payment. On time if paidAt <= dueDate + grace; otherwise late, with the
    ///         days late counted from the due date and rounded up.
    function recordPayment(address party, uint256 obligationId, uint64 dueDate, uint256 amount) external returns (bool onTime) {
        if (msg.sender != lockbox) revert NotAuthorized(msg.sender);
        Record storage r = _touch(party);
        uint64 paidAt = uint64(block.timestamp);
        onTime = paidAt <= dueDate + grace;
        uint64 daysLate;
        if (onTime) {
            r.paidOnTime += 1;
        } else {
            daysLate = (paidAt - dueDate + 1 days - 1) / 1 days;
            r.paidLate += 1;
            r.totalDaysLate += daysLate;
        }
        uint256 cents = amount / CENT;
        r.volumePaid += uint128(cents);
        emit PaymentRecorded(party, obligationId, onTime, daysLate, cents);
    }

    function recordDispute(address party, uint256 obligationId) external {
        if (msg.sender != registry) revert NotAuthorized(msg.sender);
        _touch(party).disputed += 1;
        emit DisputeRecorded(party, obligationId);
    }

    function recordDefault(address party, uint256 obligationId) external {
        if (msg.sender != registry) revert NotAuthorized(msg.sender);
        _touch(party).defaulted += 1;
        emit DefaultRecorded(party, obligationId);
    }

    /// @notice The exporter logs that it sealed its history pack to `lender` (consent on chain).
    function shareHistory(address exporter, address lender, bytes32 packHash, uint256 nonce, uint64 deadline, bytes calldata sig)
        external
    {
        if (packHash == bytes32(0)) revert InvalidHash();
        bytes32 structHash = keccak256(abi.encode(SHARE_HISTORY_TYPEHASH, exporter, lender, packHash, nonce, deadline));
        _authorize(exporter, SHARE_HISTORY_TYPEHASH, structHash, nonce, deadline, sig);
        emit HistoryShared(exporter, lender, packHash);
    }

    // ---------------------------------------------------------------- views

    function getRecord(address party) external view returns (Record memory) {
        return _records[party];
    }

    function tier(address party) public view returns (uint8) {
        Record memory r = _records[party];
        return r.paidOnTime >= TIER1_MIN_ON_TIME && r.defaulted == 0 ? 1 : 0;
    }

    /// @notice The Accepted-milestone rate after the tier bonus: base + 500 for Tier 1, never above 8500.
    function boostedRate(address party, uint16 baseBps) external view returns (uint16) {
        if (tier(party) == 0) return baseBps;
        uint256 r = uint256(baseBps) + TIER1_BONUS_BPS;
        if (r > MAX_ADVANCE_BPS) r = MAX_ADVANCE_BPS > baseBps ? MAX_ADVANCE_BPS : baseBps;
        return uint16(r);
    }

    function _touch(address party) internal returns (Record storage r) {
        r = _records[party];
        uint64 t = uint64(block.timestamp);
        if (r.firstActivityAt == 0) r.firstActivityAt = t;
        r.lastActivityAt = t;
    }
}

// lib/openzeppelin-contracts/contracts/token/ERC20/extensions/IERC20Metadata.sol

// OpenZeppelin Contracts (last updated v5.4.0) (token/ERC20/extensions/IERC20Metadata.sol)

/**
 * @dev Interface for the optional metadata functions from the ERC-20 standard.
 */
interface IERC20Metadata is IERC20 {
    /**
     * @dev Returns the name of the token.
     */
    function name() external view returns (string memory);

    /**
     * @dev Returns the symbol of the token.
     */
    function symbol() external view returns (string memory);

    /**
     * @dev Returns the decimals places of the token.
     */
    function decimals() external view returns (uint8);
}

// src/KeyBinding.sol

/// @title KeyBinding — binds a party's ML-KEM-1024 key (QoreSeal recipient key) to its ML-DSA-87 identity
/// @notice The KEM key itself is registered on the Cosmos lane (MsgRegisterKEMKey) and served at
///         /qorechain/pqc/v1/kem/{address} (spike S4). There is no EVM view of that registry, so the party
///         signs keccak256(kemPublicKey) with its ML-DSA identity key and this contract stores the binding.
///         Clients check keccak256(REST KEM key) == kemKeyHash before sealing to a party.
///         v2 (change order 8.2.2): every binding carries `validUntil`. After it, the binding no longer counts:
///         contracts refuse the party (KeyExpired) and clients refuse to seal to it.
contract KeyBinding is PQAuth {
    /// @dev Must equal packages/pq INTENT_TYPES.BindKey exactly.
    bytes32 public constant BIND_KEY_TYPEHASH = keccak256(
        "BindKey(address party,bytes32 kemKeyHash,bytes32 dsaPubkeyHash,uint64 validUntil,uint256 nonce,uint64 deadline)"
    );

    struct Binding {
        bytes32 kemKeyHash;
        bytes32 dsaPubkeyHash;
        uint64 boundAt;
        uint64 validUntil;
    }

    /// @notice Binding state for clients: why a party can or cannot receive sealed documents.
    enum State {
        None,
        Valid,
        Expired,
        Stale // the party rotated its on-chain ML-DSA key after binding
    }

    mapping(address => Binding) internal _bindings;

    event KeyBound(address indexed party, bytes32 kemKeyHash, bytes32 dsaPubkeyHash, uint64 validUntil);
    event KeyRebound(address indexed party, bytes32 oldKemKeyHash, bytes32 newKemKeyHash, bytes32 dsaPubkeyHash, uint64 validUntil);

    error ZeroKemKeyHash();
    error AlreadyBound(address party, bytes32 kemKeyHash);
    error InvalidValidUntil(uint64 validUntil);
    error NotBound(address party);
    error KeyExpired(address party, uint64 validUntil);
    error StaleBinding(address party);

    /// @notice Bind (or rebind, e.g. to extend validUntil) `party`'s KEM key hash. Requires `party`'s ML-DSA-87
    ///         signature over the BindKey intent, whose dsaPubkeyHash must be the hash of the key registered on
    ///         chain for `party`.
    function bind(address party, bytes32 kemKeyHash, uint64 validUntil, uint256 nonce, uint64 deadline, bytes calldata sig)
        external
    {
        if (kemKeyHash == bytes32(0)) revert ZeroKemKeyHash();
        if (validUntil <= block.timestamp) revert InvalidValidUntil(validUntil);
        bytes memory pubkey = _registeredKey(party);
        bytes32 dsaPubkeyHash = keccak256(pubkey);
        Binding memory old = _bindings[party];
        if (old.kemKeyHash == kemKeyHash && old.dsaPubkeyHash == dsaPubkeyHash && old.validUntil == validUntil) {
            revert AlreadyBound(party, kemKeyHash);
        }

        bytes32 structHash =
            keccak256(abi.encode(BIND_KEY_TYPEHASH, party, kemKeyHash, dsaPubkeyHash, validUntil, nonce, deadline));
        _authorizeWithKey(party, pubkey, BIND_KEY_TYPEHASH, structHash, nonce, deadline, sig);

        _bindings[party] = Binding(kemKeyHash, dsaPubkeyHash, uint64(block.timestamp), validUntil);
        if (old.kemKeyHash == bytes32(0)) emit KeyBound(party, kemKeyHash, dsaPubkeyHash, validUntil);
        else emit KeyRebound(party, old.kemKeyHash, kemKeyHash, dsaPubkeyHash, validUntil);
    }

    /// @notice True when `party` bound exactly `kemKeyHash` with its current ML-DSA key and it has not expired.
    function isBound(address party, bytes32 kemKeyHash) external view returns (bool) {
        return stateOf(party) == State.Valid && _bindings[party].kemKeyHash == kemKeyHash;
    }

    /// @notice True when `party` has a valid (current, unexpired) binding.
    function hasBinding(address party) public view returns (bool) {
        return stateOf(party) == State.Valid;
    }

    /// @notice Reverts with the reason a party cannot be used (NotBound / KeyExpired / StaleBinding).
    function requireBound(address party) external view {
        State s = stateOf(party);
        if (s == State.Valid) return;
        if (s == State.None) revert NotBound(party);
        if (s == State.Expired) revert KeyExpired(party, _bindings[party].validUntil);
        revert StaleBinding(party);
    }

    function stateOf(address party) public view returns (State) {
        Binding memory b = _bindings[party];
        if (b.kemKeyHash == bytes32(0)) return State.None;
        if (!_isCurrent(party, b)) return State.Stale;
        if (block.timestamp > b.validUntil) return State.Expired;
        return State.Valid;
    }

    function bindingOf(address party) external view returns (Binding memory) {
        return _bindings[party];
    }

    /// @dev A binding is stale once the party rotates its on-chain ML-DSA key.
    function _isCurrent(address party, Binding memory b) internal view returns (bool) {
        (bool ok, bytes memory ret) =
            PQC_KEY_STATUS.staticcall(abi.encodeWithSignature("pqcKeyStatus(address)", party));
        if (!ok || ret.length < 128) return false;
        (bool registered,, bytes memory pubkey,) = abi.decode(ret, (bool, uint8, bytes, bool));
        return registered && keccak256(pubkey) == b.dsaPubkeyHash;
    }
}

// src/PqHolderEligibility.sol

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

// lib/openzeppelin-contracts/contracts/interfaces/IERC4626.sol

// OpenZeppelin Contracts (last updated v5.5.0) (interfaces/IERC4626.sol)

/**
 * @dev Interface of the ERC-4626 "Tokenized Vault Standard", as defined in
 * https://eips.ethereum.org/EIPS/eip-4626[ERC-4626].
 */
interface IERC4626 is IERC20, IERC20Metadata {
    event Deposit(address indexed sender, address indexed owner, uint256 assets, uint256 shares);

    event Withdraw(
        address indexed sender,
        address indexed receiver,
        address indexed owner,
        uint256 assets,
        uint256 shares
    );

    /**
     * @dev Returns the address of the underlying token used for the Vault for accounting, depositing, and withdrawing.
     *
     * - MUST be an ERC-20 token contract.
     * - MUST NOT revert.
     */
    function asset() external view returns (address assetTokenAddress);

    /**
     * @dev Returns the total amount of the underlying asset that is “managed” by Vault.
     *
     * - SHOULD include any compounding that occurs from yield.
     * - MUST be inclusive of any fees that are charged against assets in the Vault.
     * - MUST NOT revert.
     */
    function totalAssets() external view returns (uint256 totalManagedAssets);

    /**
     * @dev Returns the amount of shares that the Vault would exchange for the amount of assets provided, in an ideal
     * scenario where all the conditions are met.
     *
     * - MUST NOT be inclusive of any fees that are charged against assets in the Vault.
     * - MUST NOT show any variations depending on the caller.
     * - MUST NOT reflect slippage or other on-chain conditions, when performing the actual exchange.
     * - MUST NOT revert.
     *
     * NOTE: This calculation MAY NOT reflect the “per-user” price-per-share, and instead should reflect the
     * “average-user’s” price-per-share, meaning what the average user should expect to see when exchanging to and
     * from.
     */
    function convertToShares(uint256 assets) external view returns (uint256 shares);

    /**
     * @dev Returns the amount of assets that the Vault would exchange for the amount of shares provided, in an ideal
     * scenario where all the conditions are met.
     *
     * - MUST NOT be inclusive of any fees that are charged against assets in the Vault.
     * - MUST NOT show any variations depending on the caller.
     * - MUST NOT reflect slippage or other on-chain conditions, when performing the actual exchange.
     * - MUST NOT revert.
     *
     * NOTE: This calculation MAY NOT reflect the “per-user” price-per-share, and instead should reflect the
     * “average-user’s” price-per-share, meaning what the average user should expect to see when exchanging to and
     * from.
     */
    function convertToAssets(uint256 shares) external view returns (uint256 assets);

    /**
     * @dev Returns the maximum amount of the underlying asset that can be deposited into the Vault for the receiver,
     * through a deposit call.
     *
     * - MUST return a limited value if receiver is subject to some deposit limit.
     * - MUST return 2 ** 256 - 1 if there is no limit on the maximum amount of assets that may be deposited.
     * - MUST NOT revert.
     */
    function maxDeposit(address receiver) external view returns (uint256 maxAssets);

    /**
     * @dev Allows an on-chain or off-chain user to simulate the effects of their deposit at the current block, given
     * current on-chain conditions.
     *
     * - MUST return as close to and no more than the exact amount of Vault shares that would be minted in a deposit
     *   call in the same transaction. I.e. deposit should return the same or more shares as previewDeposit if called
     *   in the same transaction.
     * - MUST NOT account for deposit limits like those returned from maxDeposit and should always act as though the
     *   deposit would be accepted, regardless if the user has enough tokens approved, etc.
     * - MUST be inclusive of deposit fees. Integrators should be aware of the existence of deposit fees.
     * - MUST NOT revert.
     *
     * NOTE: any unfavorable discrepancy between convertToShares and previewDeposit SHOULD be considered slippage in
     * share price or some other type of condition, meaning the depositor will lose assets by depositing.
     */
    function previewDeposit(uint256 assets) external view returns (uint256 shares);

    /**
     * @dev Deposit `assets` underlying tokens and send the corresponding number of vault shares (`shares`) to `receiver`.
     *
     * - MUST emit the Deposit event.
     * - MAY support an additional flow in which the underlying tokens are owned by the Vault contract before the
     *   deposit execution, and are accounted for during deposit.
     * - MUST revert if all of assets cannot be deposited (due to deposit limit being reached, slippage, the user not
     *   approving enough underlying tokens to the Vault contract, etc).
     *
     * NOTE: most implementations will require pre-approval of the Vault with the Vault’s underlying asset token.
     */
    function deposit(uint256 assets, address receiver) external returns (uint256 shares);

    /**
     * @dev Returns the maximum amount of the Vault shares that can be minted for the receiver, through a mint call.
     * - MUST return a limited value if receiver is subject to some mint limit.
     * - MUST return 2 ** 256 - 1 if there is no limit on the maximum amount of shares that may be minted.
     * - MUST NOT revert.
     */
    function maxMint(address receiver) external view returns (uint256 maxShares);

    /**
     * @dev Allows an on-chain or off-chain user to simulate the effects of their mint at the current block, given
     * current on-chain conditions.
     *
     * - MUST return as close to and no fewer than the exact amount of assets that would be deposited in a mint call
     *   in the same transaction. I.e. mint should return the same or fewer assets as previewMint if called in the
     *   same transaction.
     * - MUST NOT account for mint limits like those returned from maxMint and should always act as though the mint
     *   would be accepted, regardless if the user has enough tokens approved, etc.
     * - MUST be inclusive of deposit fees. Integrators should be aware of the existence of deposit fees.
     * - MUST NOT revert.
     *
     * NOTE: any unfavorable discrepancy between convertToAssets and previewMint SHOULD be considered slippage in
     * share price or some other type of condition, meaning the depositor will lose assets by minting.
     */
    function previewMint(uint256 shares) external view returns (uint256 assets);

    /**
     * @dev Mints exactly `shares` vault shares to `receiver` in exchange for `assets` underlying tokens.
     *
     * - MUST emit the Deposit event.
     * - MAY support an additional flow in which the underlying tokens are owned by the Vault contract before the mint
     *   execution, and are accounted for during mint.
     * - MUST revert if all of shares cannot be minted (due to deposit limit being reached, slippage, the user not
     *   approving enough underlying tokens to the Vault contract, etc).
     *
     * NOTE: most implementations will require pre-approval of the Vault with the Vault’s underlying asset token.
     */
    function mint(uint256 shares, address receiver) external returns (uint256 assets);

    /**
     * @dev Returns the maximum amount of the underlying asset that can be withdrawn from the owner balance in the
     * Vault, through a withdraw call.
     *
     * - MUST return a limited value if owner is subject to some withdrawal limit or timelock.
     * - MUST NOT revert.
     */
    function maxWithdraw(address owner) external view returns (uint256 maxAssets);

    /**
     * @dev Allows an on-chain or off-chain user to simulate the effects of their withdrawal at the current block,
     * given current on-chain conditions.
     *
     * - MUST return as close to and no fewer than the exact amount of Vault shares that would be burned in a withdraw
     *   call in the same transaction. I.e. withdraw should return the same or fewer shares as previewWithdraw if
     *   called
     *   in the same transaction.
     * - MUST NOT account for withdrawal limits like those returned from maxWithdraw and should always act as though
     *   the withdrawal would be accepted, regardless if the user has enough shares, etc.
     * - MUST be inclusive of withdrawal fees. Integrators should be aware of the existence of withdrawal fees.
     * - MUST NOT revert.
     *
     * NOTE: any unfavorable discrepancy between convertToShares and previewWithdraw SHOULD be considered slippage in
     * share price or some other type of condition, meaning the depositor will lose assets by depositing.
     */
    function previewWithdraw(uint256 assets) external view returns (uint256 shares);

    /**
     * @dev Burns shares from owner and sends exactly assets of underlying tokens to receiver.
     *
     * - MUST emit the Withdraw event.
     * - MAY support an additional flow in which the underlying tokens are owned by the Vault contract before the
     *   withdraw execution, and are accounted for during withdraw.
     * - MUST revert if all of assets cannot be withdrawn (due to withdrawal limit being reached, slippage, the owner
     *   not having enough shares, etc).
     *
     * Note that some implementations will require pre-requesting to the Vault before a withdrawal may be performed.
     * Those methods should be performed separately.
     */
    function withdraw(uint256 assets, address receiver, address owner) external returns (uint256 shares);

    /**
     * @dev Returns the maximum amount of Vault shares that can be redeemed from the owner balance in the Vault,
     * through a redeem call.
     *
     * - MUST return a limited value if owner is subject to some withdrawal limit or timelock.
     * - MUST return balanceOf(owner) if owner is not subject to any withdrawal limit or timelock.
     * - MUST NOT revert.
     */
    function maxRedeem(address owner) external view returns (uint256 maxShares);

    /**
     * @dev Allows an on-chain or off-chain user to simulate the effects of their redemption at the current block,
     * given current on-chain conditions.
     *
     * - MUST return as close to and no more than the exact amount of assets that would be withdrawn in a redeem call
     *   in the same transaction. I.e. redeem should return the same or more assets as previewRedeem if called in the
     *   same transaction.
     * - MUST NOT account for redemption limits like those returned from maxRedeem and should always act as though the
     *   redemption would be accepted, regardless if the user has enough shares, etc.
     * - MUST be inclusive of withdrawal fees. Integrators should be aware of the existence of withdrawal fees.
     * - MUST NOT revert.
     *
     * NOTE: any unfavorable discrepancy between convertToAssets and previewRedeem SHOULD be considered slippage in
     * share price or some other type of condition, meaning the depositor will lose assets by redeeming.
     */
    function previewRedeem(uint256 shares) external view returns (uint256 assets);

    /**
     * @dev Burns exactly shares from owner and sends assets of underlying tokens to receiver.
     *
     * - MUST emit the Withdraw event.
     * - MAY support an additional flow in which the underlying tokens are owned by the Vault contract before the
     *   redeem execution, and are accounted for during redeem.
     * - MUST revert if all of shares cannot be redeemed (due to withdrawal limit being reached, slippage, the owner
     *   not having enough shares, etc).
     *
     * NOTE: some implementations will require pre-requesting to the Vault before a withdrawal may be performed.
     * Those methods should be performed separately.
     */
    function redeem(uint256 shares, address receiver, address owner) external returns (uint256 assets);
}

// lib/openzeppelin-contracts/contracts/utils/math/Math.sol

// OpenZeppelin Contracts (last updated v5.5.0) (utils/math/Math.sol)

/**
 * @dev Standard math utilities missing in the Solidity language.
 */
library Math {
    enum Rounding {
        Floor, // Toward negative infinity
        Ceil, // Toward positive infinity
        Trunc, // Toward zero
        Expand // Away from zero
    }

    /**
     * @dev Return the 512-bit addition of two uint256.
     *
     * The result is stored in two 256 variables such that sum = high * 2²⁵⁶ + low.
     */
    function add512(uint256 a, uint256 b) internal pure returns (uint256 high, uint256 low) {
        assembly ("memory-safe") {
            low := add(a, b)
            high := lt(low, a)
        }
    }

    /**
     * @dev Return the 512-bit multiplication of two uint256.
     *
     * The result is stored in two 256 variables such that product = high * 2²⁵⁶ + low.
     */
    function mul512(uint256 a, uint256 b) internal pure returns (uint256 high, uint256 low) {
        // 512-bit multiply [high low] = x * y. Compute the product mod 2²⁵⁶ and mod 2²⁵⁶ - 1, then use
        // the Chinese Remainder Theorem to reconstruct the 512 bit result. The result is stored in two 256
        // variables such that product = high * 2²⁵⁶ + low.
        assembly ("memory-safe") {
            let mm := mulmod(a, b, not(0))
            low := mul(a, b)
            high := sub(sub(mm, low), lt(mm, low))
        }
    }

    /**
     * @dev Returns the addition of two unsigned integers, with a success flag (no overflow).
     */
    function tryAdd(uint256 a, uint256 b) internal pure returns (bool success, uint256 result) {
        unchecked {
            uint256 c = a + b;
            success = c >= a;
            result = c * SafeCast.toUint(success);
        }
    }

    /**
     * @dev Returns the subtraction of two unsigned integers, with a success flag (no overflow).
     */
    function trySub(uint256 a, uint256 b) internal pure returns (bool success, uint256 result) {
        unchecked {
            uint256 c = a - b;
            success = c <= a;
            result = c * SafeCast.toUint(success);
        }
    }

    /**
     * @dev Returns the multiplication of two unsigned integers, with a success flag (no overflow).
     */
    function tryMul(uint256 a, uint256 b) internal pure returns (bool success, uint256 result) {
        unchecked {
            uint256 c = a * b;
            assembly ("memory-safe") {
                // Only true when the multiplication doesn't overflow
                // (c / a == b) || (a == 0)
                success := or(eq(div(c, a), b), iszero(a))
            }
            // equivalent to: success ? c : 0
            result = c * SafeCast.toUint(success);
        }
    }

    /**
     * @dev Returns the division of two unsigned integers, with a success flag (no division by zero).
     */
    function tryDiv(uint256 a, uint256 b) internal pure returns (bool success, uint256 result) {
        unchecked {
            success = b > 0;
            assembly ("memory-safe") {
                // The `DIV` opcode returns zero when the denominator is 0.
                result := div(a, b)
            }
        }
    }

    /**
     * @dev Returns the remainder of dividing two unsigned integers, with a success flag (no division by zero).
     */
    function tryMod(uint256 a, uint256 b) internal pure returns (bool success, uint256 result) {
        unchecked {
            success = b > 0;
            assembly ("memory-safe") {
                // The `MOD` opcode returns zero when the denominator is 0.
                result := mod(a, b)
            }
        }
    }

    /**
     * @dev Unsigned saturating addition, bounds to `2²⁵⁶ - 1` instead of overflowing.
     */
    function saturatingAdd(uint256 a, uint256 b) internal pure returns (uint256) {
        (bool success, uint256 result) = tryAdd(a, b);
        return ternary(success, result, type(uint256).max);
    }

    /**
     * @dev Unsigned saturating subtraction, bounds to zero instead of overflowing.
     */
    function saturatingSub(uint256 a, uint256 b) internal pure returns (uint256) {
        (, uint256 result) = trySub(a, b);
        return result;
    }

    /**
     * @dev Unsigned saturating multiplication, bounds to `2²⁵⁶ - 1` instead of overflowing.
     */
    function saturatingMul(uint256 a, uint256 b) internal pure returns (uint256) {
        (bool success, uint256 result) = tryMul(a, b);
        return ternary(success, result, type(uint256).max);
    }

    /**
     * @dev Branchless ternary evaluation for `condition ? a : b`. Gas costs are constant.
     *
     * IMPORTANT: This function may reduce bytecode size and consume less gas when used standalone.
     * However, the compiler may optimize Solidity ternary operations (i.e. `condition ? a : b`) to only compute
     * one branch when needed, making this function more expensive.
     */
    function ternary(bool condition, uint256 a, uint256 b) internal pure returns (uint256) {
        unchecked {
            // branchless ternary works because:
            // b ^ (a ^ b) == a
            // b ^ 0 == b
            return b ^ ((a ^ b) * SafeCast.toUint(condition));
        }
    }

    /**
     * @dev Returns the largest of two numbers.
     */
    function max(uint256 a, uint256 b) internal pure returns (uint256) {
        return ternary(a > b, a, b);
    }

    /**
     * @dev Returns the smallest of two numbers.
     */
    function min(uint256 a, uint256 b) internal pure returns (uint256) {
        return ternary(a < b, a, b);
    }

    /**
     * @dev Returns the average of two numbers. The result is rounded towards
     * zero.
     */
    function average(uint256 a, uint256 b) internal pure returns (uint256) {
        // (a + b) / 2 can overflow.
        return (a & b) + (a ^ b) / 2;
    }

    /**
     * @dev Returns the ceiling of the division of two numbers.
     *
     * This differs from standard division with `/` in that it rounds towards infinity instead
     * of rounding towards zero.
     */
    function ceilDiv(uint256 a, uint256 b) internal pure returns (uint256) {
        if (b == 0) {
            // Guarantee the same behavior as in a regular Solidity division.
            Panic.panic(Panic.DIVISION_BY_ZERO);
        }

        // The following calculation ensures accurate ceiling division without overflow.
        // Since a is non-zero, (a - 1) / b will not overflow.
        // The largest possible result occurs when (a - 1) / b is type(uint256).max,
        // but the largest value we can obtain is type(uint256).max - 1, which happens
        // when a = type(uint256).max and b = 1.
        unchecked {
            return SafeCast.toUint(a > 0) * ((a - 1) / b + 1);
        }
    }

    /**
     * @dev Calculates floor(x * y / denominator) with full precision. Throws if result overflows a uint256 or
     * denominator == 0.
     *
     * Original credit to Remco Bloemen under MIT license (https://xn--2-umb.com/21/muldiv) with further edits by
     * Uniswap Labs also under MIT license.
     */
    function mulDiv(uint256 x, uint256 y, uint256 denominator) internal pure returns (uint256 result) {
        unchecked {
            (uint256 high, uint256 low) = mul512(x, y);

            // Handle non-overflow cases, 256 by 256 division.
            if (high == 0) {
                // Solidity will revert if denominator == 0, unlike the div opcode on its own.
                // The surrounding unchecked block does not change this fact.
                // See https://docs.soliditylang.org/en/latest/control-structures.html#checked-or-unchecked-arithmetic.
                return low / denominator;
            }

            // Make sure the result is less than 2²⁵⁶. Also prevents denominator == 0.
            if (denominator <= high) {
                Panic.panic(ternary(denominator == 0, Panic.DIVISION_BY_ZERO, Panic.UNDER_OVERFLOW));
            }

            ///////////////////////////////////////////////
            // 512 by 256 division.
            ///////////////////////////////////////////////

            // Make division exact by subtracting the remainder from [high low].
            uint256 remainder;
            assembly ("memory-safe") {
                // Compute remainder using mulmod.
                remainder := mulmod(x, y, denominator)

                // Subtract 256 bit number from 512 bit number.
                high := sub(high, gt(remainder, low))
                low := sub(low, remainder)
            }

            // Factor powers of two out of denominator and compute largest power of two divisor of denominator.
            // Always >= 1. See https://cs.stackexchange.com/q/138556/92363.

            uint256 twos = denominator & (0 - denominator);
            assembly ("memory-safe") {
                // Divide denominator by twos.
                denominator := div(denominator, twos)

                // Divide [high low] by twos.
                low := div(low, twos)

                // Flip twos such that it is 2²⁵⁶ / twos. If twos is zero, then it becomes one.
                twos := add(div(sub(0, twos), twos), 1)
            }

            // Shift in bits from high into low.
            low |= high * twos;

            // Invert denominator mod 2²⁵⁶. Now that denominator is an odd number, it has an inverse modulo 2²⁵⁶ such
            // that denominator * inv ≡ 1 mod 2²⁵⁶. Compute the inverse by starting with a seed that is correct for
            // four bits. That is, denominator * inv ≡ 1 mod 2⁴.
            uint256 inverse = (3 * denominator) ^ 2;

            // Use the Newton-Raphson iteration to improve the precision. Thanks to Hensel's lifting lemma, this also
            // works in modular arithmetic, doubling the correct bits in each step.
            inverse *= 2 - denominator * inverse; // inverse mod 2⁸
            inverse *= 2 - denominator * inverse; // inverse mod 2¹⁶
            inverse *= 2 - denominator * inverse; // inverse mod 2³²
            inverse *= 2 - denominator * inverse; // inverse mod 2⁶⁴
            inverse *= 2 - denominator * inverse; // inverse mod 2¹²⁸
            inverse *= 2 - denominator * inverse; // inverse mod 2²⁵⁶

            // Because the division is now exact we can divide by multiplying with the modular inverse of denominator.
            // This will give us the correct result modulo 2²⁵⁶. Since the preconditions guarantee that the outcome is
            // less than 2²⁵⁶, this is the final result. We don't need to compute the high bits of the result and high
            // is no longer required.
            result = low * inverse;
            return result;
        }
    }

    /**
     * @dev Calculates x * y / denominator with full precision, following the selected rounding direction.
     */
    function mulDiv(uint256 x, uint256 y, uint256 denominator, Rounding rounding) internal pure returns (uint256) {
        return mulDiv(x, y, denominator) + SafeCast.toUint(unsignedRoundsUp(rounding) && mulmod(x, y, denominator) > 0);
    }

    /**
     * @dev Calculates floor(x * y >> n) with full precision. Throws if result overflows a uint256.
     */
    function mulShr(uint256 x, uint256 y, uint8 n) internal pure returns (uint256 result) {
        unchecked {
            (uint256 high, uint256 low) = mul512(x, y);
            if (high >= 1 << n) {
                Panic.panic(Panic.UNDER_OVERFLOW);
            }
            return (high << (256 - n)) | (low >> n);
        }
    }

    /**
     * @dev Calculates x * y >> n with full precision, following the selected rounding direction.
     */
    function mulShr(uint256 x, uint256 y, uint8 n, Rounding rounding) internal pure returns (uint256) {
        return mulShr(x, y, n) + SafeCast.toUint(unsignedRoundsUp(rounding) && mulmod(x, y, 1 << n) > 0);
    }

    /**
     * @dev Calculate the modular multiplicative inverse of a number in Z/nZ.
     *
     * If n is a prime, then Z/nZ is a field. In that case all elements are inversible, except 0.
     * If n is not a prime, then Z/nZ is not a field, and some elements might not be inversible.
     *
     * If the input value is not inversible, 0 is returned.
     *
     * NOTE: If you know for sure that n is (big) a prime, it may be cheaper to use Fermat's little theorem and get the
     * inverse using `Math.modExp(a, n - 2, n)`. See {invModPrime}.
     */
    function invMod(uint256 a, uint256 n) internal pure returns (uint256) {
        unchecked {
            if (n == 0) return 0;

            // The inverse modulo is calculated using the Extended Euclidean Algorithm (iterative version)
            // Used to compute integers x and y such that: ax + ny = gcd(a, n).
            // When the gcd is 1, then the inverse of a modulo n exists and it's x.
            // ax + ny = 1
            // ax = 1 + (-y)n
            // ax ≡ 1 (mod n) # x is the inverse of a modulo n

            // If the remainder is 0 the gcd is n right away.
            uint256 remainder = a % n;
            uint256 gcd = n;

            // Therefore the initial coefficients are:
            // ax + ny = gcd(a, n) = n
            // 0a + 1n = n
            int256 x = 0;
            int256 y = 1;

            while (remainder != 0) {
                uint256 quotient = gcd / remainder;

                (gcd, remainder) = (
                    // The old remainder is the next gcd to try.
                    remainder,
                    // Compute the next remainder.
                    // Can't overflow given that (a % gcd) * (gcd // (a % gcd)) <= gcd
                    // where gcd is at most n (capped to type(uint256).max)
                    gcd - remainder * quotient
                );

                (x, y) = (
                    // Increment the coefficient of a.
                    y,
                    // Decrement the coefficient of n.
                    // Can overflow, but the result is casted to uint256 so that the
                    // next value of y is "wrapped around" to a value between 0 and n - 1.
                    x - y * int256(quotient)
                );
            }

            if (gcd != 1) return 0; // No inverse exists.
            return ternary(x < 0, n - uint256(-x), uint256(x)); // Wrap the result if it's negative.
        }
    }

    /**
     * @dev Variant of {invMod}. More efficient, but only works if `p` is known to be a prime greater than `2`.
     *
     * From https://en.wikipedia.org/wiki/Fermat%27s_little_theorem[Fermat's little theorem], we know that if p is
     * prime, then `a**(p-1) ≡ 1 mod p`. As a consequence, we have `a * a**(p-2) ≡ 1 mod p`, which means that
     * `a**(p-2)` is the modular multiplicative inverse of a in Fp.
     *
     * NOTE: this function does NOT check that `p` is a prime greater than `2`.
     */
    function invModPrime(uint256 a, uint256 p) internal view returns (uint256) {
        unchecked {
            return Math.modExp(a, p - 2, p);
        }
    }

    /**
     * @dev Returns the modular exponentiation of the specified base, exponent and modulus (b ** e % m)
     *
     * Requirements:
     * - modulus can't be zero
     * - underlying staticcall to precompile must succeed
     *
     * IMPORTANT: The result is only valid if the underlying call succeeds. When using this function, make
     * sure the chain you're using it on supports the precompiled contract for modular exponentiation
     * at address 0x05 as specified in https://eips.ethereum.org/EIPS/eip-198[EIP-198]. Otherwise,
     * the underlying function will succeed given the lack of a revert, but the result may be incorrectly
     * interpreted as 0.
     */
    function modExp(uint256 b, uint256 e, uint256 m) internal view returns (uint256) {
        (bool success, uint256 result) = tryModExp(b, e, m);
        if (!success) {
            Panic.panic(Panic.DIVISION_BY_ZERO);
        }
        return result;
    }

    /**
     * @dev Returns the modular exponentiation of the specified base, exponent and modulus (b ** e % m).
     * It includes a success flag indicating if the operation succeeded. Operation will be marked as failed if trying
     * to operate modulo 0 or if the underlying precompile reverted.
     *
     * IMPORTANT: The result is only valid if the success flag is true. When using this function, make sure the chain
     * you're using it on supports the precompiled contract for modular exponentiation at address 0x05 as specified in
     * https://eips.ethereum.org/EIPS/eip-198[EIP-198]. Otherwise, the underlying function will succeed given the lack
     * of a revert, but the result may be incorrectly interpreted as 0.
     */
    function tryModExp(uint256 b, uint256 e, uint256 m) internal view returns (bool success, uint256 result) {
        if (m == 0) return (false, 0);
        assembly ("memory-safe") {
            let ptr := mload(0x40)
            // | Offset    | Content    | Content (Hex)                                                      |
            // |-----------|------------|--------------------------------------------------------------------|
            // | 0x00:0x1f | size of b  | 0x0000000000000000000000000000000000000000000000000000000000000020 |
            // | 0x20:0x3f | size of e  | 0x0000000000000000000000000000000000000000000000000000000000000020 |
            // | 0x40:0x5f | size of m  | 0x0000000000000000000000000000000000000000000000000000000000000020 |
            // | 0x60:0x7f | value of b | 0x<.............................................................b> |
            // | 0x80:0x9f | value of e | 0x<.............................................................e> |
            // | 0xa0:0xbf | value of m | 0x<.............................................................m> |
            mstore(ptr, 0x20)
            mstore(add(ptr, 0x20), 0x20)
            mstore(add(ptr, 0x40), 0x20)
            mstore(add(ptr, 0x60), b)
            mstore(add(ptr, 0x80), e)
            mstore(add(ptr, 0xa0), m)

            // Given the result < m, it's guaranteed to fit in 32 bytes,
            // so we can use the memory scratch space located at offset 0.
            success := staticcall(gas(), 0x05, ptr, 0xc0, 0x00, 0x20)
            result := mload(0x00)
        }
    }

    /**
     * @dev Variant of {modExp} that supports inputs of arbitrary length.
     */
    function modExp(bytes memory b, bytes memory e, bytes memory m) internal view returns (bytes memory) {
        (bool success, bytes memory result) = tryModExp(b, e, m);
        if (!success) {
            Panic.panic(Panic.DIVISION_BY_ZERO);
        }
        return result;
    }

    /**
     * @dev Variant of {tryModExp} that supports inputs of arbitrary length.
     */
    function tryModExp(
        bytes memory b,
        bytes memory e,
        bytes memory m
    ) internal view returns (bool success, bytes memory result) {
        if (_zeroBytes(m)) return (false, new bytes(0));

        uint256 mLen = m.length;

        // Encode call args in result and move the free memory pointer
        result = abi.encodePacked(b.length, e.length, mLen, b, e, m);

        assembly ("memory-safe") {
            let dataPtr := add(result, 0x20)
            // Write result on top of args to avoid allocating extra memory.
            success := staticcall(gas(), 0x05, dataPtr, mload(result), dataPtr, mLen)
            // Overwrite the length.
            // result.length > returndatasize() is guaranteed because returndatasize() == m.length
            mstore(result, mLen)
            // Set the memory pointer after the returned data.
            mstore(0x40, add(dataPtr, mLen))
        }
    }

    /**
     * @dev Returns whether the provided byte array is zero.
     */
    function _zeroBytes(bytes memory byteArray) private pure returns (bool) {
        for (uint256 i = 0; i < byteArray.length; ++i) {
            if (byteArray[i] != 0) {
                return false;
            }
        }
        return true;
    }

    /**
     * @dev Returns the square root of a number. If the number is not a perfect square, the value is rounded
     * towards zero.
     *
     * This method is based on Newton's method for computing square roots; the algorithm is restricted to only
     * using integer operations.
     */
    function sqrt(uint256 a) internal pure returns (uint256) {
        unchecked {
            // Take care of easy edge cases when a == 0 or a == 1
            if (a <= 1) {
                return a;
            }

            // In this function, we use Newton's method to get a root of `f(x) := x² - a`. It involves building a
            // sequence x_n that converges toward sqrt(a). For each iteration x_n, we also define the error between
            // the current value as `ε_n = | x_n - sqrt(a) |`.
            //
            // For our first estimation, we consider `e` the smallest power of 2 which is bigger than the square root
            // of the target. (i.e. `2**(e-1) ≤ sqrt(a) < 2**e`). We know that `e ≤ 128` because `(2¹²⁸)² = 2²⁵⁶` is
            // bigger than any uint256.
            //
            // By noticing that
            // `2**(e-1) ≤ sqrt(a) < 2**e → (2**(e-1))² ≤ a < (2**e)² → 2**(2*e-2) ≤ a < 2**(2*e)`
            // we can deduce that `e - 1` is `log2(a) / 2`. We can thus compute `x_n = 2**(e-1)` using a method similar
            // to the msb function.
            uint256 aa = a;
            uint256 xn = 1;

            if (aa >= (1 << 128)) {
                aa >>= 128;
                xn <<= 64;
            }
            if (aa >= (1 << 64)) {
                aa >>= 64;
                xn <<= 32;
            }
            if (aa >= (1 << 32)) {
                aa >>= 32;
                xn <<= 16;
            }
            if (aa >= (1 << 16)) {
                aa >>= 16;
                xn <<= 8;
            }
            if (aa >= (1 << 8)) {
                aa >>= 8;
                xn <<= 4;
            }
            if (aa >= (1 << 4)) {
                aa >>= 4;
                xn <<= 2;
            }
            if (aa >= (1 << 2)) {
                xn <<= 1;
            }

            // We now have x_n such that `x_n = 2**(e-1) ≤ sqrt(a) < 2**e = 2 * x_n`. This implies ε_n ≤ 2**(e-1).
            //
            // We can refine our estimation by noticing that the middle of that interval minimizes the error.
            // If we move x_n to equal 2**(e-1) + 2**(e-2), then we reduce the error to ε_n ≤ 2**(e-2).
            // This is going to be our x_0 (and ε_0)
            xn = (3 * xn) >> 1; // ε_0 := | x_0 - sqrt(a) | ≤ 2**(e-2)

            // From here, Newton's method give us:
            // x_{n+1} = (x_n + a / x_n) / 2
            //
            // One should note that:
            // x_{n+1}² - a = ((x_n + a / x_n) / 2)² - a
            //              = ((x_n² + a) / (2 * x_n))² - a
            //              = (x_n⁴ + 2 * a * x_n² + a²) / (4 * x_n²) - a
            //              = (x_n⁴ + 2 * a * x_n² + a² - 4 * a * x_n²) / (4 * x_n²)
            //              = (x_n⁴ - 2 * a * x_n² + a²) / (4 * x_n²)
            //              = (x_n² - a)² / (2 * x_n)²
            //              = ((x_n² - a) / (2 * x_n))²
            //              ≥ 0
            // Which proves that for all n ≥ 1, sqrt(a) ≤ x_n
            //
            // This gives us the proof of quadratic convergence of the sequence:
            // ε_{n+1} = | x_{n+1} - sqrt(a) |
            //         = | (x_n + a / x_n) / 2 - sqrt(a) |
            //         = | (x_n² + a - 2*x_n*sqrt(a)) / (2 * x_n) |
            //         = | (x_n - sqrt(a))² / (2 * x_n) |
            //         = | ε_n² / (2 * x_n) |
            //         = ε_n² / | (2 * x_n) |
            //
            // For the first iteration, we have a special case where x_0 is known:
            // ε_1 = ε_0² / | (2 * x_0) |
            //     ≤ (2**(e-2))² / (2 * (2**(e-1) + 2**(e-2)))
            //     ≤ 2**(2*e-4) / (3 * 2**(e-1))
            //     ≤ 2**(e-3) / 3
            //     ≤ 2**(e-3-log2(3))
            //     ≤ 2**(e-4.5)
            //
            // For the following iterations, we use the fact that, 2**(e-1) ≤ sqrt(a) ≤ x_n:
            // ε_{n+1} = ε_n² / | (2 * x_n) |
            //         ≤ (2**(e-k))² / (2 * 2**(e-1))
            //         ≤ 2**(2*e-2*k) / 2**e
            //         ≤ 2**(e-2*k)
            xn = (xn + a / xn) >> 1; // ε_1 := | x_1 - sqrt(a) | ≤ 2**(e-4.5)  -- special case, see above
            xn = (xn + a / xn) >> 1; // ε_2 := | x_2 - sqrt(a) | ≤ 2**(e-9)    -- general case with k = 4.5
            xn = (xn + a / xn) >> 1; // ε_3 := | x_3 - sqrt(a) | ≤ 2**(e-18)   -- general case with k = 9
            xn = (xn + a / xn) >> 1; // ε_4 := | x_4 - sqrt(a) | ≤ 2**(e-36)   -- general case with k = 18
            xn = (xn + a / xn) >> 1; // ε_5 := | x_5 - sqrt(a) | ≤ 2**(e-72)   -- general case with k = 36
            xn = (xn + a / xn) >> 1; // ε_6 := | x_6 - sqrt(a) | ≤ 2**(e-144)  -- general case with k = 72

            // Because e ≤ 128 (as discussed during the first estimation phase), we know have reached a precision
            // ε_6 ≤ 2**(e-144) < 1. Given we're operating on integers, then we can ensure that xn is now either
            // sqrt(a) or sqrt(a) + 1.
            return xn - SafeCast.toUint(xn > a / xn);
        }
    }

    /**
     * @dev Calculates sqrt(a), following the selected rounding direction.
     */
    function sqrt(uint256 a, Rounding rounding) internal pure returns (uint256) {
        unchecked {
            uint256 result = sqrt(a);
            return result + SafeCast.toUint(unsignedRoundsUp(rounding) && result * result < a);
        }
    }

    /**
     * @dev Return the log in base 2 of a positive value rounded towards zero.
     * Returns 0 if given 0.
     */
    function log2(uint256 x) internal pure returns (uint256 r) {
        // If value has upper 128 bits set, log2 result is at least 128
        r = SafeCast.toUint(x > 0xffffffffffffffffffffffffffffffff) << 7;
        // If upper 64 bits of 128-bit half set, add 64 to result
        r |= SafeCast.toUint((x >> r) > 0xffffffffffffffff) << 6;
        // If upper 32 bits of 64-bit half set, add 32 to result
        r |= SafeCast.toUint((x >> r) > 0xffffffff) << 5;
        // If upper 16 bits of 32-bit half set, add 16 to result
        r |= SafeCast.toUint((x >> r) > 0xffff) << 4;
        // If upper 8 bits of 16-bit half set, add 8 to result
        r |= SafeCast.toUint((x >> r) > 0xff) << 3;
        // If upper 4 bits of 8-bit half set, add 4 to result
        r |= SafeCast.toUint((x >> r) > 0xf) << 2;

        // Shifts value right by the current result and use it as an index into this lookup table:
        //
        // | x (4 bits) |  index  | table[index] = MSB position |
        // |------------|---------|-----------------------------|
        // |    0000    |    0    |        table[0] = 0         |
        // |    0001    |    1    |        table[1] = 0         |
        // |    0010    |    2    |        table[2] = 1         |
        // |    0011    |    3    |        table[3] = 1         |
        // |    0100    |    4    |        table[4] = 2         |
        // |    0101    |    5    |        table[5] = 2         |
        // |    0110    |    6    |        table[6] = 2         |
        // |    0111    |    7    |        table[7] = 2         |
        // |    1000    |    8    |        table[8] = 3         |
        // |    1001    |    9    |        table[9] = 3         |
        // |    1010    |   10    |        table[10] = 3        |
        // |    1011    |   11    |        table[11] = 3        |
        // |    1100    |   12    |        table[12] = 3        |
        // |    1101    |   13    |        table[13] = 3        |
        // |    1110    |   14    |        table[14] = 3        |
        // |    1111    |   15    |        table[15] = 3        |
        //
        // The lookup table is represented as a 32-byte value with the MSB positions for 0-15 in the last 16 bytes.
        assembly ("memory-safe") {
            r := or(r, byte(shr(r, x), 0x0000010102020202030303030303030300000000000000000000000000000000))
        }
    }

    /**
     * @dev Return the log in base 2, following the selected rounding direction, of a positive value.
     * Returns 0 if given 0.
     */
    function log2(uint256 value, Rounding rounding) internal pure returns (uint256) {
        unchecked {
            uint256 result = log2(value);
            return result + SafeCast.toUint(unsignedRoundsUp(rounding) && 1 << result < value);
        }
    }

    /**
     * @dev Return the log in base 10 of a positive value rounded towards zero.
     * Returns 0 if given 0.
     */
    function log10(uint256 value) internal pure returns (uint256) {
        uint256 result = 0;
        unchecked {
            if (value >= 10 ** 64) {
                value /= 10 ** 64;
                result += 64;
            }
            if (value >= 10 ** 32) {
                value /= 10 ** 32;
                result += 32;
            }
            if (value >= 10 ** 16) {
                value /= 10 ** 16;
                result += 16;
            }
            if (value >= 10 ** 8) {
                value /= 10 ** 8;
                result += 8;
            }
            if (value >= 10 ** 4) {
                value /= 10 ** 4;
                result += 4;
            }
            if (value >= 10 ** 2) {
                value /= 10 ** 2;
                result += 2;
            }
            if (value >= 10 ** 1) {
                result += 1;
            }
        }
        return result;
    }

    /**
     * @dev Return the log in base 10, following the selected rounding direction, of a positive value.
     * Returns 0 if given 0.
     */
    function log10(uint256 value, Rounding rounding) internal pure returns (uint256) {
        unchecked {
            uint256 result = log10(value);
            return result + SafeCast.toUint(unsignedRoundsUp(rounding) && 10 ** result < value);
        }
    }

    /**
     * @dev Return the log in base 256 of a positive value rounded towards zero.
     * Returns 0 if given 0.
     *
     * Adding one to the result gives the number of pairs of hex symbols needed to represent `value` as a hex string.
     */
    function log256(uint256 x) internal pure returns (uint256 r) {
        // If value has upper 128 bits set, log2 result is at least 128
        r = SafeCast.toUint(x > 0xffffffffffffffffffffffffffffffff) << 7;
        // If upper 64 bits of 128-bit half set, add 64 to result
        r |= SafeCast.toUint((x >> r) > 0xffffffffffffffff) << 6;
        // If upper 32 bits of 64-bit half set, add 32 to result
        r |= SafeCast.toUint((x >> r) > 0xffffffff) << 5;
        // If upper 16 bits of 32-bit half set, add 16 to result
        r |= SafeCast.toUint((x >> r) > 0xffff) << 4;
        // Add 1 if upper 8 bits of 16-bit half set, and divide accumulated result by 8
        return (r >> 3) | SafeCast.toUint((x >> r) > 0xff);
    }

    /**
     * @dev Return the log in base 256, following the selected rounding direction, of a positive value.
     * Returns 0 if given 0.
     */
    function log256(uint256 value, Rounding rounding) internal pure returns (uint256) {
        unchecked {
            uint256 result = log256(value);
            return result + SafeCast.toUint(unsignedRoundsUp(rounding) && 1 << (result << 3) < value);
        }
    }

    /**
     * @dev Returns whether a provided rounding mode is considered rounding up for unsigned integers.
     */
    function unsignedRoundsUp(Rounding rounding) internal pure returns (bool) {
        return uint8(rounding) % 2 == 1;
    }

    /**
     * @dev Counts the number of leading zero bits in a uint256.
     */
    function clz(uint256 x) internal pure returns (uint256) {
        return ternary(x == 0, 256, 255 - log2(x));
    }
}

// lib/openzeppelin-contracts/contracts/utils/Memory.sol

// OpenZeppelin Contracts (last updated v5.5.0) (utils/Memory.sol)

/**
 * @dev Utilities to manipulate memory.
 *
 * Memory is a contiguous and dynamic byte array in which Solidity stores non-primitive types.
 * This library provides functions to manipulate pointers to this dynamic array and work with slices of it.
 *
 * Slices provide a view into a portion of memory without copying data, enabling efficient substring operations.
 *
 * WARNING: When manipulating memory pointers or slices, make sure to follow the Solidity documentation
 * guidelines for https://docs.soliditylang.org/en/v0.8.20/assembly.html#memory-safety[Memory Safety].
 */
library Memory {
    type Pointer is bytes32;

    /// @dev Returns a `Pointer` to the current free `Pointer`.
    function getFreeMemoryPointer() internal pure returns (Pointer ptr) {
        assembly ("memory-safe") {
            ptr := mload(0x40)
        }
    }

    /**
     * @dev Sets the free `Pointer` to a specific value.
     *
     * WARNING: Everything after the pointer may be overwritten.
     **/
    function setFreeMemoryPointer(Pointer ptr) internal pure {
        assembly ("memory-safe") {
            mstore(0x40, ptr)
        }
    }

    /// @dev `Pointer` to `bytes32`. Expects a pointer to a properly ABI-encoded `bytes` object.
    function asBytes32(Pointer ptr) internal pure returns (bytes32) {
        return Pointer.unwrap(ptr);
    }

    /// @dev `bytes32` to `Pointer`. Expects a pointer to a properly ABI-encoded `bytes` object.
    function asPointer(bytes32 value) internal pure returns (Pointer) {
        return Pointer.wrap(value);
    }

    /// @dev Move a pointer forward by a given offset.
    function forward(Pointer ptr, uint256 offset) internal pure returns (Pointer) {
        return Pointer.wrap(bytes32(uint256(Pointer.unwrap(ptr)) + offset));
    }

    /// @dev Equality comparator for memory pointers.
    function equal(Pointer ptr1, Pointer ptr2) internal pure returns (bool) {
        return Pointer.unwrap(ptr1) == Pointer.unwrap(ptr2);
    }

    type Slice is bytes32;

    /// @dev Get a slice representation of a bytes object in memory
    function asSlice(bytes memory self) internal pure returns (Slice result) {
        assembly ("memory-safe") {
            result := or(shl(128, mload(self)), add(self, 0x20))
        }
    }

    /// @dev Returns the length of a given slice (equiv to self.length for calldata slices)
    function length(Slice self) internal pure returns (uint256 result) {
        assembly ("memory-safe") {
            result := shr(128, self)
        }
    }

    /// @dev Offset a memory slice (equivalent to self[start:] for calldata slices)
    function slice(Slice self, uint256 offset) internal pure returns (Slice) {
        if (offset > length(self)) Panic.panic(Panic.ARRAY_OUT_OF_BOUNDS);
        return _asSlice(length(self) - offset, forward(_pointer(self), offset));
    }

    /// @dev Offset and cut a Slice (equivalent to self[start:start+length] for calldata slices)
    function slice(Slice self, uint256 offset, uint256 len) internal pure returns (Slice) {
        if (offset + len > length(self)) Panic.panic(Panic.ARRAY_OUT_OF_BOUNDS);
        return _asSlice(len, forward(_pointer(self), offset));
    }

    /**
     * @dev Read a bytes32 buffer from a given Slice at a specific offset
     *
     * NOTE: If offset > length(slice) - 0x20, part of the return value will be out of bound of the slice. These bytes are zeroed.
     */
    function load(Slice self, uint256 offset) internal pure returns (bytes32 value) {
        uint256 outOfBoundBytes = Math.saturatingSub(0x20 + offset, length(self));
        if (outOfBoundBytes > 0x1f) Panic.panic(Panic.ARRAY_OUT_OF_BOUNDS);

        assembly ("memory-safe") {
            value := and(mload(add(and(self, shr(128, not(0))), offset)), shl(mul(8, outOfBoundBytes), not(0)))
        }
    }

    /// @dev Extract the data corresponding to a Slice (allocate new memory)
    function toBytes(Slice self) internal pure returns (bytes memory result) {
        uint256 len = length(self);
        Memory.Pointer ptr = _pointer(self);
        assembly ("memory-safe") {
            result := mload(0x40)
            mstore(result, len)
            mcopy(add(result, 0x20), ptr, len)
            mstore(0x40, add(add(result, len), 0x20))
        }
    }

    /**
     * @dev Private helper: create a slice from raw values (length and pointer)
     *
     * NOTE: this function MUST NOT be called with `len` or `ptr` that exceed `2**128-1`. This should never be
     * the case of slices produced by `asSlice(bytes)`, and function that reduce the scope of slices
     * (`slice(Slice,uint256)` and `slice(Slice,uint256, uint256)`) should not cause this issue if the parent slice is
     * correct.
     */
    function _asSlice(uint256 len, Memory.Pointer ptr) private pure returns (Slice result) {
        assembly ("memory-safe") {
            result := or(shl(128, len), ptr)
        }
    }

    /// @dev Returns the memory location of a given slice (equiv to self.offset for calldata slices)
    function _pointer(Slice self) private pure returns (Memory.Pointer result) {
        assembly ("memory-safe") {
            result := and(self, shr(128, not(0)))
        }
    }
}

// src/ObligationRegistry.sol

/// @title ObligationRegistry — invoices as commercial obligations with lineage
/// @notice The exporter registers (ML-DSA-signed) a canonical invoice fingerprint; the carrier and then the buyer
///         confirm with their own ML-DSA signatures. A fingerprint can be registered only once: the
///         double-financing guard. Documents never come on chain, only the sha256 id of their sealed
///         container (docHash / blHash, see packages/seal).
///
///         v2 lifecycle (change order 9.1):
///           Draft → Shipped (carrier confirmShipment) → Accepted (buyer confirmByBuyer: goods received, invoice
///           accepted) → Financed (offer accepted or buyer-program early payment) → Paid;
///           Disputed from any state except Paid; Overdue after dueDate + grace without full payment.
///         `milestone` is tracked separately (Shipped or Accepted) because financing may start at Shipped: the
///         buyer can still accept a Financed obligation, which lifts its milestone (60% → 80% advance rate).
///         Status only moves forward — one documented exception: a dispute RESOLVED as "resume" (both parties sign)
///         returns the obligation to the state it had before the dispute.
///         v3 (description 5.9 / change order 9.5): carrier delivery confirmation (sealed proof-of-delivery hash), credit
///         notes signed by seller AND buyer (face value reduced; the controller flags a margin shortfall), disputes with
///         a sealed evidence envelope and two-party resolution (resume with an amount adjustment, or cancel).
interface IMarginCheck {
    function checkMargin(address exporter) external;
}

interface IPaidOf {
    function paidOf(uint256 obligationId) external view returns (uint256);
}

contract ObligationRegistry is PQAuth {
    // Must equal packages/pq INTENT_TYPES exactly (locked by test/IntentVectors.t.sol).
    bytes32 public constant REGISTER_TYPEHASH = keccak256(
        "RegisterObligation(bytes32 fingerprint,address exporter,address buyer,address carrier,uint256 amount,uint64 dueDate,bytes32 docHash,uint256 nonce,uint64 deadline)"
    );
    bytes32 public constant CONFIRM_BUYER_TYPEHASH = keccak256(
        "ConfirmByBuyer(uint256 obligationId,bytes32 fingerprint,bytes32 docHash,address buyer,uint256 nonce,uint64 deadline)"
    );
    bytes32 public constant CONFIRM_SHIPMENT_TYPEHASH = keccak256(
        "ConfirmShipment(uint256 obligationId,bytes32 fingerprint,bytes32 blHash,address carrier,uint256 nonce,uint64 deadline)"
    );
    bytes32 public constant MARK_DISPUTED_TYPEHASH =
        keccak256("MarkDisputed(uint256 obligationId,address party,bytes32 reasonHash,uint256 nonce,uint64 deadline)");
    bytes32 public constant CONFIRM_DELIVERY_TYPEHASH = keccak256(
        "ConfirmDelivery(uint256 obligationId,bytes32 fingerprint,bytes32 podHash,address carrier,uint256 nonce,uint64 deadline)"
    );
    bytes32 public constant CREDIT_NOTE_TYPEHASH = keccak256(
        "IssueCreditNote(uint256 obligationId,uint256 amount,bytes32 reasonHash,uint256 sellerNonce,uint256 buyerNonce,uint64 deadline)"
    );
    bytes32 public constant RESOLVE_DISPUTE_TYPEHASH = keccak256(
        "ResolveDispute(uint256 obligationId,uint8 outcome,uint256 amountAdjust,bytes32 resolutionHash,uint256 sellerNonce,uint256 buyerNonce,uint64 deadline)"
    );
    uint8 public constant OUTCOME_RESUME = 1;
    uint8 public constant OUTCOME_CANCEL = 2;

    /// @dev Bounds the controller's per-exporter loop (audit S1-4).
    uint256 public constant MAX_OBLIGATIONS_PER_EXPORTER = 32;

    enum Status {
        None,
        Draft,
        Shipped,
        Accepted,
        Financed,
        Paid,
        Disputed,
        Overdue,
        Cancelled // v3: dispute resolved as cancelled (final)
    }

    struct Obligation {
        address exporter;
        address buyer;
        address carrier;
        uint128 amount; // token base units (hUSD, 6 decimals)
        uint64 dueDate;
        Status status;
        Status milestone; // None, Shipped or Accepted
        bool financed;
        bool defaulted;
        bytes32 fingerprint;
        bytes32 docHash;
        bytes32 blHash;
        bytes32 disputeReasonHash; // v3: the sealed dispute-evidence envelope's id
        // v3
        bool delivered;
        Status preDisputeStatus;
        uint128 creditNotes; // total face reduction by credit notes and dispute adjustments
        bytes32 podHash; // sealed proof-of-delivery envelope id
    }

    KeyBinding public immutable keyBinding;
    CreditHistory public immutable creditHistory;
    /// @notice Seconds after dueDate + grace before an Overdue obligation can be marked defaulted.
    uint64 public immutable defaultAfter;
    address public immutable deployer;
    address public offerBook;
    address public lockbox;
    address public buyerProgram;
    address public controller;

    uint256 public obligationCount;
    mapping(uint256 => Obligation) internal _obligations;
    mapping(bytes32 => uint256) public obligationOfFingerprint;
    mapping(address => uint256[]) internal _byExporter;

    event ObligationRegistered(
        uint256 indexed id, bytes32 indexed fingerprint, address indexed exporter, address buyer, address carrier, uint256 amount, bytes32 docHash
    );
    event BuyerConfirmed(uint256 indexed id, address indexed buyer);
    event ShipmentConfirmed(uint256 indexed id, address indexed carrier, bytes32 blHash);
    event MilestoneReached(uint256 indexed id, Status milestone);
    event StatusChanged(uint256 indexed id, Status from, Status to);
    event Disputed(uint256 indexed id, address indexed party, bytes32 reasonHash);
    event Defaulted(uint256 indexed id);
    event DeliveryConfirmed(uint256 indexed id, address indexed carrier, bytes32 podHash);
    event CreditNoteIssued(uint256 indexed id, uint256 amount, uint256 newFace, bytes32 reasonHash);
    event DisputeResolved(uint256 indexed id, uint8 outcome, uint256 amountAdjust, uint256 newFace, bytes32 resolutionHash);

    error DuplicateFingerprint(bytes32 fingerprint, uint256 existingId);
    error InvalidParties();
    error InvalidAmount();
    error InvalidHash();
    error UnknownObligation(uint256 id);
    error InvalidTransition(uint256 id, Status from, Status to);
    error AlreadyConfirmed(uint256 id);
    error NotShipped(uint256 id);
    error NotAParty(uint256 id, address party);
    error NotAuthorized(address caller);
    error AlreadyWired();
    error TooManyObligations(address exporter);
    error NotYetOverdue(uint256 id, uint64 overdueAt);
    error NotYetDefaulted(uint256 id, uint64 defaultAt);
    error CreditTooLarge(uint256 id, uint256 amount, uint256 maxAllowed);
    error InvalidOutcome(uint8 outcome);

    constructor(KeyBinding keyBinding_, CreditHistory creditHistory_, uint64 defaultAfter_) {
        keyBinding = keyBinding_;
        creditHistory = creditHistory_;
        defaultAfter = defaultAfter_;
        deployer = msg.sender;
    }

    /// @notice One-time wiring by the deployer; afterwards nobody holds admin powers.
    function wire(address offerBook_, address lockbox_, address buyerProgram_, address controller_) external {
        if (msg.sender != deployer) revert NotAuthorized(msg.sender);
        if (offerBook != address(0)) revert AlreadyWired();
        if (offerBook_ == address(0) || lockbox_ == address(0) || buyerProgram_ == address(0) || controller_ == address(0)) {
            revert InvalidParties();
        }
        offerBook = offerBook_;
        lockbox = lockbox_;
        buyerProgram = buyerProgram_;
        controller = controller_;
    }

    // ---------------------------------------------------------------- signed actions (relayed)

    function registerObligation(
        bytes32 fingerprint,
        address exporter,
        address buyer,
        address carrier,
        uint256 amount,
        uint64 dueDate,
        bytes32 docHash,
        uint256 nonce,
        uint64 deadline,
        bytes calldata sig
    ) external returns (uint256 id) {
        if (fingerprint == bytes32(0) || docHash == bytes32(0)) revert InvalidHash();
        if (exporter == address(0) || buyer == address(0) || carrier == address(0) || exporter == buyer) revert InvalidParties();
        if (amount == 0 || amount > type(uint128).max) revert InvalidAmount();
        uint256 existing = obligationOfFingerprint[fingerprint];
        if (existing != 0) revert DuplicateFingerprint(fingerprint, existing);
        keyBinding.requireBound(exporter);
        keyBinding.requireBound(buyer);
        keyBinding.requireBound(carrier);
        if (_byExporter[exporter].length >= MAX_OBLIGATIONS_PER_EXPORTER) revert TooManyObligations(exporter);

        bytes32 structHash = keccak256(
            abi.encode(REGISTER_TYPEHASH, fingerprint, exporter, buyer, carrier, amount, dueDate, docHash, nonce, deadline)
        );
        _authorize(exporter, REGISTER_TYPEHASH, structHash, nonce, deadline, sig);

        id = ++obligationCount;
        Obligation storage o = _obligations[id];
        o.exporter = exporter;
        o.buyer = buyer;
        o.carrier = carrier;
        o.amount = uint128(amount);
        o.dueDate = dueDate;
        o.status = Status.Draft;
        o.fingerprint = fingerprint;
        o.docHash = docHash;
        obligationOfFingerprint[fingerprint] = id;
        _byExporter[exporter].push(id);
        emit ObligationRegistered(id, fingerprint, exporter, buyer, carrier, amount, docHash);
        emit StatusChanged(id, Status.None, Status.Draft);
    }

    /// @notice The named carrier confirms shipment and anchors the sealed bill of lading's id. Draft → Shipped.
    function confirmShipment(uint256 id, bytes32 blHash, uint256 nonce, uint64 deadline, bytes calldata sig) external {
        Obligation storage o = _get(id);
        if (blHash == bytes32(0)) revert InvalidHash();
        if (o.milestone != Status.None) revert AlreadyConfirmed(id);
        if (o.status != Status.Draft) revert InvalidTransition(id, o.status, Status.Shipped);
        bytes32 structHash =
            keccak256(abi.encode(CONFIRM_SHIPMENT_TYPEHASH, id, o.fingerprint, blHash, o.carrier, nonce, deadline));
        _authorize(o.carrier, CONFIRM_SHIPMENT_TYPEHASH, structHash, nonce, deadline, sig);
        o.blHash = blHash;
        o.milestone = Status.Shipped;
        emit ShipmentConfirmed(id, o.carrier, blHash);
        emit MilestoneReached(id, Status.Shipped);
        _setStatus(id, o, Status.Shipped);
    }

    /// @notice The named buyer confirms delivery and accepts the invoice (its signature covers fingerprint and
    ///         docHash). Needs shipment first. Shipped → Accepted; a Financed obligation stays Financed with its
    ///         milestone lifted to Accepted.
    function confirmByBuyer(uint256 id, uint256 nonce, uint64 deadline, bytes calldata sig) external {
        Obligation storage o = _get(id);
        if (o.milestone == Status.None) revert NotShipped(id);
        if (o.milestone == Status.Accepted) revert AlreadyConfirmed(id);
        if (o.status != Status.Shipped && o.status != Status.Financed) revert InvalidTransition(id, o.status, Status.Accepted);
        bytes32 structHash =
            keccak256(abi.encode(CONFIRM_BUYER_TYPEHASH, id, o.fingerprint, o.docHash, o.buyer, nonce, deadline));
        _authorize(o.buyer, CONFIRM_BUYER_TYPEHASH, structHash, nonce, deadline, sig);
        o.milestone = Status.Accepted;
        emit BuyerConfirmed(id, o.buyer);
        emit MilestoneReached(id, Status.Accepted);
        if (o.status == Status.Shipped) _setStatus(id, o, Status.Accepted);
    }

    /// @notice The exporter or the buyer flags a dispute; the obligation drops out of the collateral limit and
    ///         the dispute is counted in both parties' CreditHistory.
    function markDisputed(uint256 id, address party, bytes32 reasonHash, uint256 nonce, uint64 deadline, bytes calldata sig)
        external
    {
        Obligation storage o = _get(id);
        if (party != o.exporter && party != o.buyer) revert NotAParty(id, party);
        if (o.status == Status.Paid || o.status == Status.Disputed) revert InvalidTransition(id, o.status, Status.Disputed);
        if (o.status == Status.Cancelled) revert InvalidTransition(id, o.status, Status.Disputed);
        bytes32 structHash = keccak256(abi.encode(MARK_DISPUTED_TYPEHASH, id, party, reasonHash, nonce, deadline));
        _authorize(party, MARK_DISPUTED_TYPEHASH, structHash, nonce, deadline, sig);
        o.disputeReasonHash = reasonHash; // id of the sealed evidence envelope (to exporter, financier, auditor)
        o.preDisputeStatus = o.status;
        _setStatus(id, o, Status.Disputed);
        creditHistory.recordDispute(o.exporter, id);
        creditHistory.recordDispute(o.buyer, id);
        emit Disputed(id, party, reasonHash);
    }

    // ---------------------------------------------------------------- v3: delivery, credit notes, resolution

    /// @notice The named carrier confirms delivery (proof-of-delivery sealed; its envelope id anchored). Needs shipment.
    function confirmDelivery(uint256 id, bytes32 podHash, uint256 nonce, uint64 deadline, bytes calldata sig) external {
        Obligation storage o = _get(id);
        if (podHash == bytes32(0)) revert InvalidHash();
        if (o.milestone == Status.None) revert NotShipped(id);
        if (o.delivered) revert AlreadyConfirmed(id);
        if (o.status == Status.Paid || o.status == Status.Cancelled || o.status == Status.Disputed) {
            revert InvalidTransition(id, o.status, o.status);
        }
        bytes32 structHash =
            keccak256(abi.encode(CONFIRM_DELIVERY_TYPEHASH, id, o.fingerprint, podHash, o.carrier, nonce, deadline));
        _authorize(o.carrier, CONFIRM_DELIVERY_TYPEHASH, structHash, nonce, deadline, sig);
        o.delivered = true;
        o.podHash = podHash;
        emit DeliveryConfirmed(id, o.carrier, podHash);
    }

    /// @notice Seller (exporter) AND buyer sign a credit note reducing face value (e.g. damaged goods). The limit
    ///         recalculates at once; the controller emits MarginShortfall if outstanding now exceeds it.
    function issueCreditNote(
        uint256 id,
        uint256 amount,
        bytes32 reasonHash,
        uint256 sellerNonce,
        uint256 buyerNonce,
        uint64 deadline,
        bytes calldata sellerSig,
        bytes calldata buyerSig
    ) external {
        Obligation storage o = _get(id);
        if (o.status == Status.Paid || o.status == Status.Cancelled) revert InvalidTransition(id, o.status, o.status);
        if (reasonHash == bytes32(0)) revert InvalidHash();
        uint256 floor_ = IPaidOf(lockbox).paidOf(id);
        uint256 maxAllowed = o.amount > floor_ + 1 ? o.amount - floor_ - 1 : 0; // face stays > 0 and >= paid
        if (amount == 0 || amount > maxAllowed) revert CreditTooLarge(id, amount, maxAllowed);
        bytes32 structHash =
            keccak256(abi.encode(CREDIT_NOTE_TYPEHASH, id, amount, reasonHash, sellerNonce, buyerNonce, deadline));
        _twoParty(o, CREDIT_NOTE_TYPEHASH, structHash, sellerNonce, buyerNonce, deadline, sellerSig, buyerSig);
        o.amount -= uint128(amount);
        o.creditNotes += uint128(amount);
        emit CreditNoteIssued(id, amount, o.amount, reasonHash);
        IMarginCheck(controller).checkMargin(o.exporter);
    }

    /// @notice Seller AND buyer resolve a dispute: RESUME (back to the pre-dispute state, face reduced by
    ///         amountAdjust) or CANCEL (final; the obligation never counts again).
    function resolveDispute(
        uint256 id,
        uint8 outcome,
        uint256 amountAdjust,
        bytes32 resolutionHash,
        uint256 sellerNonce,
        uint256 buyerNonce,
        uint64 deadline,
        bytes calldata sellerSig,
        bytes calldata buyerSig
    ) external {
        Obligation storage o = _get(id);
        if (o.status != Status.Disputed) revert InvalidTransition(id, o.status, Status.Disputed);
        if (outcome != OUTCOME_RESUME && outcome != OUTCOME_CANCEL) revert InvalidOutcome(outcome);
        if (outcome == OUTCOME_RESUME && amountAdjust != 0) {
            uint256 floor_ = IPaidOf(lockbox).paidOf(id);
            uint256 maxAllowed = o.amount > floor_ + 1 ? o.amount - floor_ - 1 : 0;
            if (amountAdjust > maxAllowed) revert CreditTooLarge(id, amountAdjust, maxAllowed);
        }
        bytes32 structHash = keccak256(
            abi.encode(RESOLVE_DISPUTE_TYPEHASH, id, outcome, amountAdjust, resolutionHash, sellerNonce, buyerNonce, deadline)
        );
        _twoParty(o, RESOLVE_DISPUTE_TYPEHASH, structHash, sellerNonce, buyerNonce, deadline, sellerSig, buyerSig);
        if (outcome == OUTCOME_RESUME) {
            if (amountAdjust != 0) {
                o.amount -= uint128(amountAdjust);
                o.creditNotes += uint128(amountAdjust);
            }
            _setStatus(id, o, o.preDisputeStatus);
        } else {
            _setStatus(id, o, Status.Cancelled);
        }
        emit DisputeResolved(id, outcome, amountAdjust, o.amount, resolutionHash);
        IMarginCheck(controller).checkMargin(o.exporter);
    }

    /// @dev Both the exporter (seller) and the buyer sign the same digest; each consumes its own nonce.
    function _twoParty(
        Obligation storage o,
        bytes32 typehash,
        bytes32 structHash,
        uint256 sellerNonce,
        uint256 buyerNonce,
        uint64 deadline,
        bytes calldata sellerSig,
        bytes calldata buyerSig
    ) internal {
        if (block.timestamp > deadline) revert Expired(deadline);
        _useNonce(o.exporter, sellerNonce);
        _useNonce(o.buyer, buyerNonce);
        bytes32 digest = intentDigest(typehash, structHash);
        _verifyPQ(_registeredKey(o.exporter), digest, sellerSig);
        _verifyPQ(_registeredKey(o.buyer), digest, buyerSig);
    }

    // ---------------------------------------------------------------- permissionless time triggers

    /// @notice Anyone may mark an unpaid obligation Overdue after dueDate + grace. It leaves the limit.
    function markOverdue(uint256 id) external {
        Obligation storage o = _get(id);
        if (o.status != Status.Shipped && o.status != Status.Accepted && o.status != Status.Financed) {
            revert InvalidTransition(id, o.status, Status.Overdue);
        }
        uint64 at = o.dueDate + creditHistory.grace();
        if (block.timestamp <= at) revert NotYetOverdue(id, at);
        _setStatus(id, o, Status.Overdue);
    }

    /// @notice Anyone may record a default on an Overdue obligation defaultAfter seconds later (once). Both the
    ///         exporter's and the buyer's records count it; either drops to Tier 0.
    function markDefault(uint256 id) external {
        Obligation storage o = _get(id);
        if (o.status != Status.Overdue || o.defaulted) revert InvalidTransition(id, o.status, Status.Overdue);
        uint64 at = o.dueDate + creditHistory.grace() + defaultAfter;
        if (block.timestamp <= at) revert NotYetDefaulted(id, at);
        o.defaulted = true;
        creditHistory.recordDefault(o.exporter, id);
        creditHistory.recordDefault(o.buyer, id);
        emit Defaulted(id);
    }

    // ---------------------------------------------------------------- module hooks

    /// @notice OfferBook (offer accepted) or BuyerProgram (early payment): Shipped/Accepted → Financed.
    function markFinanced(uint256 id) external {
        if (msg.sender != offerBook && msg.sender != buyerProgram) revert NotAuthorized(msg.sender);
        Obligation storage o = _get(id);
        if (o.status != Status.Shipped && o.status != Status.Accepted) revert InvalidTransition(id, o.status, Status.Financed);
        o.financed = true;
        _setStatus(id, o, Status.Financed);
    }

    /// @notice Lockbox, once the full amount is paid. Exactly once.
    function markPaid(uint256 id) external {
        if (msg.sender != lockbox) revert NotAuthorized(msg.sender);
        Obligation storage o = _get(id);
        if (o.status != Status.Accepted && o.status != Status.Financed && o.status != Status.Overdue) {
            revert InvalidTransition(id, o.status, Status.Paid);
        }
        _setStatus(id, o, Status.Paid);
    }

    // ---------------------------------------------------------------- views

    function getObligation(uint256 id) external view returns (Obligation memory) {
        if (_obligations[id].status == Status.None) revert UnknownObligation(id);
        return _obligations[id];
    }

    function statusOf(uint256 id) external view returns (Status) {
        return _obligations[id].status;
    }

    /// @notice Cheap reads for the controller's per-exporter loop (avoid copying the whole struct).
    function faceOf(uint256 id) external view returns (uint256) {
        return _obligations[id].amount;
    }

    function exporterOf(uint256 id) external view returns (address) {
        return _obligations[id].exporter;
    }

    function milestoneOf(uint256 id) external view returns (Status) {
        return _obligations[id].milestone;
    }

    function obligationsOf(address exporter) external view returns (uint256[] memory) {
        return _byExporter[exporter];
    }

    // ---------------------------------------------------------------- internal

    function _get(uint256 id) internal view returns (Obligation storage o) {
        o = _obligations[id];
        if (o.status == Status.None) revert UnknownObligation(id);
    }

    function _setStatus(uint256 id, Obligation storage o, Status to) internal {
        Status from = o.status;
        o.status = to;
        emit StatusChanged(id, from, to);
    }
}

// src/DisclosureLog.sol

/// @title DisclosureLog — who was given which sealed envelope of an obligation (change order 8.2.1)
/// @notice One obligation, three disclosure tiers, all sealed client side with QoreSeal:
///           FULL     — full pack (invoice, BL) to the buyer and the accepted financier
///           SUMMARY  — amount, due date, status to financiers who bid
///           TOTALS   — totals only to the auditor
///         The auditor may request the full pack (requestFullPack, ML-DSA signed); the exporter answers by sealing
///         it to the auditor and logging FULL_ON_REQUEST against that request. Only hashes are on chain.
contract DisclosureLog is PQAuth {
    // Must equal packages/pq INTENT_TYPES exactly.
    bytes32 public constant DISCLOSE_TYPEHASH = keccak256(
        "Disclose(uint256 obligationId,address from,address to,bytes32 envelopeHash,uint8 kind,uint256 requestId,uint256 nonce,uint64 deadline)"
    );
    bytes32 public constant REQUEST_FULL_TYPEHASH = keccak256(
        "RequestFullPack(uint256 obligationId,address requester,bytes32 reasonHash,uint256 nonce,uint64 deadline)"
    );

    uint8 public constant FULL = 1;
    uint8 public constant SUMMARY = 2;
    uint8 public constant TOTALS = 3;
    uint8 public constant FULL_ON_REQUEST = 4;

    struct Request {
        uint256 obligationId;
        address requester;
        bytes32 reasonHash;
        bool fulfilled;
    }

    ObligationRegistry public immutable registry;
    KeyBinding public immutable keyBinding;

    uint256 public requestCount;
    mapping(uint256 => Request) public requests;

    event Disclosed(uint256 indexed obligationId, address indexed from, address indexed to, bytes32 envelopeHash, uint8 kind, uint256 requestId);
    event FullPackRequested(uint256 indexed requestId, uint256 indexed obligationId, address indexed requester, bytes32 reasonHash);

    error InvalidKind(uint8 kind);
    error InvalidHash();
    error NotAParty(uint256 obligationId, address from);
    error BadRequest(uint256 requestId);

    constructor(ObligationRegistry registry_) {
        registry = registry_;
        keyBinding = registry_.keyBinding();
    }

    /// @notice A party of the obligation (exporter or carrier) logs an envelope it sealed to `to`.
    function disclose(
        uint256 obligationId,
        address from,
        address to,
        bytes32 envelopeHash,
        uint8 kind,
        uint256 requestId,
        uint256 nonce,
        uint64 deadline,
        bytes calldata sig
    ) external {
        if (kind < FULL || kind > FULL_ON_REQUEST) revert InvalidKind(kind);
        if (envelopeHash == bytes32(0)) revert InvalidHash();
        ObligationRegistry.Obligation memory o = registry.getObligation(obligationId);
        if (from != o.exporter && from != o.carrier) revert NotAParty(obligationId, from);
        keyBinding.requireBound(to);
        if (kind == FULL_ON_REQUEST) {
            Request storage r = requests[requestId];
            if (r.obligationId != obligationId || r.requester != to || r.fulfilled) revert BadRequest(requestId);
            r.fulfilled = true;
        } else if (requestId != 0) {
            revert BadRequest(requestId);
        }
        bytes32 structHash =
            keccak256(abi.encode(DISCLOSE_TYPEHASH, obligationId, from, to, envelopeHash, kind, requestId, nonce, deadline));
        _authorize(from, DISCLOSE_TYPEHASH, structHash, nonce, deadline, sig);
        emit Disclosed(obligationId, from, to, envelopeHash, kind, requestId);
    }

    /// @notice A bound party (the auditor in the demo) asks for the full pack of an obligation.
    function requestFullPack(uint256 obligationId, address requester, bytes32 reasonHash, uint256 nonce, uint64 deadline, bytes calldata sig)
        external
        returns (uint256 requestId)
    {
        registry.getObligation(obligationId); // reverts UnknownObligation
        keyBinding.requireBound(requester);
        bytes32 structHash = keccak256(abi.encode(REQUEST_FULL_TYPEHASH, obligationId, requester, reasonHash, nonce, deadline));
        _authorize(requester, REQUEST_FULL_TYPEHASH, structHash, nonce, deadline, sig);
        requestId = ++requestCount;
        requests[requestId] = Request(obligationId, requester, reasonHash, false);
        emit FullPackRequested(requestId, obligationId, requester, reasonHash);
    }
}

// lib/openzeppelin-contracts/contracts/token/ERC20/ERC20.sol

// OpenZeppelin Contracts (last updated v5.5.0) (token/ERC20/ERC20.sol)

/**
 * @dev Implementation of the {IERC20} interface.
 *
 * This implementation is agnostic to the way tokens are created. This means
 * that a supply mechanism has to be added in a derived contract using {_mint}.
 *
 * TIP: For a detailed writeup see our guide
 * https://forum.openzeppelin.com/t/how-to-implement-erc20-supply-mechanisms/226[How
 * to implement supply mechanisms].
 *
 * The default value of {decimals} is 18. To change this, you should override
 * this function so it returns a different value.
 *
 * We have followed general OpenZeppelin Contracts guidelines: functions revert
 * instead returning `false` on failure. This behavior is nonetheless
 * conventional and does not conflict with the expectations of ERC-20
 * applications.
 */
abstract contract ERC20 is Context, IERC20, IERC20Metadata, IERC20Errors {
    mapping(address account => uint256) private _balances;

    mapping(address account => mapping(address spender => uint256)) private _allowances;

    uint256 private _totalSupply;

    string private _name;
    string private _symbol;

    /**
     * @dev Sets the values for {name} and {symbol}.
     *
     * Both values are immutable: they can only be set once during construction.
     */
    constructor(string memory name_, string memory symbol_) {
        _name = name_;
        _symbol = symbol_;
    }

    /**
     * @dev Returns the name of the token.
     */
    function name() public view virtual returns (string memory) {
        return _name;
    }

    /**
     * @dev Returns the symbol of the token, usually a shorter version of the
     * name.
     */
    function symbol() public view virtual returns (string memory) {
        return _symbol;
    }

    /**
     * @dev Returns the number of decimals used to get its user representation.
     * For example, if `decimals` equals `2`, a balance of `505` tokens should
     * be displayed to a user as `5.05` (`505 / 10 ** 2`).
     *
     * Tokens usually opt for a value of 18, imitating the relationship between
     * Ether and Wei. This is the default value returned by this function, unless
     * it's overridden.
     *
     * NOTE: This information is only used for _display_ purposes: it in
     * no way affects any of the arithmetic of the contract, including
     * {IERC20-balanceOf} and {IERC20-transfer}.
     */
    function decimals() public view virtual returns (uint8) {
        return 18;
    }

    /// @inheritdoc IERC20
    function totalSupply() public view virtual returns (uint256) {
        return _totalSupply;
    }

    /// @inheritdoc IERC20
    function balanceOf(address account) public view virtual returns (uint256) {
        return _balances[account];
    }

    /**
     * @dev See {IERC20-transfer}.
     *
     * Requirements:
     *
     * - `to` cannot be the zero address.
     * - the caller must have a balance of at least `value`.
     */
    function transfer(address to, uint256 value) public virtual returns (bool) {
        address owner = _msgSender();
        _transfer(owner, to, value);
        return true;
    }

    /// @inheritdoc IERC20
    function allowance(address owner, address spender) public view virtual returns (uint256) {
        return _allowances[owner][spender];
    }

    /**
     * @dev See {IERC20-approve}.
     *
     * NOTE: If `value` is the maximum `uint256`, the allowance is not updated on
     * `transferFrom`. This is semantically equivalent to an infinite approval.
     *
     * Requirements:
     *
     * - `spender` cannot be the zero address.
     */
    function approve(address spender, uint256 value) public virtual returns (bool) {
        address owner = _msgSender();
        _approve(owner, spender, value);
        return true;
    }

    /**
     * @dev See {IERC20-transferFrom}.
     *
     * Skips emitting an {Approval} event indicating an allowance update. This is not
     * required by the ERC. See {xref-ERC20-_approve-address-address-uint256-bool-}[_approve].
     *
     * NOTE: Does not update the allowance if the current allowance
     * is the maximum `uint256`.
     *
     * Requirements:
     *
     * - `from` and `to` cannot be the zero address.
     * - `from` must have a balance of at least `value`.
     * - the caller must have allowance for ``from``'s tokens of at least
     * `value`.
     */
    function transferFrom(address from, address to, uint256 value) public virtual returns (bool) {
        address spender = _msgSender();
        _spendAllowance(from, spender, value);
        _transfer(from, to, value);
        return true;
    }

    /**
     * @dev Moves a `value` amount of tokens from `from` to `to`.
     *
     * This internal function is equivalent to {transfer}, and can be used to
     * e.g. implement automatic token fees, slashing mechanisms, etc.
     *
     * Emits a {Transfer} event.
     *
     * NOTE: This function is not virtual, {_update} should be overridden instead.
     */
    function _transfer(address from, address to, uint256 value) internal {
        if (from == address(0)) {
            revert ERC20InvalidSender(address(0));
        }
        if (to == address(0)) {
            revert ERC20InvalidReceiver(address(0));
        }
        _update(from, to, value);
    }

    /**
     * @dev Transfers a `value` amount of tokens from `from` to `to`, or alternatively mints (or burns) if `from`
     * (or `to`) is the zero address. All customizations to transfers, mints, and burns should be done by overriding
     * this function.
     *
     * Emits a {Transfer} event.
     */
    function _update(address from, address to, uint256 value) internal virtual {
        if (from == address(0)) {
            // Overflow check required: The rest of the code assumes that totalSupply never overflows
            _totalSupply += value;
        } else {
            uint256 fromBalance = _balances[from];
            if (fromBalance < value) {
                revert ERC20InsufficientBalance(from, fromBalance, value);
            }
            unchecked {
                // Overflow not possible: value <= fromBalance <= totalSupply.
                _balances[from] = fromBalance - value;
            }
        }

        if (to == address(0)) {
            unchecked {
                // Overflow not possible: value <= totalSupply or value <= fromBalance <= totalSupply.
                _totalSupply -= value;
            }
        } else {
            unchecked {
                // Overflow not possible: balance + value is at most totalSupply, which we know fits into a uint256.
                _balances[to] += value;
            }
        }

        emit Transfer(from, to, value);
    }

    /**
     * @dev Creates a `value` amount of tokens and assigns them to `account`, by transferring it from address(0).
     * Relies on the `_update` mechanism
     *
     * Emits a {Transfer} event with `from` set to the zero address.
     *
     * NOTE: This function is not virtual, {_update} should be overridden instead.
     */
    function _mint(address account, uint256 value) internal {
        if (account == address(0)) {
            revert ERC20InvalidReceiver(address(0));
        }
        _update(address(0), account, value);
    }

    /**
     * @dev Destroys a `value` amount of tokens from `account`, lowering the total supply.
     * Relies on the `_update` mechanism.
     *
     * Emits a {Transfer} event with `to` set to the zero address.
     *
     * NOTE: This function is not virtual, {_update} should be overridden instead
     */
    function _burn(address account, uint256 value) internal {
        if (account == address(0)) {
            revert ERC20InvalidSender(address(0));
        }
        _update(account, address(0), value);
    }

    /**
     * @dev Sets `value` as the allowance of `spender` over the `owner`'s tokens.
     *
     * This internal function is equivalent to `approve`, and can be used to
     * e.g. set automatic allowances for certain subsystems, etc.
     *
     * Emits an {Approval} event.
     *
     * Requirements:
     *
     * - `owner` cannot be the zero address.
     * - `spender` cannot be the zero address.
     *
     * Overrides to this logic should be done to the variant with an additional `bool emitEvent` argument.
     */
    function _approve(address owner, address spender, uint256 value) internal {
        _approve(owner, spender, value, true);
    }

    /**
     * @dev Variant of {_approve} with an optional flag to enable or disable the {Approval} event.
     *
     * By default (when calling {_approve}) the flag is set to true. On the other hand, approval changes made by
     * `_spendAllowance` during the `transferFrom` operation sets the flag to false. This saves gas by not emitting any
     * `Approval` event during `transferFrom` operations.
     *
     * Anyone who wishes to continue emitting `Approval` events on the `transferFrom` operation can force the flag to
     * true using the following override:
     *
     * ```solidity
     * function _approve(address owner, address spender, uint256 value, bool) internal virtual override {
     *     super._approve(owner, spender, value, true);
     * }
     * ```
     *
     * Requirements are the same as {_approve}.
     */
    function _approve(address owner, address spender, uint256 value, bool emitEvent) internal virtual {
        if (owner == address(0)) {
            revert ERC20InvalidApprover(address(0));
        }
        if (spender == address(0)) {
            revert ERC20InvalidSpender(address(0));
        }
        _allowances[owner][spender] = value;
        if (emitEvent) {
            emit Approval(owner, spender, value);
        }
    }

    /**
     * @dev Updates `owner`'s allowance for `spender` based on spent `value`.
     *
     * Does not update the allowance value in case of infinite allowance.
     * Revert if not enough allowance is available.
     *
     * Does not emit an {Approval} event.
     */
    function _spendAllowance(address owner, address spender, uint256 value) internal virtual {
        uint256 currentAllowance = allowance(owner, spender);
        if (currentAllowance < type(uint256).max) {
            if (currentAllowance < value) {
                revert ERC20InsufficientAllowance(spender, currentAllowance, value);
            }
            unchecked {
                _approve(owner, spender, currentAllowance - value, false);
            }
        }
    }
}

// lib/openzeppelin-contracts/contracts/interfaces/IERC1363.sol

// OpenZeppelin Contracts (last updated v5.4.0) (interfaces/IERC1363.sol)

/**
 * @title IERC1363
 * @dev Interface of the ERC-1363 standard as defined in the https://eips.ethereum.org/EIPS/eip-1363[ERC-1363].
 *
 * Defines an extension interface for ERC-20 tokens that supports executing code on a recipient contract
 * after `transfer` or `transferFrom`, or code on a spender contract after `approve`, in a single transaction.
 */
interface IERC1363 is IERC20, IERC165 {
    /*
     * Note: the ERC-165 identifier for this interface is 0xb0202a11.
     * 0xb0202a11 ===
     *   bytes4(keccak256('transferAndCall(address,uint256)')) ^
     *   bytes4(keccak256('transferAndCall(address,uint256,bytes)')) ^
     *   bytes4(keccak256('transferFromAndCall(address,address,uint256)')) ^
     *   bytes4(keccak256('transferFromAndCall(address,address,uint256,bytes)')) ^
     *   bytes4(keccak256('approveAndCall(address,uint256)')) ^
     *   bytes4(keccak256('approveAndCall(address,uint256,bytes)'))
     */

    /**
     * @dev Moves a `value` amount of tokens from the caller's account to `to`
     * and then calls {IERC1363Receiver-onTransferReceived} on `to`.
     * @param to The address which you want to transfer to.
     * @param value The amount of tokens to be transferred.
     * @return A boolean value indicating whether the operation succeeded unless throwing.
     */
    function transferAndCall(address to, uint256 value) external returns (bool);

    /**
     * @dev Moves a `value` amount of tokens from the caller's account to `to`
     * and then calls {IERC1363Receiver-onTransferReceived} on `to`.
     * @param to The address which you want to transfer to.
     * @param value The amount of tokens to be transferred.
     * @param data Additional data with no specified format, sent in call to `to`.
     * @return A boolean value indicating whether the operation succeeded unless throwing.
     */
    function transferAndCall(address to, uint256 value, bytes calldata data) external returns (bool);

    /**
     * @dev Moves a `value` amount of tokens from `from` to `to` using the allowance mechanism
     * and then calls {IERC1363Receiver-onTransferReceived} on `to`.
     * @param from The address which you want to send tokens from.
     * @param to The address which you want to transfer to.
     * @param value The amount of tokens to be transferred.
     * @return A boolean value indicating whether the operation succeeded unless throwing.
     */
    function transferFromAndCall(address from, address to, uint256 value) external returns (bool);

    /**
     * @dev Moves a `value` amount of tokens from `from` to `to` using the allowance mechanism
     * and then calls {IERC1363Receiver-onTransferReceived} on `to`.
     * @param from The address which you want to send tokens from.
     * @param to The address which you want to transfer to.
     * @param value The amount of tokens to be transferred.
     * @param data Additional data with no specified format, sent in call to `to`.
     * @return A boolean value indicating whether the operation succeeded unless throwing.
     */
    function transferFromAndCall(address from, address to, uint256 value, bytes calldata data) external returns (bool);

    /**
     * @dev Sets a `value` amount of tokens as the allowance of `spender` over the
     * caller's tokens and then calls {IERC1363Spender-onApprovalReceived} on `spender`.
     * @param spender The address which will spend the funds.
     * @param value The amount of tokens to be spent.
     * @return A boolean value indicating whether the operation succeeded unless throwing.
     */
    function approveAndCall(address spender, uint256 value) external returns (bool);

    /**
     * @dev Sets a `value` amount of tokens as the allowance of `spender` over the
     * caller's tokens and then calls {IERC1363Spender-onApprovalReceived} on `spender`.
     * @param spender The address which will spend the funds.
     * @param value The amount of tokens to be spent.
     * @param data Additional data with no specified format, sent in call to `spender`.
     * @return A boolean value indicating whether the operation succeeded unless throwing.
     */
    function approveAndCall(address spender, uint256 value, bytes calldata data) external returns (bool);
}

// src/OfferBook.sol

interface IPoolManager {
    function manager() external view returns (address);
}

/// @title OfferBook — sealed competing financing offers
/// @notice Financiers seal their terms (amount, advance rate, fee) to the exporter only (QoreSeal, client side)
///         and post just the sealed container's id plus a commitment:
///           termsHash = keccak256(abi.encode(obligationId, financier, maxAmount, rateBps, feeBps, salt))
///         The exporter opens the offers in its own client, accepts one with its ML-DSA signature and reveals that
///         offer's terms; the contract checks them against the financier's commitment. Losing offers stay sealed.
///         v2 (9.1): offers can be posted and accepted from the Shipped milestone on (60% until the buyer accepts).
///         v2 (9.4): the lender pool can be the financier; its offers are signed by the pool manager's ML-DSA key.
///         v3 (9.6): two to four lenders can split one invoice (acceptSyndicate). The exporter signs one intent over
///         the hash of the revealed member offers; shares sum to 10000. The accepted record then names this contract
///         as the financier (sentinel) and the members are in syndicateOf(); cap rate = the lowest member rate and
///         cap amount = the sum of member maxAmounts.
contract OfferBook is PQAuth {
    // Must equal packages/pq INTENT_TYPES exactly (locked by test/IntentVectors.t.sol).
    bytes32 public constant POST_OFFER_TYPEHASH = keccak256(
        "PostOffer(uint256 obligationId,bytes32 sealedOfferHash,bytes32 termsHash,address financier,uint256 nonce,uint64 deadline)"
    );
    bytes32 public constant ACCEPT_OFFER_TYPEHASH = keccak256(
        "AcceptOffer(uint256 obligationId,uint256 offerId,bytes32 termsHash,uint16 rateBps,uint16 feeBps,address exporter,uint256 nonce,uint64 deadline)"
    );
    uint16 public constant BPS = 10_000;
    /// @dev revealsHash = keccak256(abi.encode(Reveal[])).
    bytes32 public constant ACCEPT_SYNDICATE_TYPEHASH = keccak256(
        "AcceptSyndicate(uint256 obligationId,bytes32 revealsHash,address exporter,uint256 nonce,uint64 deadline)"
    );

    struct Reveal {
        uint256 offerId;
        uint16 rateBps;
        uint16 feeBps;
        uint256 maxAmount;
        bytes32 salt;
        uint16 shareBps;
    }

    struct Member {
        address financier;
        uint16 shareBps;
        uint16 feeBps;
        uint16 rateBps;
        uint128 maxAmount;
    }

    struct Offer {
        uint256 obligationId;
        address financier;
        bytes32 sealedOfferHash; // sha256 id of the sealed offer container in the vault
        bytes32 termsHash;
        uint64 postedAt;
    }

    struct Accepted {
        uint256 offerId;
        address financier;
        bytes32 termsHash;
        uint16 rateBps;
        uint16 feeBps;
        uint128 maxAmount;
        uint64 acceptedAt;
    }

    ObligationRegistry public immutable registry;
    KeyBinding public immutable keyBinding;
    address public immutable deployer;
    address public pool;

    uint256 public offerCount;
    mapping(uint256 => Offer) internal _offers;
    mapping(uint256 => uint256[]) internal _offersOf;
    mapping(uint256 => Accepted) internal _accepted;
    mapping(uint256 => Member[]) internal _syndicate;

    event OfferPosted(uint256 indexed obligationId, uint256 indexed offerId, address indexed financier, bytes32 sealedOfferHash, bytes32 termsHash);
    event SyndicateAccepted(uint256 indexed obligationId, bytes32 revealsHash, uint256 members, uint16 capRateBps, uint256 maxAmount);
    event OfferAccepted(
        uint256 indexed obligationId, uint256 indexed offerId, address indexed financier, bytes32 termsHash, uint16 rateBps, uint16 feeBps, uint256 maxAmount
    );

    error NotOfferable(uint256 obligationId, ObligationRegistry.Status status);
    error BadSyndicate(string reason);
    error NotAuthorized(address caller);
    error AlreadyWired();
    error AlreadyAccepted(uint256 obligationId);
    error UnknownOffer(uint256 offerId);
    error TermsMismatch();
    error InvalidTerms();
    error InvalidHash();

    constructor(ObligationRegistry registry_) {
        registry = registry_;
        keyBinding = registry_.keyBinding();
        deployer = msg.sender;
    }

    /// @notice One-time wiring of the lender pool (HarbrPoolVault) by the deployer.
    function wire(address pool_) external {
        if (msg.sender != deployer) revert NotAuthorized(msg.sender);
        if (pool != address(0)) revert AlreadyWired();
        if (pool_ == address(0)) revert NotAuthorized(address(0));
        pool = pool_;
    }

    /// @notice Who signs for `financier`: itself, or the pool manager when the financier is the pool.
    function signerFor(address financier) public view returns (address) {
        return financier == pool && pool != address(0) ? IPoolManager(pool).manager() : financier;
    }

    function postOffer(
        uint256 obligationId,
        bytes32 sealedOfferHash,
        bytes32 termsHash,
        address financier,
        uint256 nonce,
        uint64 deadline,
        bytes calldata sig
    ) external returns (uint256 offerId) {
        if (sealedOfferHash == bytes32(0) || termsHash == bytes32(0)) revert InvalidHash();
        _requireOfferable(obligationId);
        if (_accepted[obligationId].offerId != 0) revert AlreadyAccepted(obligationId);
        address signer = signerFor(financier);
        keyBinding.requireBound(signer);
        bytes32 structHash =
            keccak256(abi.encode(POST_OFFER_TYPEHASH, obligationId, sealedOfferHash, termsHash, financier, nonce, deadline));
        _authorize(signer, POST_OFFER_TYPEHASH, structHash, nonce, deadline, sig);

        offerId = ++offerCount;
        _offers[offerId] = Offer(obligationId, financier, sealedOfferHash, termsHash, uint64(block.timestamp));
        _offersOf[obligationId].push(offerId);
        emit OfferPosted(obligationId, offerId, financier, sealedOfferHash, termsHash);
    }

    /// @notice Only the obligation's exporter can accept (its ML-DSA signature), once per obligation.
    function acceptOffer(
        uint256 obligationId,
        uint256 offerId,
        bytes32 termsHash,
        uint16 rateBps,
        uint16 feeBps,
        uint256 maxAmount,
        bytes32 salt,
        uint256 nonce,
        uint64 deadline,
        bytes calldata sig
    ) external {
        Offer memory off = _offers[offerId];
        if (off.financier == address(0) || off.obligationId != obligationId) revert UnknownOffer(offerId);
        if (_accepted[obligationId].offerId != 0) revert AlreadyAccepted(obligationId);
        if (rateBps == 0 || rateBps > BPS || feeBps > BPS || maxAmount == 0 || maxAmount > type(uint128).max) revert InvalidTerms();
        if (termsHash != off.termsHash) revert TermsMismatch();
        if (keccak256(abi.encode(obligationId, off.financier, maxAmount, rateBps, feeBps, salt)) != termsHash) revert TermsMismatch();
        _requireOfferable(obligationId);

        address exporter = registry.getObligation(obligationId).exporter;
        bytes32 structHash = keccak256(
            abi.encode(ACCEPT_OFFER_TYPEHASH, obligationId, offerId, termsHash, rateBps, feeBps, exporter, nonce, deadline)
        );
        _authorize(exporter, ACCEPT_OFFER_TYPEHASH, structHash, nonce, deadline, sig);

        _accepted[obligationId] =
            Accepted(offerId, off.financier, termsHash, rateBps, feeBps, uint128(maxAmount), uint64(block.timestamp));
        registry.markFinanced(obligationId);
        emit OfferAccepted(obligationId, offerId, off.financier, termsHash, rateBps, feeBps, maxAmount);
    }

    function _requireOfferable(uint256 obligationId) internal view {
        ObligationRegistry.Status s = registry.statusOf(obligationId);
        if (s != ObligationRegistry.Status.Shipped && s != ObligationRegistry.Status.Accepted) revert NotOfferable(obligationId, s);
    }

    /// @notice The exporter accepts several sealed offers as one syndicate (9.6). Each revealed offer must match the
    ///         financier's posted commitment; shares sum to 10000; distinct, non-pool financiers; 2 to 4 members.
    function acceptSyndicate(uint256 obligationId, Reveal[] calldata r, uint256 nonce, uint64 deadline, bytes calldata sig)
        external
    {
        if (r.length < 2 || r.length > 4) revert BadSyndicate("members");
        if (_accepted[obligationId].offerId != 0) revert AlreadyAccepted(obligationId);
        _requireOfferable(obligationId);
        uint256 shares;
        uint16 minRate = BPS;
        uint256 sumMax;
        for (uint256 i; i < r.length; ++i) {
            Offer memory off = _offers[r[i].offerId];
            if (off.financier == address(0) || off.obligationId != obligationId) revert UnknownOffer(r[i].offerId);
            if (off.financier == pool) revert BadSyndicate("pool");
            for (uint256 j; j < i; ++j) {
                if (_offers[r[j].offerId].financier == off.financier) revert BadSyndicate("duplicate financier");
            }
            if (r[i].shareBps == 0 || r[i].rateBps == 0 || r[i].rateBps > BPS || r[i].feeBps > BPS || r[i].maxAmount == 0) {
                revert InvalidTerms();
            }
            if (r[i].maxAmount > type(uint128).max) revert InvalidTerms();
            if (keccak256(abi.encode(obligationId, off.financier, r[i].maxAmount, r[i].rateBps, r[i].feeBps, r[i].salt)) != off.termsHash) {
                revert TermsMismatch();
            }
            shares += r[i].shareBps;
            if (r[i].rateBps < minRate) minRate = r[i].rateBps;
            sumMax += r[i].maxAmount;
        }
        if (shares != BPS) revert BadSyndicate("shares");
        if (sumMax > type(uint128).max) revert InvalidTerms();
        address exporter = registry.getObligation(obligationId).exporter;
        bytes32 revealsHash = keccak256(abi.encode(r));
        bytes32 structHash = keccak256(abi.encode(ACCEPT_SYNDICATE_TYPEHASH, obligationId, revealsHash, exporter, nonce, deadline));
        _authorize(exporter, ACCEPT_SYNDICATE_TYPEHASH, structHash, nonce, deadline, sig);

        for (uint256 i; i < r.length; ++i) {
            _syndicate[obligationId].push(
                Member(_offers[r[i].offerId].financier, r[i].shareBps, r[i].feeBps, r[i].rateBps, uint128(r[i].maxAmount))
            );
        }
        _accepted[obligationId] = Accepted(r[0].offerId, address(this), revealsHash, minRate, 0, uint128(sumMax), uint64(block.timestamp));
        registry.markFinanced(obligationId);
        emit SyndicateAccepted(obligationId, revealsHash, r.length, minRate, sumMax);
    }

    // ---------------------------------------------------------------- views

    function isSyndicated(uint256 obligationId) external view returns (bool) {
        return _accepted[obligationId].financier == address(this);
    }

    function syndicateOf(uint256 obligationId) external view returns (Member[] memory) {
        return _syndicate[obligationId];
    }

    function accepted(uint256 obligationId) external view returns (Accepted memory) {
        return _accepted[obligationId];
    }

    function getOffer(uint256 offerId) external view returns (Offer memory) {
        return _offers[offerId];
    }

    function offersOf(uint256 obligationId) external view returns (uint256[] memory) {
        return _offersOf[obligationId];
    }

    /// @notice Helper for clients: the commitment a financier posts for its sealed terms.
    function termsCommitment(uint256 obligationId, address financier, uint256 maxAmount, uint16 rateBps, uint16 feeBps, bytes32 salt)
        external
        pure
        returns (bytes32)
    {
        return keccak256(abi.encode(obligationId, financier, maxAmount, rateBps, feeBps, salt));
    }
}

// src/BuyerProgram.sol

interface IPool {
    function manager() external view returns (address);
    function lend(uint256 obligationId, address exporter, address buyer, uint256 amount, address to) external;
}

/// @title BuyerProgram — buyer-backed early payment (reverse factoring, change order 9.3)
/// @notice A creditworthy buyer and a financier agree a program (both ML-DSA signatures over the same terms; the
///         full terms are sealed to buyer, financier and auditor with QoreSeal and only their hash is stored). The
///         buyer approves its suppliers' Accepted invoices as irrevocable payables in one signed batch. A supplier
///         can then take early payment at the buyer's rate:
///           discount = face × rateBpsPerYear × daysToDue / (10000 × 365), rounded down to the cent
///         and receives face − discount now. At maturity the buyer pays face into the Lockbox, which repays the
///         financier in full (face = advance + discount earned).
///         Demo numbers: 900 bps/yr, $50,000 due in 60 days → discount $739.72, supplier receives $49,260.28.
///         Signer keys always come from the chain's pqcKeyStatus registry (0x…0a02), never from calldata, so the
///         brief's buyerPubkey / supplierPubkey parameters are not needed.
contract BuyerProgram is PQAuth {
    using SafeToken for IERC20Min;

    // Must equal packages/pq INTENT_TYPES exactly.
    bytes32 public constant CREATE_PROGRAM_TYPEHASH = keccak256(
        "CreateProgram(bytes32 programId,address buyer,address financier,uint16 rateBpsPerYear,uint256 programLimit,uint16 maxTenorDays,bytes32 termsHash,uint256 buyerNonce,uint256 financierNonce,uint64 deadline)"
    );
    bytes32 public constant APPROVE_PAYABLES_TYPEHASH = keccak256(
        "ApprovePayables(bytes32 programId,bytes32 idsHash,address buyer,uint256 nonce,uint64 deadline)"
    );
    bytes32 public constant EARLY_PAYMENT_TYPEHASH = keccak256(
        "RequestEarlyPayment(uint256 obligationId,bytes32 programId,address supplier,uint256 nonce,uint64 deadline)"
    );
    uint256 public constant CENT = 1e4;
    uint256 public constant MAX_BATCH = 32;

    struct Program {
        address buyer;
        address financier;
        uint16 rateBpsPerYear;
        uint16 maxTenorDays;
        uint128 programLimit;
        uint128 used; // face value of approved, unsettled payables
        bytes32 termsHash;
    }

    struct Advance {
        bytes32 programId;
        address financier;
        uint128 advance; // paid to the supplier
        uint128 discount;
        uint64 paidAt;
    }

    struct ProgramTerms {
        bytes32 programId;
        address buyer;
        address financier;
        uint16 rateBpsPerYear;
        uint256 programLimit;
        uint16 maxTenorDays;
        bytes32 termsHash;
        uint256 buyerNonce;
        uint256 financierNonce;
        uint64 deadline;
    }

    IERC20Min public immutable token;
    ObligationRegistry public immutable registry;
    address public immutable pool;
    address public immutable deployer;
    address public lockbox;

    mapping(bytes32 => Program) internal _programs;
    mapping(uint256 => bytes32) public programOf; // obligationId => approving program
    mapping(uint256 => uint256) public approvedFace; // obligationId => face counted against the program limit
    mapping(uint256 => Advance) internal _advances;
    mapping(address => uint256) public liquidity; // financier => unlent balance

    event ProgramCreated(bytes32 indexed programId, address indexed buyer, address indexed financier, uint16 rateBpsPerYear, uint256 programLimit, uint16 maxTenorDays, bytes32 termsHash);
    event PayablesApproved(bytes32 indexed programId, uint256[] obligationIds, uint256 totalFace, uint256 used);
    event EarlyPaid(uint256 indexed obligationId, bytes32 indexed programId, address indexed supplier, uint256 face, uint256 discount, uint256 advance, uint256 daysToDue);
    event Released(uint256 indexed obligationId, bytes32 indexed programId, uint256 face);
    event Funded(address indexed financier, uint256 amount, uint256 liquidity);
    event Withdrawn(address indexed financier, uint256 amount, uint256 liquidity);

    error ProgramExists(bytes32 programId);
    error UnknownProgram(bytes32 programId);
    error InvalidTerms();
    error WrongBuyer(uint256 obligationId, address buyer);
    error NotEligible(uint256 obligationId, ObligationRegistry.Status status);
    error OverTenor(uint256 obligationId, uint256 daysToDue, uint16 maxTenorDays);
    error AlreadyApproved(uint256 obligationId, bytes32 programId);
    error ProgramLimit(uint256 wouldBe, uint256 limit);
    error NotApproved(uint256 obligationId);
    error AlreadyEarlyPaid(uint256 obligationId);
    error InsufficientLiquidity(address financier, uint256 needed, uint256 available);
    error InvalidAmount();
    error NotAuthorized(address caller);
    error AlreadyWired();

    constructor(IERC20Min token_, ObligationRegistry registry_, address pool_) {
        token = token_;
        registry = registry_;
        pool = pool_;
        deployer = msg.sender;
    }

    function wire(address lockbox_) external {
        if (msg.sender != deployer) revert NotAuthorized(msg.sender);
        if (lockbox != address(0)) revert AlreadyWired();
        if (lockbox_ == address(0)) revert NotAuthorized(address(0));
        lockbox = lockbox_;
    }

    // ---------------------------------------------------------------- financier balance (classical token txs)

    function fund(uint256 amount) external {
        if (amount == 0) revert InvalidAmount();
        token.safeTransferFrom(msg.sender, address(this), amount);
        liquidity[msg.sender] += amount;
        emit Funded(msg.sender, amount, liquidity[msg.sender]);
    }

    function withdraw(uint256 amount) external {
        uint256 l = liquidity[msg.sender];
        if (amount == 0 || amount > l) revert InvalidAmount();
        liquidity[msg.sender] = l - amount;
        token.safeTransfer(msg.sender, amount);
        emit Withdrawn(msg.sender, amount, l - amount);
    }

    // ---------------------------------------------------------------- signed actions (relayed)

    /// @notice Needs the buyer's and the financier's (or pool manager's) ML-DSA signatures over the same terms.
    function createProgram(ProgramTerms calldata t, bytes calldata buyerSig, bytes calldata financierSig) external {
        if (t.programId == bytes32(0) || t.termsHash == bytes32(0)) revert InvalidTerms();
        if (_programs[t.programId].buyer != address(0)) revert ProgramExists(t.programId);
        if (t.buyer == address(0) || t.financier == address(0) || t.buyer == t.financier) revert InvalidTerms();
        if (t.rateBpsPerYear == 0 || t.rateBpsPerYear > 10_000 || t.programLimit == 0 || t.programLimit > type(uint128).max) {
            revert InvalidTerms();
        }
        if (t.maxTenorDays == 0) revert InvalidTerms();
        if (block.timestamp > t.deadline) revert Expired(t.deadline);
        bytes32 structHash = keccak256(
            abi.encode(
                CREATE_PROGRAM_TYPEHASH,
                t.programId,
                t.buyer,
                t.financier,
                t.rateBpsPerYear,
                t.programLimit,
                t.maxTenorDays,
                t.termsHash,
                t.buyerNonce,
                t.financierNonce,
                t.deadline
            )
        );
        bytes32 digest = intentDigest(CREATE_PROGRAM_TYPEHASH, structHash);
        address finSigner = _signerFor(t.financier);
        _useNonce(t.buyer, t.buyerNonce);
        _useNonce(finSigner, t.financierNonce);
        _verifyPQ(_registeredKey(t.buyer), digest, buyerSig);
        _verifyPQ(_registeredKey(finSigner), digest, financierSig);

        _programs[t.programId] =
            Program(t.buyer, t.financier, t.rateBpsPerYear, t.maxTenorDays, uint128(t.programLimit), 0, t.termsHash);
        emit ProgramCreated(t.programId, t.buyer, t.financier, t.rateBpsPerYear, t.programLimit, t.maxTenorDays, t.termsHash);
    }

    /// @notice The buyer approves a batch of its Accepted payables (irrevocable). Each must name this buyer, be
    ///         Accepted (so unpaid, undisputed, not yet financed) and due within maxTenorDays.
    function approvePayables(bytes32 programId, uint256[] calldata ids, uint256 nonce, uint64 deadline, bytes calldata sig)
        external
    {
        Program storage p = _get(programId);
        if (ids.length == 0 || ids.length > MAX_BATCH) revert InvalidTerms();
        bytes32 structHash = keccak256(
            abi.encode(APPROVE_PAYABLES_TYPEHASH, programId, keccak256(abi.encodePacked(ids)), p.buyer, nonce, deadline)
        );
        _authorize(p.buyer, APPROVE_PAYABLES_TYPEHASH, structHash, nonce, deadline, sig);

        uint256 total;
        for (uint256 i; i < ids.length; ++i) {
            uint256 id = ids[i];
            ObligationRegistry.Obligation memory o = registry.getObligation(id);
            if (o.buyer != p.buyer) revert WrongBuyer(id, o.buyer);
            if (o.status != ObligationRegistry.Status.Accepted) revert NotEligible(id, o.status);
            if (programOf[id] != bytes32(0)) revert AlreadyApproved(id, programOf[id]);
            uint256 d = daysToDue(o.dueDate);
            if (d > p.maxTenorDays) revert OverTenor(id, d, p.maxTenorDays);
            programOf[id] = programId;
            approvedFace[id] = o.amount;
            total += o.amount;
        }
        uint256 used = uint256(p.used) + total;
        if (used > p.programLimit) revert ProgramLimit(used, p.programLimit);
        p.used = uint128(used);
        emit PayablesApproved(programId, ids, total, used);
    }

    /// @notice The named supplier (the obligation's exporter) takes early payment: face − discount, now.
    function requestEarlyPayment(uint256 obligationId, uint256 nonce, uint64 deadline, bytes calldata sig) external {
        bytes32 programId = programOf[obligationId];
        if (programId == bytes32(0)) revert NotApproved(obligationId);
        if (_advances[obligationId].financier != address(0)) revert AlreadyEarlyPaid(obligationId);
        Program storage p = _programs[programId];
        ObligationRegistry.Obligation memory o = registry.getObligation(obligationId);
        if (o.status != ObligationRegistry.Status.Accepted) revert NotEligible(obligationId, o.status);
        bytes32 structHash =
            keccak256(abi.encode(EARLY_PAYMENT_TYPEHASH, obligationId, programId, o.exporter, nonce, deadline));
        _authorize(o.exporter, EARLY_PAYMENT_TYPEHASH, structHash, nonce, deadline, sig);

        uint256 d = daysToDue(o.dueDate);
        uint256 discount = discountFor(o.amount, p.rateBpsPerYear, d);
        uint256 advance = uint256(o.amount) - discount;
        _advances[obligationId] = Advance(programId, p.financier, uint128(advance), uint128(discount), uint64(block.timestamp));
        registry.markFinanced(obligationId);
        if (p.financier == pool) {
            IPool(pool).lend(obligationId, o.exporter, o.buyer, advance, o.exporter);
        } else {
            uint256 l = liquidity[p.financier];
            if (l < advance) revert InsufficientLiquidity(p.financier, advance, l);
            liquidity[p.financier] = l - advance;
            token.safeTransfer(o.exporter, advance);
        }
        emit EarlyPaid(obligationId, programId, o.exporter, o.amount, discount, advance, d);
    }

    /// @notice Lockbox frees the program limit once an approved payable is settled.
    function release(uint256 obligationId) external {
        if (msg.sender != lockbox) revert NotAuthorized(msg.sender);
        bytes32 programId = programOf[obligationId];
        if (programId == bytes32(0)) return;
        // v3: release the face that was APPROVED (a later credit note may have lowered the obligation's face)
        uint256 face = approvedFace[obligationId];
        Program storage p = _programs[programId];
        p.used = p.used > face ? uint128(p.used - face) : 0;
        emit Released(obligationId, programId, face);
    }

    // ---------------------------------------------------------------- views

    /// @notice Whole days until `dueDate` (rounded down; 0 if due).
    function daysToDue(uint64 dueDate) public view returns (uint256) {
        return dueDate > block.timestamp ? (dueDate - block.timestamp) / 1 days : 0;
    }

    /// @notice face × rate × days / (10000 × 365), rounded down to the cent.
    function discountFor(uint256 face, uint16 rateBpsPerYear, uint256 days_) public pure returns (uint256 d) {
        d = face * rateBpsPerYear * days_ / (10_000 * 365);
        d -= d % CENT;
    }

    function getProgram(bytes32 programId) external view returns (Program memory) {
        return _programs[programId];
    }

    function advanceOf(uint256 obligationId) external view returns (Advance memory) {
        return _advances[obligationId];
    }

    function _get(bytes32 programId) internal view returns (Program storage p) {
        p = _programs[programId];
        if (p.buyer == address(0)) revert UnknownProgram(programId);
    }

    function _signerFor(address financier) internal view returns (address) {
        return financier == pool && pool != address(0) ? IPool(pool).manager() : financier;
    }
}

// lib/openzeppelin-contracts/contracts/token/ERC20/utils/SafeERC20.sol

// OpenZeppelin Contracts (last updated v5.5.0) (token/ERC20/utils/SafeERC20.sol)

/**
 * @title SafeERC20
 * @dev Wrappers around ERC-20 operations that throw on failure (when the token
 * contract returns false). Tokens that return no value (and instead revert or
 * throw on failure) are also supported, non-reverting calls are assumed to be
 * successful.
 * To use this library you can add a `using SafeERC20 for IERC20;` statement to your contract,
 * which allows you to call the safe operations as `token.safeTransfer(...)`, etc.
 */
library SafeERC20 {
    /**
     * @dev An operation with an ERC-20 token failed.
     */
    error SafeERC20FailedOperation(address token);

    /**
     * @dev Indicates a failed `decreaseAllowance` request.
     */
    error SafeERC20FailedDecreaseAllowance(address spender, uint256 currentAllowance, uint256 requestedDecrease);

    /**
     * @dev Transfer `value` amount of `token` from the calling contract to `to`. If `token` returns no value,
     * non-reverting calls are assumed to be successful.
     */
    function safeTransfer(IERC20 token, address to, uint256 value) internal {
        if (!_safeTransfer(token, to, value, true)) {
            revert SafeERC20FailedOperation(address(token));
        }
    }

    /**
     * @dev Transfer `value` amount of `token` from `from` to `to`, spending the approval given by `from` to the
     * calling contract. If `token` returns no value, non-reverting calls are assumed to be successful.
     */
    function safeTransferFrom(IERC20 token, address from, address to, uint256 value) internal {
        if (!_safeTransferFrom(token, from, to, value, true)) {
            revert SafeERC20FailedOperation(address(token));
        }
    }

    /**
     * @dev Variant of {safeTransfer} that returns a bool instead of reverting if the operation is not successful.
     */
    function trySafeTransfer(IERC20 token, address to, uint256 value) internal returns (bool) {
        return _safeTransfer(token, to, value, false);
    }

    /**
     * @dev Variant of {safeTransferFrom} that returns a bool instead of reverting if the operation is not successful.
     */
    function trySafeTransferFrom(IERC20 token, address from, address to, uint256 value) internal returns (bool) {
        return _safeTransferFrom(token, from, to, value, false);
    }

    /**
     * @dev Increase the calling contract's allowance toward `spender` by `value`. If `token` returns no value,
     * non-reverting calls are assumed to be successful.
     *
     * IMPORTANT: If the token implements ERC-7674 (ERC-20 with temporary allowance), and if the "client"
     * smart contract uses ERC-7674 to set temporary allowances, then the "client" smart contract should avoid using
     * this function. Performing a {safeIncreaseAllowance} or {safeDecreaseAllowance} operation on a token contract
     * that has a non-zero temporary allowance (for that particular owner-spender) will result in unexpected behavior.
     */
    function safeIncreaseAllowance(IERC20 token, address spender, uint256 value) internal {
        uint256 oldAllowance = token.allowance(address(this), spender);
        forceApprove(token, spender, oldAllowance + value);
    }

    /**
     * @dev Decrease the calling contract's allowance toward `spender` by `requestedDecrease`. If `token` returns no
     * value, non-reverting calls are assumed to be successful.
     *
     * IMPORTANT: If the token implements ERC-7674 (ERC-20 with temporary allowance), and if the "client"
     * smart contract uses ERC-7674 to set temporary allowances, then the "client" smart contract should avoid using
     * this function. Performing a {safeIncreaseAllowance} or {safeDecreaseAllowance} operation on a token contract
     * that has a non-zero temporary allowance (for that particular owner-spender) will result in unexpected behavior.
     */
    function safeDecreaseAllowance(IERC20 token, address spender, uint256 requestedDecrease) internal {
        unchecked {
            uint256 currentAllowance = token.allowance(address(this), spender);
            if (currentAllowance < requestedDecrease) {
                revert SafeERC20FailedDecreaseAllowance(spender, currentAllowance, requestedDecrease);
            }
            forceApprove(token, spender, currentAllowance - requestedDecrease);
        }
    }

    /**
     * @dev Set the calling contract's allowance toward `spender` to `value`. If `token` returns no value,
     * non-reverting calls are assumed to be successful. Meant to be used with tokens that require the approval
     * to be set to zero before setting it to a non-zero value, such as USDT.
     *
     * NOTE: If the token implements ERC-7674, this function will not modify any temporary allowance. This function
     * only sets the "standard" allowance. Any temporary allowance will remain active, in addition to the value being
     * set here.
     */
    function forceApprove(IERC20 token, address spender, uint256 value) internal {
        if (!_safeApprove(token, spender, value, false)) {
            if (!_safeApprove(token, spender, 0, true)) revert SafeERC20FailedOperation(address(token));
            if (!_safeApprove(token, spender, value, true)) revert SafeERC20FailedOperation(address(token));
        }
    }

    /**
     * @dev Performs an {ERC1363} transferAndCall, with a fallback to the simple {ERC20} transfer if the target has no
     * code. This can be used to implement an {ERC721}-like safe transfer that relies on {ERC1363} checks when
     * targeting contracts.
     *
     * Reverts if the returned value is other than `true`.
     */
    function transferAndCallRelaxed(IERC1363 token, address to, uint256 value, bytes memory data) internal {
        if (to.code.length == 0) {
            safeTransfer(token, to, value);
        } else if (!token.transferAndCall(to, value, data)) {
            revert SafeERC20FailedOperation(address(token));
        }
    }

    /**
     * @dev Performs an {ERC1363} transferFromAndCall, with a fallback to the simple {ERC20} transferFrom if the target
     * has no code. This can be used to implement an {ERC721}-like safe transfer that relies on {ERC1363} checks when
     * targeting contracts.
     *
     * Reverts if the returned value is other than `true`.
     */
    function transferFromAndCallRelaxed(
        IERC1363 token,
        address from,
        address to,
        uint256 value,
        bytes memory data
    ) internal {
        if (to.code.length == 0) {
            safeTransferFrom(token, from, to, value);
        } else if (!token.transferFromAndCall(from, to, value, data)) {
            revert SafeERC20FailedOperation(address(token));
        }
    }

    /**
     * @dev Performs an {ERC1363} approveAndCall, with a fallback to the simple {ERC20} approve if the target has no
     * code. This can be used to implement an {ERC721}-like safe transfer that rely on {ERC1363} checks when
     * targeting contracts.
     *
     * NOTE: When the recipient address (`to`) has no code (i.e. is an EOA), this function behaves as {forceApprove}.
     * Oppositely, when the recipient address (`to`) has code, this function only attempts to call {ERC1363-approveAndCall}
     * once without retrying, and relies on the returned value to be true.
     *
     * Reverts if the returned value is other than `true`.
     */
    function approveAndCallRelaxed(IERC1363 token, address to, uint256 value, bytes memory data) internal {
        if (to.code.length == 0) {
            forceApprove(token, to, value);
        } else if (!token.approveAndCall(to, value, data)) {
            revert SafeERC20FailedOperation(address(token));
        }
    }

    /**
     * @dev Imitates a Solidity `token.transfer(to, value)` call, relaxing the requirement on the return value: the
     * return value is optional (but if data is returned, it must not be false).
     *
     * @param token The token targeted by the call.
     * @param to The recipient of the tokens
     * @param value The amount of token to transfer
     * @param bubble Behavior switch if the transfer call reverts: bubble the revert reason or return a false boolean.
     */
    function _safeTransfer(IERC20 token, address to, uint256 value, bool bubble) private returns (bool success) {
        bytes4 selector = IERC20.transfer.selector;

        assembly ("memory-safe") {
            let fmp := mload(0x40)
            mstore(0x00, selector)
            mstore(0x04, and(to, shr(96, not(0))))
            mstore(0x24, value)
            success := call(gas(), token, 0, 0x00, 0x44, 0x00, 0x20)
            // if call success and return is true, all is good.
            // otherwise (not success or return is not true), we need to perform further checks
            if iszero(and(success, eq(mload(0x00), 1))) {
                // if the call was a failure and bubble is enabled, bubble the error
                if and(iszero(success), bubble) {
                    returndatacopy(fmp, 0x00, returndatasize())
                    revert(fmp, returndatasize())
                }
                // if the return value is not true, then the call is only successful if:
                // - the token address has code
                // - the returndata is empty
                success := and(success, and(iszero(returndatasize()), gt(extcodesize(token), 0)))
            }
            mstore(0x40, fmp)
        }
    }

    /**
     * @dev Imitates a Solidity `token.transferFrom(from, to, value)` call, relaxing the requirement on the return
     * value: the return value is optional (but if data is returned, it must not be false).
     *
     * @param token The token targeted by the call.
     * @param from The sender of the tokens
     * @param to The recipient of the tokens
     * @param value The amount of token to transfer
     * @param bubble Behavior switch if the transfer call reverts: bubble the revert reason or return a false boolean.
     */
    function _safeTransferFrom(
        IERC20 token,
        address from,
        address to,
        uint256 value,
        bool bubble
    ) private returns (bool success) {
        bytes4 selector = IERC20.transferFrom.selector;

        assembly ("memory-safe") {
            let fmp := mload(0x40)
            mstore(0x00, selector)
            mstore(0x04, and(from, shr(96, not(0))))
            mstore(0x24, and(to, shr(96, not(0))))
            mstore(0x44, value)
            success := call(gas(), token, 0, 0x00, 0x64, 0x00, 0x20)
            // if call success and return is true, all is good.
            // otherwise (not success or return is not true), we need to perform further checks
            if iszero(and(success, eq(mload(0x00), 1))) {
                // if the call was a failure and bubble is enabled, bubble the error
                if and(iszero(success), bubble) {
                    returndatacopy(fmp, 0x00, returndatasize())
                    revert(fmp, returndatasize())
                }
                // if the return value is not true, then the call is only successful if:
                // - the token address has code
                // - the returndata is empty
                success := and(success, and(iszero(returndatasize()), gt(extcodesize(token), 0)))
            }
            mstore(0x40, fmp)
            mstore(0x60, 0)
        }
    }

    /**
     * @dev Imitates a Solidity `token.approve(spender, value)` call, relaxing the requirement on the return value:
     * the return value is optional (but if data is returned, it must not be false).
     *
     * @param token The token targeted by the call.
     * @param spender The spender of the tokens
     * @param value The amount of token to transfer
     * @param bubble Behavior switch if the transfer call reverts: bubble the revert reason or return a false boolean.
     */
    function _safeApprove(IERC20 token, address spender, uint256 value, bool bubble) private returns (bool success) {
        bytes4 selector = IERC20.approve.selector;

        assembly ("memory-safe") {
            let fmp := mload(0x40)
            mstore(0x00, selector)
            mstore(0x04, and(spender, shr(96, not(0))))
            mstore(0x24, value)
            success := call(gas(), token, 0, 0x00, 0x44, 0x00, 0x20)
            // if call success and return is true, all is good.
            // otherwise (not success or return is not true), we need to perform further checks
            if iszero(and(success, eq(mload(0x00), 1))) {
                // if the call was a failure and bubble is enabled, bubble the error
                if and(iszero(success), bubble) {
                    returndatacopy(fmp, 0x00, returndatasize())
                    revert(fmp, returndatasize())
                }
                // if the return value is not true, then the call is only successful if:
                // - the token address has code
                // - the returndata is empty
                success := and(success, and(iszero(returndatasize()), gt(extcodesize(token), 0)))
            }
            mstore(0x40, fmp)
        }
    }
}

// src/CollateralController.sol

interface IPoolLender {
    function lend(uint256 obligationId, address exporter, address buyer, uint256 amount, address to) external;
}

/// @title CollateralController — on-chain borrowing limit against financed obligations
/// @notice limitOf(exporter) = Σ eligible obligations' advance cap − outstanding, where (change order 9.1/9.2)
///           rate(ob) = min(milestoneRate, offerRate)
///             milestoneRate = SHIPPED_RATE_BPS (6000) after the carrier confirms shipment,
///                             ACCEPTED_RATE_BPS (8000) after the buyer accepts, + 500 for a Tier 1 exporter
///                             (CreditHistory), never above 8500
///           cap(ob) = min(amount × rate / 10000, accepted offer's maxAmount)
///         and eligible = Financed through an accepted offer (not Paid, Disputed or Overdue).
///         Worked example: $100,000 cocoa invoice. Shipped: $60,000 limit, $65,000 reverts, $60,000 ok.
///         Accepted: $80,000; $30,000 drawn → $60,000 reverts OverLimit(60000, 50000), $50,000 ok.
///         Cash: each financier pre-funds its own balance here (approve exact amounts); when the accepted offer is
///         the lender pool's, the draw is pulled from the pool (HarbrPoolVault.lend, within its risk limits).
contract CollateralController is PQAuth {
    using SafeToken for IERC20Min;

    // Must equal packages/pq INTENT_TYPES.Draw exactly (locked by test/IntentVectors.t.sol).
    bytes32 public constant DRAW_TYPEHASH =
        keccak256("Draw(address exporter,uint256 amount,address to,uint256 nonce,uint64 deadline)");

    IERC20Min public immutable token;
    ObligationRegistry public immutable registry;
    OfferBook public immutable offerBook;
    CreditHistory public immutable creditHistory;
    address public immutable pool;
    uint16 public immutable SHIPPED_RATE_BPS;
    uint16 public immutable ACCEPTED_RATE_BPS;
    address public immutable deployer;
    address public lockbox;

    mapping(address => uint256) public liquidity; // financier => unlent balance
    mapping(uint256 => uint256) public drawnOf; // obligationId => outstanding principal
    mapping(address => uint256) public outstanding; // exporter => outstanding principal
    /// @notice v3 syndication: principal each member lender advanced on an obligation.
    mapping(uint256 => mapping(address => uint256)) public drawnBy;

    event Funded(address indexed financier, uint256 amount, uint256 liquidity);
    event Withdrawn(address indexed financier, uint256 amount, uint256 liquidity);
    event Drawn(address indexed exporter, uint256 amount, address to, uint256 limitAfter);
    event Advanced(uint256 indexed obligationId, address indexed financier, uint256 amount);
    event Repaid(uint256 indexed obligationId, address indexed exporter, uint256 principal);
    /// @notice v3 (9.5): a credit note or dispute resolution left outstanding above the limit; draws stay blocked
    ///         (the limit is 0) until repayments cure it.
    event MarginShortfall(address indexed exporter, uint256 amount);

    error OverLimit(uint256 requested, uint256 available);
    error InsufficientLiquidity(address financier, uint256 needed, uint256 available);
    error InvalidAmount();
    error NotAuthorized(address caller);
    error AlreadyWired();

    constructor(
        IERC20Min token_,
        ObligationRegistry registry_,
        OfferBook offerBook_,
        CreditHistory creditHistory_,
        address pool_,
        uint16 shippedRateBps,
        uint16 acceptedRateBps
    ) {
        token = token_;
        registry = registry_;
        offerBook = offerBook_;
        creditHistory = creditHistory_;
        pool = pool_;
        SHIPPED_RATE_BPS = shippedRateBps;
        ACCEPTED_RATE_BPS = acceptedRateBps;
        deployer = msg.sender;
    }

    function wire(address lockbox_) external {
        if (msg.sender != deployer) revert NotAuthorized(msg.sender);
        if (lockbox != address(0)) revert AlreadyWired();
        if (lockbox_ == address(0)) revert NotAuthorized(address(0));
        lockbox = lockbox_;
    }

    // ---------------------------------------------------------------- financier balances (classical token txs)

    function fund(uint256 amount) external {
        if (amount == 0) revert InvalidAmount();
        token.safeTransferFrom(msg.sender, address(this), amount);
        liquidity[msg.sender] += amount;
        emit Funded(msg.sender, amount, liquidity[msg.sender]);
    }

    function withdraw(uint256 amount) external {
        uint256 l = liquidity[msg.sender];
        if (amount == 0 || amount > l) revert InvalidAmount();
        liquidity[msg.sender] = l - amount;
        token.safeTransfer(msg.sender, amount);
        emit Withdrawn(msg.sender, amount, l - amount);
    }

    // ---------------------------------------------------------------- limit and draw

    /// @notice The advance rate the milestone allows for `exporter`'s obligation `obligationId` (before the offer cap).
    function milestoneRateOf(uint256 obligationId) public view returns (uint16) {
        ObligationRegistry.Status m = registry.milestoneOf(obligationId);
        if (m == ObligationRegistry.Status.Accepted) {
            return creditHistory.boostedRate(registry.exporterOf(obligationId), ACCEPTED_RATE_BPS);
        }
        if (m == ObligationRegistry.Status.Shipped) return SHIPPED_RATE_BPS;
        return 0;
    }

    /// @notice Advance cap of one obligation (0 unless eligible).
    function capOf(uint256 obligationId) public view returns (uint256) {
        if (registry.statusOf(obligationId) != ObligationRegistry.Status.Financed) return 0;
        OfferBook.Accepted memory a = offerBook.accepted(obligationId);
        if (a.offerId == 0) return 0; // financed by a buyer program, not an offer: not collateral here
        uint256 rate = milestoneRateOf(obligationId);
        if (a.rateBps < rate) rate = a.rateBps;
        uint256 cap = registry.faceOf(obligationId) * rate / offerBook.BPS();
        return cap < a.maxAmount ? cap : a.maxAmount;
    }

    function limitOf(address exporter) public view returns (uint256) {
        uint256[] memory ids = registry.obligationsOf(exporter);
        uint256 total;
        for (uint256 i; i < ids.length; ++i) {
            total += capOf(ids[i]);
        }
        uint256 out = outstanding[exporter];
        return total > out ? total - out : 0;
    }

    /// @notice Exporter-signed draw (relayed). Reverts OverLimit if `amount` exceeds limitOf(exporter).
    function draw(address exporter, uint256 amount, address to, uint256 nonce, uint64 deadline, bytes calldata sig) external {
        if (amount == 0 || to == address(0)) revert InvalidAmount();
        uint256 limit = limitOf(exporter);
        if (amount > limit) revert OverLimit(amount, limit);
        bytes32 structHash = keccak256(abi.encode(DRAW_TYPEHASH, exporter, amount, to, nonce, deadline));
        _authorize(exporter, DRAW_TYPEHASH, structHash, nonce, deadline, sig);

        // Fill each eligible obligation's headroom in order, from the backing financier (or the pool).
        uint256 remaining = amount;
        uint256[] memory ids = registry.obligationsOf(exporter);
        for (uint256 i; i < ids.length && remaining > 0; ++i) {
            uint256 id = ids[i];
            uint256 cap = capOf(id);
            uint256 d = drawnOf[id];
            if (cap <= d) continue;
            uint256 take = cap - d < remaining ? cap - d : remaining;
            address fin = offerBook.accepted(id).financier;
            if (fin == address(offerBook)) {
                _drawSyndicate(id, take);
            } else if (fin == pool) {
                IPoolLender(pool).lend(id, exporter, registry.getObligation(id).buyer, take, address(this));
            } else {
                uint256 l = liquidity[fin];
                if (l < take) revert InsufficientLiquidity(fin, take, l);
                liquidity[fin] = l - take;
            }
            drawnOf[id] = d + take;
            remaining -= take;
            emit Advanced(id, fin, take);
        }
        // Σ headroom over eligible obligations >= limit, so this only trips if accounting is broken.
        if (remaining != 0) revert OverLimit(amount, amount - remaining);
        outstanding[exporter] += amount;
        token.safeTransfer(to, amount);
        emit Drawn(exporter, amount, to, limit - amount);
    }

    /// @dev 9.6: each member funds its share; rounding dust goes to the largest share.
    function _drawSyndicate(uint256 id, uint256 take) internal {
        OfferBook.Member[] memory m = offerBook.syndicateOf(id);
        uint256 given;
        uint256 largest;
        uint256[] memory part = new uint256[](m.length);
        for (uint256 i; i < m.length; ++i) {
            part[i] = take * m[i].shareBps / offerBook.BPS();
            given += part[i];
            if (m[i].shareBps > m[largest].shareBps) largest = i;
        }
        part[largest] += take - given;
        for (uint256 i; i < m.length; ++i) {
            address fin = m[i].financier;
            uint256 l = liquidity[fin];
            if (l < part[i]) revert InsufficientLiquidity(fin, part[i], l);
            liquidity[fin] = l - part[i];
            drawnBy[id][fin] += part[i];
            emit Advanced(id, fin, part[i]);
        }
    }

    /// @notice Registry hook after a credit note or dispute resolution: flags a margin shortfall.
    function checkMargin(address exporter) external {
        if (msg.sender != address(registry)) revert NotAuthorized(msg.sender);
        uint256[] memory ids = registry.obligationsOf(exporter);
        uint256 total;
        for (uint256 i; i < ids.length; ++i) {
            total += capOf(ids[i]);
        }
        uint256 out = outstanding[exporter];
        if (out > total) emit MarginShortfall(exporter, out - total);
    }

    /// @notice Lockbox reports that `principal` of `obligationId` was repaid to the financier.
    function repay(uint256 obligationId, uint256 principal) external {
        if (msg.sender != lockbox) revert NotAuthorized(msg.sender);
        if (principal == 0) return;
        address exporter = registry.getObligation(obligationId).exporter;
        drawnOf[obligationId] -= principal;
        outstanding[exporter] -= principal;
        emit Repaid(obligationId, exporter, principal);
    }
}

// src/Lockbox.sol

interface IPoolRepay {
    function onRepayment(uint256 obligationId, uint256 amount) external;
}

/// @title Lockbox — buyer payment and waterfall
/// @notice The buyer (or anyone paying on its behalf) pays the obligation in hUSD. Each payment goes first to the
///         financier until it has what it is owed; the rest goes to the exporter. Partial payments accumulate.
///         What the financier is owed:
///           - offer financing:   drawn principal + fee (principal × feeBps / 10000)
///           - buyer program:     the full face value (advance + discount earned, change order 9.3)
///           - not financed:      nothing (an Accepted obligation paid directly; still builds credit history)
///         When the financier is the lender pool, its share goes to the pool and is booked there (principal first).
///         When the total paid reaches the obligation amount, the obligation is marked Paid (exactly once), the
///         controller's outstanding principal is cleared, the program limit is released, and the payment is
///         recorded in CreditHistory for both the exporter and the buyer (on time if paid by dueDate + grace).
/// @dev pay() is a classical EVM tx from the payer, because the token transfer must come from the token holder.
///      On QoreChain that tx is still PQ-authorised: the payer needs a window opened with its hybrid ML-DSA
///      signature (sdk README "EVM authorisation window"; spike S6). Funds are never held: they pass straight
///      through to the financier (or pool) and the exporter.
contract Lockbox {
    using SafeToken for IERC20Min;

    IERC20Min public immutable token;
    ObligationRegistry public immutable registry;
    OfferBook public immutable offerBook;
    CollateralController public immutable controller;
    BuyerProgram public immutable buyerProgram;
    CreditHistory public immutable creditHistory;
    address public immutable pool;

    mapping(uint256 => uint256) public paidOf; // total paid toward the obligation
    mapping(uint256 => uint256) public paidToFinancier;
    /// @notice v3 syndication: what each member lender has received for an obligation.
    mapping(uint256 => mapping(address => uint256)) public paidToMember;

    event Payment(uint256 indexed obligationId, address indexed payer, uint256 amount, uint256 toFinancier, uint256 toExporter);
    event MemberPaid(uint256 indexed obligationId, address indexed financier, uint256 amount);
    event Settled(uint256 indexed obligationId, uint256 totalPaid, uint256 financierReceived, uint256 principalCleared, bool onTime);

    error NotPayable(uint256 obligationId, ObligationRegistry.Status status);
    error Overpayment(uint256 amount, uint256 remaining);
    error InvalidAmount();

    constructor(
        IERC20Min token_,
        ObligationRegistry registry_,
        OfferBook offerBook_,
        CollateralController controller_,
        BuyerProgram buyerProgram_,
        CreditHistory creditHistory_,
        address pool_
    ) {
        token = token_;
        registry = registry_;
        offerBook = offerBook_;
        controller = controller_;
        buyerProgram = buyerProgram_;
        creditHistory = creditHistory_;
        pool = pool_;
    }

    /// @notice Who finances `obligationId` and what it is owed in total right now.
    function financierOf(uint256 obligationId) public view returns (address financier, uint256 due) {
        BuyerProgram.Advance memory adv = buyerProgram.advanceOf(obligationId);
        if (adv.financier != address(0)) {
            return (adv.financier, uint256(adv.advance) + adv.discount);
        }
        OfferBook.Accepted memory a = offerBook.accepted(obligationId);
        if (a.offerId != 0 && a.financier == address(offerBook)) {
            // 9.6 syndicate: Σ member principal + member fee
            OfferBook.Member[] memory m = offerBook.syndicateOf(obligationId);
            for (uint256 i; i < m.length; ++i) {
                uint256 p = controller.drawnBy(obligationId, m[i].financier);
                due += p + p * m[i].feeBps / offerBook.BPS();
            }
            return (address(offerBook), due);
        }
        if (a.offerId != 0) {
            uint256 principal = controller.drawnOf(obligationId);
            return (a.financier, principal + principal * a.feeBps / offerBook.BPS());
        }
        return (address(0), 0);
    }

    /// @notice Kept from v1 for clients: the financier's total due.
    function financierDue(uint256 obligationId) external view returns (uint256 due) {
        (, due) = financierOf(obligationId);
    }

    /// @dev 9.6: split `toFin` pro rata by share, capped at what each member is still owed; any remainder (rounding
    ///      dust, or a member already repaid) goes to the members still owed, largest share first.
    function _paySyndicate(uint256 id, uint256 toFin) internal {
        OfferBook.Member[] memory m = offerBook.syndicateOf(id);
        uint256 n = m.length;
        uint256[] memory owed = new uint256[](n);
        uint256[] memory part = new uint256[](n);
        uint256 given;
        for (uint256 i; i < n; ++i) {
            uint256 p = controller.drawnBy(id, m[i].financier);
            uint256 due = p + p * m[i].feeBps / offerBook.BPS();
            uint256 already = paidToMember[id][m[i].financier];
            owed[i] = due > already ? due - already : 0;
            uint256 x = toFin * m[i].shareBps / offerBook.BPS();
            part[i] = x < owed[i] ? x : owed[i];
            given += part[i];
        }
        uint256 rem = toFin - given;
        while (rem != 0) {
            uint256 best = n;
            for (uint256 i; i < n; ++i) {
                if (part[i] < owed[i] && (best == n || m[i].shareBps > m[best].shareBps)) best = i;
            }
            if (best == n) break;
            uint256 room = owed[best] - part[best];
            uint256 add = rem < room ? rem : room;
            part[best] += add;
            rem -= add;
            owed[best] = part[best]; // full
        }
        for (uint256 i; i < n; ++i) {
            if (part[i] == 0) continue;
            paidToMember[id][m[i].financier] += part[i];
            token.safeTransferFrom(msg.sender, m[i].financier, part[i]);
            emit MemberPaid(id, m[i].financier, part[i]);
        }
    }

    function pay(uint256 obligationId, uint256 amount) external {
        if (amount == 0) revert InvalidAmount();
        ObligationRegistry.Status s = registry.statusOf(obligationId);
        if (s != ObligationRegistry.Status.Accepted && s != ObligationRegistry.Status.Financed && s != ObligationRegistry.Status.Overdue) {
            revert NotPayable(obligationId, s);
        }
        ObligationRegistry.Obligation memory o = registry.getObligation(obligationId);
        uint256 paid = paidOf[obligationId];
        uint256 remaining = uint256(o.amount) - paid;
        if (amount > remaining) revert Overpayment(amount, remaining);

        // Waterfall: financier first.
        (address financier, uint256 due) = financierOf(obligationId);
        uint256 finPaid = paidToFinancier[obligationId];
        uint256 owed = due > finPaid ? due - finPaid : 0;
        uint256 toFin = amount < owed ? amount : owed;
        uint256 toExp = amount - toFin;

        paidOf[obligationId] = paid + amount;
        paidToFinancier[obligationId] = finPaid + toFin;
        if (toFin != 0) {
            if (financier == address(offerBook)) {
                _paySyndicate(obligationId, toFin);
            } else {
                token.safeTransferFrom(msg.sender, financier, toFin);
                if (financier == pool) IPoolRepay(pool).onRepayment(obligationId, toFin);
            }
        }
        token.safeTransferFrom(msg.sender, o.exporter, toExp);
        emit Payment(obligationId, msg.sender, amount, toFin, toExp);

        if (paid + amount == o.amount) {
            uint256 principal = controller.drawnOf(obligationId);
            registry.markPaid(obligationId); // reverts if already Paid: Paid is set exactly once
            controller.repay(obligationId, principal);
            buyerProgram.release(obligationId);
            bool onTime = creditHistory.recordPayment(o.exporter, obligationId, o.dueDate, o.amount);
            creditHistory.recordPayment(o.buyer, obligationId, o.dueDate, o.amount);
            emit Settled(obligationId, paid + amount, finPaid + toFin, principal, onTime);
        }
    }
}

// lib/openzeppelin-contracts/contracts/token/ERC20/extensions/ERC4626.sol

// OpenZeppelin Contracts (last updated v5.5.0) (token/ERC20/extensions/ERC4626.sol)

/**
 * @dev Implementation of the ERC-4626 "Tokenized Vault Standard" as defined in
 * https://eips.ethereum.org/EIPS/eip-4626[ERC-4626].
 *
 * This extension allows the minting and burning of "shares" (represented using the ERC-20 inheritance) in exchange for
 * underlying "assets" through standardized {deposit}, {mint}, {redeem} and {burn} workflows. This contract extends
 * the ERC-20 standard. Any additional extensions included along it would affect the "shares" token represented by this
 * contract and not the "assets" token which is an independent contract.
 *
 * [CAUTION]
 * ====
 * In empty (or nearly empty) ERC-4626 vaults, deposits are at high risk of being stolen through frontrunning
 * with a "donation" to the vault that inflates the price of a share. This is variously known as a donation or inflation
 * attack and is essentially a problem of slippage. Vault deployers can protect against this attack by making an initial
 * deposit of a non-trivial amount of the asset, such that price manipulation becomes infeasible. Withdrawals may
 * similarly be affected by slippage. Users can protect against this attack as well as unexpected slippage in general by
 * verifying the amount received is as expected, using a wrapper that performs these checks such as
 * https://github.com/fei-protocol/ERC4626#erc4626router-and-base[ERC4626Router].
 *
 * Since v4.9, this implementation introduces configurable virtual assets and shares to help developers mitigate that risk.
 * The `_decimalsOffset()` corresponds to an offset in the decimal representation between the underlying asset's decimals
 * and the vault decimals. This offset also determines the rate of virtual shares to virtual assets in the vault, which
 * itself determines the initial exchange rate. While not fully preventing the attack, analysis shows that the default
 * offset (0) makes it non-profitable even if an attacker is able to capture value from multiple user deposits, as a result
 * of the value being captured by the virtual shares (out of the attacker's donation) matching the attacker's expected gains.
 * With a larger offset, the attack becomes orders of magnitude more expensive than it is profitable. More details about the
 * underlying math can be found xref:ROOT:erc4626.adoc#inflation-attack[here].
 *
 * The drawback of this approach is that the virtual shares do capture (a very small) part of the value being accrued
 * to the vault. Also, if the vault experiences losses, the users try to exit the vault, the virtual shares and assets
 * will cause the first user to exit to experience reduced losses in detriment to the last users that will experience
 * bigger losses. Developers willing to revert back to the pre-v4.9 behavior just need to override the
 * `_convertToShares` and `_convertToAssets` functions.
 *
 * To learn more, check out our xref:ROOT:erc4626.adoc[ERC-4626 guide].
 * ====
 *
 * [NOTE]
 * ====
 * When overriding this contract, some elements must be considered:
 *
 * * When overriding the behavior of the deposit or withdraw mechanisms, it is recommended to override the internal
 * functions. Overriding {_deposit} automatically affects both {deposit} and {mint}. Similarly, overriding {_withdraw}
 * automatically affects both {withdraw} and {redeem}. Overall it is not recommended to override the public facing
 * functions since that could lead to inconsistent behaviors between the {deposit} and {mint} or between {withdraw} and
 * {redeem}, which is documented to have lead to loss of funds.
 *
 * * Overrides to the deposit or withdraw mechanism must be reflected in the preview functions as well.
 *
 * * {maxWithdraw} depends on {maxRedeem}. Therefore, overriding {maxRedeem} only is enough. On the other hand,
 * overriding {maxWithdraw} only would have no effect on {maxRedeem}, and could create an inconsistency between the two
 * functions.
 *
 * * If {previewRedeem} is overridden to revert, {maxWithdraw} must be overridden as necessary to ensure it
 * always return successfully.
 * ====
 */
abstract contract ERC4626 is ERC20, IERC4626 {
    using Math for uint256;

    IERC20 private immutable _asset;
    uint8 private immutable _underlyingDecimals;

    /**
     * @dev Attempted to deposit more assets than the max amount for `receiver`.
     */
    error ERC4626ExceededMaxDeposit(address receiver, uint256 assets, uint256 max);

    /**
     * @dev Attempted to mint more shares than the max amount for `receiver`.
     */
    error ERC4626ExceededMaxMint(address receiver, uint256 shares, uint256 max);

    /**
     * @dev Attempted to withdraw more assets than the max amount for `receiver`.
     */
    error ERC4626ExceededMaxWithdraw(address owner, uint256 assets, uint256 max);

    /**
     * @dev Attempted to redeem more shares than the max amount for `receiver`.
     */
    error ERC4626ExceededMaxRedeem(address owner, uint256 shares, uint256 max);

    /**
     * @dev Set the underlying asset contract. This must be an ERC20-compatible contract (ERC-20 or ERC-777).
     */
    constructor(IERC20 asset_) {
        (bool success, uint8 assetDecimals) = _tryGetAssetDecimals(asset_);
        _underlyingDecimals = success ? assetDecimals : 18;
        _asset = asset_;
    }

    /**
     * @dev Attempts to fetch the asset decimals. A return value of false indicates that the attempt failed in some way.
     */
    function _tryGetAssetDecimals(IERC20 asset_) private view returns (bool ok, uint8 assetDecimals) {
        Memory.Pointer ptr = Memory.getFreeMemoryPointer();
        (bool success, bytes32 returnedDecimals, ) = LowLevelCall.staticcallReturn64Bytes(
            address(asset_),
            abi.encodeCall(IERC20Metadata.decimals, ())
        );
        Memory.setFreeMemoryPointer(ptr);

        return
            (success && LowLevelCall.returnDataSize() >= 32 && uint256(returnedDecimals) <= type(uint8).max)
                ? (true, uint8(uint256(returnedDecimals)))
                : (false, 0);
    }

    /**
     * @dev Decimals are computed by adding the decimal offset on top of the underlying asset's decimals. This
     * "original" value is cached during construction of the vault contract. If this read operation fails (e.g., the
     * asset has not been created yet), a default of 18 is used to represent the underlying asset's decimals.
     *
     * See {IERC20Metadata-decimals}.
     */
    function decimals() public view virtual override(IERC20Metadata, ERC20) returns (uint8) {
        return _underlyingDecimals + _decimalsOffset();
    }

    /// @inheritdoc IERC4626
    function asset() public view virtual returns (address) {
        return address(_asset);
    }

    /// @inheritdoc IERC4626
    function totalAssets() public view virtual returns (uint256) {
        return IERC20(asset()).balanceOf(address(this));
    }

    /// @inheritdoc IERC4626
    function convertToShares(uint256 assets) public view virtual returns (uint256) {
        return _convertToShares(assets, Math.Rounding.Floor);
    }

    /// @inheritdoc IERC4626
    function convertToAssets(uint256 shares) public view virtual returns (uint256) {
        return _convertToAssets(shares, Math.Rounding.Floor);
    }

    /// @inheritdoc IERC4626
    function maxDeposit(address) public view virtual returns (uint256) {
        return type(uint256).max;
    }

    /// @inheritdoc IERC4626
    function maxMint(address) public view virtual returns (uint256) {
        return type(uint256).max;
    }

    /// @inheritdoc IERC4626
    function maxWithdraw(address owner) public view virtual returns (uint256) {
        return previewRedeem(maxRedeem(owner));
    }

    /// @inheritdoc IERC4626
    function maxRedeem(address owner) public view virtual returns (uint256) {
        return balanceOf(owner);
    }

    /// @inheritdoc IERC4626
    function previewDeposit(uint256 assets) public view virtual returns (uint256) {
        return _convertToShares(assets, Math.Rounding.Floor);
    }

    /// @inheritdoc IERC4626
    function previewMint(uint256 shares) public view virtual returns (uint256) {
        return _convertToAssets(shares, Math.Rounding.Ceil);
    }

    /// @inheritdoc IERC4626
    function previewWithdraw(uint256 assets) public view virtual returns (uint256) {
        return _convertToShares(assets, Math.Rounding.Ceil);
    }

    /// @inheritdoc IERC4626
    function previewRedeem(uint256 shares) public view virtual returns (uint256) {
        return _convertToAssets(shares, Math.Rounding.Floor);
    }

    /// @inheritdoc IERC4626
    function deposit(uint256 assets, address receiver) public virtual returns (uint256) {
        uint256 maxAssets = maxDeposit(receiver);
        if (assets > maxAssets) {
            revert ERC4626ExceededMaxDeposit(receiver, assets, maxAssets);
        }

        uint256 shares = previewDeposit(assets);
        _deposit(_msgSender(), receiver, assets, shares);

        return shares;
    }

    /// @inheritdoc IERC4626
    function mint(uint256 shares, address receiver) public virtual returns (uint256) {
        uint256 maxShares = maxMint(receiver);
        if (shares > maxShares) {
            revert ERC4626ExceededMaxMint(receiver, shares, maxShares);
        }

        uint256 assets = previewMint(shares);
        _deposit(_msgSender(), receiver, assets, shares);

        return assets;
    }

    /// @inheritdoc IERC4626
    function withdraw(uint256 assets, address receiver, address owner) public virtual returns (uint256) {
        uint256 maxAssets = maxWithdraw(owner);
        if (assets > maxAssets) {
            revert ERC4626ExceededMaxWithdraw(owner, assets, maxAssets);
        }

        uint256 shares = previewWithdraw(assets);
        _withdraw(_msgSender(), receiver, owner, assets, shares);

        return shares;
    }

    /// @inheritdoc IERC4626
    function redeem(uint256 shares, address receiver, address owner) public virtual returns (uint256) {
        uint256 maxShares = maxRedeem(owner);
        if (shares > maxShares) {
            revert ERC4626ExceededMaxRedeem(owner, shares, maxShares);
        }

        uint256 assets = previewRedeem(shares);
        _withdraw(_msgSender(), receiver, owner, assets, shares);

        return assets;
    }

    /**
     * @dev Internal conversion function (from assets to shares) with support for rounding direction.
     */
    function _convertToShares(uint256 assets, Math.Rounding rounding) internal view virtual returns (uint256) {
        return assets.mulDiv(totalSupply() + 10 ** _decimalsOffset(), totalAssets() + 1, rounding);
    }

    /**
     * @dev Internal conversion function (from shares to assets) with support for rounding direction.
     */
    function _convertToAssets(uint256 shares, Math.Rounding rounding) internal view virtual returns (uint256) {
        return shares.mulDiv(totalAssets() + 1, totalSupply() + 10 ** _decimalsOffset(), rounding);
    }

    /**
     * @dev Deposit/mint common workflow.
     */
    function _deposit(address caller, address receiver, uint256 assets, uint256 shares) internal virtual {
        // If asset() is ERC-777, `transferFrom` can trigger a reentrancy BEFORE the transfer happens through the
        // `tokensToSend` hook. On the other hand, the `tokenReceived` hook, that is triggered after the transfer,
        // calls the vault, which is assumed not malicious.
        //
        // Conclusion: we need to do the transfer before we mint so that any reentrancy would happen before the
        // assets are transferred and before the shares are minted, which is a valid state.
        // slither-disable-next-line reentrancy-no-eth
        SafeERC20.safeTransferFrom(IERC20(asset()), caller, address(this), assets);
        _mint(receiver, shares);

        emit Deposit(caller, receiver, assets, shares);
    }

    /**
     * @dev Withdraw/redeem common workflow.
     */
    function _withdraw(
        address caller,
        address receiver,
        address owner,
        uint256 assets,
        uint256 shares
    ) internal virtual {
        if (caller != owner) {
            _spendAllowance(owner, caller, shares);
        }

        // If asset() is ERC-777, `transfer` can trigger a reentrancy AFTER the transfer happens through the
        // `tokensReceived` hook. On the other hand, the `tokensToSend` hook, that is triggered before the transfer,
        // calls the vault, which is assumed not malicious.
        //
        // Conclusion: we need to do the transfer after the burn so that any reentrancy would happen after the
        // shares are burned and after the assets are transferred, which is a valid state.
        _burn(owner, shares);
        SafeERC20.safeTransfer(IERC20(asset()), receiver, assets);

        emit Withdraw(caller, receiver, owner, assets, shares);
    }

    function _decimalsOffset() internal view virtual returns (uint8) {
        return 0;
    }
}

// src/vendor/asset-kit/vaults/QoreChainRwaVault.sol

/// @title QoreChainRwaVault
/// @notice ERC-4626 vault over a restricted asset (for example a CMTAT or ERC-3643 token), built on the
/// OpenZeppelin implementation. Vault shares are restricted too: every address that RECEIVES shares (by
/// deposit, mint or transfer) must pass `eligibility` (for example {QoreChainHybridHolderGuard}, or a policy
/// that reads the token's identity registry). Without that, shares would be an unrestricted wrapper around
/// a restricted asset. Sending and redeeming are not checked: a holder who lost eligibility can still
/// redeem, and can still transfer to an eligible receiver.
///
/// The vault itself must be allowed to hold the underlying asset: whitelist it in the token's compliance
/// (ERC-3643 identity registry, CMTAT rule) and exempt it in the guard.
contract QoreChainRwaVault is ERC4626 {
    IHolderEligibility public immutable eligibility;

    error QoreChainRwaVault_NotEligible(address account);

    constructor(IERC20 asset_, string memory name_, string memory symbol_, IHolderEligibility eligibility_)
        ERC20(name_, symbol_)
        ERC4626(asset_)
    {
        eligibility = eligibility_;
    }

    /// @dev Checks the receiving side of every share movement; burns (redemptions) are never refused.
    function _update(address from, address to, uint256 value) internal virtual override {
        if (to != address(0) && !eligibility.isEligible(to)) revert QoreChainRwaVault_NotEligible(to);
        super._update(from, to, value);
    }

    /// @dev Zero for a receiver that cannot hold shares.
    function maxDeposit(address receiver) public view virtual override returns (uint256) {
        return eligibility.isEligible(receiver) ? super.maxDeposit(receiver) : 0;
    }

    /// @dev Zero for a receiver that cannot hold shares.
    function maxMint(address receiver) public view virtual override returns (uint256) {
        return eligibility.isEligible(receiver) ? super.maxMint(receiver) : 0;
    }
}

// src/HarbrPoolVault.sol

interface IRegistryMilestone {
    function milestoneOf(uint256 id) external view returns (uint8);
}

/// @title HarbrPoolVault — lender pool on the QoreChain Asset Kit ERC-4626 vault (change order 9.4)
/// @notice Financiers deposit hUSD and receive pool shares (Asset Kit QoreChainRwaVault, OpenZeppelin ERC-4626;
///         share receivers must hold a registered ML-DSA key: PqHolderEligibility). The pool acts as a financier:
///         CollateralController and BuyerProgram pull from it for obligations whose accepted offer or program names
///         the pool, within risk limits. Lockbox returns repayments; principal plus fee raises the share price.
///         - totalAssets = idle hUSD + principal lent out.
///         - Withdrawals are limited to idle liquidity (InsufficientLiquidity): the honest behaviour of a credit pool.
///         - Redemptions round down to whole cents; dust stays in the vault.
///         - Risk limits (per exporter, per buyer, single pull, allowed buyers) change only through PoolCommittee
///           (v3: a separate contract; 2 distinct ML-DSA signatures of 3 members — demo keys AUDITOR, FIN_A, FIN_B).
///         - Offers from the pool are signed by the pool manager's ML-DSA key (a contract cannot sign).
contract HarbrPoolVault is QoreChainRwaVault {
    using SafeERC20 for IERC20;

    uint256 public constant CENT = 1e4;
    uint8 internal constant MILESTONE_ACCEPTED = 3; // ObligationRegistry.Status.Accepted

    bytes32 public constant KIND_EXPORTER = "exporter";
    bytes32 public constant KIND_BUYER = "buyer";
    bytes32 public constant KIND_SINGLE = "single";
    bytes32 public constant KIND_BUYER_NOT_ALLOWED = "buyerNotAllowed";

    struct Limits {
        uint256 maxPerExporter;
        uint256 maxPerBuyer;
        uint256 maxSingle;
    }

    struct Loan {
        address exporter;
        address buyer;
        uint256 principal;
    }

    IRegistryMilestone public immutable registry;
    address public immutable manager;
    address public immutable deployer;
    /// @notice The PoolCommittee contract: the only caller of applyRisk.
    address public immutable committee;

    address public controller;
    address public buyerProgram;
    address public lockbox;

    Limits public limits;
    mapping(address => bool) public allowedBuyer;
    uint256 public lent;
    mapping(uint256 => Loan) public loans;
    mapping(address => uint256) public exposureOfExporter;
    mapping(address => uint256) public exposureOfBuyer;

    event RiskApplied(uint256 maxPerExporter, uint256 maxPerBuyer, uint256 maxSingle);
    event BuyerAllowed(address indexed buyer, bool allowed);
    event Lent(uint256 indexed obligationId, address indexed exporter, address indexed buyer, uint256 amount, address to);
    event Repaid(uint256 indexed obligationId, uint256 amount, uint256 principal, uint256 income);

    error ExposureLimit(bytes32 kind, uint256 wouldBe, uint256 limit);
    error InsufficientLiquidity(uint256 available, uint256 needed);
    error NotAuthorized(address caller);
    error AlreadyWired();
    error NotAccepted(uint256 obligationId);
    error LengthMismatch();

    constructor(
        IERC20 asset_,
        IHolderEligibility eligibility_,
        IRegistryMilestone registry_,
        address manager_,
        address committee_,
        Limits memory limits_,
        address[] memory allowedBuyers_
    ) QoreChainRwaVault(asset_, "HARBR Pool Share (simulated hUSD)", "hPOOL", eligibility_) {
        registry = registry_;
        manager = manager_;
        deployer = msg.sender;
        committee = committee_;
        limits = limits_;
        for (uint256 i; i < allowedBuyers_.length; ++i) {
            allowedBuyer[allowedBuyers_[i]] = true;
            emit BuyerAllowed(allowedBuyers_[i], true);
        }
    }

    function wire(address controller_, address buyerProgram_, address lockbox_) external {
        if (msg.sender != deployer) revert NotAuthorized(msg.sender);
        if (controller != address(0)) revert AlreadyWired();
        if (controller_ == address(0) || buyerProgram_ == address(0) || lockbox_ == address(0)) revert NotAuthorized(address(0));
        controller = controller_;
        buyerProgram = buyerProgram_;
        lockbox = lockbox_;
    }

    // ---------------------------------------------------------------- ERC-4626 accounting

    function idle() public view returns (uint256) {
        return IERC20(asset()).balanceOf(address(this));
    }

    function totalAssets() public view override returns (uint256) {
        return idle() + lent;
    }

    function maxWithdraw(address owner) public view override returns (uint256) {
        return Math.min(super.maxWithdraw(owner), idle());
    }

    function maxRedeem(address owner) public view override returns (uint256) {
        uint256 s = super.maxRedeem(owner);
        return previewRedeem(s) <= idle() ? s : _convertToShares(idle(), Math.Rounding.Floor);
    }

    function withdraw(uint256 assets, address receiver, address owner) public override returns (uint256) {
        uint256 i = idle();
        if (assets > i) revert InsufficientLiquidity(i, assets);
        return super.withdraw(assets, receiver, owner);
    }

    function redeem(uint256 shares, address receiver, address owner) public override returns (uint256) {
        uint256 assets = previewRedeem(shares);
        uint256 i = idle();
        if (assets > i) revert InsufficientLiquidity(i, assets);
        return super.redeem(shares, receiver, owner);
    }

    /// @dev Assets paid out for shares round down to whole cents (dust stays in the vault).
    function _convertToAssets(uint256 shares, Math.Rounding rounding) internal view override returns (uint256 a) {
        a = super._convertToAssets(shares, rounding);
        if (rounding == Math.Rounding.Floor || rounding == Math.Rounding.Trunc) a -= a % CENT;
    }

    // ---------------------------------------------------------------- strategy (HARBR modules only)

    /// @notice Pull `amount` for obligation `obligationId` (must be at the Accepted milestone) within risk limits.
    function lend(uint256 obligationId, address exporter, address buyer, uint256 amount, address to) external {
        if (msg.sender != controller && msg.sender != buyerProgram) revert NotAuthorized(msg.sender);
        if (registry.milestoneOf(obligationId) != MILESTONE_ACCEPTED) revert NotAccepted(obligationId);
        Limits memory l = limits;
        if (!allowedBuyer[buyer]) revert ExposureLimit(KIND_BUYER_NOT_ALLOWED, amount, 0);
        if (amount > l.maxSingle) revert ExposureLimit(KIND_SINGLE, amount, l.maxSingle);
        uint256 e = exposureOfExporter[exporter] + amount;
        if (e > l.maxPerExporter) revert ExposureLimit(KIND_EXPORTER, e, l.maxPerExporter);
        uint256 b = exposureOfBuyer[buyer] + amount;
        if (b > l.maxPerBuyer) revert ExposureLimit(KIND_BUYER, b, l.maxPerBuyer);
        uint256 i = idle();
        if (amount > i) revert InsufficientLiquidity(i, amount);

        Loan storage loan = loans[obligationId];
        loan.exporter = exporter;
        loan.buyer = buyer;
        loan.principal += amount;
        exposureOfExporter[exporter] = e;
        exposureOfBuyer[buyer] = b;
        lent += amount;
        IERC20(asset()).safeTransfer(to, amount);
        emit Lent(obligationId, exporter, buyer, amount, to);
    }

    /// @notice Lockbox has just transferred `amount` to the pool for `obligationId`: principal first, rest is income.
    function onRepayment(uint256 obligationId, uint256 amount) external {
        if (msg.sender != lockbox) revert NotAuthorized(msg.sender);
        Loan storage loan = loans[obligationId];
        uint256 p = amount < loan.principal ? amount : loan.principal;
        if (p != 0) {
            loan.principal -= p;
            lent -= p;
            exposureOfExporter[loan.exporter] -= p;
            exposureOfBuyer[loan.buyer] -= p;
        }
        emit Repaid(obligationId, amount, p, amount - p);
    }

    // ---------------------------------------------------------------- risk limits (PoolCommittee only)

    function applyRisk(Limits calldata l, address[] calldata buyers, bool[] calldata allowed) external {
        if (msg.sender != committee) revert NotAuthorized(msg.sender);
        if (buyers.length != allowed.length) revert LengthMismatch();
        limits = l;
        for (uint256 i; i < buyers.length; ++i) {
            allowedBuyer[buyers[i]] = allowed[i];
            emit BuyerAllowed(buyers[i], allowed[i]);
        }
        emit RiskApplied(l.maxPerExporter, l.maxPerBuyer, l.maxSingle);
    }

    /// @notice Price of one whole share (10^decimals base units) in asset base units, for the UI.
    function sharePrice() external view returns (uint256) {
        return totalSupply() == 0 ? 10 ** decimals() : super._convertToAssets(10 ** decimals(), Math.Rounding.Floor);
    }
}

// src/PoolCommittee.sol

/// @title PoolCommittee — 2-of-3 ML-DSA-87 risk committee for the HARBR lender pool (change order 9.4, v3)
/// @notice The only party allowed to change HarbrPoolVault's risk limits (per exporter, per buyer, single pull, allowed
///         buyers). Two DISTINCT members sign the same SetRisk intent; keys come from the chain (pqcKeyStatus 0x0A02),
///         checked with pqcVerify (0x0A01). riskNonce makes every proposal single-use. Demo members: AUDITOR, FIN_A,
///         FIN_B (testnet demo keys).
contract PoolCommittee is PQAuth {
    /// @dev Must equal packages/pq INTENT_TYPES.SetRisk exactly.
    bytes32 public constant SET_RISK_TYPEHASH = keccak256(
        "SetRisk(uint256 maxPerExporter,uint256 maxPerBuyer,uint256 maxSingle,bytes32 buyersHash,uint256 riskNonce,uint64 deadline)"
    );

    address public immutable member0;
    address public immutable member1;
    address public immutable member2;
    address public immutable deployer;
    HarbrPoolVault public pool;
    uint256 public riskNonce;

    event RiskSet(uint256 maxPerExporter, uint256 maxPerBuyer, uint256 maxSingle, address signerA, address signerB, uint256 riskNonce);

    error NotCommittee(address signer);
    error SameSigner();
    error LengthMismatch();
    error NotAuthorized(address caller);
    error AlreadyWired();

    constructor(address[3] memory members) {
        member0 = members[0];
        member1 = members[1];
        member2 = members[2];
        deployer = msg.sender;
    }

    function wire(HarbrPoolVault pool_) external {
        if (msg.sender != deployer) revert NotAuthorized(msg.sender);
        if (address(pool) != address(0)) revert AlreadyWired();
        if (address(pool_) == address(0)) revert NotAuthorized(address(0));
        pool = pool_;
    }

    function isMember(address a) public view returns (bool) {
        return a != address(0) && (a == member0 || a == member1 || a == member2);
    }

    function setRisk(
        HarbrPoolVault.Limits calldata l,
        address[] calldata buyers,
        bool[] calldata allowed,
        address signerA,
        address signerB,
        uint64 deadline,
        bytes calldata sigA,
        bytes calldata sigB
    ) external {
        if (buyers.length != allowed.length) revert LengthMismatch();
        if (signerA == signerB) revert SameSigner();
        if (!isMember(signerA)) revert NotCommittee(signerA);
        if (!isMember(signerB)) revert NotCommittee(signerB);
        if (block.timestamp > deadline) revert Expired(deadline);
        uint256 n = riskNonce;
        bytes32 structHash = keccak256(
            abi.encode(SET_RISK_TYPEHASH, l.maxPerExporter, l.maxPerBuyer, l.maxSingle, keccak256(abi.encode(buyers, allowed)), n, deadline)
        );
        bytes32 digest = intentDigest(SET_RISK_TYPEHASH, structHash);
        _verifyPQ(_registeredKey(signerA), digest, sigA);
        _verifyPQ(_registeredKey(signerB), digest, sigB);
        riskNonce = n + 1;
        pool.applyRisk(l, buyers, allowed);
        emit RiskSet(l.maxPerExporter, l.maxPerBuyer, l.maxSingle, signerA, signerB, n);
    }
}
