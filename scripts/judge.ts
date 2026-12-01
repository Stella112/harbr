// npm run judge (change order 8.4): checks HARBR's claims against the LIVE chain and vault and prints PASS/FAIL.
// Needs no keys and no .env: it reads deployments/diana.json and the latest deployments/demo-runs/*.json from the repo,
// then verifies everything on QoreChain Diana itself. Every refusal is re-proved by replaying the recorded call with
// eth_call at the block before it was mined (historical state) and decoding the custom error.
//   VAULT_URL (default http://localhost:8787, or the hosted /vault) · RUN=<id> to pick a demo run
import { readFileSync, readdirSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { getAddress, keccak256, toHex, type Hex } from "viem";
import { generateSealKeys } from "@qorechain/qoreseal";
import { INTENT_TYPES } from "@harbr/pq";
import { verifyEnvelope, openDoc } from "@harbr/seal";
import { publicClient as pub, ABIS, decodeHarbrError, decodeHarbrEvents } from "@harbr/chain";

const ROOT = resolve(import.meta.dirname, "..");
const VAULT = process.env.VAULT_URL ?? "http://localhost:8787";
const d = JSON.parse(readFileSync(resolve(ROOT, "deployments/diana.json"), "utf8"));
const runsDir = resolve(ROOT, "deployments/demo-runs");
const runFile = process.env.RUN
  ? `${process.env.RUN}.json`
  : readdirSync(runsDir).filter((f) => f.endsWith(".json") && !f.includes("-ui")).map((f) => ({ f, t: statSync(resolve(runsDir, f)).mtimeMs }))
      .filter(({ f }) => JSON.parse(readFileSync(resolve(runsDir, f), "utf8")).version === "v2").sort((a, b) => b.t - a.t)[0]?.f;
if (!runFile) throw new Error("no v2 demo run in deployments/demo-runs");
const run = JSON.parse(readFileSync(resolve(runsDir, runFile), "utf8"));
const USD = 1_000_000n;

let pass = 0, fail = 0;
const check = (name: string, ok: boolean, detail = "") => {
  ok ? pass++ : fail++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
};
const safe = async (name: string, f: () => Promise<void>) => {
  try {
    await f();
  } catch (e) {
    check(name, false, (e as Error).message.slice(0, 200));
  }
};
const C = (n: string) => getAddress(d.contracts[n].address) as Hex;
const rd = <T>(n: string, fn: string, args: unknown[] = []) => pub.readContract({ address: C(n), abi: ABIS[n === "PqHolderEligibility" ? "KeyBinding" : n]!, functionName: fn, args } as never) as Promise<T>;

/** Mined as a revert, and replaying it on the state just before reproduces `want` (decoded custom error). */
async function revertProof(name: string, hash: Hex | undefined, want: (err: string) => boolean) {
  await safe(name, async () => {
    if (!hash) throw new Error("no tx hash in the run record");
    const [tx, rc] = await Promise.all([pub.getTransaction({ hash }), pub.getTransactionReceipt({ hash })]);
    let err = "";
    try {
      await pub.call({ account: tx.from, to: tx.to!, data: tx.input, gas: tx.gas, blockNumber: rc.blockNumber - 1n });
      err = "(no revert on replay)";
    } catch (e: any) {
      err = decodeHarbrError(e?.cause?.data ?? e?.data ?? e?.cause?.cause?.data) ?? String(e?.shortMessage ?? e);
    }
    check(name, rc.status === "reverted" && want(err), `${hash} · mined ${rc.status} at block ${rc.blockNumber} · replay → ${err}`);
  });
}
async function events(hash: Hex) {
  return decodeHarbrEvents((await pub.getTransactionReceipt({ hash })).logs as never);
}

console.log(`HARBR judge · Diana chain ${d.chainId} · deployment ${d.deployedAt} (git ${String(d.gitCommit).slice(0, 10)}) · demo run ${run.run}\n`);

// 1 ─ contracts and wiring
await safe("contracts deployed", async () => {
  const names = Object.keys(d.contracts);
  const codes = await Promise.all(names.map((n) => pub.getCode({ address: C(n) })));
  const missing = names.filter((_, i) => !codes[i] || codes[i] === "0x");
  check(`all ${names.length} contracts have code on chain`, missing.length === 0, missing.length ? `missing ${missing}` : names.join(", "));
});
await safe("wiring", async () => {
  const same = (a: string, b: string) => getAddress(a) === getAddress(b);
  const ok = same(await rd<Hex>("ObligationRegistry", "offerBook"), C("OfferBook")) && same(await rd<Hex>("ObligationRegistry", "lockbox"), C("Lockbox"))
    && same(await rd<Hex>("CollateralController", "lockbox"), C("Lockbox")) && same(await rd<Hex>("HarbrPoolVault", "controller"), C("CollateralController"))
    && same(await rd<Hex>("CreditHistory", "lockbox"), C("Lockbox")) && same(await rd<Hex>("BuyerProgram", "lockbox"), C("Lockbox"));
  check("one-time wiring in place (registry, controller, pool, credit history, program → lockbox)", ok);
});
await safe("typehashes", async () => {
  const th = (s: string) => keccak256(toHex(s));
  const pairs: [string, string, string][] = [["KeyBinding", "BIND_KEY_TYPEHASH", "BindKey"], ["ObligationRegistry", "REGISTER_TYPEHASH", "RegisterObligation"], ["CollateralController", "DRAW_TYPEHASH", "Draw"], ["BuyerProgram", "CREATE_PROGRAM_TYPEHASH", "CreateProgram"], ["HarbrPoolVault", "SET_RISK_TYPEHASH", "SetRisk"], ["DisclosureLog", "DISCLOSE_TYPEHASH", "Disclose"]];
  const bad = [];
  for (const [c, fn, name] of pairs) if ((await rd<Hex>(c, fn)) !== th(INTENT_TYPES[name as keyof typeof INTENT_TYPES])) bad.push(name);
  check("on-chain intent typehashes equal packages/pq (byte-identical signing)", bad.length === 0, bad.join(","));
});
await safe("rates", async () => {
  const [s, a] = await Promise.all([rd<number>("CollateralController", "SHIPPED_RATE_BPS"), rd<number>("CollateralController", "ACCEPTED_RATE_BPS")]);
  check("milestone advance rates on chain: Shipped 60%, Accepted 80%", Number(s) === 6000 && Number(a) === 8000);
});

// 2 ─ identities and key binding
await safe("bindings", async () => {
  const roles = d.roles ?? {};
  const rows = await Promise.all(Object.entries(roles).map(async ([r, v]: [string, any]) => [r, Number(await rd<number>("KeyBinding", "stateOf", [v.evm]))] as const));
  const bad = rows.filter(([, s]) => s !== 1).map(([r]) => r);
  check(`every party's ML-KEM-1024 key is bound to its ML-DSA-87 identity, unexpired (${rows.length} parties)`, rows.length >= 7 && bad.length === 0, bad.length ? `not valid: ${bad}` : rows.map(([r]) => r).join(", "));
});

// 3 ─ refusals: real on-chain reverts, re-proved by replay
await revertProof("double financing refused: DuplicateFingerprint", run.duplicate?.txHash, (e) => e.startsWith("DuplicateFingerprint("));
await revertProof("over-limit draw refused: OverLimit($60,000 > $50,000)", run.draws?.d60?.txHash, (e) => e === "OverLimit(60000000000, 50000000000)");
await revertProof("forged buyer acceptance refused: BadSignature", run.forged?.forged?.txHash, (e) => e === "BadSignature()");
await revertProof("Shipped milestone: $65,000 refused, OverLimit($65,000 > $60,000)", run.scenario9?.over?.txHash, (e) => e === "OverLimit(65000000000, 60000000000)");
await revertProof("pool pull above the buyer exposure limit refused: ExposureLimit(buyer)", run.scenario13?.refused?.txHash, (e) => e.startsWith(`ExposureLimit(0x${Buffer.from("buyer").toString("hex")}`));

// 4 ─ money results from receipts
await safe("waterfall", async () => {
  const pays = (await Promise.all((run.pay?.txs ?? []).map((t: any) => events(t.txHash)))).flat().filter((e) => e.event === "Payment");
  const p = pays[0];
  check("lockbox waterfall: financier $81,600 first, exporter $18,400 (Payment event)", !!p && BigInt(p.args.toFinancier!) === 81_600n * USD && BigInt(p.args.toExporter!) === 18_400n * USD, p ? `toFinancier ${p.args.toFinancier} toExporter ${p.args.toExporter}` : "no Payment event");
});
await safe("early payment", async () => {
  const e = (await events(run.scenario11.early.txHash)).find((x) => x.event === "EarlyPaid");
  check("buyer program: $50,000 due in 60 days at 9% → supplier paid $49,260.28 (EarlyPaid)", !!e && BigInt(e.args.advance!) === 49_260_280_000n && BigInt(e.args.discount!) === 739_720_000n && e.args.daysToDue === "60", e ? `advance ${e.args.advance} discount ${e.args.discount} days ${e.args.daysToDue}` : "missing");
});
await safe("pool", async () => {
  const s = run.scenario12;
  const grew = BigInt(s.afterRepay.totalAssets) - BigInt(s.afterDeposits.totalAssets);
  check("lender pool: $1,000 fee raised total assets $150,000 → $151,000; A $100,666.66, B $50,333.33", grew === 1_000n * USD && BigInt(s.redeemable.A) / 10_000n === 10_066_666n && BigInt(s.redeemable.B) / 10_000n === 5_033_333n,
    `+${grew} · A ${s.redeemable.A} · B ${s.redeemable.B}${s.freshPool ? "" : " (±1¢ tolerance: not a fresh pool)"}`);
});
await safe("credit", async () => {
  const ex = d.roles?.EXPORTER?.evm;
  const tier = Number(await rd<number>("CreditHistory", "tier", [ex]));
  const r = await rd<any>("CreditHistory", "getRecord", [ex]);
  check("portable credit history: exporter is Tier 1 (≥3 on time, no defaults) — includes labelled demo history", tier === 1 && Number(r.defaulted) === 0, `paidOnTime ${r.paidOnTime} · defaulted ${r.defaulted}`);
});

// 5 ─ confidentiality: envelopes are signed; a non-recipient key cannot open them
await safe("vault", async () => {
  const ids: [string, Hex][] = [["full pack (to Financier A)", run.fullPack?.pack?.id], ["invoice (to buyer)", run.invoiceDoc?.id]];
  for (const [label, id] of ids) {
    const r = await fetch(`${VAULT}/v1/blob/${id}`);
    if (!r.ok) throw new Error(`vault ${r.status} for ${id} at ${VAULT}`);
    const bytes = new Uint8Array(await r.arrayBuffer());
    const v = await verifyEnvelope(bytes);
    const stranger = generateSealKeys();
    let opened = true;
    let err = "";
    try {
      await openDoc(bytes, stranger);
    } catch (e: any) {
      opened = false;
      err = `${e.code ?? ""}${e.qoresealCode ? ` / ${e.qoresealCode}` : ""}`;
    }
    check(`${label}: ML-DSA-signed envelope in the vault is ciphertext only; a fresh non-recipient key fails to open it`, !opened && v.id === id, `${bytes.length} B · ${v.mode} · ${v.recipients} recipient(s) · ${err}`);
  }
});

console.log(`\n${pass}/${pass + fail} PASS${fail ? ` · ${fail} FAIL` : ""}`);
process.exitCode = fail ? 1 : 0; // not process.exit(): avoids a libuv exit assertion on Windows
