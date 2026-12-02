// Moves testnet QOR between demo roles (hybrid-signed bank MsgSend), e.g. from roles whose actions are relayed
// (CARRIER, AUDITOR) to roles that send their own holder transactions (BUYER, FIN_A).
//   npx tsx move-qor.ts FROM TO QOR      ·  TO may also be a qor1 address (e.g. a visitor's test identity)
import { keysOf, NET, type Role } from "./lib/env.ts";
import { cosmosSend } from "./lib/cosmos.ts";

const [from, to, qor] = process.argv.slice(2);
if (!from || !to || !qor) throw new Error("usage: move-qor.ts FROM TO QOR");
const k = await keysOf(from as Role);
const dest = to.startsWith("qor1") ? to : (await keysOf(to as Role)).cosmos;
const bal = async (a: string) => ((await (await fetch(`${NET.rest}/cosmos/bank/v1beta1/balances/${a}`)).json()).balances ?? []).find((b: any) => b.denom === "uqor")?.amount ?? "0";
const amount = String(Math.round(Number(qor) * 1e6));
const r = await cosmosSend(k, [{ typeUrl: "/cosmos.bank.v1beta1.MsgSend", value: { fromAddress: k.cosmos, toAddress: dest, amount: [{ denom: "uqor", amount }] } }], { gas: 400_000, memo: "harbr move QOR" });
console.log(JSON.stringify({ from, to: dest, uqor: amount, txHash: r.txHash, fromAfter: await bal(k.cosmos), toAfter: await bal(dest) }));
