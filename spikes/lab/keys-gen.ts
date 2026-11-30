// Step 2: per-role demo keys. One BIP-39 mnemonic per role, stored ONLY in git-ignored .env.
// Derivations (sources: @qorechain/sdk 0.14.0 README "Unified eth-native wallet",
// @qorechain/qoreseal 0.1.0 envelope.d.ts `deriveSealKeys`):
//   - eth_secp256k1 key m/44'/60'/0'/0/0 -> one 20-byte identity: qor1… and 0x…
//   - ML-DSA-87 identity key: deriveUnifiedAccount().pqc (mnemonic-derived)
//   - ML-KEM-1024 + X25519 seal keys: deriveSealKeys({ mnemonic, index: 0 })
// Prints only public data.
import { appendFileSync } from "node:fs";
import { generateMnemonic, deriveUnifiedAccount } from "@qorechain/sdk";
import { deriveSealKeys } from "@qorechain/qoreseal";
import { ROLES, ENV_PATH, readEnv } from "./lib.ts";

const env = readEnv();
let created = 0;
for (const r of ROLES) {
  if (!env[`${r}_MNEMONIC`]) {
    appendFileSync(ENV_PATH, `${r}_MNEMONIC="${generateMnemonic(256)}"\n`);
    created++;
  }
}
const env2 = readEnv();
console.log(`created ${created} new mnemonics (existing kept)`);
console.log("role,qor1,0x,mldsa87_pk_bytes,mlkem1024_pk_bytes");
for (const r of ROLES) {
  const m = env2[`${r}_MNEMONIC`];
  const acct = await deriveUnifiedAccount(m);
  const seal = deriveSealKeys({ mnemonic: m, index: 0 });
  console.log([r, acct.cosmos, acct.evm, acct.pqc.publicKey.length, seal.mlkemPublicKey.length].join(","));
}
