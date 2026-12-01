// v2 deploy (change orders 8 and 9) on Diana (chain 9800) with the RELAYER operator key: all HARBR contracts
// fresh, including a new KeyBinding (the BindKey intent gained validUntil, so v1 bindings cannot be reused).
// Scoped windows refuse contract creation (OPEN_QUESTIONS Q4), so this opens a short UNSCOPED window.
// The v1 record moves to `superseded` in deployments/diana.json (its tx hashes stay valid history).
//   GRACE_SECONDS (default 86400) and DEFAULT_AFTER_SECONDS (default 172800) from .env: short for the demo (9.2).
// Then mints labelled simulated hUSD to the demo roles and reads every typehash back against packages/pq.
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { encodeFunctionData, keccak256, parseAbi, getAddress, type Hex } from "viem";
import { INTENT_TYPES } from "@harbr/pq";
import { keysOf, ROOT } from "./lib/env.ts";
import { openWindow, deploy, send, pub, fees, windowValueUqor } from "./lib/evm.ts";
import { artifact, loadDeployments, saveDeployments, type Deployments, type ContractRecord } from "./lib/deployments.ts";

const envNum = (k: string, d: number) => {
  const m = readFileSync(resolve(ROOT, ".env"), "utf8").match(new RegExp(`^${k}=(\\d+)`, "m"));
  return BigInt(m ? m[1]! : d);
};
const GRACE = envNum("GRACE_SECONDS", 86_400);
const DEFAULT_AFTER = envNum("DEFAULT_AFTER_SECONDS", 172_800);
const USD = 1_000_000n;
const SHIPPED_BPS = 6000, ACCEPTED_BPS = 8000;
const LIMITS = { maxPerExporter: 100_000n * USD, maxPerBuyer: 150_000n * USD, maxSingle: 100_000n * USD };
const MINTS = { FIN_A: 1_000_000n, FIN_B: 500_000n, BUYER: 2_000_000n } as const;

const prev = loadDeployments();
if (prev?.contracts.BuyerProgram && !process.argv.includes("--force")) {
  console.error("v2 already deployed (BuyerProgram in deployments/diana.json); use --force to redeploy");
  process.exit(1);
}
execSync("forge build", { cwd: `${ROOT}/contracts`, stdio: "ignore" });
const relayer = await keysOf("RELAYER");
const [finA, finB, buyer, auditor] = await Promise.all((["FIN_A", "FIN_B", "BUYER", "AUDITOR"] as const).map(keysOf));
const log = (o: unknown) => console.log(JSON.stringify(o, (_, v) => (typeof v === "bigint" ? v.toString() : v)));

// 12 creations + 6 wires + 3 mints = 21 txs, each ≤ 4M gas, at the real fee cap.
const { maxFeePerGas } = await fees();
const window = await openWindow(relayer, { blocks: 900, maxTxs: 24, maxValueUqor: windowValueUqor(Array(24).fill(4_000_000n), maxFeePerGas) });
log({ step: "window", ...window });

const A = (n: string) => artifact(n);
const c: Record<string, ContractRecord> = {};
const mk = async (name: string, args: unknown[]) => {
  c[name] = await deploy(relayer, A(name), args);
  log({ step: name, ...c[name] });
  return c[name]!.address;
};

const token = await mk("HarbrTestUSD", []);
const kb = await mk("KeyBinding", []);
const ch = await mk("CreditHistory", [GRACE]);
const reg = await mk("ObligationRegistry", [kb, ch, DEFAULT_AFTER]);
const ob = await mk("OfferBook", [reg]);
const elig = await mk("PqHolderEligibility", []);
const pool = await mk("HarbrPoolVault", [token, elig, reg, finA.evm, [auditor.evm, finA.evm, finB.evm], LIMITS, [buyer.evm]]);
const cc = await mk("CollateralController", [token, reg, ob, ch, pool, SHIPPED_BPS, ACCEPTED_BPS]);
const prog = await mk("BuyerProgram", [token, reg, pool]);
const lb = await mk("Lockbox", [token, reg, ob, cc, prog, ch, pool]);
const dlog = await mk("DisclosureLog", [reg]);
const naive = await mk("NaiveInvoiceRegistry", []);

const wiring: Record<string, Hex> = { deployWindowTx: window.txHash as Hex };
const wire = async (label: string, name: string, to: Hex, args: unknown[]) => {
  const r = await send(relayer, to, encodeFunctionData({ abi: A(name).abi, functionName: "wire", args }));
  log({ step: label, ...r });
  if (r.status !== "success") throw new Error(`${label} failed`);
  wiring[label] = r.txHash;
};
await wire("reg.wire", "ObligationRegistry", reg, [ob, lb, prog]);
await wire("ob.wire", "OfferBook", ob, [pool]);
await wire("cc.wire", "CollateralController", cc, [lb]);
await wire("ch.wire", "CreditHistory", ch, [lb, reg]);
await wire("prog.wire", "BuyerProgram", prog, [lb]);
await wire("pool.wire", "HarbrPoolVault", pool, [cc, prog, lb]);

for (const [role, amount] of Object.entries(MINTS)) {
  const k = await keysOf(role as keyof typeof MINTS);
  const m = await send(relayer, token, encodeFunctionData({ abi: A("HarbrTestUSD").abi, functionName: "mint", args: [k.evm, amount * USD] }));
  log({ step: `mint ${role}`, ...m });
  if (m.status !== "success") throw new Error(`mint ${role} failed`);
  wiring[`mint${role}Tx`] = m.txHash;
}

// Read back wiring and typehashes; they must equal packages/pq.
const rd = (address: Hex, fn: string, out: string) =>
  pub.readContract({ address, abi: parseAbi([`function ${fn}() view returns (${out})` as string] as any), functionName: fn as never }) as Promise<any>;
const same = (a: Hex, b: Hex) => getAddress(a) === getAddress(b);
const th = (s: string) => keccak256(new TextEncoder().encode(s));
const TH: [string, Hex, string][] = [
  ["BindKey", kb, "BIND_KEY_TYPEHASH"], ["RegisterObligation", reg, "REGISTER_TYPEHASH"], ["ConfirmByBuyer", reg, "CONFIRM_BUYER_TYPEHASH"],
  ["ConfirmShipment", reg, "CONFIRM_SHIPMENT_TYPEHASH"], ["MarkDisputed", reg, "MARK_DISPUTED_TYPEHASH"], ["PostOffer", ob, "POST_OFFER_TYPEHASH"],
  ["AcceptOffer", ob, "ACCEPT_OFFER_TYPEHASH"], ["Draw", cc, "DRAW_TYPEHASH"], ["ShareHistory", ch, "SHARE_HISTORY_TYPEHASH"],
  ["CreateProgram", prog, "CREATE_PROGRAM_TYPEHASH"], ["ApprovePayables", prog, "APPROVE_PAYABLES_TYPEHASH"],
  ["RequestEarlyPayment", prog, "EARLY_PAYMENT_TYPEHASH"], ["SetRisk", pool, "SET_RISK_TYPEHASH"], ["Disclose", dlog, "DISCLOSE_TYPEHASH"],
  ["RequestFullPack", dlog, "REQUEST_FULL_TYPEHASH"],
];
const checks: Record<string, boolean> = {
  "reg.offerBook": same(await rd(reg, "offerBook", "address"), ob),
  "reg.lockbox": same(await rd(reg, "lockbox", "address"), lb),
  "reg.buyerProgram": same(await rd(reg, "buyerProgram", "address"), prog),
  "ob.pool": same(await rd(ob, "pool", "address"), pool),
  "cc.lockbox": same(await rd(cc, "lockbox", "address"), lb),
  "ch.lockbox": same(await rd(ch, "lockbox", "address"), lb),
  "ch.registry": same(await rd(ch, "registry", "address"), reg),
  "prog.lockbox": same(await rd(prog, "lockbox", "address"), lb),
  "pool.controller": same(await rd(pool, "controller", "address"), cc),
  "pool.lockbox": same(await rd(pool, "lockbox", "address"), lb),
  "pool.manager=FIN_A": same(await rd(pool, "manager", "address"), finA.evm),
  "ch.grace": (await rd(ch, "grace", "uint64")) === GRACE,
  "cc.SHIPPED": Number(await rd(cc, "SHIPPED_RATE_BPS", "uint16")) === SHIPPED_BPS,
  "cc.ACCEPTED": Number(await rd(cc, "ACCEPTED_RATE_BPS", "uint16")) === ACCEPTED_BPS,
};
for (const [name, addr, fn] of TH) checks[name] = (await rd(addr, fn, "bytes32")) === th(INTENT_TYPES[name as keyof typeof INTENT_TYPES]);
log({ step: "checks", ...checks });

const superseded = [...(prev?.superseded ?? [])];
if (prev) superseded.push({ reason: "v1 (P3–P5): replaced by v2 for change orders 8 and 9 (BindKey gained validUntil; milestones, credit history, buyer program, pool)", token: prev.token, contracts: prev.contracts, wiring: prev.wiring, deployedAt: prev.deployedAt, gitCommit: prev.gitCommit });
const d: Deployments = {
  network: "qorechain-diana",
  chainId: 9800,
  deployer: relayer.evm,
  gitCommit: execSync("git rev-parse HEAD", { cwd: ROOT }).toString().trim(),
  deployedAt: new Date().toISOString(),
  token: { symbol: "hUSD", address: token, decimals: 6, demoScale: "1 hUSD = $1 (labelled simulated test token, OPEN_QUESTIONS Q7)", simulated: true },
  contracts: c,
  wiring,
  roles: prev?.roles,
  superseded,
};
(d as any).params = { graceSeconds: GRACE.toString(), defaultAfterSeconds: DEFAULT_AFTER.toString(), shippedRateBps: SHIPPED_BPS, acceptedRateBps: ACCEPTED_BPS, poolLimits: Object.fromEntries(Object.entries(LIMITS).map(([k, v]) => [k, v.toString()])), poolManager: "FIN_A", poolCommittee: ["AUDITOR", "FIN_A", "FIN_B"], allowedBuyers: ["BUYER"] };
saveDeployments(d);
const ok = Object.values(checks).every(Boolean);
console.log(ok ? "DEPLOY V2 OK" : "DEPLOY V2 CHECKS FAILED");
process.exit(ok ? 0 : 1);
