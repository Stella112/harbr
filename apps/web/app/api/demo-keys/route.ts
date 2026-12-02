// Testnet demo-role mnemonics for the in-browser demo (client-side signing and decryption need the keys in the
// browser). They are NOT baked into the static JS bundle: the browser fetches them from this route, which the VPS
// serves to every visitor (the hosted demo is open; Maris, 1 Dec 2026) and which is off unless HARBR_DEMO_KEYS=on in production.
// Server-only env: HARBR_<ROLE>_MNEMONIC (written by scripts/web-env.ts locally / deploy env on the VPS).
// Testnet demo keys only; the RELAYER operator key is never served. CLAUDE.md rule 6.
import { NextResponse } from "next/server";

const ROLES = ["EXPORTER", "BUYER", "CARRIER", "FIN_A", "FIN_B", "AUDITOR", "OUTSIDER", "SUPPLIER_B", "BUYER_B"] as const;
export const dynamic = "force-dynamic";

export function GET() {
  if (process.env.NODE_ENV === "production" && process.env.HARBR_DEMO_KEYS !== "on") {
    return NextResponse.json({ error: "demo keys disabled" }, { status: 404 });
  }
  const keys: Record<string, string> = {};
  for (const r of ROLES) {
    const m = process.env[`HARBR_${r}_MNEMONIC`];
    if (m) keys[r] = m;
  }
  return NextResponse.json({ testnetDemoKeysOnly: true, keys }, { headers: { "cache-control": "no-store", "x-robots-tag": "noindex" } });
}
