// End-to-end run of all demo scenarios on Diana — §3 (1–8) and §9.7 (9–13), plus the v2 disclosure tiers (8.2.1),
// the client-side key-binding guard (8.2.2) and the naive-registry control (8.2.4) — through the same
// @harbr/demo flows the web app uses, the live relayer and the vault.
// Needs: relayer (pnpm --filter @harbr/relayer start) and vault (pnpm --filter @harbr/vault start) running.
// Writes deployments/demo-runs/<run>.json with every tx hash. Exits non-zero on any unexpected result.
//   --only=1-8 | --only=9-13 | --only=17 | --only=18   run a subset (clean-up payments keep later runs exact); 9-13 also runs v3 14-16
import { writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import * as D from "@harbr/demo";
import { keysOf, ROOT } from "./lib/env.ts";

// Unreliable links (seen on 2 Dec: connection resets and timeouts from this machine) surface as "TypeError: fetch
// failed" with no response. Retry those up to 3 times. Safe: nothing reached the server, or a repeat is refused (intent
// nonces revert WrongNonce in simulation; Cosmos sequences reject a replayed broadcast; vault PUTs are content-addressed).
const rawFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  for (let attempt = 1; ; attempt++) {
    try {
      return await rawFetch(input, init);
    } catch (e) {
      if (attempt >= 3 || !(e instanceof TypeError)) throw e;
      console.log(`  (network retry ${attempt}: ${String(input).slice(0, 80)} · ${(e as any).cause?.code ?? e.message})`);
      await new Promise((r) => setTimeout(r, 3_000 * attempt));
    }
  }
}) as typeof fetch;

const ctx: D.Ctx = {
  keys: (r) => keysOf(r),
  relayer: process.env.RELAYER_URL ?? "http://localhost:8788",
  vault: process.env.VAULT_URL ?? "http://localhost:8787",
  run: process.env.DEMO_RUN ?? D.newRunId(),
};
const only = process.argv.find((a) => a.startsWith("--only="))?.slice(7);
const part1 = !only || only === "1-8";
const part2 = !only || only === "9-13";
const rec: Record<string, unknown> = { run: ctx.run, startedAt: new Date().toISOString(), version: "v4" };
const checks: [string, boolean, string][] = [];
const check = (name: string, ok: boolean, detail = "") => {
  checks.push([name, ok, detail]);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
};
const tx = (t: D.TxResult) => `${t.status ?? `http ${t.http}`} ${t.txHash ?? ""} ${t.decodedError ?? t.error ?? ""}`.trim();
const ok = (t: D.TxResult) => t.status === "success";
const hashes = (ts: { txHash?: string }[]) => ts.map((t) => t.txHash).join(" ");
const $ = D.fmtUsd;
const USD = D.USD;
const save = () => {
  rec.checks = checks;
  rec.finishedAt = new Date().toISOString();
  mkdirSync(resolve(ROOT, "deployments/demo-runs"), { recursive: true });
  writeFileSync(resolve(ROOT, `deployments/demo-runs/${ctx.run}.json`), JSON.stringify(rec, (_, v) => (typeof v === "bigint" ? v.toString() : v), 2) + "\n");
};

console.log(`HARBR v5 demo run ${ctx.run} — invoice INV-2026-${ctx.run}`);
const ex = await keysOf("EXPORTER");

try {
  if (part1) {
    // 1 ─ register; carrier ships; buyer opens and accepts
    const inv = await D.exporterSealsInvoice(ctx);
    rec.invoiceDoc = inv;
    check("1a exporter seals the full invoice in this client (hybrid ML-KEM-1024+X25519) to the buyer; ciphertext to the vault", inv.mode === "hybrid", `${inv.id} ${inv.containerBytes} B → ${inv.recipients.join(",")}`);
    const reg = await D.registerObligation(ctx, inv.id);
    rec.register = reg;
    check("1b RegisterObligation (exporter ML-DSA) lands", ok(reg.tx) && !!reg.obligationId, `${tx(reg.tx)} id=${reg.obligationId}`);
    const id = reg.obligationId!;
    const bl = await D.carrierSealsBlAndConfirms(ctx, id);
    rec.bl = bl;
    check("1c carrier seals the BL and confirms shipment → Shipped (60% milestone)", ok(bl.tx) && (await D.getObligation(id)).statusName === "Shipped", `${bl.doc.id} · ${tx(bl.tx)}`);
    const buyerOpen = await D.openFromVault(ctx, "BUYER", inv.id);
    check("1d buyer opens the invoice client-side (signature checked against the exporter's on-chain key)", buyerOpen.ok);
    const conf = await D.confirmByBuyer(ctx, id);
    rec.confirmBuyer = conf;
    check("1e buyer accepts (goods received) → Accepted (80% milestone)", ok(conf) && (await D.getObligation(id)).statusName === "Accepted", tx(conf));

    // 8.2.1 disclosure tiers
    const tiers = await D.sealDisclosureTiers(ctx, id, inv.id);
    rec.disclosure = tiers;
    check("T1 disclosure tiers logged on chain: FULL→buyer, SUMMARY→A and B, TOTALS→auditor", tiers.txs.every(ok), hashes(tiers.txs));

    // 2a ─ who can read what, before an offer is accepted
    for (const [role, docId, label, want] of [
      ["FIN_A", tiers.summary.id, "summary", true], ["FIN_B", tiers.summary.id, "summary", true], ["FIN_A", inv.id, "full invoice", false],
      ["AUDITOR", tiers.totals.id, "totals", true], ["AUDITOR", inv.id, "full invoice", false], ["OUTSIDER", inv.id, "full invoice", false],
      ["OUTSIDER", tiers.summary.id, "summary", false],
    ] as const) {
      const r = await D.openFromVault(ctx, role, docId);
      check(`2a ${role} opens the ${label} → ${want ? "reads it" : "fails"}`, r.ok === want, r.ok ? `${r.ms.toFixed(0)} ms` : r.error);
    }

    // 8.2.2 client guard: sealing to an unbound party is refused before anything is uploaded
    let guard = "";
    try {
      await D.sealAndUpload(ctx, { sender: "EXPORTER", recipients: ["OUTSIDER"], purpose: "harbr/test", plaintext: new Uint8Array([1]) });
    } catch (e) {
      guard = (e as Error).message;
    }
    check("K1 the client refuses to seal to a party with no valid key binding (and says why)", guard.includes("refusing to seal to OUTSIDER"), guard);

    // 3 ─ double financing: refused by HARBR; the naive control is fooled
    const dup = await D.duplicateRegistration(ctx, inv.id);
    rec.duplicate = dup;
    check("3 financier B registers the same invoice → on-chain revert DuplicateFingerprint", dup.status === "reverted" && !!dup.decodedError?.startsWith("DuplicateFingerprint"), tx(dup));
    const naive = await D.naiveDoubleFinance(ctx);
    rec.naive = naive;
    check("3b WEAK CONTROL NaiveInvoiceRegistry: same invoice registered twice and financed by A AND B (all succeed)",
      naive.registerTxs.every((t) => t.status === "success") && naive.ids.length === 2 && naive.financeA.status === "success" && naive.financeB.status === "success",
      `ids ${naive.ids.join(",")} · ${hashes([...naive.registerTxs, naive.financeA, naive.financeB])}`);

    // 4 ─ sealed offers, accept A, fund
    const offA = await D.postSealedOffer(ctx, "FIN_A", id);
    const offB = await D.postSealedOffer(ctx, "FIN_B", id);
    rec.offers = { A: offA, B: offB };
    check("4a financiers A and B post sealed offers (terms committed, sealed to the exporter only)", ok(offA.tx) && ok(offB.tx), `A ${offA.tx.txHash} · B ${offB.tx.txHash}`);
    const seeA = await D.exporterOpensOffer(ctx, offA.doc.id, offA.termsHash);
    const seeB = await D.exporterOpensOffer(ctx, offB.doc.id, offB.termsHash);
    check("4b exporter opens both offers client-side; terms match the commitments", seeA.ok && seeB.ok && seeA.matchesCommitment && seeB.matchesCommitment);
    const bPeek = await D.openFromVault(ctx, "FIN_B", offA.doc.id);
    check("4c financier B cannot read A's sealed offer", !bPeek.ok, bPeek.ok ? "" : bPeek.error);
    const acc = await D.acceptOffer(ctx, offA.offerId!, (seeA as { terms: D.OfferTerms }).terms);
    const accepted = await D.getAccepted(id);
    rec.accept = acc;
    check("4d exporter accepts A (ML-DSA) → terms hash on chain, status Financed", ok(acc) && accepted.termsHash === offA.termsHash && (await D.getObligation(id)).statusName === "Financed", `${tx(acc)} termsHash=${accepted.termsHash}`);
    const fund = await D.financierFunds(ctx);
    rec.fund = fund;
    check("4e financier A funds $80,000 from its own account (approve exact + fund)", fund.txs.every((t) => t.status === "success"), hashes(fund.txs));

    // 2b ─ full pack to the accepted financier; auditor's logged request
    const full = await D.sealFullPack(ctx, id, bl.doc.id, "FIN_A");
    rec.fullPack = full;
    check("T2 exporter seals the FULL pack (invoice + BL) to accepted financier A; logged FULL", ok(full.tx), `${full.pack.id} · ${tx(full.tx)}`);
    for (const [role, want] of [["FIN_A", true], ["FIN_B", false], ["OUTSIDER", false]] as const) {
      const r = await D.openFromVault(ctx, role, full.pack.id);
      check(`2b ${role} opens the full pack → ${want ? "reads it" : "fails"}`, r.ok === want, r.ok ? `${r.ms.toFixed(0)} ms` : r.error);
    }
    const req = await D.auditorRequestsFullPack(ctx, id);
    const fulfil = await D.sealFullPack(ctx, id, bl.doc.id, "AUDITOR", req.requestId);
    const audOpen = await D.openFromVault(ctx, "AUDITOR", fulfil.pack.id);
    rec.auditRequest = { req, fulfil };
    check("T3 auditor requests the full pack (logged), exporter fulfils it once (FULL_ON_REQUEST), auditor opens it",
      ok(req.tx) && ok(fulfil.tx) && audOpen.ok, `request ${req.tx.txHash} id=${req.requestId} · fulfil ${fulfil.tx.txHash}`);

    // 5, 6 ─ collateral limit
    check("5a limit at Accepted = $80,000", (await D.limitOf(ex.evm)).limit === 80_000n * USD);
    const d30 = await D.draw(ctx, D.DEMO.draws.ok1);
    check("5b draw $30,000 → success", ok(d30), tx(d30));
    const d60 = await D.draw(ctx, D.DEMO.draws.over);
    check("5c draw $60,000 → on-chain revert OverLimit($60,000 > $50,000)", d60.status === "reverted" && d60.decodedError === "OverLimit(60000000000, 50000000000)", tx(d60));
    const d50 = await D.draw(ctx, D.DEMO.draws.ok2);
    const lim = await D.limitOf(ex.evm);
    check("6 draw $50,000 → success; limit now $0", ok(d50) && lim.limit === 0n, `${tx(d50)} outstanding=${$(lim.outstanding)}`);
    rec.draws = { d30, d60, d50 };

    // 7 ─ forged acceptance
    const forged = await D.forgedConfirmation(ctx);
    rec.forged = forged;
    check("7 forged buyer acceptance (signed by the exporter) on a shipped invoice → on-chain revert BadSignature", forged.forged.status === "reverted" && forged.forged.decodedError === "BadSignature()", `${tx(forged.forged)} (obligation ${forged.obligationId})`);

    // 8 ─ payment waterfall + credit history
    const before = await D.creditRecord(ex.evm);
    const pay = await D.buyerPays(ctx, id);
    rec.pay = { txs: pay.tx.txs, windowTx: pay.tx.windowTx, toFinancier: pay.toFinancier, toExporter: pay.toExporter };
    const o8 = await D.getObligation(id);
    const after = await D.creditRecord(ex.evm);
    check("8 buyer pays $100,000 → financier $81,600 first, exporter $18,400, status Paid; on-time payment recorded",
      pay.tx.txs.every((t) => t.status === "success") && pay.toFinancier === 81_600n * USD && pay.toExporter === 18_400n * USD && o8.statusName === "Paid" && after.paidOnTime === before.paidOnTime + 1,
      `${hashes(pay.tx.txs)} → A +${$(pay.toFinancier)}, exporter +${$(pay.toExporter)}, ${o8.statusName}, paidOnTime ${after.paidOnTime}`);
  }

  if (part2) {
    // 9 ─ milestone limit at Shipped (SUPPLIER_B)
    const s9 = await D.scenario9(ctx);
    rec.scenario9 = s9;
    check("9a SUPPLIER_B's $100k invoice at Shipped with A's 80% offer → limit $60,000", s9.limitShipped === 60_000n * USD && s9.setup.every(ok), `limit ${$(s9.limitShipped)}`);
    check("9b draw $65,000 at Shipped → on-chain revert OverLimit($65,000 > $60,000)", s9.over.status === "reverted" && s9.over.decodedError === "OverLimit(65000000000, 60000000000)", tx(s9.over));
    check("9c draw $60,000 → success", ok(s9.ok), tx(s9.ok));
    check("9d buyer accepts → milestone 80%: $20,000 more headroom", ok(s9.accept) && s9.limitAccepted === 20_000n * USD, `${tx(s9.accept)} limit ${$(s9.limitAccepted)}`);
    const s9pay = await D.scenario9Settle(ctx, s9.obligationId);
    rec.scenario9Settle = { txs: s9pay.tx.txs, toFinancier: s9pay.toFinancier, toExporter: s9pay.toExporter };
    check("9e buyer pays $100,000 → A $61,200 first (60k + 2%), SUPPLIER_B $38,800", s9pay.toFinancier === 61_200n * USD && s9pay.toExporter === 38_800n * USD, hashes(s9pay.tx.txs));

    // 10 ─ Tier 1 → $85k
    let rec10 = await D.creditRecord(ex.evm);
    if (rec10.tier !== 1) {
      const seeded = await D.seedHistory(ctx, "EXPORTER", 3);
      rec.seededHistory = seeded;
      rec10 = await D.creditRecord(ex.evm);
      check("10a demo history seeded: 3 small invoices paid on time (labelled demo history)", rec10.tier === 1, seeded.map((s) => s.id).join(","));
    }
    const s10 = await D.scenario10(ctx);
    rec.scenario10 = s10;
    check("10b exporter is Tier 1 (≥3 on time, no defaults): Accepted $100k with a 90% offer → limit +$85,000 (80% + 5%, capped at 85%)",
      s10.record.tier === 1 && s10.limitAdded === 85_000n * USD && s10.rate === 8500 && s10.txs.every(ok),
      `record ${s10.record.paidOnTime} on time / ${s10.record.defaulted} defaults · rate ${s10.rate} · +${$(s10.limitAdded)}`);
    const share = await D.shareHistory(ctx, "FIN_B");
    rec.shareHistory = share;
    check("10c exporter seals its history pack to Financier B and logs consent (HistoryShared)", ok(share.tx) && (await D.openFromVault(ctx, "FIN_B", share.pack.id)).ok, tx(share.tx));
    const s10pay = await D.scenario10Settle(ctx, s10.obligationId);
    check("10d buyer pays the Tier-1 invoice (nothing drawn → all to the exporter)", s10pay.tx.txs.every((t) => t.status === "success") && s10pay.toExporter === 100_000n * USD, hashes(s10pay.tx.txs));

    // 11 ─ buyer program
    const s11 = await D.scenario11(ctx);
    rec.scenario11 = s11;
    check("11a buyer + financier A create the program (both ML-DSA signatures, terms sealed)", ok(s11.create) && s11.fund.txs.every((t) => t.status === "success"), `${tx(s11.create)} terms ${s11.terms.id}`);
    check("11b buyer approves 3 invoices from 2 suppliers in ONE signed transaction", ok(s11.approve) && s11.setup.every(ok), `${tx(s11.approve)} ids ${s11.obligations.join(",")}`);
    check("11c supplier A takes early payment on $50,000 due in 60 days at 9% → receives $49,260.28 (discount $739.72)",
      ok(s11.early) && s11.days === 60 && s11.discount === 739_720_000n && s11.received === 49_260_280_000n,
      `${tx(s11.early)} days ${s11.days} · received ${$(s11.received)} · vs standalone 18% discount ${$(s11.standaloneDiscount)}`);
    const s11pay = await D.scenario11Settle(ctx, s11.obligations);
    rec.scenario11Settle = s11pay.map((p) => ({ txs: p.tx.txs, toFinancier: p.toFinancier, toExporter: p.toExporter }));
    check("11d buyer pays at maturity: Financier A repaid the full $50,000 face; other payables go to their suppliers",
      s11pay[0]!.toFinancier === 50_000n * USD && s11pay.every((p) => p.tx.txs.every((t) => t.status === "success")), s11pay.map((p) => hashes(p.tx.txs)).join(" | "));

    // 12 ─ pool
    const s12 = await D.scenario12(ctx);
    rec.scenario12 = s12;
    const grew = s12.afterRepay.totalAssets - s12.afterDeposits.totalAssets;
    check("12a A deposits $100,000 and B $50,000 into the Asset Kit ERC-4626 pool (shares 2:1)", s12.depA.txs.every((t) => t.status === "success") && s12.depB.txs.every((t) => t.status === "success"), hashes([...s12.depA.txs, ...s12.depB.txs]));
    check("12b the pool funds SUPPLIER_B's $50,000 draw (pool offer signed by the pool manager)", ok(s12.draw) && s12.afterDraw.lent === 50_000n * USD, tx(s12.draw));
    // v4: 10% of the $1,000 fee goes to the first-loss reserve, so lenders' assets grow by $900
    check("12c repayment with the $1,000 fee: $100 to the first-loss reserve, lenders +$900 (pool assets $150,900)", grew === 900n * USD && s12.pay.toFinancier === 51_000n * USD, `${hashes(s12.pay.tx.txs)} totalAssets ${$(s12.afterRepay.totalAssets)}`);
    const exact = s12.redeemable.A === 100_599_990_000n && s12.redeemable.B === 50_299_990_000n;
    const near = (v: bigint, w: bigint) => (v > w ? v - w : w - v) <= 10_000n; // a previous run's ≤1-cent dust
    check(`12d A redeems $100,599.99 and B $50,299.99 (rounded down; dust stays; v4 reserve keeps $100)${s12.freshPool ? "" : " — pool not fresh: ±1 cent from earlier dust"}`,
      (s12.freshPool ? exact : near(s12.redeemable.A, 100_599_990_000n) && near(s12.redeemable.B, 50_299_990_000n)) && s12.redeemA.txs.every((t) => t.status === "success") && s12.redeemB.txs.every((t) => t.status === "success"),
      `A ${$(s12.redeemable.A)} · B ${$(s12.redeemable.B)} · ${hashes([...s12.redeemA.txs, ...s12.redeemB.txs])}`);

    // 13 ─ exposure limit
    const s13 = await D.scenario13(ctx);
    rec.scenario13 = s13;
    check("13a committee (AUDITOR + FIN_B, 2 of 3 ML-DSA) lowers the per-buyer limit to $40,000", ok(s13.setLow), tx(s13.setLow));
    check("13b pool-backed $50,000 draw → on-chain revert ExposureLimit(buyer, $50,000, $40,000)",
      s13.refused.status === "reverted" && s13.refused.decodedError === `ExposureLimit(0x${Buffer.from("buyer").toString("hex").padEnd(64, "0")}, 50000000000, 40000000000)`, tx(s13.refused));
    check("13c committee restores the limit; the buyer pays the invoice (clean-up)", ok(s13.restore) && s13.settle.tx.txs.every((t) => t.status === "success"), `${tx(s13.restore)} · ${hashes(s13.settle.tx.txs)}`);

    // 14 ─ v3: carrier delivery, credit note, margin shortfall
    const s14 = await D.scenario14(ctx);
    rec.scenario14 = s14;
    check("14a carrier confirms DELIVERY (sealed proof of delivery, carrier ML-DSA)", ok(s14.delivered) && s14.setup.every((t) => !("status" in t) || t.status === "success"), `${tx(s14.delivered)} pod ${s14.pod.id}`);
    check("14b seller AND buyer sign a $10,000 credit note → face $90,000, MarginShortfall($8,000)",
      ok(s14.credit) && s14.faceAfter === 90_000n * USD && s14.shortfall === 8_000n * USD, `${tx(s14.credit)} shortfall ${$(s14.shortfall)} · limit ${$(s14.limitAfter)}`);
    check("14c new draws blocked until cured: $1 → on-chain revert OverLimit(1, 0)", s14.blocked.status === "reverted" && s14.blocked.decodedError === "OverLimit(1, 0)", tx(s14.blocked));
    const s14pay = await D.scenario14Settle(ctx, s14.obligationId);
    check("14d buyer pays the reduced face $90,000", s14pay.tx.txs.every((t) => t.status === "success"), hashes(s14pay.tx.txs));

    // 15 ─ v3: dispute with sealed evidence, two-party resolution
    const s15 = await D.scenario15(ctx);
    rec.scenario15 = s15;
    check("15a buyer opens a dispute; evidence sealed to supplier, financier A and auditor; the obligation leaves the limit",
      ok(s15.opened) && s15.limitBefore === 80_000n * USD && s15.limitDisputed === 0n, `${tx(s15.opened)} evidence ${s15.evidence.id}`);
    const evOpen = await D.openFromVault(ctx, "AUDITOR", s15.evidence.id);
    const evOutsider = await D.openFromVault(ctx, "OUTSIDER", s15.evidence.id);
    check("15b auditor opens the sealed evidence; the outsider cannot", evOpen.ok && !evOutsider.ok, evOutsider.ok ? "" : evOutsider.error);
    check("15c seller AND buyer resolve: resume with a $5,000 adjustment → Financed, face $95,000, limit $76,000",
      ok(s15.resolved) && s15.statusAfter === "Financed" && s15.faceAfter === 95_000n * USD && s15.limitAfter === 76_000n * USD, tx(s15.resolved));
    const s15pay = await D.scenario15Settle(ctx, s15.obligationId);
    check("15d buyer pays $95,000 (clean-up)", s15pay.tx.txs.every((t) => t.status === "success"), hashes(s15pay.tx.txs));

    // 16 ─ v3: two lenders split one invoice (60/40)
    const s16 = await D.scenario16(ctx);
    rec.scenario16 = s16;
    check("16a exporter accepts A and B as a 60/40 syndicate in one ML-DSA-signed transaction", ok(s16.accept), tx(s16.accept));
    check("16b $60,000 draw: A funds $36,000, B $24,000", ok(s16.draw) && s16.drawnA === 36_000n * USD && s16.drawnB === 24_000n * USD, tx(s16.draw));
    check("16c buyer pays $100,000: A $36,720, B $24,480 (2% fee, pro rata), exporter $38,800",
      s16.toA === 36_720n * USD && s16.toB === 24_480n * USD && s16.toExporter === 38_800n * USD, hashes(s16.pay.tx.txs));
  }

  // 17 ─ auditor rotating group (epoch) keys
  if (!only || only === "17") {
    const s17 = await D.scenario17(ctx);
    rec.scenario17 = s17;
    check("17a epoch 1 = {AUDITOR, AUDITOR_B}: both open the epoch-1 key and read epoch-1 totals (client-side)",
      s17.AUDITOR["epoch-1 totals"]!.startsWith("read") && s17.AUDITOR_B["epoch-1 totals"]!.startsWith("read"), `key ${s17.ids.key1Id} · totals ${s17.ids.totals1Id}`);
    check("17b AUDITOR_B removed → epoch 2: it cannot open the new key nor read epoch-2 totals; AUDITOR can",
      s17.AUDITOR_B["epoch-2 key"]!.startsWith("✗") && s17.AUDITOR_B["epoch-2 totals"]!.startsWith("✗") && s17.AUDITOR["epoch-2 totals"]!.startsWith("read"),
      `AUDITOR_B: ${s17.AUDITOR_B["epoch-2 key"]} · ${s17.AUDITOR_B["epoch-2 totals"]}`);
  }

  // 18 ─ ERC-3643 participation token for the main financed receivable (operator-run; T-REX via the Asset Kit)
  if (!only || only === "18") {
    const { runParticipation } = await import("./participation.ts");
    const target = String((rec.register as any)?.obligationId ?? process.env.PARTICIPATION_OBLIGATION ?? "1");
    const p = await runParticipation(target, ctx.run);
    rec.scenario18 = p;
    check("18a ERC-3643 token for receivable #" + target + ": 2-of-3 ML-DSA agent registers identities, unpauses, mints 80,000 to A, forces 30,000 to B",
      p.steps.filter((s) => !s.label.startsWith("FORGED") && !s.label.includes("OUTSIDER")).every((s) => s.status === "success") && p.balances.FIN_A === 50_000n && p.balances.FIN_B === 30_000n,
      `token ${p.token} · agent ${p.agent}`);
    check("18b forged second signature → on-chain revert BadSignature", p.forged.status === "reverted" && p.forged.decodedError === "BadSignature()", `${p.forged.txHash}`);
    check("18c transfer to the OUTSIDER (no ML-DSA key, no identity) refused on chain by compliance", p.refused.status === "reverted" && p.balances.OUTSIDER === 0n, `${p.refused.txHash}`);
  }
  // 19-22 ─ v4 limitation fixes
  if (!only || only === "19-22") {
    const s19 = await D.scenario19(ctx);
    rec.scenario19 = s19;
    check("19a same invoice number split into $60,000 + $40,000: first part registers; second → on-chain revert DuplicateInvoiceKey",
      ok(s19.part1.tx) && s19.part2.tx.status === "reverted" && !!s19.part2.tx.decodedError?.startsWith("DuplicateInvoiceKey("), `${tx(s19.part1.tx)} · ${tx(s19.part2.tx)}`);
    check("19b a new invoice number reusing an e-invoice reference (IRN) → on-chain revert DuplicateIrn",
      ok(s19.irn1.tx) && s19.irn2.tx.status === "reverted" && !!s19.irn2.tx.decodedError?.startsWith("DuplicateIrn("), `${tx(s19.irn1.tx)} · ${tx(s19.irn2.tx)}`);
    check("19c public checkDuplicate (any lender, or the MCP check_duplicate tool) finds the split part and the IRN",
      String(s19.check.byInvoiceKey) === s19.part1.id && String(s19.check.byIrn) === s19.irn1.id && s19.check.byFingerprint === 0n,
      `invoiceKey → #${s19.check.byInvoiceKey} · IRN → #${s19.check.byIrn}`);

    const exp20 = await D.tier1Inputs((await ctx.keys("EXPORTER")).evm);
    const sb20 = await D.tier1Inputs((await ctx.keys("SUPPLIER_B")).evm);
    rec.scenario20 = { EXPORTER: exp20, SUPPLIER_B: sb20 };
    if (!only) {
      check("20a exporter: on-time payments from 2 distinct allowed buyers (BUYER, BUYER_B) → Tier 1", exp20.distinctCounterparties >= 2 && exp20.tier === 1, JSON.stringify(exp20));
      check("20b SUPPLIER_B: ≥3 on-time payments, all from ONE buyer → still Tier 0 (wash-trading guard)",
        sb20.qualifyingOnTime >= 3 && sb20.distinctCounterparties === 1 && sb20.tier === 0, JSON.stringify(sb20));
    }

    const s22 = await D.scenario21and22(ctx, (m) => console.log(`      … ${m}`));
    rec.scenario22 = s22;
    const carrierRefusal = `ExposureLimit(0x${Buffer.from("carrierNotAllowed").toString("hex").padEnd(64, "0")}, 10000000000, 0)`;
    check("21a committee (AUDITOR + FIN_B, 2 of 3 ML-DSA) removes the carrier → pool-backed $10,000 draw → on-chain revert ExposureLimit(carrierNotAllowed)",
      ok(s22.removed) && s22.refused.status === "reverted" && s22.refused.decodedError === carrierRefusal, `${tx(s22.removed)} · ${tx(s22.refused)}`);
    check("21b committee restores the carrier → the same draw succeeds", ok(s22.restored) && ok(s22.drawn), `${tx(s22.restored)} · ${tx(s22.drawn)}`);
    const lost = s22.beforeDefault.totalAssets - s22.afterDefault.totalAssets;
    check("22a nobody pays: after due + grace (600 s) anyone marks it Overdue, after defaultAfter (600 s) Defaulted",
      s22.overdue.txs.every((t) => t.status === "success") && s22.defaulted.txs.every((t) => t.status === "success") && s22.exporterRecord.defaulted >= 1,
      `${hashes(s22.overdue.txs)} · ${hashes(s22.defaulted.txs)}`);
    check(`22b write-off of the $10,000 principal: the first-loss reserve (${$(s22.beforeDefault.reserve)}) absorbs it first; lenders lose ${$(lost)}`,
      s22.writeOff.txs.every((t) => t.status === "success") && s22.beforeDefault.reserve > 0n && s22.afterDefault.reserve === 0n && lost === 10_000n * USD - s22.beforeDefault.reserve,
      hashes(s22.writeOff.txs));
  }

  if (!only || only === "23") {
    const s23 = await D.scenario23(ctx);
    rec.scenario23 = s23;
    check("23a relayer unreachable → the exporter's own account submits the same signed registration (own scoped window); obligation registered",
      ok(s23.ok.tx) && s23.ok.tx.route === "direct" && !!s23.ok.id && s23.ok.sentBy?.toLowerCase() === s23.exporterEvm.toLowerCase() && s23.reasons.length > 0,
      `${tx(s23.ok.tx)} from ${s23.ok.sentBy} · window ${s23.ok.tx.windowTx} · #${s23.ok.id} · ${s23.reasons[0]}`);
    check("23b the direct route adds no trust: an intent changed after signing, sent the same way → on-chain revert BadSignature",
      s23.tampered.status === "reverted" && s23.tampered.decodedError === "BadSignature()", tx(s23.tampered));
    check("23c relay-self by a different account: the AUDITOR's account submits the EXPORTER's signed registration → registered (the relayer cannot censor)",
      ok(s23.byOther.tx) && !!s23.byOther.id && s23.byOther.from?.toLowerCase() === s23.byOther.submitter.toLowerCase(),
      `${tx(s23.byOther.tx)} from ${s23.byOther.from} · #${s23.byOther.id}`);
  }
} catch (e) {
  check("run completed without an exception", false, `${(e as Error).stack ?? String(e)}${(e as any)?.cause ? ` · cause: ${(e as any).cause?.code ?? ""} ${(e as any).cause?.message ?? ""}` : ""}`);
}

save();
const failed = checks.filter(([, ok]) => !ok).length;
console.log(`\n${checks.length - failed}/${checks.length} checks passed — record: deployments/demo-runs/${ctx.run}.json`);
process.exit(failed ? 1 : 0);
