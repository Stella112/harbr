// Reads demo-role mnemonics from the git-ignored repo-root .env (CLAUDE.md rule 6). Never prints secrets.
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { roleKeys, type RoleKeys } from "@harbr/pq";

export const ROOT = resolve(import.meta.dirname, "../..");
export const ROLES = ["EXPORTER", "BUYER", "CARRIER", "FIN_A", "FIN_B", "AUDITOR", "OUTSIDER", "RELAYER", "SUPPLIER_B", "AUDITOR_B", "BUYER_B", "DRILL"] as const;
export type Role = (typeof ROLES)[number];
/** The six HARBR parties (prompt §3 must-have 1). OUTSIDER and RELAYER are demo/operator keys. */
// v2: SUPPLIER_B is a second exporter (change orders 9.1 scenario 9, 9.3 two suppliers).
// v3: AUDITOR_B is the second auditor-group member (epoch keys, scenario 17).
// v4: BUYER_B is a second committee-allowed buyer (Tier 1 needs 2 distinct allowed buyers: wash-trading guard).
export const PARTIES = ["EXPORTER", "BUYER", "CARRIER", "FIN_A", "FIN_B", "AUDITOR", "SUPPLIER_B", "AUDITOR_B", "BUYER_B", "DRILL"] as const satisfies readonly Role[];

// Network: prompt §5 (EVM chain id 9800 confirmed by eth_chainId 0x2648; network qorechain-diana)
export const NET = {
  chainId: 9800,
  cosmosChainId: "qorechain-diana",
  rpc: "https://rpc-testnet.qore.host",
  rest: "https://api-testnet.qore.host",
  evm: "https://evm-testnet.qore.host",
  /** fUSD ERC-20 on Diana, 6 decimals (docs.qorechain.io/dashboard/faucet; spike S7). */
  fusd: "0x97143B771D34ddb9130b807b135Ae675A5a963CA" as const,
  explorerTx: "https://dashboard.qorechain.io/explorer/tx/",
};

function readEnv(): Record<string, string> {
  const p = resolve(ROOT, ".env");
  if (!existsSync(p)) throw new Error(".env missing (see .env.example)");
  const out: Record<string, string> = {};
  for (const line of readFileSync(p, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) out[m[1]!] = m[2]!.trim().replace(/^"(.*)"$/, "$1");
  }
  return out;
}

const cache = new Map<Role, Promise<RoleKeys>>();
export function keysOf(role: Role): Promise<RoleKeys> {
  if (!cache.has(role)) {
    const m = readEnv()[`${role}_MNEMONIC`];
    if (!m) throw new Error(`${role}_MNEMONIC missing in .env`);
    cache.set(role, roleKeys(m));
  }
  return cache.get(role)!;
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
