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
      .filter(({ f }) => { const j = JSON.parse(readFileSync(resolve(runsDir, f), "utf8")); return j.version === "v4" && j.pay && j.scenario16 && j.scenario22; })
      .sort((a, b) => b.t - a.t)[0]?.f;
if (!runFile) throw new Error("no complete v4 demo run (scenarios 1-22) in deployments/demo-runs");
const run = JSON.parse(readFileSync(resolve(runsDir, runFile), "utf8"));
// scenario 17 (auditor epoch keys) may come from its own run (demo.ts --only=17)
const epochRun = run.scenario17 ? run : readdirSync(runsDir).filter((f) => f.endsWith(".json")).map((f) => ({ f, t: statSync(resolve(runsDir, f)).mtimeMs, j: JSON.parse(readFileSync(resolve(runsDir, f), "utf8")) }))
  .filter(({ j }) => j.scenario17).sort((a, b) => b.t - a.t)[0]?.j;
// scenario 18 (ERC-3643) may come from its own run (demo.ts --only=18)
const tokenRun = run.scenario18 ? run : readdirSync(runsDir).filter((f) => f.endsWith(".json")).map((f) => ({ t: statSync(resolve(runsDir, f)).mtimeMs, j: JSON.parse(readFileSync(resolve(runsDir, f), "utf8")) }))
  .filter(({ j }) => j.scenario18).sort((a, b) => b.t - a.t)[0]?.j;
// scenario 23 (relayer outage, relay-self) may come from its own run (demo.ts --only=23)
const outageRun = run.scenario23 ? run : readdirSync(runsDir).filter((f) => f.endsWith(".json")).map((f) => ({ t: statSync(resolve(runsDir, f)).mtimeMs, j: JSON.parse(readFileSync(resolve(runsDir, f), "utf8")) }))
  .filter(({ j }) => j.scenario23).sort((a, b) => b.t - a.t)[0]?.j;
const MCP = process.env.MCP_URL ?? "https://56.125.248.192.sslip.io/mcp";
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
  const pairs: [string, string, string][] = [["KeyBinding", "BIND_KEY_TYPEHASH", "BindKey"], ["ObligationRegistry", "REGISTER_TYPEHASH", "RegisterObligation"], ["CollateralController", "DRAW_TYPEHASH", "Draw"], ["BuyerProgram", "CREATE_PROGRAM_TYPEHASH", "CreateProgram"], ["PoolCommittee", "SET_RISK_TYPEHASH", "SetRisk"], ["DisclosureLog", "DISCLOSE_TYPEHASH", "Disclose"],
    ["ObligationRegistry", "CONFIRM_DELIVERY_TYPEHASH", "ConfirmDelivery"], ["ObligationRegistry", "CREDIT_NOTE_TYPEHASH", "IssueCreditNote"], ["ObligationRegistry", "RESOLVE_DISPUTE_TYPEHASH", "ResolveDispute"], ["OfferBook", "ACCEPT_SYNDICATE_TYPEHASH", "AcceptSyndicate"]];
  pairs.push(["PoolCommittee", "SET_CARRIERS_TYPEHASH", "SetCarriers"]); // v4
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

await revertProof("credit-note margin shortfall blocks new draws: OverLimit($0.000001 > $0)", run.scenario14?.blocked?.txHash, (e) => e === "OverLimit(1, 0)");
await revertProof("ERC-3643 agent: forged second ML-DSA signature refused: BadSignature", tokenRun?.scenario18?.forged?.txHash, (e) => e === "BadSignature()");
await revertProof("ERC-3643 compliance: transfer to a holder with no PQ key or identity refused", tokenRun?.scenario18?.refused?.txHash, () => true);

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
  check("lender pool: $1,000 fee → $100 to the first-loss reserve, lenders +$900 ($150,000 → $150,900); A $100,599.99, B $50,299.99", grew === 900n * USD && BigInt(s.redeemable.A) / 10_000n === 10_059_999n && BigInt(s.redeemable.B) / 10_000n === 5_029_999n,
    `+${grew} · A ${s.redeemable.A} · B ${s.redeemable.B}${s.freshPool ? "" : " (±1¢ tolerance: not a fresh pool)"}`);
});
await safe("credit", async () => {
  const ex = d.roles?.EXPORTER?.evm;
  const tier = Number(await rd<number>("CreditHistory", "tier", [ex]));
  const r = await rd<any>("CreditHistory", "getRecord", [ex]);
  const distinct = Number(await rd<number>("CreditHistory", "distinctCounterparties", [ex]));
  check("portable credit history: exporter is Tier 1 (≥3 on time from ≥2 allowed buyers, no defaults) — includes labelled demo history", tier === 1 && Number(r.defaulted) === 0 && distinct >= 2, `paidOnTime ${r.paidOnTime} · distinct buyers ${distinct} · defaulted ${r.defaulted}`);
});
await safe("wash trading", async () => {
  const sb = d.roles?.SUPPLIER_B?.evm;
  const [q, dc] = await Promise.all([rd<number>("CreditHistory", "qualifyingOnTime", [sb]), rd<number>("CreditHistory", "distinctCounterparties", [sb])]);
  const before = run.scenario20?.SUPPLIER_B;
  check("v4 wash-trading guard: SUPPLIER_B has ≥3 on-time payments, all from ONE buyer → Tier 1 refused (it was Tier 0 before its later default)",
    Number(q) >= 3 && Number(dc) === 1 && before?.tier === 0, `qualifying ${q} · distinct ${dc} · tier before default ${before?.tier}`);
});

// v4 ─ limitation fixes
await revertProof("v4 split invoice ($60k + $40k, same number) refused: DuplicateInvoiceKey", run.scenario19?.part2?.tx?.txHash, (e) => e.startsWith("DuplicateInvoiceKey("));
await revertProof("v4 IRN reused under a new invoice number refused: DuplicateIrn", run.scenario19?.irn2?.tx?.txHash, (e) => e.startsWith("DuplicateIrn("));
await revertProof("v4 pool draw with a carrier the committee removed refused: ExposureLimit(carrierNotAllowed)", run.scenario22?.refused?.txHash, (e) => e.startsWith(`ExposureLimit(0x${Buffer.from("carrierNotAllowed").toString("hex")}`));
await safe("public duplicate check", async () => {
  const s = run.scenario19;
  const r = await rd<readonly [bigint, bigint, bigint]>("ObligationRegistry", "checkDuplicate", ["0x" + "00".repeat(32), s.part1.invoiceKey, s.irn1.irnHash]);
  check("v4 public checkDuplicate (also behind the MCP check_duplicate tool) finds the invoice key and the IRN", String(r[1]) === s.part1.id && String(r[2]) === s.irn1.id, `invoiceKey → #${r[1]} · IRN → #${r[2]}`);
});
await safe("reserve", async () => {
  const s = run.scenario22;
  const ev = (await Promise.all(s.writeOff.txs.map((t: any) => events(t.txHash)))).flat();
  const w = ev.find((e) => e.event === "WrittenOff");
  const dflt = (await Promise.all(s.defaulted.txs.map((t: any) => events(t.txHash)))).flat().find((e) => e.event === "Defaulted");
  const reserveBps = Number(await rd<number>("HarbrPoolVault", "reserveBps"));
  check("v4 first-loss reserve (10% of pool income): a real default is written off against the reserve first (Defaulted, WrittenOff)",
    reserveBps === 1000 && !!dflt && !!w && BigInt(w.args.principal!) === 10_000n * USD && BigInt(w.args.coveredByReserve!) > 0n
      && BigInt(w.args.lossToLenders!) === 10_000n * USD - BigInt(w.args.coveredByReserve!),
    w ? `principal ${w.args.principal} · reserve covered ${w.args.coveredByReserve} · lenders lost ${w.args.lossToLenders}` : "no WrittenOff event");
});

await safe("relay-self", async () => {
  if (!outageRun) throw new Error("no scenario 23 record (run: npx tsx demo.ts --only=23)");
  const s = outageRun.scenario23;
  const lower = (a?: string) => a?.toLowerCase();
  const relayer = lower(d.deployer); // the deployer key is also the relayer operator (DEPLOYMENTS.md)
  if (!relayer) throw new Error("no relayer address in deployments/diana.json");
  const [t1, t3] = await Promise.all([pub.getTransaction({ hash: s.ok.tx.txHash }), pub.getTransaction({ hash: s.byOther.tx.txHash })]);
  const [e1, e3] = await Promise.all([events(s.ok.tx.txHash), events(s.byOther.tx.txHash)]);
  check("v4 relayer down → the exporter's own account delivers its signed registration (not the relayer's account); ObligationRegistered",
    lower(t1.from) === lower(d.roles.EXPORTER.evm) && lower(t1.from) !== relayer && e1.some((e) => e.event === "ObligationRegistered"), `${s.ok.tx.txHash} from ${t1.from}`);
  check("v4 relay-self by another account: the AUDITOR's account delivers the EXPORTER's signed intent → registered (the relayer cannot censor)",
    lower(t3.from) === lower(d.roles.AUDITOR.evm) && lower(t3.from) !== relayer && e3.some((e) => e.event === "ObligationRegistered"), `${s.byOther.tx.txHash} from ${t3.from}`);
});
await revertProof("v4 the direct route adds no trust: an intent changed after signing, delivered by the signer's own account, refused: BadSignature",
  outageRun?.scenario23?.tampered?.txHash, (e) => e === "BadSignature()");
await safe("hosted MCP", async () => {
  const s = run.scenario19;
  const r = await fetch(MCP, {
    method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "check_duplicate", arguments: { invoiceKey: s.part1.invoiceKey } } }),
  });
  const out = JSON.parse((await r.json()).result.content[0].text);
  check("v4 hosted MCP duplicate registry (any lender, over HTTPS): check_duplicate finds the split invoice's key",
    out.duplicate === true && String(out.hits.byInvoiceKey?.obligationId) === s.part1.id, `${MCP} → #${out.hits.byInvoiceKey?.obligationId} ${out.verdict}`);
});

await safe("credit note", async () => {
  const ev = await events(run.scenario14.credit.txHash);
  const cn = ev.find((e) => e.event === "CreditNoteIssued"), ms = ev.find((e) => e.event === "MarginShortfall");
  check("credit note (seller + buyer ML-DSA): $10,000 off → face $90,000, MarginShortfall $8,000", !!cn && !!ms && BigInt(cn.args.amount!) === 10_000n * USD && BigInt(cn.args.newFace!) === 90_000n * USD && BigInt(ms.args.amount!) === 8_000n * USD,
    `${run.scenario14.credit.txHash}`);
});
await safe("dispute", async () => {
  const opened = (await events(run.scenario15.opened.txHash)).find((e) => e.event === "Disputed");
  const res = (await events(run.scenario15.resolved.txHash)).find((e) => e.event === "DisputeResolved");
  check("dispute: buyer opens with a sealed-evidence hash; seller + buyer resolve (resume, $5,000 adjustment → face $95,000)",
    !!opened && opened.args.reasonHash === run.scenario15.evidence.id && !!res && res.args.outcome === "1" && BigInt(res.args.newFace!) === 95_000n * USD, `${run.scenario15.opened.txHash} · ${run.scenario15.resolved.txHash}`);
});
await safe("syndicate", async () => {
  const ev = (await Promise.all(run.scenario16.pay.tx.txs.map((t: any) => events(t.txHash)))).flat().filter((e) => e.event === "MemberPaid");
  const amounts = ev.map((e) => BigInt(e.args.amount!)).sort((a, b) => (a < b ? 1 : -1));
  check("60/40 split lending: lockbox pays A $36,720 and B $24,480 pro rata (MemberPaid events)", amounts.length === 2 && amounts[0] === 36_720n * USD && amounts[1] === 24_480n * USD, amounts.map(String).join(", "));
});
await safe("participation token", async () => {
  const p = tokenRun.scenario18;
  const erc20 = [{ type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ type: "address" }], outputs: [{ type: "uint256" }] }] as const;
  const bal = (a: Hex) => pub.readContract({ address: p.token, abi: erc20, functionName: "balanceOf", args: [a] });
  const [a, b] = await Promise.all([bal(getAddress(d.roles.FIN_A.evm)), bal(getAddress(d.roles.FIN_B.evm))]);
  const agent = await pub.getCode({ address: p.agent });
  check("ERC-3643 participation token live: A holds 50,000, B 30,000 after 2-of-3 ML-DSA agent actions", a === 50_000n && b === 30_000n && !!agent && agent !== "0x", `token ${p.token} · agent ${p.agent}`);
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

await safe("epoch keys", async () => {
  if (!epochRun) throw new Error("no scenario 17 record");
  const ids = epochRun.scenario17.ids;
  const get = async (id: Hex) => { const r = await fetch(`${VAULT}/v1/blob/${id}`); if (!r.ok) throw new Error(`vault ${r.status} for ${id}`); return new Uint8Array(await r.arrayBuffer()); };
  const [k1, k2, t2] = await Promise.all([get(ids.key1Id), get(ids.key2Id), get(ids.totals2Id)]);
  const [v1, v2, vt] = await Promise.all([verifyEnvelope(k1), verifyEnvelope(k2), verifyEnvelope(t2)]);
  check("auditor epoch keys: epoch-1 key sealed to 2 auditors, epoch-2 key to 1 after rotation; epoch-2 totals are a signed QoreSeal batch",
    v1.recipients === 2 && v2.recipients === 1 && vt.mode === "epoch-batch", `epoch 1: ${v1.recipients} · epoch 2: ${v2.recipients} · batch ${vt.mode}`);
});

console.log(`\n${pass}/${pass + fail} PASS${fail ? ` · ${fail} FAIL` : ""}`);
process.exitCode = fail ? 1 : 0; // not process.exit(): avoids a libuv exit assertion on Windows
