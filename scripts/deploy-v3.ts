// v3 deploy (description 5.9 / change orders 9.5, 9.6 / §8.5) on Diana (chain 9800) with the RELAYER operator key.
//   Reused unchanged from v2: HarbrTestUSD (balances kept), KeyBinding (bindings kept), PqHolderEligibility,
//   NaiveInvoiceRegistry.
//   Redeployed: CreditHistory, ObligationRegistry, OfferBook, PoolCommittee, HarbrPoolVault, CollateralController,
//   BuyerProgram, Lockbox, DisclosureLog.
//   ERC-3643 infrastructure (once): the T-REX v4.1.6 implementations + factories and the Asset Kit hybrid-holder guard
//   and module, from erc3643/out (unmodified GPL-3.0 / Apache-2.0 code; see erc3643/LICENSE-NOTICE.md). Per-receivable
//   token suites are deployed by scripts/participation.ts.
// Scoped windows refuse contract creation (OPEN_QUESTIONS Q4), so this opens short UNSCOPED windows.
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { encodeFunctionData, keccak256, parseAbi, getAddress, type Hex, type Abi } from "viem";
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

const prev = loadDeployments();
if (!prev) throw new Error("no v2 deployment to build on");
if (prev.contracts.PoolCommittee && !process.argv.includes("--force")) {
  console.error("v3 already deployed (PoolCommittee in deployments/diana.json); use --force to redeploy");
  process.exit(1);
}
execSync("forge build", { cwd: `${ROOT}/contracts`, stdio: "ignore" });
execSync("forge build", { cwd: `${ROOT}/erc3643`, stdio: "ignore" });
const relayer = await keysOf("RELAYER");
const [finA, finB, buyer, auditor] = await Promise.all((["FIN_A", "FIN_B", "BUYER", "AUDITOR"] as const).map(keysOf));
const log = (o: unknown) => console.log(JSON.stringify(o, (_, v) => (typeof v === "bigint" ? v.toString() : v)));
const { maxFeePerGas } = await fees();
// Resumable: every finished step is recorded in deployments/v3-progress.json and skipped on a rerun.
const PROGRESS = resolve(ROOT, "deployments/v3-progress.json");
const progress: Record<string, any> = existsSync(PROGRESS) ? JSON.parse(readFileSync(PROGRESS, "utf8")) : {};
const saveProgress = () => writeFileSync(PROGRESS, JSON.stringify(progress, null, 2) + "\n");

// ---------------------------------------------------------------- HARBR v3 core
const w1 = progress["window core"] ?? (await openWindow(relayer, { blocks: 900, maxTxs: 20, maxValueUqor: windowValueUqor(Array(20).fill(4_000_000n), maxFeePerGas) }));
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
const pool = await mk("HarbrPoolVault", [token, elig, reg, finA.evm, committee, LIMITS, [buyer.evm]]);
const cc = await mk("CollateralController", [token, reg, ob, ch, pool, SHIPPED_BPS, ACCEPTED_BPS]);
const prog = await mk("BuyerProgram", [token, reg, pool]);
const lb = await mk("Lockbox", [token, reg, ob, cc, prog, ch, pool]);
const dlog = await mk("DisclosureLog", [reg]);

const wiring: Record<string, Hex> = { deployWindowTx: w1.txHash as Hex };
const call = async (label: string, to: Hex, abi: Abi, fn: string, args: unknown[]) => {
  const r = progress[label] ?? (await send(relayer, to, encodeFunctionData({ abi, functionName: fn, args } as never)));
  log({ step: label, ...r });
  if (r.status !== "success") throw new Error(`${label} failed`);
  progress[label] = r;
  saveProgress();
  wiring[label] = r.txHash;
  return r;
};
await call("reg.wire", reg, A("ObligationRegistry").abi, "wire", [ob, lb, prog, cc]);
await call("ob.wire", ob, A("OfferBook").abi, "wire", [pool]);
await call("cc.wire", cc, A("CollateralController").abi, "wire", [lb]);
await call("ch.wire", ch, A("CreditHistory").abi, "wire", [lb, reg]);
await call("prog.wire", prog, A("BuyerProgram").abi, "wire", [lb]);
await call("pool.wire", pool, A("HarbrPoolVault").abi, "wire", [cc, prog, lb]);
await call("committee.wire", committee, A("PoolCommittee").abi, "wire", [pool]);

// ---------------------------------------------------------------- ERC-3643 infrastructure (T-REX via the Asset Kit)
const E = (file: string, name: string) => {
  const j = JSON.parse(readFileSync(resolve(ROOT, `erc3643/out/${file}/${name}.json`), "utf8"));
  return { abi: j.abi as Abi, bytecode: j.bytecode.object as Hex };
};
const w2 = progress["window erc3643"] ?? (await openWindow(relayer, { blocks: 900, maxTxs: 20, maxValueUqor: windowValueUqor(Array(20).fill(12_000_000n), maxFeePerGas) }));
progress["window erc3643"] = w2;
saveProgress();
log({ step: "window erc3643", ...w2 });
wiring.erc3643WindowTx = w2.txHash as Hex;
const t: Record<string, ContractRecord> = {};
const mkE = async (key: string, file: string, name: string, args: unknown[], gas?: bigint) => {
  t[key] = progress[`erc3643 ${key}`] ?? (await deploy(relayer, E(file, name), args, gas));
  progress[`erc3643 ${key}`] = t[key];
  saveProgress();
  log({ step: `erc3643 ${key}`, ...t[key] });
  return t[key]!.address;
};
const impls = {
  tokenImplementation: await mkE("TokenImpl", "Token.sol", "Token", []),
  ctrImplementation: await mkE("ClaimTopicsRegistryImpl", "ClaimTopicsRegistry.sol", "ClaimTopicsRegistry", []),
  irImplementation: await mkE("IdentityRegistryImpl", "IdentityRegistry.sol", "IdentityRegistry", []),
  irsImplementation: await mkE("IdentityRegistryStorageImpl", "IdentityRegistryStorage.sol", "IdentityRegistryStorage", []),
  tirImplementation: await mkE("TrustedIssuersRegistryImpl", "TrustedIssuersRegistry.sol", "TrustedIssuersRegistry", []),
  mcImplementation: await mkE("ModularComplianceImpl", "ModularCompliance.sol", "ModularCompliance", []),
};
const ia = await mkE("TREXImplementationAuthority", "TREXImplementationAuthority.sol", "TREXImplementationAuthority", [true, "0x0000000000000000000000000000000000000000", "0x0000000000000000000000000000000000000000"]);
await call("erc3643 addAndUseTREXVersion", ia, E("TREXImplementationAuthority.sol", "TREXImplementationAuthority").abi, "addAndUseTREXVersion", [{ major: 4, minor: 1, patch: 6 }, impls]);
const idImpl = await mkE("IdentityImpl", "Identity.sol", "Identity", [relayer.evm, true]);
const idIa = await mkE("IdentityImplementationAuthority", "ImplementationAuthority.sol", "ImplementationAuthority", [idImpl]);
const idFactory = await mkE("IdFactory", "IdFactory.sol", "IdFactory", [idIa]);
const factory = await mkE("TREXFactory", "TREXFactory.sol", "TREXFactory", [ia, idFactory], 12_000_000n);
await call("erc3643 addTokenFactory", idFactory, E("IdFactory.sol", "IdFactory").abi, "addTokenFactory", [factory]);
const guard = await mkE("HybridHolderGuard", "QoreChainHybridHolderGuard.sol", "QoreChainHybridHolderGuard", [relayer.evm]);
await mkE("HybridHolderModule", "QoreChainHybridHolderModule.sol", "QoreChainHybridHolderModule", [guard]);

// ---------------------------------------------------------------- checks
const rd = (address: Hex, fn: string, out: string) =>
  pub.readContract({ address, abi: parseAbi([`function ${fn}() view returns (${out})` as string] as any), functionName: fn as never }) as Promise<any>;
const same = (a: Hex, b: Hex) => getAddress(a) === getAddress(b);
const th = (s: string) => keccak256(new TextEncoder().encode(s));
const TH: [string, Hex, string][] = [
  ["RegisterObligation", reg, "REGISTER_TYPEHASH"], ["ConfirmByBuyer", reg, "CONFIRM_BUYER_TYPEHASH"], ["ConfirmShipment", reg, "CONFIRM_SHIPMENT_TYPEHASH"],
  ["MarkDisputed", reg, "MARK_DISPUTED_TYPEHASH"], ["ConfirmDelivery", reg, "CONFIRM_DELIVERY_TYPEHASH"], ["IssueCreditNote", reg, "CREDIT_NOTE_TYPEHASH"],
  ["ResolveDispute", reg, "RESOLVE_DISPUTE_TYPEHASH"], ["PostOffer", ob, "POST_OFFER_TYPEHASH"], ["AcceptOffer", ob, "ACCEPT_OFFER_TYPEHASH"],
  ["AcceptSyndicate", ob, "ACCEPT_SYNDICATE_TYPEHASH"], ["Draw", cc, "DRAW_TYPEHASH"], ["ShareHistory", ch, "SHARE_HISTORY_TYPEHASH"],
  ["CreateProgram", prog, "CREATE_PROGRAM_TYPEHASH"], ["ApprovePayables", prog, "APPROVE_PAYABLES_TYPEHASH"],
  ["RequestEarlyPayment", prog, "EARLY_PAYMENT_TYPEHASH"], ["SetRisk", committee, "SET_RISK_TYPEHASH"], ["Disclose", dlog, "DISCLOSE_TYPEHASH"],
  ["RequestFullPack", dlog, "REQUEST_FULL_TYPEHASH"], ["BindKey", kb, "BIND_KEY_TYPEHASH"],
];
const checks: Record<string, boolean> = {
  "reg.controller": same(await rd(reg, "controller", "address"), cc),
  "reg.lockbox": same(await rd(reg, "lockbox", "address"), lb),
  "ob.pool": same(await rd(ob, "pool", "address"), pool),
  "pool.committee": same(await rd(pool, "committee", "address"), committee),
  "committee.pool": same(await rd(committee, "pool", "address"), pool),
  "pool.controller": same(await rd(pool, "controller", "address"), cc),
  "ch.lockbox": same(await rd(ch, "lockbox", "address"), lb),
  "prog.lockbox": same(await rd(prog, "lockbox", "address"), lb),
  "trex.idFactory.isTokenFactory": (await pub.readContract({ address: idFactory, abi: parseAbi(["function isTokenFactory(address) view returns (bool)"]), functionName: "isTokenFactory", args: [factory] })) as boolean,
};
for (const [name, addr, fn] of TH) checks[name] = (await rd(addr, fn, "bytes32")) === th(INTENT_TYPES[name as keyof typeof INTENT_TYPES]);
log({ step: "checks", ...checks });

const superseded = [...(prev.superseded ?? [])];
superseded.push({ reason: "v2 (1 Dec): replaced by v3 for description 5.9 (delivery, credit notes, dispute resolution, syndication, PoolCommittee, ERC-3643)", contracts: prev.contracts, wiring: prev.wiring, deployedAt: prev.deployedAt, gitCommit: prev.gitCommit });
const d: Deployments = {
  network: "qorechain-diana", chainId: 9800, deployer: relayer.evm,
  gitCommit: execSync("git rev-parse HEAD", { cwd: ROOT }).toString().trim(),
  deployedAt: new Date().toISOString(),
  token: prev.token, contracts: c, wiring, roles: prev.roles, superseded,
};
(d as any).params = { ...(prev as any).params, poolCommittee: ["AUDITOR", "FIN_A", "FIN_B"], poolCommitteeContract: committee };
(d as any).erc3643 = { note: "T-REX v4.1.6 + ONCHAINID (GPL-3.0, unmodified) and Asset Kit guard/module (Apache-2.0), via erc3643/lib/qorechain-asset-kit @7b12e4d", contracts: t };
saveDeployments(d);
const ok = Object.values(checks).every(Boolean);
console.log(ok ? "DEPLOY V3 OK" : "DEPLOY V3 CHECKS FAILED");
process.exit(ok ? 0 : 1);
