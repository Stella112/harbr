// S2 (deploy half) + S6: EVM authorisation windows on chain 9800, RELAYER key.
// Sources: @qorechain/sdk README "EVM authorisation window" (open on the Cosmos lane, THEN read the nonce);
// docs.qorechain.io/developer-guide/evm-window-reference (scoped window refuses contract creation;
// pqcVerify calls made by contracts are not window-checked per build FAQ).
// 1) unscoped window -> deploy PQProbe  2) window scoped to [PQProbe] -> probe() good + tampered
// 3) same scoped window -> plain transfer to a non-listed address must be refused.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createPublicClient, createWalletClient, http, defineChain, toHex, parseEventLogs, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { openEvmWindowMsg, fetchEvmWindow, classifyEvmWindowRejection } from "@qorechain/sdk";
import { mldsa87 } from "@qorechain/pqc";
import { NET, ROOT } from "./lib.ts";
import { account, send } from "./chain.ts";

const diana = defineChain({ id: 9800, name: "QoreChain Diana", nativeCurrency: { name: "QOR", symbol: "QOR", decimals: 18 }, rpcUrls: { default: { http: [NET.evm] } } });
const relayer = await account("RELAYER");
const evmAcct = privateKeyToAccount(relayer.privateKey as Hex);
const rpc = () => http(NET.evm, { timeout: 60_000, retryCount: 5, retryDelay: 1500 });
const pub = createPublicClient({ chain: diana, transport: rpc() });
const wallet = createWalletClient({ chain: diana, transport: rpc(), account: evmAcct });
const art = JSON.parse(readFileSync(resolve(ROOT, "contracts/out/PQProbe.sol/PQProbe.json"), "utf8"));
const out: Record<string, unknown> = { relayer: relayer.evm };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// 1) unscoped window, deploy
out.window1 = await send(relayer, [openEvmWindowMsg({ sender: relayer.cosmos, blocks: 300, maxTxs: 2, maxValue: "2000000" })]);
await sleep(3000);
const deployHash = await wallet.deployContract({ abi: art.abi, bytecode: art.bytecode.object, nonce: await pub.getTransactionCount({ address: evmAcct.address }) });
const dr = await pub.waitForTransactionReceipt({ hash: deployHash });
const probe = dr.contractAddress!;
out.deploy = { txHash: deployHash, status: dr.status, address: probe, gasUsed: dr.gasUsed.toString() };

// 2) scoped window
out.window2 = await send(relayer, [openEvmWindowMsg({ sender: relayer.cosmos, blocks: 300, maxTxs: 3, maxValue: "3000000", allowedTargets: [probe] })]);
await sleep(3000);
const w = await fetchEvmWindow({ rest: NET.rest, address: relayer.cosmos });
out.windowStatus = JSON.parse(JSON.stringify(w, (_, v) => (typeof v === "bigint" ? v.toString() : v)));
const msg = new Uint8Array(32).fill(9);
const sig = mldsa87.sign(relayer.pqc.secretKey, msg);
const bad = Uint8Array.from(sig); bad[5] ^= 1;
for (const [label, s] of [["good", sig], ["tampered", bad]] as const) {
  const hash = await wallet.writeContract({ address: probe, abi: art.abi, functionName: "probe", args: [toHex(relayer.pqc.publicKey), toHex(s), toHex(msg)], gas: 1_500_000n,
    nonce: await pub.getTransactionCount({ address: evmAcct.address }) });
  const r = await pub.waitForTransactionReceipt({ hash });
  const ev = parseEventLogs({ abi: art.abi, logs: r.logs, eventName: "Probed" })[0] as any;
  out[`probe_${label}`] = { txHash: hash, status: r.status, ok: ev?.args.ok, precompileGas: ev?.args.precompileGas?.toString(), txGasUsed: r.gasUsed.toString() };
}
// 3) out-of-scope target must be refused by the window
try {
  const h = await wallet.sendTransaction({ to: "0x104456304833B21508815998df2f8A35d0C7E888", value: 1n, nonce: await pub.getTransactionCount({ address: evmAcct.address }) });
  out.outOfScope = { UNEXPECTED_ACCEPTED: h };
} catch (e: any) {
  out.outOfScope = { refused: true, classify: classifyEvmWindowRejection(e), message: String(e.shortMessage ?? e.message).slice(0, 220) };
}
console.log(JSON.stringify(out, null, 1));
