"use client";
// Demo role keys, derived in the browser from the local, git-ignored .env.local (scripts/web-env.ts).
// Testnet demo keys only. Never shipped anywhere but localhost (see LocalOnlyGuard).
import { roleKeys, type RoleKeys } from "@harbr/pq";

export const ROLES = ["EXPORTER", "BUYER", "CARRIER", "FIN_A", "FIN_B", "AUDITOR", "OUTSIDER"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABEL: Record<Role, string> = {
  EXPORTER: "Exporter",
  BUYER: "Buyer",
  CARRIER: "Carrier",
  FIN_A: "Financier A",
  FIN_B: "Financier B",
  AUDITOR: "Auditor",
  OUTSIDER: "Outsider",
};

// Next inlines NEXT_PUBLIC_* only for literal property access, so list them explicitly.
const MNEMONICS: Record<Role, string | undefined> = {
  EXPORTER: process.env.NEXT_PUBLIC_EXPORTER_MNEMONIC,
  BUYER: process.env.NEXT_PUBLIC_BUYER_MNEMONIC,
  CARRIER: process.env.NEXT_PUBLIC_CARRIER_MNEMONIC,
  FIN_A: process.env.NEXT_PUBLIC_FIN_A_MNEMONIC,
  FIN_B: process.env.NEXT_PUBLIC_FIN_B_MNEMONIC,
  AUDITOR: process.env.NEXT_PUBLIC_AUDITOR_MNEMONIC,
  OUTSIDER: process.env.NEXT_PUBLIC_OUTSIDER_MNEMONIC,
};

const cache = new Map<Role, Promise<RoleKeys>>();
export function keysOf(role: Role): Promise<RoleKeys> {
  if (!cache.has(role)) {
    const m = MNEMONICS[role];
    if (!m) throw new Error(`demo key for ${role} missing: run "npx tsx scripts/web-env.ts"`);
    cache.set(role, roleKeys(m));
  }
  return cache.get(role)!;
}

export const RELAYER_URL = process.env.NEXT_PUBLIC_RELAYER_URL ?? "http://localhost:8788";
export const VAULT_URL = process.env.NEXT_PUBLIC_VAULT_URL ?? "http://localhost:8787";
