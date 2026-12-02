"use client";
// Name on-chain addresses by their fictional demo party (EXPORTER → "Exporter (Ghana, fictional)" etc.), and read the
// published evidence (recorded refusal tx hashes). Unknown addresses are shown shortened, never given invented names.
import { useEffect, useState } from "react";
import type { Hex } from "viem";
import { keysOf, ROLES, ROLE_LABEL, type Role } from "./keys";
import { loadIdentity } from "./wallet";
import { roleKeys } from "@harbr/pq";

export type Party = { role: Role | "YOU"; label: string };
const short = (h: string) => `${h.slice(0, 6)}…${h.slice(-4)}`;

export function useParties() {
  const [map, setMap] = useState<Map<string, Party>>(new Map());
  useEffect(() => {
    let live = true;
    (async () => {
      const m = new Map<string, Party>();
      const ks = await Promise.all(ROLES.map(async (r) => [r, await keysOf(r).catch(() => null)] as const));
      for (const [r, k] of ks) if (k) m.set(k.evm.toLowerCase(), { role: r, label: ROLE_LABEL[r] });
      const me = loadIdentity();
      if (me) {
        const k = await roleKeys(me.mnemonic).catch(() => null);
        if (k) m.set(k.evm.toLowerCase(), { role: "YOU", label: "You (test identity)" });
      }
      if (live) setMap(m);
    })();
    return () => { live = false; };
  }, []);
  const name = (a?: string) => (a ? map.get(a.toLowerCase())?.label ?? short(a) : "—");
  const roleOf = (a?: string) => (a ? map.get(a.toLowerCase())?.role : undefined);
  return { name, roleOf, ready: map.size > 0 };
}

export type Recorded = { n: number; title: string; label: string; hash: Hex; expected: string; error: string };
/** Refusal transactions recorded by the latest published demo run (public/evidence.json). */
export async function recordedRefusals(): Promise<Recorded[]> {
  const e = await fetch("/evidence.json").then((r) => r.json());
  return (e.scenarios as any[]).flatMap((s) =>
    (s.txs as any[]).filter((t) => t.status === "reverted" && t.hash).map((t) => ({ n: s.n, title: s.title, label: t.label, hash: t.hash, expected: s.expected, error: t.error ?? "" })));
}
export const isConflict = (r: Recorded) => /Duplicate(Fingerprint|InvoiceKey|Irn)/.test(r.error);

export const usd = (v?: bigint) => (v === undefined ? "…" : `$${(Number(v) / 1e6).toLocaleString("en-US", { maximumFractionDigits: 2 })}`);
export const shortHash = (h?: string) => (h ? `${h.slice(0, 10)}…${h.slice(-6)}` : "—");
