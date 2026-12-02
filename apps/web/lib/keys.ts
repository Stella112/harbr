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

const cache = new Map<Role, Promise<RoleKeys>>();
export function keysOf(role: Role): Promise<RoleKeys> {
  if (!cache.has(role)) {
    cache.set(role, loadMnemonics().then((m) => {
      if (!m[role]) throw new Error(`demo key for ${role} missing: run "npx tsx scripts/web-env.ts"`);
      return roleKeys(m[role]);
    }));
  }
  return cache.get(role)!;
}

export const RELAYER_URL = process.env.NEXT_PUBLIC_RELAYER_URL ?? "http://localhost:8788";
export const VAULT_URL = process.env.NEXT_PUBLIC_VAULT_URL ?? "http://localhost:8787";
/** Hosts allowed to run the interactive demo (localhost, plus the VPS host set at build time). */
export const ALLOWED_HOSTS = ["localhost", "127.0.0.1", ...(process.env.NEXT_PUBLIC_ALLOWED_HOSTS ?? "").split(",").filter(Boolean)];
