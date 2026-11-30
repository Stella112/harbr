// Token-holder transactions (not relayed): approve-exact + fund (financier → CollateralController) and
// approve-exact + pay (buyer → Lockbox). A token transfer must come from the holder's own account; on
// QoreChain that EVM tx is still PQ-authorised, because it needs a window opened with the holder's hybrid
// ML-DSA signature (P2 decision 3). Runs in the browser (CORS open on all endpoints) or in Node.
import { encodeFunctionData, getAddress, type Hex } from "viem";
import type { RoleKeys } from "@harbr/pq";
import { ADDRESSES, HarbrTestUSDAbi, CollateralControllerAbi, LockboxAbi } from "./generated.js";
import { publicClient, fees, sendTx, windowValueUqor, withMargin, type SentTx } from "./evm.js";
import { openWindow } from "./cosmos.js";
import { decodeHarbrError } from "./intents.js";

type Call = { to: Hex; data: Hex };

/** Opens a window scoped to exactly these targets, sized for these calls, then sends them in order. */
export async function holderTx(k: RoleKeys, calls: Call[], opts: { gas?: bigint[] } = {}): Promise<{ windowTx: string; txs: (SentTx & { decodedError?: string })[] }> {
  const gas = await Promise.all(
    calls.map(async (c, i) => opts.gas?.[i] ?? 300_000n),
  );
  const { maxFeePerGas } = await fees();
  const targets = [...new Set(calls.map((c) => getAddress(c.to)))];
  const w = await openWindow(k, { blocks: 300, maxTxs: calls.length, maxValueUqor: windowValueUqor(gas, maxFeePerGas), allowedTargets: targets });
  const txs: (SentTx & { decodedError?: string })[] = [];
  for (const [i, c] of calls.entries()) {
    // estimate when the call is expected to pass (approve first, then the dependent call)
    let g = gas[i]!;
    try {
      g = withMargin(await publicClient.estimateGas({ account: k.evm, to: c.to, data: c.data }));
    } catch {
      /* keep fixed limit: a revert is still mined with a hash */
    }
    const r = await sendTx(k.evmPrivateKey, c.to, c.data, g < gas[i]! ? g : gas[i]!);
    let decodedError: string | undefined;
    if (r.status === "reverted") {
      try {
        await publicClient.call({ account: k.evm, to: c.to, data: c.data });
      } catch (e: any) {
        decodedError = decodeHarbrError(e?.cause?.data ?? e?.data);
      }
    }
    txs.push({ ...r, decodedError });
  }
  return { windowTx: w.txHash, txs };
}

const approve = (spender: Hex, amount: bigint): Call => ({
  to: getAddress(ADDRESSES.HarbrTestUSD),
  data: encodeFunctionData({ abi: HarbrTestUSDAbi, functionName: "approve", args: [spender, amount] }),
});

/** Financier pre-funds its pool: approve exactly `amount`, then CollateralController.fund(amount). */
export function fundCalls(amount: bigint): Call[] {
  const cc = getAddress(ADDRESSES.CollateralController);
  return [approve(cc, amount), { to: cc, data: encodeFunctionData({ abi: CollateralControllerAbi, functionName: "fund", args: [amount] }) }];
}

/** Buyer pays the obligation: approve exactly `amount`, then Lockbox.pay(obligationId, amount). */
export function payCalls(obligationId: bigint, amount: bigint): Call[] {
  const lb = getAddress(ADDRESSES.Lockbox);
  return [approve(lb, amount), { to: lb, data: encodeFunctionData({ abi: LockboxAbi, functionName: "pay", args: [obligationId, amount] }) }];
}
