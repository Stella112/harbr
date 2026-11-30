// Shared helpers for Phase 0 spikes. Reads secrets from the repo-root .env; never prints them.
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

export const ROOT = resolve(import.meta.dirname, "../..");
export const ENV_PATH = resolve(ROOT, ".env");
export const ROLES = ["EXPORTER", "BUYER", "CARRIER", "FIN_A", "FIN_B", "AUDITOR", "OUTSIDER", "RELAYER"] as const;
export type Role = (typeof ROLES)[number];

// Endpoints: prompt §5 (Network table)
export const NET = {
  chainId: 9800,
  cosmosChainId: "qorechain-diana",
  rpc: "https://rpc-testnet.qore.host",
  rest: "https://api-testnet.qore.host",
  evm: "https://evm-testnet.qore.host",
};

export function readEnv(): Record<string, string> {
  if (!existsSync(ENV_PATH)) return {};
  const out: Record<string, string> = {};
  for (const line of readFileSync(ENV_PATH, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) out[m[1]] = m[2].trim().replace(/^"(.*)"$/, "$1");
  }
  return out;
}

export function mnemonicOf(role: Role): string {
  const v = readEnv()[`${role}_MNEMONIC`];
  if (!v) throw new Error(`${role}_MNEMONIC missing in .env — run keys-gen.ts`);
  return v;
}

export const hex = (b: Uint8Array) => "0x" + Buffer.from(b).toString("hex");
