// Adds a demo party end to end (v3: AUDITOR_B): mnemonic in the git-ignored .env (add-roles.ts), 8 QOR from RELAYER,
// ML-DSA-87 + ML-KEM-1024 registration on chain. Then run bind-keys.ts and publish-cards.ts. Prints public data only.
//   npx tsx add-party.ts AUDITOR_B
import { keysOf, NET, type Role } from "./lib/env.ts";
import { cosmosSend, ensureKeys } from "./lib/cosmos.ts";

const role = process.argv[2] as Role;
if (!role) throw new Error("usage: add-party.ts <ROLE>");
const relayer = await keysOf("RELAYER");
const k = await keysOf(role);
const bal = async (a: string) =>
  ((await (await fetch(`${NET.rest}/cosmos/bank/v1beta1/balances/${a}`)).json()).balances ?? []).find((b: any) => b.denom === "uqor")?.amount ?? "0";
if (BigInt(await bal(k.cosmos)) < 5_000_000n) {
  const msg = { typeUrl: "/cosmos.bank.v1beta1.MsgSend", value: { fromAddress: relayer.cosmos, toAddress: k.cosmos, amount: [{ denom: "uqor", amount: "8000000" }] } };
  const r = await cosmosSend(relayer, [msg], { gas: 400_000, memo: `harbr fund ${role}` });
  console.log(JSON.stringify({ step: "fund", txHash: r.txHash }));
  await new Promise((r) => setTimeout(r, 4000));
}
console.log(JSON.stringify({ step: "balance", uqor: await bal(k.cosmos) }));
console.log(JSON.stringify({ step: "keys", role, qor1: k.cosmos, evm: k.evm, ...(await ensureKeys(k)) }));
