// deployments/diana.json: the single machine-readable record of what is on chain (read by relayer and web app).
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import type { Abi, Hex } from "viem";
import { ROOT } from "./env.ts";

export const DEPLOYMENTS_PATH = resolve(ROOT, "deployments/diana.json");

export interface ContractRecord {
  address: Hex;
  txHash: Hex;
  block: string;
  gasUsed: string;
}

export interface Deployments {
  network: "qorechain-diana";
  chainId: 9800;
  deployer: Hex;
  gitCommit: string;
  deployedAt: string;
  token: { symbol: string; address: Hex; decimals: 6; demoScale: string; simulated?: boolean };
  contracts: Record<string, ContractRecord>;
  wiring?: Record<string, Hex>;
  roles?: Record<string, unknown>;
  superseded?: Record<string, unknown>[];
}

export function loadDeployments(): Deployments | undefined {
  return existsSync(DEPLOYMENTS_PATH) ? JSON.parse(readFileSync(DEPLOYMENTS_PATH, "utf8")) : undefined;
}

export function saveDeployments(d: Deployments) {
  mkdirSync(resolve(ROOT, "deployments"), { recursive: true });
  writeFileSync(DEPLOYMENTS_PATH, JSON.stringify(d, null, 2) + "\n");
}

export function artifact(name: string): { abi: Abi; bytecode: Hex } {
  const j = JSON.parse(readFileSync(resolve(ROOT, `contracts/out/${name}.sol/${name}.json`), "utf8"));
  return { abi: j.abi, bytecode: j.bytecode.object };
}
