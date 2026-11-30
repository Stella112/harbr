// S5 (offline half, Node): QoreSeal 0.1.0 seal() to 2 recipients (buyer, financier A); each opens; a third
// key (outsider) fails with NOT_A_RECIPIENT; a flipped ciphertext byte fails. API source: qoreseal dist/index.d.ts.
// The on-chain half (sealToAddresses resolving keys via /qorechain/pqc/v1/kem/{address}) runs after S4.
import { seal, open, deriveSealKeys, recipientOf, parseEnvelope, envelopeSize, isQoreSealError } from "@qorechain/qoreseal";
import { mnemonicOf, type Role } from "./lib.ts";

const keys = (r: Role) => deriveSealKeys({ mnemonic: mnemonicOf(r), index: 0 });
const buyer = keys("BUYER"), finA = keys("FIN_A"), outsider = keys("OUTSIDER");
const chainId = "qorechain-diana", purpose = "harbr-invoice";
const plaintext = new TextEncoder().encode(JSON.stringify({ invoice: "INV-001", amount: "100000.00", note: "fictional spike data" }));

const env = seal({ chainId, purpose, recipients: [recipientOf(buyer), recipientOf(finA)], plaintext });
const p = parseEnvelope(env);
const res: Record<string, unknown> = { mode: p.mode, entries: p.entries.length, envelopeBytes: env.length,
  expectedSize: envelopeSize({ recipients: 2, plaintextLength: plaintext.length }) };
const tryOpen = (k: typeof buyer, e = env) => {
  try { return Buffer.from(open({ chainId, purpose, envelope: e, keys: k })).equals(Buffer.from(plaintext)) ? "OK" : "WRONG"; }
  catch (err) { return isQoreSealError(err) ? `ERR ${err.code}` : `ERR ${String(err)}`; }
};
res.buyerOpens = tryOpen(buyer);
res.finAOpens = tryOpen(finA);
res.outsiderOpens = tryOpen(outsider);
const t = Uint8Array.from(env); t[t.length - 5] ^= 1;
res.tamperedOpens = tryOpen(buyer, t);
try { open({ chainId, purpose: "other", envelope: env, keys: buyer }); res.wrongPurpose = "OPENED?!"; }
catch (err) { res.wrongPurpose = isQoreSealError(err) ? `ERR ${err.code}` : String(err); }
console.log(JSON.stringify(res, null, 1));
if (res.buyerOpens !== "OK" || res.finAOpens !== "OK" || res.outsiderOpens === "OK" || res.tamperedOpens === "OK") process.exit(1);
