// Token-holder transactions (not relayed): approve-exact + fund (financier → CollateralController) and
// approve-exact + pay (buyer → Lockbox). A token transfer must come from the holder's own account; on
// QoreChain that EVM tx is still PQ-authorised, because it needs a window opened with the holder's hybrid
// ML-DSA signature (P2 decision 3). Runs in the browser (CORS open on all endpoints) or in Node.
import { encodeFunctionData, getAddress, type Hex } from "viem";
import type { RoleKeys } from "@harbr/pq";
import {
  ADDRESSES, HarbrTestUSDAbi, CollateralControllerAbi, LockboxAbi, HarbrPoolVaultAbi, BuyerProgramAbi, NaiveInvoiceRegistryAbi,
} from "./generated.js";
import { publicClient, fees, sendTx, windowValueUqor, withMargin, type SentTx } from "./evm.js";
import { openWindow } from "./cosmos.js";
import { decodeHarbrError } from "./intents.js";

type Call = { to: Hex; data: Hex };

/** Opens a window scoped to exactly these targets, sized for these calls, then sends them in order. */
export async function holderTx(k: RoleKeys, calls: Call[], opts: { gas?: bigint[] } = {}): Promise<{ windowTx: string; txs: (SentTx & { decodedError?: string })[] }> {
  const gas = await Promise.all(
    // v3 Lockbox.pay settles more (credit history, program release, syndicate): 300k ran out of gas (run 4TGJE)
    calls.map(async (c, i) => opts.gas?.[i] ?? 1_200_000n),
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

/** Financier deposits into the lender pool (Asset Kit ERC-4626): approve exactly `amount`, then deposit to itself. */
export function poolDepositCalls(amount: bigint, receiver: Hex): Call[] {
  const pool = getAddress(ADDRESSES.HarbrPoolVault);
  return [approve(pool, amount), { to: pool, data: encodeFunctionData({ abi: HarbrPoolVaultAbi, functionName: "deposit", args: [amount, receiver] }) }];
}

/** Financier redeems pool shares (limited to idle liquidity; rounds down to the cent). */
export function poolRedeemCall(shares: bigint, owner: Hex): Call {
  const pool = getAddress(ADDRESSES.HarbrPoolVault);
  return { to: pool, data: encodeFunctionData({ abi: HarbrPoolVaultAbi, functionName: "redeem", args: [shares, owner, owner] }) };
}

/** Financier withdraws `assets` from the pool (limited to idle liquidity). */
export function poolWithdrawCall(assets: bigint, owner: Hex): Call {
  const pool = getAddress(ADDRESSES.HarbrPoolVault);
  return { to: pool, data: encodeFunctionData({ abi: HarbrPoolVaultAbi, functionName: "withdraw", args: [assets, owner, owner] }) };
}

/** Program financier pre-funds BuyerProgram: approve exactly `amount`, then fund(amount). */
export function programFundCalls(amount: bigint): Call[] {
  const p = getAddress(ADDRESSES.BuyerProgram);
  return [approve(p, amount), { to: p, data: encodeFunctionData({ abi: BuyerProgramAbi, functionName: "fund", args: [amount] }) }];
}

/** WEAK CONTROL (8.2.4): register an invoice number in NaiveInvoiceRegistry (no duplicate check, trusts msg.sender). */
export function naiveRegisterCall(invoiceNumber: string, amount: bigint): Call {
  return { to: getAddress(ADDRESSES.NaiveInvoiceRegistry), data: encodeFunctionData({ abi: NaiveInvoiceRegistryAbi, functionName: "register", args: [invoiceNumber, amount] }) };
}

/** WEAK CONTROL (8.2.4): finance a naive-registry invoice id (msg.sender becomes the financier). */
export function naiveFinanceCall(id: bigint): Call {
  return { to: getAddress(ADDRESSES.NaiveInvoiceRegistry), data: encodeFunctionData({ abi: NaiveInvoiceRegistryAbi, functionName: "finance", args: [id] }) };
}
