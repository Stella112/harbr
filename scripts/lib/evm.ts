// EVM lane for operator scripts: thin adapters over @harbr/chain (one implementation shared with the relayer
// and the web app). Facts behind the helpers are documented in packages/chain/src/evm.ts and cosmos.ts.
import { getAddress, type Hex, type Abi } from "viem";
import {
  publicClient, walletFor, fees as chainFees, windowValueUqor as chainWindowValue, sendTx, withMargin,
  openWindow as chainOpenWindow,
} from "@harbr/chain";
import type { RoleKeys } from "@harbr/pq";

export const pub = publicClient;
export const fees = () => chainFees();
/** Window max_value in uqor (number, for the scripts' JSON logs). */
export const windowValueUqor = (gasLimits: bigint[], maxFeePerGas: bigint): number => Number(chainWindowValue(gasLimits, maxFeePerGas));
export const nonceOf = (addr: Hex) => pub.getTransactionCount({ address: addr, blockTag: "pending" });

export async function openWindow(k: RoleKeys, w: { blocks: number; maxTxs: number; maxValueUqor: number; allowedTargets?: Hex[] }) {
  const r = await chainOpenWindow(k, { ...w, maxValueUqor: BigInt(w.maxValueUqor) });
  return { txHash: r.txHash, live: r.status.live, remainingTxs: r.status.remainingTxs.toString(), allowedTargets: r.status.allowedTargets };
}

export async function gasFor(req: { account: Hex; to?: Hex; data: Hex }): Promise<bigint> {
  return withMargin(await pub.estimateGas(req as never));
}

export async function deploy(k: RoleKeys, art: { abi: Abi; bytecode: Hex }, args: unknown[], gas?: bigint) {
  const w = walletFor(k.evmPrivateKey);
  // explicit gas for very large contracts: Diana's estimator failed on TREXFactory (23.5 KB) with
  // "contract creation code storage out of gas" (BUILD_LOG, v3 deploy)
  const hash = await w.deployContract({ abi: art.abi, bytecode: art.bytecode, args, nonce: await nonceOf(k.evm), ...(gas ? { gas } : {}), ...(await fees()) } as never);
  const r = await pub.waitForTransactionReceipt({ hash, timeout: 120_000 });
  if (r.status !== "success" || !r.contractAddress) throw new Error(`deploy failed: ${hash}`);
  return { address: getAddress(r.contractAddress), txHash: hash, gasUsed: r.gasUsed.toString(), block: r.blockNumber.toString() };
}

/** Send a contract call WITHOUT simulation (explicit gas), so a failing call lands on chain as a revert. */
export const sendRaw = (k: RoleKeys, to: Hex, data: Hex, gas: bigint) => sendTx(k.evmPrivateKey, to, data, gas);

export async function send(k: RoleKeys, to: Hex, data: Hex) {
  return sendRaw(k, to, data, await gasFor({ account: k.evm, to, data }));
}
