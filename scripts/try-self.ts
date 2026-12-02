// Headless test of the web app's "Try with your wallet (test)" flow (packages/demo/src/selfserve.ts) on Diana:
// a fresh random identity, funded by a demo role, registers its keys, binds them, registers its own $100k invoice,
// the demo carrier and buyer confirm, the limit rises $60k → $80k, and a second registration reverts DuplicateFingerprint.
//   RELAYER_URL=… VAULT_URL=… npx tsx try-self.ts [FUNDER=AUDITOR_B]
import * as D from "@harbr/demo";
import { keysOf, type Role } from "./lib/env.ts";
import { cosmosSend } from "./lib/cosmos.ts";

const funder = (process.argv[2] ?? "AUDITOR_B") as Role;
const me = await D.randomIdentity();
const ctx: D.Ctx = {
  keys: (r) => (r === D.ME ? Promise.resolve(me.keys) : keysOf(r as Role)),
  relayer: process.env.RELAYER_URL ?? "http://localhost:8788",
  vault: process.env.VAULT_URL ?? "http://localhost:8787",
  run: D.newRunId(),
};
const usd = (v: bigint) => `$${(Number(v) / 1e6).toLocaleString("en-US")}`;
const log = (o: unknown) => console.log(JSON.stringify(o, (_, v) => (typeof v === "bigint" ? v.toString() : v)));
log({ step: "identity", qor1: me.keys.cosmos, evm: me.keys.evm });

const f = await keysOf(funder);
const fund = await cosmosSend(f, [{ typeUrl: "/cosmos.bank.v1beta1.MsgSend", value: { fromAddress: f.cosmos, toAddress: me.keys.cosmos, amount: [{ denom: "uqor", amount: "3000000" }] } }], { gas: 400_000, memo: "harbr try-self fund" });
log({ step: "funded", tx: fund.txHash, uqor: await D.qorBalanceUqor(me.keys.cosmos) });

log({ step: "registerKeys", ...(await D.registerSelfKeys(me.keys)), status: await D.selfStatus(me.keys) });
const bind = await D.bindSelf(ctx);
log({ step: "bind", status: bind.status, tx: bind.txHash, err: bind.decodedError ?? bind.error });

const reg = await D.registerOwnInvoice(ctx);
log({ step: "register", status: reg.tx.status, tx: reg.tx.txHash, id: reg.obligationId, err: reg.tx.decodedError ?? reg.tx.error, doc: reg.doc.id });
const ship = await D.carrierShips(ctx, reg.obligationId!);
log({ step: "shipped", status: ship.tx.status, tx: ship.tx.txHash, limit: usd((await D.myLimit(ctx)).limit) });
const offer = await D.financierOffers(ctx, reg.obligationId!);
log({ step: "offerAccepted", post: offer.post.txHash, accept: offer.accept.status, tx: offer.accept.txHash, limit: usd((await D.myLimit(ctx)).limit) });
const acc = await D.buyerAccepts(ctx, reg.obligationId!);
log({ step: "accepted", status: acc.status, tx: acc.txHash, limit: usd((await D.myLimit(ctx)).limit) });
const dup = await D.registerAgain(ctx, reg.identity, reg.doc.id);
log({ step: "duplicate", status: dup.status, tx: dup.txHash, err: dup.decodedError });
const open = await D.openFromVault(ctx, "BUYER", reg.doc.id);
log({ step: "buyerOpens", ok: open.ok });
