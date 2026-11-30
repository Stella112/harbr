// Distribute faucet funds from RELAYER to the other demo roles (one tx, several bank MsgSend).
// QOR for each role's key registrations and gas; fUSD (bank denom erc20:0x9714…, faucet docs) for FIN_A and BUYER
// at the 1:1000 demo scale (OPEN_QUESTIONS Q3): FIN_A pre-funds >= 80 fUSD, BUYER pays 100 fUSD.
import { ROLES } from "./lib.ts";
import { account, send, getJson } from "./chain.ts";

const FUSD = "erc20:0x97143B771D34ddb9130b807b135Ae675A5a963CA";
const from = await account("RELAYER");
const plan: Record<string, { denom: string; amount: string }[]> = {};
for (const r of ROLES) if (r !== "RELAYER") plan[r] = [{ denom: "uqor", amount: String(r === "OUTSIDER" ? 3_000000 : 8_000000) }];
plan.FIN_A.push({ denom: FUSD, amount: String(200_000000) });
plan.BUYER.push({ denom: FUSD, amount: String(200_000000) });
const msgs = [];
for (const [r, amount] of Object.entries(plan)) {
  const to = await account(r as any);
  // Cosmos coins must be sorted by denom ("invalid coins" otherwise — first attempt tx F1B4C9C6…, logged)
  amount.sort((a, b) => (a.denom < b.denom ? -1 : 1));
  msgs.push({ typeUrl: "/cosmos.bank.v1beta1.MsgSend", value: { fromAddress: from.cosmos, toAddress: to.cosmos, amount } });
}
const res = await send(from, msgs, { gas: 900_000, memo: "harbr demo role funding" });
console.log(JSON.stringify(res, null, 1));
await new Promise((r) => setTimeout(r, 3000));
for (const r of ROLES) {
  const a = await account(r);
  const b = await getJson(`/cosmos/bank/v1beta1/balances/${a.cosmos}`);
  console.log(r, (b.balances ?? []).filter((x: any) => x.denom === "uqor" || x.denom === FUSD).map((x: any) => `${x.denom === "uqor" ? "QOR" : "fUSD(bank)"}=${Number(x.amount) / 1e6}`).join(" "));
}
