// Tops up labelled simulated hUSD for the demo roles between runs (RELAYER is the minter). Opens a short window for
// RELAYER, so run it only while the hosted relayer is idle, then renew the relayer's scoped window on the VPS.
//   npx tsx mint-demo.ts BUYER=800000 [FIN_A=...]   (whole dollars)   ·   npx tsx mint-demo.ts   (balances only)
import { encodeFunctionData, parseAbi, type Hex } from "viem";
import { ADDRESSES } from "@harbr/chain";
import { keysOf, ROLES } from "./lib/env.ts";
import { openWindow, send, pub, fees, windowValueUqor } from "./lib/evm.ts";

const USD = 1_000_000n;
const abi = parseAbi(["function balanceOf(address) view returns (uint256)", "function mint(address,uint256)"]);
const bal = async (a: Hex) => (await pub.readContract({ address: ADDRESSES.HarbrTestUSD, abi, functionName: "balanceOf", args: [a] })) as bigint;
for (const r of ROLES) {
  const k = await keysOf(r);
  console.log(JSON.stringify({ role: r, hUSD: ((await bal(k.evm)) / USD).toString() }));
}
const asks = process.argv.slice(2).map((a) => a.split("=")).map(([r, v]) => [r!, BigInt(v!)] as const);
if (asks.length) {
  const relayer = await keysOf("RELAYER");
  const { maxFeePerGas } = await fees();
  const w = await openWindow(relayer, { blocks: 120, maxTxs: asks.length, maxValueUqor: windowValueUqor(asks.map(() => 300_000n), maxFeePerGas), allowedTargets: [ADDRESSES.HarbrTestUSD] });
  console.log(JSON.stringify({ window: w.txHash }));
  for (const [r, v] of asks) {
    const k = await keysOf(r as never);
    const m = await send(relayer, ADDRESSES.HarbrTestUSD, encodeFunctionData({ abi, functionName: "mint", args: [k.evm, v * USD] }));
    console.log(JSON.stringify({ mint: r, usd: v.toString(), status: m.status, tx: m.txHash, after: ((await bal(k.evm)) / USD).toString() }));
  }
}
