// Scenario 18 (description 5.9 / CLAUDE.md §8.5): an ERC-3643 participation token for a FINANCED HARBR receivable,
// on the T-REX v4.1.6 suite deployed by deploy-v3.ts (unmodified GPL-3.0 code via the Asset Kit; erc3643/LICENSE-NOTICE.md),
// with the Asset Kit hybrid-holder compliance module (holders need a registered ML-DSA-87 key) and HARBR's
// MultisigAgent (MIT) as the ONLY agent: every mint / identity registration / forced transfer needs 2 of 3 ML-DSA
// signatures (AUDITOR, FIN_A, FIN_B — demo keys). Operator-submitted by RELAYER (contract creation needs an unscoped
// window). Refusals are mined on chain: a forged second signature (BadSignature) and a transfer to the OUTSIDER
// (no ML-DSA key, no identity) refused by compliance.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { encodeFunctionData, decodeErrorResult, keccak256, parseAbi, getAddress, type Hex, type Abi } from "viem";
import { intentDigest, signDigest, type RoleKeys } from "@harbr/pq";
import { holderTx, NET } from "@harbr/chain";
import { keysOf, ROOT } from "./lib/env.ts";
import { openWindow, deploy, send, sendRaw, pub, fees, windowValueUqor } from "./lib/evm.ts";
import { loadDeployments } from "./lib/deployments.ts";

const E = (file: string, name: string) => {
  const j = JSON.parse(readFileSync(resolve(ROOT, `erc3643/out/${file}/${name}.json`), "utf8"));
  return { abi: j.abi as Abi, bytecode: j.bytecode.object as Hex };
};

export interface Step {
  label: string;
  txHash?: Hex;
  status?: string;
  decodedError?: string;
}

export async function runParticipation(obligationId: string, run: string, financedUsd = 80_000n) {
  const d = loadDeployments()!;
  const t = (d as any).erc3643.contracts as Record<string, { address: Hex }>;
  const relayer = await keysOf("RELAYER");
  const [aud, finA, finB, outsider] = await Promise.all((["AUDITOR", "FIN_A", "FIN_B", "OUTSIDER"] as const).map(keysOf));
  const steps: Step[] = [];
  const rec = (label: string, r: { txHash?: Hex; status?: string; decodedError?: string }) => {
    steps.push({ label, txHash: r.txHash, status: r.status, decodedError: r.decodedError });
    console.log(JSON.stringify({ step: label, ...r }));
    return r;
  };
  const { maxFeePerGas } = await fees();
  const w = await openWindow(relayer, { blocks: 600, maxTxs: 16, maxValueUqor: windowValueUqor(Array(16).fill(8_000_000n), maxFeePerGas) });
  rec("window (unscoped, operator)", { txHash: w.txHash as Hex, status: "success" });

  const Agent = E("MultisigAgent.sol", "MultisigAgent");
  const Factory = E("TREXFactory.sol", "TREXFactory");
  const Token = E("Token.sol", "Token");
  const IdF = E("IdFactory.sol", "IdFactory");
  const IR = E("IdentityRegistry.sol", "IdentityRegistry");

  // 1. agent for this receivable
  const agent = await deploy(relayer, Agent, [[aud.evm, finA.evm, finB.evm], d.contracts.ObligationRegistry!.address, BigInt(obligationId)]);
  rec("deploy MultisigAgent (2-of-3 ML-DSA)", { txHash: agent.txHash, status: "success" });

  // 2. token suite: agent = multisig only; compliance = Asset Kit hybrid-holder module
  const salt = `harbr-${run}-obligation-${obligationId}`;
  const factory = t.TREXFactory!.address;
  rec("deployTREXSuite", await send(relayer, factory, encodeFunctionData({
    abi: Factory.abi, functionName: "deployTREXSuite",
    args: [salt, {
      owner: relayer.evm, name: `HARBR receivable #${obligationId} participation`, symbol: `HRP${obligationId}`, decimals: 0,
      irs: "0x0000000000000000000000000000000000000000", ONCHAINID: "0x0000000000000000000000000000000000000000",
      irAgents: [agent.address], tokenAgents: [agent.address], complianceModules: [t.HybridHolderModule!.address], complianceSettings: [],
    }, { claimTopics: [], issuers: [], issuerClaims: [] }],
  } as never)));
  const token = (await pub.readContract({ address: factory, abi: Factory.abi, functionName: "getToken", args: [salt] } as never)) as Hex;
  const ir = (await pub.readContract({ address: token, abi: Token.abi, functionName: "identityRegistry" } as never)) as Hex;
  rec("agent.wire(token, identityRegistry)", await send(relayer, agent.address, encodeFunctionData({ abi: Agent.abi, functionName: "wire", args: [token, ir] } as never)));

  // 3. ONCHAINID identities for the two financiers (reused across runs: one identity per wallet)
  const identityOf = async (k: RoleKeys, tag: string) => {
    let id = (await pub.readContract({ address: t.IdFactory!.address, abi: IdF.abi, functionName: "getIdentity", args: [k.evm] } as never)) as Hex;
    if (/^0x0+$/.test(id)) {
      rec(`createIdentity ${tag}`, await send(relayer, t.IdFactory!.address, encodeFunctionData({ abi: IdF.abi, functionName: "createIdentity", args: [k.evm, `harbr-${tag}`] } as never)));
      id = (await pub.readContract({ address: t.IdFactory!.address, abi: IdF.abi, functionName: "getIdentity", args: [k.evm] } as never)) as Hex;
    }
    return id;
  };
  const idA = await identityOf(finA, "FIN_A");
  const idB = await identityOf(finB, "FIN_B");

  // 4. every agent action: 2 distinct committee members sign the exact call
  const agentNonce = async () => (await pub.readContract({ address: agent.address, abi: Agent.abi, functionName: "agentNonce" } as never)) as bigint;
  const execute = async (label: string, target: Hex, data: Hex, a: RoleKeys, b: RoleKeys, forgeB?: RoleKeys) => {
    const dl = (await pub.getBlock()).timestamp + 3600n;
    const fields = { target, dataHash: keccak256(data), agentNonce: (await agentNonce()).toString(), deadline: dl.toString() };
    const digest = intentDigest("AgentCall", fields, { chainId: NET.chainId, verifyingContract: agent.address });
    const sigA = signDigest(a.dsa.secretKey, digest);
    const sigB = signDigest((forgeB ?? b).dsa.secretKey, digest);
    const call = encodeFunctionData({ abi: Agent.abi, functionName: "execute", args: [target, data, a.evm, b.evm, dl, sigA, sigB] } as never);
    let r: { txHash: Hex; status: string; decodedError?: string };
    if (forgeB) {
      r = await sendRaw(relayer, agent.address, call, 700_000n); // mined as a revert (no simulation)
      try {
        // replay on the state just before the mined revert (as the judge does); the latest state can fail for other reasons
        const rc = await pub.getTransactionReceipt({ hash: r.txHash });
        await pub.call({ account: relayer.evm, to: agent.address, data: call, gas: 700_000n, blockNumber: rc.blockNumber - 1n });
      } catch (e: any) {
        try {
          r.decodedError = decodeErrorResult({ abi: Agent.abi, data: e?.cause?.data ?? e?.data ?? e?.cause?.cause?.data }).errorName + "()";
        } catch {
          r.decodedError = "revert";
        }
      }
    } else {
      r = await send(relayer, agent.address, call);
    }
    return rec(label, r);
  };
  const irData = (wallet: Hex, id: Hex) => encodeFunctionData({ abi: IR.abi, functionName: "registerIdentity", args: [wallet, id, 566] } as never);
  await execute("register FIN_A identity (AUDITOR + FIN_B)", ir, irData(finA.evm, idA), aud, finB);
  await execute("register FIN_B identity (AUDITOR + FIN_A)", ir, irData(finB.evm, idB), aud, finA);
  await execute("unpause token (AUDITOR + FIN_A)", token, encodeFunctionData({ abi: Token.abi, functionName: "unpause" } as never), aud, finA);
  await execute(`mint ${financedUsd} units to FIN_A (AUDITOR + FIN_B)`, token, encodeFunctionData({ abi: Token.abi, functionName: "mint", args: [finA.evm, financedUsd] } as never), aud, finB);
  await execute("forced transfer 30,000 FIN_A → FIN_B (AUDITOR + FIN_A)", token, encodeFunctionData({ abi: Token.abi, functionName: "forcedTransfer", args: [finA.evm, finB.evm, 30_000n] } as never), aud, finA);
  const forged = await execute("FORGED: mint to OUTSIDER, FIN_B named but OUTSIDER signs", token, encodeFunctionData({ abi: Token.abi, functionName: "mint", args: [outsider.evm, 1n] } as never), aud, finB, outsider);

  // 5. compliance: FIN_A tries to send 1 unit to the OUTSIDER (no ML-DSA key, no identity) — refused on chain
  const tr = await holderTx(finA, [{ to: token, data: encodeFunctionData({ abi: Token.abi, functionName: "transfer", args: [outsider.evm, 1n] } as never) }], { gas: [400_000n] });
  const refused = tr.txs[0]!;
  rec("FIN_A transfers 1 unit to OUTSIDER (compliance)", refused);

  const bal = (a: Hex) => pub.readContract({ address: token, abi: parseAbi(["function balanceOf(address) view returns (uint256)"]), functionName: "balanceOf", args: [a] }) as Promise<bigint>;
  const name = (await pub.readContract({ address: token, abi: parseAbi(["function name() view returns (string)"]), functionName: "name" })) as string;
  return {
    token: getAddress(token), identityRegistry: getAddress(ir), agent: agent.address, name, steps,
    balances: { FIN_A: await bal(finA.evm), FIN_B: await bal(finB.evm), OUTSIDER: await bal(outsider.evm) },
    forged, refused,
  };
}

// CLI: npx tsx participation.ts <obligationId> [run]
if (process.argv[1]?.endsWith("participation.ts") && process.argv[2]) {
  const r = await runParticipation(process.argv[2], process.argv[3] ?? "manual");
  console.log(JSON.stringify({ token: r.token, agent: r.agent, balances: Object.fromEntries(Object.entries(r.balances).map(([k, v]) => [k, v.toString()])) }));
}
