// EVM lane on Diana. Every EVM sender needs a registered PQC key AND an open authorisation window opened on
// the Cosmos lane (sdk README "EVM authorisation window"); opening advances the nonce, so read it AFTER.
// Scoped windows (allowedTargets) refuse contract creation (docs evm-window-reference; OPEN_QUESTIONS Q4).
// The chain bills at least ~50% of the gas limit (spike S6; Q6), so gas = estimate × 1.2.
import { createPublicClient, createWalletClient, http, defineChain, getAddress, type Hex, type Abi } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { openEvmWindowMsg, fetchEvmWindow } from "@qorechain/sdk";
import type { RoleKeys } from "@harbr/pq";
import { NET, sleep } from "./env.ts";
import { cosmosSend } from "./cosmos.ts";

export const diana = defineChain({
  id: NET.chainId,
  name: "QoreChain Diana",
  nativeCurrency: { name: "QOR", symbol: "QOR", decimals: 18 },
  rpcUrls: { default: { http: [NET.evm] } },
});
const transport = () => http(NET.evm, { timeout: 60_000, retryCount: 5, retryDelay: 1500 });
export const pub = createPublicClient({ chain: diana, transport: transport() });

export function wallet(k: RoleKeys) {
  return createWalletClient({ chain: diana, transport: transport(), account: privateKeyToAccount(k.evmPrivateKey) });
}

export async function openWindow(k: RoleKeys, w: { blocks: number; maxTxs: number; maxValueUqor: number; allowedTargets?: Hex[] }) {
  const m = openEvmWindowMsg({ sender: k.cosmos, blocks: w.blocks, maxTxs: w.maxTxs, maxValue: String(w.maxValueUqor), allowedTargets: w.allowedTargets });
  const r = await cosmosSend(k, [m], { memo: w.allowedTargets ? "harbr scoped EVM window" : "harbr deploy window" });
  await sleep(1500);
  const status = await fetchEvmWindow({ rest: NET.rest, address: k.cosmos });
  return { txHash: r.txHash, live: status.live, remainingTxs: status.remainingTxs.toString(), allowedTargets: (status as any).allowedTargets };
}

export const nonceOf = (addr: Hex) => pub.getTransactionCount({ address: addr, blockTag: "pending" });

/**
 * Fee caps tied to the real gas price. A window's max_value is charged gasLimit × maxFeePerGas per tx
 * (sdk README: "value PLUS the maximum fee"); viem's default cap (~2× base, ~255 gwei here) exhausted a
 * 1 QOR window after 7 txs (P3 live test: "EVM authorisation window exhausted"). eth_gasPrice = 112.5 gwei.
 */
export async function fees() {
  const gp = await pub.getGasPrice();
  return { maxFeePerGas: (gp * 11n) / 10n, maxPriorityFeePerGas: 0n };
}

/** Window max_value in uqor for txs with these gas limits at fee cap `maxFeePerGas` (1 uqor = 1e12 wei), +25%. */
export function windowValueUqor(gasLimits: bigint[], maxFeePerGas: bigint): number {
  const wei = gasLimits.reduce((s, g) => s + g * maxFeePerGas, 0n);
  return Number((wei * 125n) / 100n / 1_000_000_000_000n) + 1;
}

export async function gasFor(req: { account: Hex; to?: Hex; data: Hex }): Promise<bigint> {
  const est = await pub.estimateGas(req as any);
  return (est * 12n) / 10n;
}

export async function deploy(k: RoleKeys, art: { abi: Abi; bytecode: Hex }, args: unknown[]) {
  const w = wallet(k);
  const hash = await w.deployContract({ abi: art.abi, bytecode: art.bytecode, args, nonce: await nonceOf(k.evm), ...(await fees()) } as any);
  const r = await pub.waitForTransactionReceipt({ hash, timeout: 120_000 });
  if (r.status !== "success" || !r.contractAddress) throw new Error(`deploy failed: ${hash}`);
  return { address: getAddress(r.contractAddress), txHash: hash, gasUsed: r.gasUsed.toString(), block: r.blockNumber.toString() };
}

/** Send a contract call WITHOUT simulation (explicit gas), so a failing call lands on chain as a revert. */
export async function sendRaw(k: RoleKeys, to: Hex, data: Hex, gas: bigint) {
  const w = wallet(k);
  const hash = await w.sendTransaction({ to, data, gas, nonce: await nonceOf(k.evm), ...(await fees()) } as any);
  const r = await pub.waitForTransactionReceipt({ hash, timeout: 120_000 });
  return { txHash: hash, status: r.status, gasUsed: r.gasUsed.toString(), block: r.blockNumber.toString() };
}

export async function send(k: RoleKeys, to: Hex, data: Hex) {
  return sendRaw(k, to, data, await gasFor({ account: k.evm, to, data }));
}
