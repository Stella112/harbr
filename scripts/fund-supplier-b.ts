// v2: give the new SUPPLIER_B role 8 QOR from RELAYER for key registration and window gas (same pattern as
// spikes/lab/fund-roles.ts, one bank MsgSend), then register its ML-DSA-87 and ML-KEM-1024 keys on chain.
import { keysOf, NET } from "./lib/env.ts";
import { cosmosSend, ensureKeys } from "./lib/cosmos.ts";

const relayer = await keysOf("RELAYER");
const sb = await keysOf("SUPPLIER_B");
const bal = async (a: string) =>
  ((await (await fetch(`${NET.rest}/cosmos/bank/v1beta1/balances/${a}`)).json()).balances ?? []).find((b: any) => b.denom === "uqor")?.amount ?? "0";

if (BigInt(await bal(sb.cosmos)) < 5_000_000n) {
  const msg = { typeUrl: "/cosmos.bank.v1beta1.MsgSend", value: { fromAddress: relayer.cosmos, toAddress: sb.cosmos, amount: [{ denom: "uqor", amount: "8000000" }] } };
  // 200k ran out of gas (tx 01405EDB…, WritePerByte 202,473)
  const r = await cosmosSend(relayer, [msg], { gas: 400_000, memo: "harbr v2 fund SUPPLIER_B" });
  console.log(JSON.stringify({ step: "fund", txHash: r.txHash }));
  await new Promise((r) => setTimeout(r, 4000));
}
console.log(JSON.stringify({ step: "balance", uqor: await bal(sb.cosmos) }));
console.log(JSON.stringify({ step: "keys", role: "SUPPLIER_B", qor1: sb.cosmos, evm: sb.evm, ...(await ensureKeys(sb)) }));
