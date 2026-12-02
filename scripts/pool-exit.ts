// Clean-up between demo runs: a financier redeems all its pool shares, so scenario 12 starts from a pool where
// FIN_A and FIN_B hold nothing and its exact redemption amounts hold. v5: an ML-DSA-signed PoolRedeem intent (redeemPQ), delivered by the relayer; no holder window.
//   npx tsx pool-exit.ts FIN_B
import * as D from "@harbr/demo";
import { ADDRESSES, ABIS, publicClient as pub } from "@harbr/chain";
import { keysOf } from "./lib/env.ts";

const ctx: D.Ctx = { keys: (r) => keysOf(r as never), relayer: process.env.RELAYER_URL ?? "https://56.125.248.192.sslip.io/relayer", vault: "", run: "EXIT0" };

const k = await keysOf(process.argv[2] as never);
const shares = (await pub.readContract({ address: ADDRESSES.HarbrPoolVault, abi: ABIS.HarbrPoolVault, functionName: "balanceOf", args: [k.evm] } as never)) as bigint;
console.log(JSON.stringify({ role: process.argv[2], shares: shares.toString() }));
if (shares > 0n) {
  const r = await D.poolRedeemPQ(ctx, process.argv[2] as D.Role, shares);
  console.log(JSON.stringify({ txs: r.txs.map((t) => `${t.status} ${t.txHash}${t.decodedError ? " " + t.decodedError : ""}`) }));
}
