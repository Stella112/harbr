// P3 step 3: deploy and wire the six HARBR contracts on Diana (chain 9800) with the RELAYER operator key.
// Scoped windows refuse contract creation (Q4), so this opens a short UNSCOPED window just for the deploy.
// Refuses to redeploy if deployments/diana.json exists (pass --force to override deliberately).
import { execSync } from "node:child_process";
import { encodeFunctionData, keccak256, parseAbi, type Hex } from "viem";
import { INTENT_TYPES } from "@harbr/pq";
import { keysOf, NET, ROOT } from "./lib/env.ts";
import { openWindow, deploy, send, pub } from "./lib/evm.ts";
import { artifact, loadDeployments, saveDeployments, type Deployments } from "./lib/deployments.ts";

if (loadDeployments() && !process.argv.includes("--force")) {
  console.error("deployments/diana.json exists; refusing to redeploy (use --force)");
  process.exit(1);
}
execSync("forge build", { cwd: `${ROOT}/contracts`, stdio: "ignore" });
const relayer = await keysOf("RELAYER");
const log = (o: unknown) => console.log(JSON.stringify(o));

// 5 creations + 2 wires. maxValue covers gas: ~5 × 2.5M + 2 × 100k gas at 112.5 gwei ≈ 1.43 QOR → cap 3 QOR.
const window = await openWindow(relayer, { blocks: 600, maxTxs: 10, maxValueUqor: 3_000_000 });
log({ step: "window", ...window });

const KB = artifact("KeyBinding"), REG = artifact("ObligationRegistry"), OB = artifact("OfferBook");
const CC = artifact("CollateralController"), LB = artifact("Lockbox");
const kb = await deploy(relayer, KB, []);
log({ step: "KeyBinding", ...kb });
const reg = await deploy(relayer, REG, [kb.address]);
log({ step: "ObligationRegistry", ...reg });
const ob = await deploy(relayer, OB, [reg.address]);
log({ step: "OfferBook", ...ob });
const cc = await deploy(relayer, CC, [NET.fusd, reg.address, ob.address]);
log({ step: "CollateralController", ...cc });
const lb = await deploy(relayer, LB, [NET.fusd, reg.address, ob.address, cc.address]);
log({ step: "Lockbox", ...lb });

const w1 = await send(relayer, reg.address, encodeFunctionData({ abi: REG.abi, functionName: "wire", args: [ob.address, lb.address] }));
log({ step: "reg.wire", ...w1 });
const w2 = await send(relayer, cc.address, encodeFunctionData({ abi: CC.abi, functionName: "wire", args: [lb.address] }));
log({ step: "cc.wire", ...w2 });
if (w1.status !== "success" || w2.status !== "success") throw new Error("wiring failed");

// Read back wiring and the typehashes; they must equal packages/pq.
const read = (address: Hex, sig: string) =>
  pub.readContract({ address, abi: parseAbi([`function ${sig} view returns (${sig.startsWith("token") || sig.startsWith("lockbox") || sig.startsWith("offerBook") || sig.startsWith("keyBinding") || sig.startsWith("registry") ? "address" : "bytes32"})` as string] as any), functionName: sig.replace("()", "") as never }) as Promise<Hex>;
const checks = {
  "reg.offerBook": (await read(reg.address, "offerBook()")).toLowerCase() === ob.address.toLowerCase(),
  "reg.lockbox": (await read(reg.address, "lockbox()")).toLowerCase() === lb.address.toLowerCase(),
  "reg.keyBinding": (await read(reg.address, "keyBinding()")).toLowerCase() === kb.address.toLowerCase(),
  "cc.lockbox": (await read(cc.address, "lockbox()")).toLowerCase() === lb.address.toLowerCase(),
  "cc.token": (await read(cc.address, "token()")).toLowerCase() === NET.fusd.toLowerCase(),
  "lb.token": (await read(lb.address, "token()")).toLowerCase() === NET.fusd.toLowerCase(),
  BindKey: (await read(kb.address, "BIND_KEY_TYPEHASH()")) === keccak256(Buffer.from(INTENT_TYPES.BindKey)),
  RegisterObligation: (await read(reg.address, "REGISTER_TYPEHASH()")) === keccak256(Buffer.from(INTENT_TYPES.RegisterObligation)),
  ConfirmByBuyer: (await read(reg.address, "CONFIRM_BUYER_TYPEHASH()")) === keccak256(Buffer.from(INTENT_TYPES.ConfirmByBuyer)),
  ConfirmShipment: (await read(reg.address, "CONFIRM_SHIPMENT_TYPEHASH()")) === keccak256(Buffer.from(INTENT_TYPES.ConfirmShipment)),
  MarkDisputed: (await read(reg.address, "MARK_DISPUTED_TYPEHASH()")) === keccak256(Buffer.from(INTENT_TYPES.MarkDisputed)),
  PostOffer: (await read(ob.address, "POST_OFFER_TYPEHASH()")) === keccak256(Buffer.from(INTENT_TYPES.PostOffer)),
  AcceptOffer: (await read(ob.address, "ACCEPT_OFFER_TYPEHASH()")) === keccak256(Buffer.from(INTENT_TYPES.AcceptOffer)),
  Draw: (await read(cc.address, "DRAW_TYPEHASH()")) === keccak256(Buffer.from(INTENT_TYPES.Draw)),
};
log({ step: "checks", ...checks });

const d: Deployments = {
  network: "qorechain-diana",
  chainId: 9800,
  deployer: relayer.evm,
  gitCommit: execSync("git rev-parse HEAD", { cwd: ROOT }).toString().trim(),
  deployedAt: new Date().toISOString(),
  token: { symbol: "fUSD", address: NET.fusd, decimals: 6, demoScale: "1 fUSD = $1,000 of the worked example (OPEN_QUESTIONS Q3)" },
  contracts: { KeyBinding: kb, ObligationRegistry: reg, OfferBook: ob, CollateralController: cc, Lockbox: lb },
  wiring: { deployWindowTx: window.txHash as Hex, registryWireTx: w1.txHash, controllerWireTx: w2.txHash },
};
saveDeployments(d);
const ok = Object.values(checks).every(Boolean);
console.log(ok ? "DEPLOY OK" : "DEPLOY CHECKS FAILED");
process.exit(ok ? 0 : 1);
