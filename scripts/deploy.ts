// Deploy and wire HARBR on Diana (chain 9800) with the RELAYER operator key, settling in the labelled
// HarbrTestUSD (hUSD, 6 decimals, 1 hUSD = $1) because faucet fUSD cannot be converted to ERC-20 (Q7).
// Scoped windows refuse contract creation (Q4), so this opens a short UNSCOPED window for the deploy.
//   default:            refuse if deployments/diana.json exists
//   --reuse-keybinding: keep the existing KeyBinding (and every party's on-chain binding); redeploy hUSD,
//                       ObligationRegistry, OfferBook, CollateralController, Lockbox; archive the old record.
// Then mints demo hUSD: FIN_A 200,000 (pre-funds the $80,000 advance) and BUYER 200,000 (pays $100,000).
import { execSync } from "node:child_process";
import { encodeFunctionData, keccak256, parseAbi, getAddress, type Hex } from "viem";
import { INTENT_TYPES } from "@harbr/pq";
import { keysOf, ROOT } from "./lib/env.ts";
import { openWindow, deploy, send, pub, fees, windowValueUqor } from "./lib/evm.ts";
import { artifact, loadDeployments, saveDeployments, type Deployments, type ContractRecord } from "./lib/deployments.ts";

const reuseKb = process.argv.includes("--reuse-keybinding");
const prev = loadDeployments();
if (prev && !reuseKb && !process.argv.includes("--force")) {
  console.error("deployments/diana.json exists; use --reuse-keybinding (keeps bindings) or --force");
  process.exit(1);
}
execSync("forge build", { cwd: `${ROOT}/contracts`, stdio: "ignore" });
const relayer = await keysOf("RELAYER");
const log = (o: unknown) => console.log(JSON.stringify(o));
const MINT = 200_000n * 1_000_000n; // 200,000 hUSD

// Up to 6 creations + 2 wires + 2 mints, each ≤ 2.5M gas, at the real fee cap; window value sized from that.
const { maxFeePerGas } = await fees();
const window = await openWindow(relayer, {
  blocks: 600, maxTxs: 10, maxValueUqor: windowValueUqor(Array(10).fill(2_500_000n), maxFeePerGas),
});
log({ step: "window", ...window });

const USD = artifact("HarbrTestUSD"), KB = artifact("KeyBinding"), REG = artifact("ObligationRegistry");
const OB = artifact("OfferBook"), CC = artifact("CollateralController"), LB = artifact("Lockbox");

const token = await deploy(relayer, USD, []);
log({ step: "HarbrTestUSD", ...token });
let kb: ContractRecord;
if (reuseKb) {
  if (!prev?.contracts.KeyBinding) throw new Error("no KeyBinding to reuse");
  kb = prev.contracts.KeyBinding;
  log({ step: "KeyBinding (reused)", address: kb.address });
} else {
  kb = await deploy(relayer, KB, []);
  log({ step: "KeyBinding", ...kb });
}
const reg = await deploy(relayer, REG, [kb.address]);
log({ step: "ObligationRegistry", ...reg });
const ob = await deploy(relayer, OB, [reg.address]);
log({ step: "OfferBook", ...ob });
const cc = await deploy(relayer, CC, [token.address, reg.address, ob.address]);
log({ step: "CollateralController", ...cc });
const lb = await deploy(relayer, LB, [token.address, reg.address, ob.address, cc.address]);
log({ step: "Lockbox", ...lb });

const w1 = await send(relayer, reg.address, encodeFunctionData({ abi: REG.abi, functionName: "wire", args: [ob.address, lb.address] }));
log({ step: "reg.wire", ...w1 });
const w2 = await send(relayer, cc.address, encodeFunctionData({ abi: CC.abi, functionName: "wire", args: [lb.address] }));
log({ step: "cc.wire", ...w2 });
if (w1.status !== "success" || w2.status !== "success") throw new Error("wiring failed");

const mints: Record<string, Hex> = {};
for (const role of ["FIN_A", "BUYER"] as const) {
  const k = await keysOf(role);
  const m = await send(relayer, token.address, encodeFunctionData({ abi: USD.abi, functionName: "mint", args: [k.evm, MINT] }));
  log({ step: `mint ${role}`, ...m });
  if (m.status !== "success") throw new Error(`mint ${role} failed`);
  mints[role] = m.txHash;
}

// Read back wiring, token and typehashes; they must equal packages/pq.
const rd = (address: Hex, fn: string, out: "address" | "bytes32" | "uint256") =>
  pub.readContract({ address, abi: parseAbi([`function ${fn}() view returns (${out})` as string] as any), functionName: fn as never }) as Promise<any>;
const same = (a: Hex, b: Hex) => getAddress(a) === getAddress(b);
const th = (s: string) => keccak256(new TextEncoder().encode(s));
const fin = await keysOf("FIN_A"), buyer = await keysOf("BUYER");
const bal = (a: Hex) => pub.readContract({ address: token.address, abi: USD.abi, functionName: "balanceOf", args: [a] }) as Promise<bigint>;
const checks = {
  "reg.keyBinding": same(await rd(reg.address, "keyBinding", "address"), kb.address),
  "reg.offerBook": same(await rd(reg.address, "offerBook", "address"), ob.address),
  "reg.lockbox": same(await rd(reg.address, "lockbox", "address"), lb.address),
  "cc.lockbox": same(await rd(cc.address, "lockbox", "address"), lb.address),
  "cc.token": same(await rd(cc.address, "token", "address"), token.address),
  "lb.token": same(await rd(lb.address, "token", "address"), token.address),
  BindKey: (await rd(kb.address, "BIND_KEY_TYPEHASH", "bytes32")) === th(INTENT_TYPES.BindKey),
  RegisterObligation: (await rd(reg.address, "REGISTER_TYPEHASH", "bytes32")) === th(INTENT_TYPES.RegisterObligation),
  ConfirmByBuyer: (await rd(reg.address, "CONFIRM_BUYER_TYPEHASH", "bytes32")) === th(INTENT_TYPES.ConfirmByBuyer),
  ConfirmShipment: (await rd(reg.address, "CONFIRM_SHIPMENT_TYPEHASH", "bytes32")) === th(INTENT_TYPES.ConfirmShipment),
  MarkDisputed: (await rd(reg.address, "MARK_DISPUTED_TYPEHASH", "bytes32")) === th(INTENT_TYPES.MarkDisputed),
  PostOffer: (await rd(ob.address, "POST_OFFER_TYPEHASH", "bytes32")) === th(INTENT_TYPES.PostOffer),
  AcceptOffer: (await rd(ob.address, "ACCEPT_OFFER_TYPEHASH", "bytes32")) === th(INTENT_TYPES.AcceptOffer),
  Draw: (await rd(cc.address, "DRAW_TYPEHASH", "bytes32")) === th(INTENT_TYPES.Draw),
  "hUSD FIN_A": (await bal(fin.evm)) >= MINT,
  "hUSD BUYER": (await bal(buyer.evm)) >= MINT,
};
log({ step: "checks", ...checks });

const superseded = [...(prev?.superseded ?? [])];
if (prev) superseded.push({ reason: "faucet fUSD not convertible to ERC-20 (OPEN_QUESTIONS Q7); redeployed on HarbrTestUSD", token: prev.token, contracts: prev.contracts, wiring: prev.wiring, deployedAt: prev.deployedAt });
const d: Deployments = {
  network: "qorechain-diana",
  chainId: 9800,
  deployer: relayer.evm,
  gitCommit: execSync("git rev-parse HEAD", { cwd: ROOT }).toString().trim(),
  deployedAt: new Date().toISOString(),
  token: { symbol: "hUSD", address: token.address, decimals: 6, demoScale: "1 hUSD = $1 (labelled simulated test token, OPEN_QUESTIONS Q7)", simulated: true },
  contracts: { HarbrTestUSD: token, KeyBinding: kb, ObligationRegistry: reg, OfferBook: ob, CollateralController: cc, Lockbox: lb },
  wiring: { deployWindowTx: window.txHash as Hex, registryWireTx: w1.txHash, controllerWireTx: w2.txHash, mintFinATx: mints.FIN_A!, mintBuyerTx: mints.BUYER! },
  roles: prev?.roles,
  superseded,
};
saveDeployments(d);
const ok = Object.values(checks).every(Boolean);
console.log(ok ? "DEPLOY OK" : "DEPLOY CHECKS FAILED");
process.exit(ok ? 0 : 1);
