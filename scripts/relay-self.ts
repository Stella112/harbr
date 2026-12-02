// relay-self: submit a signed HARBR intent from YOUR OWN account, without the HARBR relayer (LIMITS.md "Relayer as
// single sender"; the same fix as BRONT's relay-self, C:/Qore BRONT apps/relayer/src/relay-self.ts).
//
// Why: HARBR's contracts authorise every relayed action by the ML-DSA-87 signature inside it (PQAuth -> pqcVerify
// 0x0A01) and a per-signer nonce, never by msg.sender. The relayer is a convenience, not a gatekeeper: if it is down,
// refuses or drops an intent, anyone with a registered PQC key and a little test QOR can submit the same signed intent
// through their own scoped EVM window. The browser does this automatically (packages/demo relay() fallback); this CLI
// does it by hand. Same calldata as the relayer (encodeIntentCall), same simulation; only the sender differs.
//
// Usage (scripts/):
//   npx tsx relay-self.ts example --signer=EXPORTER [--out=intent.json]   # seals a fictional invoice, writes a signed RegisterObligation
//   npx tsx relay-self.ts submit <intent.json> --as=AUDITOR [--force]       # submit from AUDITOR's own account
// intent.json is exactly the body of the relayer's POST /v1/intents: { intent, fields, extra?, sig, sig2? }.
// --force mines the transaction even if simulation reverts (a visible on-chain refusal). Demo roles' testnet keys come
// from the git-ignored .env and are never printed. Testnet only (Diana, chain 9800).
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import * as D from "@harbr/demo";
import { signIntent } from "@harbr/chain";
import { keysOf, ROLES, type Role } from "./lib/env.ts";

const [cmd, ...rest] = process.argv.slice(2);
const arg = (k: string) => rest.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const role = (k: string): Role => {
  const r = arg(k) as Role | undefined;
  if (!r || !ROLES.includes(r) || r === "RELAYER") throw new Error(`--${k}=<${ROLES.filter((x) => x !== "RELAYER").join("|")}> required`);
  return r;
};
const show = (v: unknown) => console.log(JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x), 2));

if (cmd === "example") {
  const signer = role("signer");
  const ctx: D.Ctx = { keys: (r) => keysOf(r as Role), relayer: "", vault: process.env.VAULT_URL ?? "http://localhost:8787", run: D.newRunId() };
  const identity = { ...D.invoiceIdentity(ctx.run, "-SELF"), amount: "15000.00" };
  const doc = await D.sealAndUpload(ctx, { sender: signer as D.Role, recipients: ["BUYER"], purpose: "harbr/invoice", plaintext: new TextEncoder().encode(JSON.stringify({ ...identity, note: "fictional relay-self example" })) });
  const fields = await D.registerFields(ctx, signer as D.Role, identity, 15_000n * D.USD, doc.id);
  const { sig } = signIntent("RegisterObligation", fields, (await keysOf(signer)).dsa.secretKey);
  const out = resolve(arg("out") ?? `relay-self-${ctx.run}.json`);
  writeFileSync(out, JSON.stringify({ intent: "RegisterObligation", fields, sig }, null, 1) + "\n");
  console.log(`wrote ${out}: RegisterObligation signed by ${signer} (fictional invoice ${identity.invoiceNumber}, $15,000)`);
} else if (cmd === "submit") {
  const file = rest.find((a) => !a.startsWith("--"));
  if (!file) throw new Error("usage: relay-self.ts submit <intent.json> --as=ROLE [--force]");
  const req = JSON.parse(readFileSync(file, "utf8"));
  const as = role("as");
  const k = await keysOf(as);
  console.log(`submitting ${req.intent} from ${as}'s own account ${k.evm} (own scoped EVM window; relayer not used)…`);
  const r = await D.submitDirect(k, req, rest.includes("--force"), "relay-self CLI");
  show({ intent: r.intent, txHash: r.txHash, status: r.status, decodedError: r.decodedError, error: r.error, from: r.from, windowTx: r.windowTx, explorerUrl: r.explorerUrl, events: r.events?.map((e) => e.event) });
  if (r.status !== "success") process.exitCode = 1;
} else {
  console.log("usage:\n  npx tsx relay-self.ts example --signer=ROLE [--out=file]\n  npx tsx relay-self.ts submit <intent.json> --as=ROLE [--force]");
  process.exitCode = 2;
}
