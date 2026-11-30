// P1 live smoke test against QoreChain Diana (testnet keys from Phase 0; fictional cocoa invoice).
//  1. vault (in-process, temp store) with live chain lookups
//  2. BUYER and FIN_A publish recipient cards (checked against their on-chain ML-DSA + ML-KEM keys)
//  3. EXPORTER seals the invoice to BUYER + FIN_A by address (hybrid via cards), signs, uploads
//  4. download; BUYER and FIN_A open client-side; OUTSIDER fails
//  5. CARRIER (no registered key yet) upload is refused; plaintext appears in neither store nor logs
// Prints only public data. Mnemonics come from the git-ignored .env.
import { readFileSync, readdirSync, mkdtempSync, rmSync } from "node:fs";
import { resolve, join } from "node:path";
import { tmpdir } from "node:os";
import type { AddressInfo } from "node:net";
import { roleKeys } from "@harbr/pq";
import { sealDoc, openDoc, makeRecipientCard, registeredKeyFromChain, isHarbrSealError } from "@harbr/seal";
import { evmToQor } from "@qorechain/sdk";
import { createVault } from "../src/server.js";
import { liveLookups } from "../src/live.js";

const REST = "https://api-testnet.qore.host";
const env = Object.fromEntries(
  readFileSync(resolve(import.meta.dirname, "../../../.env"), "utf8").split(/\r?\n/).map((l) => l.match(/^([A-Z0-9_]+)="?([^"]*)"?$/)).filter(Boolean).map((m) => [m![1], m![2]]),
);
const keys = async (r: string) => roleKeys(env[`${r}_MNEMONIC`]!);
const [exporter, buyer, finA, outsider, carrier] = await Promise.all(["EXPORTER", "BUYER", "FIN_A", "OUTSIDER", "CARRIER"].map(keys));

const MARKER = `SMOKE-MARKER-${Date.now()}`;
const invoice = { marker: MARKER, simulated: true, invoiceNumber: "INV-001", seller: "Fictional Cocoa Exporters Ltd", buyer: "Fictional Chocolate BV", commodity: "Cocoa beans, 25 t", amount: "100000.00", currency: "USD", demoScale: "1:1000 -> 100 fUSD", issueDate: "2026-11-30" };

const store = mkdtempSync(join(tmpdir(), "harbr-vault-smoke-"));
const logs: string[] = [];
const server = createVault({ storeDir: store, ...liveLookups(REST), log: (e) => logs.push(JSON.stringify(e)) });
await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
const out: Record<string, unknown> = {};

try {
  // 2. cards
  for (const [name, k] of [["BUYER", buyer], ["FIN_A", finA]] as const) {
    const r = await fetch(`${base}/v1/cards/${k.cosmos}`, { method: "PUT", body: JSON.stringify(makeRecipientCard(k)) });
    out[`card_${name}`] = `${r.status} ${JSON.stringify(await r.json())}`;
  }
  const wrong = await fetch(`${base}/v1/cards/${finA.cosmos}`, { method: "PUT", body: JSON.stringify(makeRecipientCard(buyer)) });
  out.card_wrongAddress = `${wrong.status} ${(await wrong.json()).error}`;
  const cardOf = async (addr: string) => (await fetch(`${base}/v1/cards/${addr}`)).json();

  // 3. seal by address (keys resolved on chain), sign, upload
  const sealed = await sealDoc({
    plaintext: new TextEncoder().encode(JSON.stringify(invoice)),
    purpose: "harbr/invoice",
    sender: { evm: exporter.evm, dsa: exporter.dsa },
    rest: REST,
    recipients: [{ address: buyer.cosmos, card: await cardOf(buyer.cosmos) }, { address: finA.cosmos, card: await cardOf(finA.cosmos) }],
  });
  out.sealed = { id: sealed.id, mode: sealed.mode, recipients: sealed.recipients, envelopeBytes: sealed.envelopeBytes, containerBytes: sealed.containerBytes };
  const up = await fetch(`${base}/v1/blob`, { method: "PUT", body: sealed.container });
  out.upload = `${up.status} ${JSON.stringify(await up.json())}`;

  // 4. download + open client-side, sender checked against EXPORTER's on-chain ML-DSA key
  const got = new Uint8Array(await (await fetch(`${base}/v1/blob/${sealed.id}`)).arrayBuffer());
  const registeredKey = registeredKeyFromChain(REST, (e) => evmToQor(e));
  for (const [name, k] of [["BUYER", buyer], ["FIN_A", finA], ["OUTSIDER", outsider]] as const) {
    try {
      const { plaintext, meta } = await openDoc(got, k.seal, { expectedSender: exporter.evm, registeredKey });
      const j = JSON.parse(new TextDecoder().decode(plaintext));
      out[`open_${name}`] = `OK amount=${j.amount} ${j.currency} sender=${meta.sender}`;
    } catch (e) {
      out[`open_${name}`] = isHarbrSealError(e) ? `ERR ${e.code}${e.qoresealCode ? "/" + e.qoresealCode : ""}` : String(e);
    }
  }

  // 5. unregistered sender refused by the live vault
  const c2 = await sealDoc({ plaintext: new TextEncoder().encode("carrier note (fictional)"), purpose: "harbr/bl", sender: { evm: carrier.evm, dsa: carrier.dsa },
    recipients: [{ keys: { mlkemPublicKey: buyer.seal.mlkemPublicKey } }] });
  const r2 = await fetch(`${base}/v1/blob`, { method: "PUT", body: c2.container });
  out.upload_unregisteredSender = `${r2.status} ${(await r2.json()).error}`;

  // plaintext check
  const blobs = readdirSync(join(store, "blobs"));
  out.plaintextInStore = blobs.some((f) => readFileSync(join(store, "blobs", f)).includes(Buffer.from(MARKER)));
  out.plaintextInLogs = logs.join("\n").includes(MARKER) || logs.join("\n").includes("INV-001");
  out.logSample = logs.slice(0, 2);
} finally {
  server.close();
  rmSync(store, { recursive: true, force: true });
}
console.log(JSON.stringify(out, null, 1));
const ok = String(out.open_BUYER).startsWith("OK") && String(out.open_FIN_A).startsWith("OK") && String(out.open_OUTSIDER).includes("NOT_A_RECIPIENT")
  && String(out.upload).startsWith("201") && String(out.upload_unregisteredSender).includes("KEY_NOT_REGISTERED") && !out.plaintextInStore && !out.plaintextInLogs;
console.log(ok ? "SMOKE PASS" : "SMOKE FAIL");
process.exit(ok ? 0 : 1);
