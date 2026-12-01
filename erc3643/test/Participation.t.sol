// SPDX-License-Identifier: GPL-3.0-or-later
// Compiles together with the ERC-3643 reference implementation (T-REX v4.1.6) and ONCHAINID (GPL-3.0), used unmodified
// through the QoreChain Asset Kit submodule; therefore GPL-3.0-or-later (see ../LICENSE-NOTICE.md).
pragma solidity 0.8.17;

import {Test} from "forge-std/Test.sol";
import {Token} from "T-REX/token/Token.sol";
import {ClaimTopicsRegistry} from "T-REX/registry/implementation/ClaimTopicsRegistry.sol";
import {IdentityRegistry} from "T-REX/registry/implementation/IdentityRegistry.sol";
import {IdentityRegistryStorage} from "T-REX/registry/implementation/IdentityRegistryStorage.sol";
import {TrustedIssuersRegistry} from "T-REX/registry/implementation/TrustedIssuersRegistry.sol";
import {ModularCompliance} from "T-REX/compliance/modular/ModularCompliance.sol";
import {TREXImplementationAuthority} from "T-REX/proxy/authority/TREXImplementationAuthority.sol";
import {ITREXImplementationAuthority} from "T-REX/proxy/authority/ITREXImplementationAuthority.sol";
import {TREXFactory} from "T-REX/factory/TREXFactory.sol";
import {ITREXFactory} from "T-REX/factory/ITREXFactory.sol";
import {IIdentity} from "@onchain-id/solidity/contracts/interface/IIdentity.sol";
import {Identity} from "@onchain-id/solidity/contracts/Identity.sol";
import {ImplementationAuthority} from "@onchain-id/solidity/contracts/proxy/ImplementationAuthority.sol";
import {IdFactory} from "@onchain-id/solidity/contracts/factory/IdFactory.sol";

interface IAgent {
    function execute(address, bytes calldata, address, address, uint64, bytes calldata, bytes calldata) external returns (bytes memory);
    function wire(address, address) external;
    function intentDigest(bytes32, bytes32) external view returns (bytes32);
    function AGENT_CALL_TYPEHASH() external view returns (bytes32);
    function agentNonce() external view returns (uint256);
}

interface IKeyTable {
    function set(address a, bool registered, uint8 algorithmId, bytes calldata pubkey, bool possessionProven) external;
}

/// @notice HARBR ERC-3643 participation token: T-REX suite + Asset Kit hybrid-holder compliance module, with the
///         2-of-3 ML-DSA MultisigAgent as the ONLY token and identity-registry agent.
contract ParticipationTest is Test {
    address constant PQC_VERIFY = 0x0000000000000000000000000000000000000a01;
    address constant PQC_KEY_STATUS = 0x0000000000000000000000000000000000000a02;

    address auditor = makeAddr("auditor");
    address finA = makeAddr("financierA");
    address finB = makeAddr("financierB");
    address outsider = makeAddr("outsider");

    IAgent agent;
    Token token;
    IdentityRegistry ir;
    IdFactory idFactory;

    function pk(address who) internal pure returns (bytes memory) {
        return abi.encodePacked("mock-mldsa87-pk:", who);
    }

    function sign(address who, bytes32 digest) internal pure returns (bytes memory) {
        return abi.encodePacked(keccak256(abi.encode(pk(who), abi.encodePacked(digest))));
    }

    function setUp() public {
        vm.etch(PQC_VERIFY, vm.getDeployedCode("Mocks.sol:MockPQCVerify"));
        vm.etch(PQC_KEY_STATUS, vm.getDeployedCode("Mocks.sol:MockPQCKeyStatus"));
        address[3] memory pq = [auditor, finA, finB];
        for (uint256 i; i < 3; ++i) IKeyTable(PQC_KEY_STATUS).set(pq[i], true, 1, pk(pq[i]), true);

        agent = IAgent(deployCode("MultisigAgent.sol:MultisigAgent", abi.encode([auditor, finA, finB], address(0xBEEF), uint256(7))));

        // T-REX infrastructure (same steps as the Asset Kit's TrexSuiteDeployer)
        ITREXImplementationAuthority.TREXContracts memory impls = ITREXImplementationAuthority.TREXContracts({
            tokenImplementation: address(new Token()),
            ctrImplementation: address(new ClaimTopicsRegistry()),
            irImplementation: address(new IdentityRegistry()),
            irsImplementation: address(new IdentityRegistryStorage()),
            tirImplementation: address(new TrustedIssuersRegistry()),
            mcImplementation: address(new ModularCompliance())
        });
        TREXImplementationAuthority ia = new TREXImplementationAuthority(true, address(0), address(0));
        ia.addAndUseTREXVersion(ITREXImplementationAuthority.Version({major: 4, minor: 1, patch: 6}), impls);
        Identity idImpl = new Identity(address(this), true);
        ImplementationAuthority idIa = new ImplementationAuthority(address(idImpl));
        idFactory = new IdFactory(address(idIa));
        TREXFactory factory = new TREXFactory(address(ia), address(idFactory));
        idFactory.addTokenFactory(address(factory));

        address guard = deployCode("QoreChainHybridHolderGuard.sol:QoreChainHybridHolderGuard", abi.encode(address(this)));
        address module = deployCode("QoreChainHybridHolderModule.sol:QoreChainHybridHolderModule", abi.encode(guard));
        address[] memory agents = new address[](1);
        agents[0] = address(agent);
        address[] memory modules = new address[](1);
        modules[0] = module;
        factory.deployTREXSuite(
            "harbr-obligation-7",
            ITREXFactory.TokenDetails({
                owner: address(this),
                name: "HARBR receivable #7 participation",
                symbol: "HRP7",
                decimals: 0,
                irs: address(0),
                ONCHAINID: address(0),
                irAgents: agents,
                tokenAgents: agents,
                complianceModules: modules,
                complianceSettings: new bytes[](0)
            }),
            ITREXFactory.ClaimDetails({claimTopics: new uint256[](0), issuers: new address[](0), issuerClaims: new uint256[][](0)})
        );
        token = Token(factory.getToken("harbr-obligation-7"));
        ir = IdentityRegistry(address(token.identityRegistry()));
        agent.wire(address(token), address(ir));

        // investor identities (ONCHAINID) for the two financiers; registered by the multisig agent
        _exec(address(ir), abi.encodeCall(ir.registerIdentity, (finA, IIdentity(idFactory.createIdentity(finA, "finA")), 566)), auditor, finB);
        _exec(address(ir), abi.encodeCall(ir.registerIdentity, (finB, IIdentity(idFactory.createIdentity(finB, "finB")), 566)), auditor, finA);
        _exec(address(token), abi.encodeCall(token.unpause, ()), auditor, finA);
    }

    function _exec(address target, bytes memory data, address a, address b) internal returns (bytes memory) {
        return _execSigned(target, data, a, b, a, b);
    }

    function _execSigned(address target, bytes memory data, address a, address b, address signA, address signB) internal returns (bytes memory) {
        uint64 dl = uint64(block.timestamp + 1 hours);
        bytes32 sh = keccak256(abi.encode(agent.AGENT_CALL_TYPEHASH(), target, keccak256(data), agent.agentNonce(), dl));
        bytes32 dg = agent.intentDigest(agent.AGENT_CALL_TYPEHASH(), sh);
        return agent.execute(target, data, a, b, dl, sign(signA, dg), sign(signB, dg));
    }

    function test_two_of_three_agent_mints_participation_to_financier() public {
        _exec(address(token), abi.encodeCall(token.mint, (finA, 80_000)), auditor, finB);
        assertEq(token.balanceOf(finA), 80_000);
        assertEq(token.name(), "HARBR receivable #7 participation");
    }

    function test_forced_transfer_needs_two_signatures() public {
        _exec(address(token), abi.encodeCall(token.mint, (finA, 80_000)), auditor, finB);
        _exec(address(token), abi.encodeCall(token.forcedTransfer, (finA, finB, 30_000)), auditor, finA);
        assertEq(token.balanceOf(finA), 50_000);
        assertEq(token.balanceOf(finB), 30_000);
    }

    function test_single_signer_same_signer_non_member_and_forged_signature_refused() public {
        bytes memory mint = abi.encodeCall(token.mint, (outsider, 1));
        uint64 dl = uint64(block.timestamp + 1 hours);
        bytes32 sh = keccak256(abi.encode(agent.AGENT_CALL_TYPEHASH(), address(token), keccak256(mint), agent.agentNonce(), dl));
        bytes32 dg = agent.intentDigest(agent.AGENT_CALL_TYPEHASH(), sh);
        vm.expectRevert(bytes4(keccak256("SameSigner()")));
        agent.execute(address(token), mint, auditor, auditor, dl, sign(auditor, dg), sign(auditor, dg));
        vm.expectRevert(abi.encodeWithSelector(bytes4(keccak256("NotCommittee(address)")), outsider));
        agent.execute(address(token), mint, auditor, outsider, dl, sign(auditor, dg), sign(outsider, dg));
        vm.expectRevert(bytes4(keccak256("BadSignature()")));
        agent.execute(address(token), mint, auditor, finA, dl, sign(auditor, dg), sign(finB, dg)); // finA named, finB signed
    }

    function test_only_the_multisig_is_agent() public {
        vm.prank(finA);
        vm.expectRevert("AgentRole: caller does not have the Agent role");
        token.mint(finA, 1);
    }

    function test_compliance_refuses_a_holder_without_a_pq_key_or_identity() public {
        _exec(address(token), abi.encodeCall(token.mint, (finA, 10)), auditor, finB);
        vm.prank(finA);
        vm.expectRevert();
        token.transfer(outsider, 1); // outsider: no ONCHAINID registered and no ML-DSA key
    }

    function test_agent_cannot_call_other_targets() public {
        vm.expectRevert(abi.encodeWithSelector(bytes4(keccak256("TargetNotAllowed(address)")), address(idFactory)));
        agent.execute(address(idFactory), "", auditor, finA, uint64(block.timestamp + 1), "", "");
    }

    function test_approval_is_single_use() public {
        bytes memory mint = abi.encodeCall(token.mint, (finA, 5));
        uint64 dl = uint64(block.timestamp + 1 hours);
        uint256 n = agent.agentNonce();
        bytes32 sh = keccak256(abi.encode(agent.AGENT_CALL_TYPEHASH(), address(token), keccak256(mint), n, dl));
        bytes32 dg = agent.intentDigest(agent.AGENT_CALL_TYPEHASH(), sh);
        bytes memory sa = sign(auditor, dg);
        bytes memory sb = sign(finA, dg);
        agent.execute(address(token), mint, auditor, finA, dl, sa, sb);
        vm.expectRevert(bytes4(keccak256("BadSignature()"))); // replay: the nonce moved, so the digest no longer matches
        agent.execute(address(token), mint, auditor, finA, dl, sa, sb);
    }
}
