// P3 step 5: publish a QoreSeal recipient card for each party (enables hybrid ML-KEM-1024 + X25519 sealing by
// address). The vault verifies each card against the party's on-chain ML-DSA and ML-KEM keys before storing.
// Cards are public and signed; a copy is committed in fixtures/cards/ so the web app works without the vault.
import { writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { makeRecipientCard } from "@harbr/seal";
import { PARTIES, keysOf, ROOT } from "./lib/env.ts";

const VAULT = process.env.VAULT_URL ?? "http://localhost:8787";
mkdirSync(resolve(ROOT, "fixtures/cards"), { recursive: true });
let ok = true;
for (const role of PARTIES) {
  const k = await keysOf(role);
  const card = makeRecipientCard(k);
  const r = await fetch(`${VAULT}/v1/cards/${k.cosmos}`, { method: "PUT", body: JSON.stringify(card) });
  const body = await r.json();
  const back = await fetch(`${VAULT}/v1/cards/${k.cosmos}`);
  writeFileSync(resolve(ROOT, `fixtures/cards/${role}.json`), JSON.stringify(card, null, 2) + "\n");
  console.log(JSON.stringify({ role, address: k.cosmos, put: r.status, body, get: back.status }));
  ok &&= r.status === 201 && back.status === 200;
}
console.log(ok ? "CARDS OK" : "CARDS FAILED");
process.exit(ok ? 0 : 1);
