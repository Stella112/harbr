// P3 step 4a: bind each party's ML-KEM-1024 key hash to its ML-DSA-87 identity in KeyBinding.
// Each party signs BindKey client-side; RELAYER submits through a window scoped to [KeyBinding]
// (spike S6: precompiles work inside a scoped window). Idempotent: skips parties already bound to this key.
import { parseAbi, type Hex } from "viem";
import { fetchEvmWindow } from "@qorechain/sdk";
import { kemKeyHash } from "@harbr/pq";
import { PARTIES, keysOf, NET } from "./lib/env.ts";
import { openWindow, send, pub } from "./lib/evm.ts";
import { bindCalldata, deployed } from "./lib/intents.ts";
import { saveDeployments } from "./lib/deployments.ts";

const d = deployed();
const kb = d.contracts.KeyBinding!.address;
const relayer = await keysOf("RELAYER");
const isBound = (party: Hex, kem: Hex) =>
  pub.readContract({ address: kb, abi: parseAbi(["function isBound(address,bytes32) view returns (bool)"]), functionName: "isBound", args: [party, kem] });

// One scoped window for the binds and the live PQAuth test: 12 txs, ≤ 1 QOR of gas (≈0.045 QOR per bind).
const w = await fetchEvmWindow({ rest: NET.rest, address: relayer.cosmos });
const scoped = (w as any).allowedTargets?.map((a: string) => a.toLowerCase()) ?? [];
if (!w.live || w.remainingTxs < 9n || scoped.length !== 1 || scoped[0] !== kb.toLowerCase()) {
  console.log(JSON.stringify({ step: "window", ...(await openWindow(relayer, { blocks: 900, maxTxs: 12, maxValueUqor: 1_000_000, allowedTargets: [kb] })) }));
}

const roles: Record<string, unknown> = { ...(d.roles ?? {}) };
for (const role of PARTIES) {
  const k = await keysOf(role);
  const kem = kemKeyHash(k.seal.mlkemPublicKey);
  if (await isBound(k.evm, kem)) {
    console.log(JSON.stringify({ role, bound: "already" }));
    continue;
  }
  const c = await bindCalldata(k);
  const r = await send(relayer, c.to, c.data());
  const ok = r.status === "success" && (await isBound(k.evm, kem));
  roles[role] = { ...(roles[role] as object), qor1: k.cosmos, evm: k.evm, kemKeyHash: kem, bindTx: r.txHash, bindGasUsed: r.gasUsed };
  console.log(JSON.stringify({ role, ...r, isBound: ok }));
  if (!ok) throw new Error(`bind failed for ${role}`);
}
saveDeployments({ ...d, roles });

const outsider = await keysOf("OUTSIDER");
const hasBinding = (a: Hex) => pub.readContract({ address: kb, abi: parseAbi(["function hasBinding(address) view returns (bool)"]), functionName: "hasBinding", args: [a] });
const all = await Promise.all(PARTIES.map(async (r) => [r, await hasBinding((await keysOf(r)).evm)] as const));
console.log(JSON.stringify({ hasBinding: Object.fromEntries(all), OUTSIDER: await hasBinding(outsider.evm) }));
const ok = all.every(([, b]) => b) && !(await hasBinding(outsider.evm));
console.log(ok ? "BINDINGS OK" : "BINDINGS FAILED");
process.exit(ok ? 0 : 1);
