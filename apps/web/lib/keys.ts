"use client";
// Demo role keys, derived IN THE BROWSER (client-side ML-DSA signing and QoreSeal decryption). The mnemonics are
// testnet demo keys fetched at runtime from /api/demo-keys (server-only env, behind HTTP basic auth on the VPS);
// they are never in the static bundle or in git. CLAUDE.md rule 6.
import { roleKeys, type RoleKeys } from "@harbr/pq";

export const ROLES = ["EXPORTER", "BUYER", "CARRIER", "FIN_A", "FIN_B", "AUDITOR", "SUPPLIER_B", "BUYER_B", "OUTSIDER"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABEL: Record<Role, string> = {
  EXPORTER: "Exporter",
  BUYER: "Buyer",
  CARRIER: "Carrier",
  FIN_A: "Financier A",
  FIN_B: "Financier B",
  AUDITOR: "Auditor",
  SUPPLIER_B: "Supplier B (NG)",
  BUYER_B: "Buyer B (DE, fictional)",
  OUTSIDER: "Outsider",
};

let mnemonics: Promise<Record<string, string>> | null = null;
function loadMnemonics() {
  mnemonics ??= fetch("/api/demo-keys", { cache: "no-store" }).then(async (r) => {
    if (!r.ok) throw new Error(`demo keys unavailable (HTTP ${r.status}); run "npx tsx scripts/web-env.ts"`);
    return (await r.json()).keys as Record<string, string>;
  });
  return mnemonics;
}

// ObligationRegistry caps each exporter at 32 obligations for its lifetime (MAX_OBLIGATIONS_PER_EXPORTER; paid ones
// count). The original demo EXPORTER and SUPPLIER_B reached 32 on 2 Dec 2026, so the app now acts as "Exporter" with
// BUYER_B's demo keys: already registered, KEM key bound in KeyBinding, recipient card in the vault, 0 obligations.
// Its record starts fresh (Tier 0, so the accepted advance is 80%). The old exporter's history stays on chain.
const KEYS_FOR: Partial<Record<Role, Role>> = { EXPORTER: "BUYER_B" };

const cache = new Map<Role, Promise<RoleKeys>>();
export function keysOf(role: Role): Promise<RoleKeys> {
  if (!cache.has(role)) {
    const source = KEYS_FOR[role] ?? role;
    cache.set(role, loadMnemonics().then((m) => {
      if (!m[source]) throw new Error(`demo key for ${source} missing: run "npx tsx scripts/web-env.ts"`);
      return roleKeys(m[source]);
    }));
  }
  return cache.get(role)!;
}

export const RELAYER_URL = process.env.NEXT_PUBLIC_RELAYER_URL ?? "http://localhost:8788";
export const VAULT_URL = process.env.NEXT_PUBLIC_VAULT_URL ?? "http://localhost:8787";
/** Hosts allowed to run the interactive demo (localhost, plus the VPS host set at build time). */
export const ALLOWED_HOSTS = ["localhost", "127.0.0.1", ...(process.env.NEXT_PUBLIC_ALLOWED_HOSTS ?? "").split(",").filter(Boolean)];
