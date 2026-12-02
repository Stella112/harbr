// v4 deploy (limitation fixes, 2 Dec 2026) on Diana (chain 9800) with the RELAYER operator key.
//   Reused unchanged from v3: HarbrTestUSD (balances kept), KeyBinding (bindings kept), PqHolderEligibility,
//   NaiveInvoiceRegistry, and the ERC-3643 infrastructure (T-REX implementations, factories, Asset Kit guard/module).
//   Redeployed (each holds an immutable registry or credit-history reference): CreditHistory, ObligationRegistry,
//   OfferBook, PoolCommittee, HarbrPoolVault, CollateralController, BuyerProgram, Lockbox, DisclosureLog.
//   v4 parameters: pool reserve 10% of income (first-loss), allowed buyers BUYER + BUYER_B, approved carrier CARRIER,
//   grace and default-after from .env (600 s each in v4, so overdue/default/write-off can be shown live).
// Scoped windows refuse contract creation (OPEN_QUESTIONS Q4), so this opens a short UNSCOPED window. Resumable.
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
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
const GRACE = envNum("GRACE_SECONDS", 600);
const DEFAULT_AFTER = envNum("DEFAULT_AFTER_SECONDS", 600);
const USD = 1_000_000n;
const SHIPPED_BPS = 6000, ACCEPTED_BPS = 8000, RESERVE_BPS = 1000;
const LIMITS = { maxPerExporter: 100_000n * USD, maxPerBuyer: 150_000n * USD, maxSingle: 100_000n * USD };

const prev = loadDeployments();
if (!prev) throw new Error("no v3 deployment to build on");
const PROGRESS = resolve(ROOT, "deployments/v4-progress.json");
if ((prev as any).version === "v4" && !existsSync(PROGRESS)) {
  console.error("v4 already deployed (deployments/diana.json)");
  process.exit(1);
}
execSync("forge build", { cwd: `${ROOT}/contracts`, stdio: "ignore" });
const relayer = await keysOf("RELAYER");
const [finA, finB, buyer, buyerB, auditor, carrier] = await Promise.all((["FIN_A", "FIN_B", "BUYER", "BUYER_B", "AUDITOR", "CARRIER"] as const).map(keysOf));
const log = (o: unknown) => console.log(JSON.stringify(o, (_, v) => (typeof v === "bigint" ? v.toString() : v)));
const { maxFeePerGas } = await fees();
const progress: Record<string, any> = existsSync(PROGRESS) ? JSON.parse(readFileSync(PROGRESS, "utf8")) : {};
const saveProgress = () => writeFileSync(PROGRESS, JSON.stringify(progress, null, 2) + "\n");

const w1 = progress["window core"] ?? (await openWindow(relayer, { blocks: 900, maxTxs: 20, maxValueUqor: windowValueUqor(Array(20).fill(5_000_000n), maxFeePerGas) }));
progress["window core"] = w1;
saveProgress();
log({ step: "window core", ...w1 });
const A = (n: string) => artifact(n);
const c: Record<string, ContractRecord> = {
  HarbrTestUSD: prev.contracts.HarbrTestUSD!, KeyBinding: prev.contracts.KeyBinding!,
  PqHolderEligibility: prev.contracts.PqHolderEligibility!, NaiveInvoiceRegistry: prev.contracts.NaiveInvoiceRegistry!,
};
const mk = async (name: string, args: unknown[]) => {
  c[name] = progress[name] ?? (await deploy(relayer, A(name), args));
  progress[name] = c[name];
  saveProgress();
  log({ step: name, ...c[name] });
  return c[name]!.address;
};
const token = c.HarbrTestUSD!.address, kb = c.KeyBinding!.address, elig = c.PqHolderEligibility!.address;
const ch = await mk("CreditHistory", [GRACE]);
const reg = await mk("ObligationRegistry", [kb, ch, DEFAULT_AFTER]);
const ob = await mk("OfferBook", [reg]);
const committee = await mk("PoolCommittee", [[auditor.evm, finA.evm, finB.evm]]);
const pool = await mk("HarbrPoolVault", [token, elig, reg, finA.evm, committee, LIMITS, [buyer.evm, buyerB.evm], [carrier.evm], RESERVE_BPS]);
const cc = await mk("CollateralController", [token, reg, ob, ch, pool, SHIPPED_BPS, ACCEPTED_BPS]);
const prog = await mk("BuyerProgram", [token, reg, pool]);
const lb = await mk("Lockbox", [token, reg, ob, cc, prog, ch, pool]);
const dlog = await mk("DisclosureLog", [reg]);

const wiring: Record<string, Hex> = { deployWindowTx: w1.txHash as Hex };
const call = async (label: string, to: Hex, name: string, fn: string, args: unknown[]) => {
  const r = progress[label] ?? (await send(relayer, to, encodeFunctionData({ abi: A(name).abi, functionName: fn, args } as never)));
  log({ step: label, ...r });
  if (r.status !== "success") throw new Error(`${label} failed`);
  progress[label] = r;
  saveProgress();
  wiring[label] = r.txHash;
  return r;
};
await call("reg.wire", reg, "ObligationRegistry", "wire", [ob, lb, prog, cc]);
await call("ob.wire", ob, "OfferBook", "wire", [pool]);
await call("cc.wire", cc, "CollateralController", "wire", [lb]);
await call("ch.wire", ch, "CreditHistory", "wire", [lb, reg, pool]);
await call("prog.wire", prog, "BuyerProgram", "wire", [lb]);
await call("pool.wire", pool, "HarbrPoolVault", "wire", [cc, prog, lb]);
await call("committee.wire", committee, "PoolCommittee", "wire", [pool]);

// ---------------------------------------------------------------- checks
const rd = (address: Hex, fn: string, out: string) =>
  pub.readContract({ address, abi: parseAbi([`function ${fn}() view returns (${out})` as string] as any), functionName: fn as never }) as Promise<any>;
const rd1 = (address: Hex, sig: string, arg: unknown) =>
  pub.readContract({ address, abi: parseAbi([sig] as any), functionName: sig.slice(9, sig.indexOf("(")) as never, args: [arg] as never }) as Promise<any>;
const same = (a: Hex, b: Hex) => getAddress(a) === getAddress(b);
const th = (s: string) => keccak256(new TextEncoder().encode(s));
const TH: [string, Hex, string][] = [
  ["RegisterObligation", reg, "REGISTER_TYPEHASH"], ["ConfirmByBuyer", reg, "CONFIRM_BUYER_TYPEHASH"], ["ConfirmShipment", reg, "CONFIRM_SHIPMENT_TYPEHASH"],
  ["MarkDisputed", reg, "MARK_DISPUTED_TYPEHASH"], ["ConfirmDelivery", reg, "CONFIRM_DELIVERY_TYPEHASH"], ["IssueCreditNote", reg, "CREDIT_NOTE_TYPEHASH"],
  ["ResolveDispute", reg, "RESOLVE_DISPUTE_TYPEHASH"], ["PostOffer", ob, "POST_OFFER_TYPEHASH"], ["AcceptOffer", ob, "ACCEPT_OFFER_TYPEHASH"],
  ["AcceptSyndicate", ob, "ACCEPT_SYNDICATE_TYPEHASH"], ["Draw", cc, "DRAW_TYPEHASH"], ["ShareHistory", ch, "SHARE_HISTORY_TYPEHASH"],
  ["CreateProgram", prog, "CREATE_PROGRAM_TYPEHASH"], ["ApprovePayables", prog, "APPROVE_PAYABLES_TYPEHASH"],
  ["RequestEarlyPayment", prog, "EARLY_PAYMENT_TYPEHASH"], ["SetRisk", committee, "SET_RISK_TYPEHASH"], ["SetCarriers", committee, "SET_CARRIERS_TYPEHASH"],
  ["Disclose", dlog, "DISCLOSE_TYPEHASH"], ["RequestFullPack", dlog, "REQUEST_FULL_TYPEHASH"], ["BindKey", kb, "BIND_KEY_TYPEHASH"],
];
const checks: Record<string, boolean> = {
  "reg.controller": same(await rd(reg, "controller", "address"), cc),
  "reg.lockbox": same(await rd(reg, "lockbox", "address"), lb),
  "ob.pool": same(await rd(ob, "pool", "address"), pool),
  "pool.committee": same(await rd(pool, "committee", "address"), committee),
  "committee.pool": same(await rd(committee, "pool", "address"), pool),
  "pool.controller": same(await rd(pool, "controller", "address"), cc),
  "ch.lockbox": same(await rd(ch, "lockbox", "address"), lb),
  "ch.allowList": same(await rd(ch, "allowList", "address"), pool),
  "prog.lockbox": same(await rd(prog, "lockbox", "address"), lb),
  "pool.reserveBps=1000": Number(await rd(pool, "reserveBps", "uint16")) === RESERVE_BPS,
  "pool.allowedBuyer(BUYER)": await rd1(pool, "function allowedBuyer(address) view returns (bool)", buyer.evm),
  "pool.allowedBuyer(BUYER_B)": await rd1(pool, "function allowedBuyer(address) view returns (bool)", buyerB.evm),
  "pool.allowedCarrier(CARRIER)": await rd1(pool, "function allowedCarrier(address) view returns (bool)", carrier.evm),
  [`ch.grace=${GRACE}`]: BigInt(await rd(ch, "grace", "uint64")) === GRACE,
  [`reg.defaultAfter=${DEFAULT_AFTER}`]: BigInt(await rd(reg, "defaultAfter", "uint64")) === DEFAULT_AFTER,
};
for (const [name, addr, fn] of TH) checks[name] = (await rd(addr, fn, "bytes32")) === th(INTENT_TYPES[name as keyof typeof INTENT_TYPES]);
log({ step: "checks", ...checks });

const superseded = [...(prev.superseded ?? [])];
superseded.push({ reason: "v3 (2 Dec): replaced by v4 for the limitation fixes (split-invoice and IRN uniqueness, Tier 1 wash-trading guard, approved carriers, first-loss pool reserve)", contracts: prev.contracts, wiring: prev.wiring, deployedAt: prev.deployedAt, gitCommit: prev.gitCommit });
const roles = { ...(prev.roles as any) };
const d: Deployments = {
  network: "qorechain-diana", chainId: 9800, deployer: relayer.evm,
  gitCommit: execSync("git rev-parse HEAD", { cwd: ROOT }).toString().trim(),
  deployedAt: new Date().toISOString(),
  token: prev.token, contracts: c, wiring, roles, superseded,
};
(d as any).version = "v4";
(d as any).params = {
  ...(prev as any).params, graceSeconds: GRACE.toString(), defaultAfterSeconds: DEFAULT_AFTER.toString(),
  allowedBuyers: ["BUYER", "BUYER_B"], approvedCarriers: ["CARRIER"], poolReserveBps: RESERVE_BPS, poolCommitteeContract: committee,
};
(d as any).erc3643 = (prev as any).erc3643;
const ok = Object.values(checks).every(Boolean);
if (ok) {
  saveDeployments(d);
  execSync("rm -f deployments/v4-progress.json", { cwd: ROOT });
}
console.log(ok ? "DEPLOY V4 OK" : "DEPLOY V4 CHECKS FAILED (diana.json NOT updated; progress kept)");
process.exit(ok ? 0 : 1);
