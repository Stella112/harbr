// Cosmos lane: hybrid-signed (classical + ML-DSA-87) transactions from a unified eth-native account, and
// EVM authorisation windows. Sources: @qorechain/sdk 0.14.0 README ("Unified eth-native wallet", "EVM
// authorisation window") and d.ts (EthNativeSigner, openEvmWindowMsg, fetchEvmWindow). Proven in P0/P3.
import { StargateClient } from "@cosmjs/stargate";
import { EthNativeSigner, openEvmWindowMsg, fetchEvmWindow } from "@qorechain/sdk";
import { hexToBytes, type Hex } from "viem";
import type { RoleKeys } from "@harbr/pq";
import { NET } from "./net.js";

/** EthNativeSigner wants the SDK UnifiedAccount shape; rebuild it from RoleKeys (secrets stay in memory). */
function unified(k: RoleKeys) {
  return {
    cosmos: k.cosmos, evm: k.evm, svm: "", addressBytes: hexToBytes(k.evm),
    privateKey: k.evmPrivateKey, publicKey: k.evmPublicKey, pqc: { publicKey: k.dsa.publicKey, secretKey: k.dsa.secretKey },
  } as never;
}

export async function authInfo(addr: string) {
  const j = await (await fetch(`${NET.rest}/cosmos/auth/v1beta1/accounts/${addr}`)).json();
  const a = j.account?.base_account ?? j.account;
  if (!a) throw new Error(`account ${addr} not found`);
  return { accountNumber: BigInt(a.account_number), sequence: BigInt(a.sequence) };
}

/** 0.2 uqor/gas (docs example `--gas 400000 --fees 80000uqor`; floor 0.1). */
export const cosmosFee = (gas: number) => ({ amount: [{ denom: "uqor", amount: String(Math.ceil(gas * 0.2)) }], gas: String(gas) });

export async function cosmosSend(k: RoleKeys, messages: unknown[], opts: { classical?: boolean; gas?: number; memo?: string } = {}) {
  const signer = new EthNativeSigner(unified(k), { signMode: opts.classical ? "classical" : "hybrid", rest: NET.rest });
  const client = await StargateClient.connect(NET.rpc);
  try {
    const { accountNumber, sequence } = await authInfo(k.cosmos);
    const res = await signer.signAndBroadcast(client as never, {
      chainId: NET.cosmosChainId, accountNumber, sequence, messages: messages as never, fee: cosmosFee(opts.gas ?? 600_000), memo: opts.memo ?? "harbr",
    });
    if (res.code !== 0) throw new Error(`cosmos tx ${res.transactionHash} failed code ${res.code}: ${res.rawLog}`);
    return { txHash: res.transactionHash, height: res.height };
  } finally {
    client.disconnect();
  }
}

export interface WindowStatus {
  live: boolean;
  remainingTxs: bigint;
  remainingValueUqor: bigint;
  remainingBlocks: bigint;
  allowedTargets: string[];
}

export async function windowStatus(cosmosAddr: string): Promise<WindowStatus> {
  const w = (await fetchEvmWindow({ rest: NET.rest, address: cosmosAddr })) as any;
  return {
    live: !!w.live,
    remainingTxs: BigInt(w.remainingTxs ?? 0),
    remainingValueUqor: BigInt(w.remainingValue ?? 0),
    remainingBlocks: BigInt(w.remainingBlocks ?? 0),
    allowedTargets: (w.allowedTargets ?? []).map((a: string) => a.toLowerCase()),
  };
}

/** Open (or replace) the account's EVM window. Opening advances the EVM nonce: read it AFTER this resolves. */
export async function openWindow(k: RoleKeys, w: { blocks: number; maxTxs: number; maxValueUqor: bigint; allowedTargets?: Hex[] }) {
  const m = openEvmWindowMsg({ sender: k.cosmos, blocks: w.blocks, maxTxs: w.maxTxs, maxValue: w.maxValueUqor.toString(), allowedTargets: w.allowedTargets });
  const r = await cosmosSend(k, [m], { memo: w.allowedTargets ? "harbr scoped EVM window" : "harbr EVM window" });
  // wait until the REST view shows it (the next EVM tx needs it)
  for (let i = 0; i < 10; i++) {
    const s = await windowStatus(k.cosmos);
    if (s.live) return { txHash: r.txHash, status: s };
    await new Promise((res) => setTimeout(res, 1000));
  }
  throw new Error(`window ${r.txHash} not visible after 10 s`);
}
