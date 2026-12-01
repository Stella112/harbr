// Adds a mnemonic for every role in lib/env.ts ROLES that has none yet (v2: SUPPLIER_B, the second exporter for
// change orders 9.1/9.3). Writes ONLY to the git-ignored .env (CLAUDE.md rule 6); prints public data only.
// Same derivations as spikes/lab/keys-gen.ts (@qorechain/sdk 0.14.0 generateMnemonic / deriveUnifiedAccount).
import { appendFileSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { generateMnemonic } from "@qorechain/sdk";
import { ROLES, ROOT, keysOf } from "./lib/env.ts";

const envPath = resolve(ROOT, ".env");
const have = new Set([...readFileSync(envPath, "utf8").matchAll(/^([A-Z0-9_]+)_MNEMONIC=/gm)].map((m) => m[1]));
const added: (typeof ROLES)[number][] = [];
for (const r of ROLES) {
  if (!have.has(r)) {
    appendFileSync(envPath, `${r}_MNEMONIC="${generateMnemonic(256)}"\n`);
    added.push(r);
  }
}
console.log(JSON.stringify({ added }));
for (const r of added) {
  const k = await keysOf(r);
  console.log(JSON.stringify({ role: r, qor1: k.cosmos, evm: k.evm }));
}
