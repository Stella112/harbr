// Find a sender's EVM tx by nonce in recent blocks (no indexer on the public RPC). Usage: tsx find-tx.ts <0xsender> <nonce> [blocksBack]
import { pub } from "./lib/evm.ts";
const [sender, nonceArg, backArg] = process.argv.slice(2);
const want = BigInt(nonceArg!), back = BigInt(backArg ?? "1500");
const head = await pub.getBlockNumber();
for (let n = head; n > head - back; n--) {
  const b = await pub.getBlock({ blockNumber: n, includeTransactions: true });
  const tx = b.transactions.find((t: any) => t.from.toLowerCase() === sender!.toLowerCase() && BigInt(t.nonce) === want) as any;
  if (tx) {
    const r = await pub.getTransactionReceipt({ hash: tx.hash });
    console.log(JSON.stringify({ hash: tx.hash, block: n.toString(), status: r.status, gasUsed: r.gasUsed.toString(), to: tx.to }));
    process.exit(0);
  }
}
console.log("not found");
