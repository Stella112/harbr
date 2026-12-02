// Clean-up between demo runs: the buyer pays the remaining balance of every open (Accepted / Financed / Overdue)
// obligation of the demo exporters on the CURRENT registry, so the next run starts from exact limits.
// Used after run 4TGJE, whose v3 Lockbox payments ran out of gas at the old 300k holder-tx cap.
// v5: each payment is an ML-DSA-signed PayInvoice intent (Lockbox.payPQ), delivered by the relayer; no holder window.
import { parseAbi } from "viem";
import * as D from "@harbr/demo";
import { ADDRESSES, ABIS, publicClient as pub } from "@harbr/chain";
import { keysOf } from "./lib/env.ts";

const ctx: D.Ctx = { keys: (r) => keysOf(r as never), relayer: process.env.RELAYER_URL ?? "https://56.125.248.192.sslip.io/relayer", vault: "", run: "SETL0" };

const buyer = await keysOf("BUYER");
const read = <T>(c: keyof typeof ADDRESSES, fn: string, args: unknown[] = []) =>
  pub.readContract({ address: ADDRESSES[c], abi: ABIS[c], functionName: fn, args } as never) as Promise<T>;
const STATUS = ["None", "Draft", "Shipped", "Accepted", "Financed", "Paid", "Disputed", "Overdue", "Cancelled"];
let total = 0n;
const todo: { id: bigint; due: bigint }[] = [];
for (const role of ["EXPORTER", "SUPPLIER_B"] as const) {
  const k = await keysOf(role);
  for (const id of await read<bigint[]>("ObligationRegistry", "obligationsOf", [k.evm])) {
    const o = await read<any>("ObligationRegistry", "getObligation", [id]);
    const s = STATUS[Number(o.status)];
    if (s !== "Accepted" && s !== "Financed" && s !== "Overdue") continue;
    const paid = await read<bigint>("Lockbox", "paidOf", [id]);
    const due = BigInt(o.amount) - paid;
    if (due > 0n) {
      todo.push({ id, due });
      total += due;
      console.log(JSON.stringify({ role, id: id.toString(), status: s, due: due.toString() }));
    }
  }
}
const bal = (await pub.readContract({ address: ADDRESSES.HarbrTestUSD, abi: parseAbi(["function balanceOf(address) view returns (uint256)"]), functionName: "balanceOf", args: [buyer.evm] })) as bigint;
console.log(JSON.stringify({ open: todo.length, total: total.toString(), buyerBalance: bal.toString() }));
if (bal < total) throw new Error("buyer hUSD balance too low: mint more first");
for (const t of todo) {
  const r = await D.payPQ(ctx, "BUYER", t.id, t.due);
  console.log(JSON.stringify({ id: t.id.toString(), txs: r.txs.map((x) => `${x.status} ${x.txHash}${x.decodedError ? " " + x.decodedError : ""}`) }));
}
