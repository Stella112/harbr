// Clean-up between demo runs: a financier redeems all its pool shares, so scenario 12 starts from a pool where
// FIN_A and FIN_B hold nothing and its exact redemption amounts hold. Holder transaction from the role's own account.
//   npx tsx pool-exit.ts FIN_B
import { holderTx, poolRedeemCall, ADDRESSES, ABIS, publicClient as pub } from "@harbr/chain";
import { keysOf } from "./lib/env.ts";

const k = await keysOf(process.argv[2] as never);
const shares = (await pub.readContract({ address: ADDRESSES.HarbrPoolVault, abi: ABIS.HarbrPoolVault, functionName: "balanceOf", args: [k.evm] } as never)) as bigint;
console.log(JSON.stringify({ role: process.argv[2], shares: shares.toString() }));
if (shares > 0n) {
  const r = await holderTx(k, [poolRedeemCall(shares, k.evm)]);
  console.log(JSON.stringify({ txs: r.txs.map((t) => `${t.status} ${t.txHash}${t.decodedError ? " " + t.decodedError : ""}`) }));
}
