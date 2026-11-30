// End-to-end run of all 8 demo scenarios on Diana (CLAUDE.md §6 "End-to-end scenario test for all 8 demo
// scenarios"), through the same @harbr/demo flows the web app uses, the live relayer and the vault.
// Needs: relayer (pnpm --filter @harbr/relayer start) and vault (pnpm --filter @harbr/vault start) running.
// Writes deployments/demo-runs/<run>.json with every tx hash. Exits non-zero on any unexpected result.
import { writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import * as D from "@harbr/demo";
import { keysOf, ROOT } from "./lib/env.ts";

const ctx: D.Ctx = {
  keys: (r) => keysOf(r),
  relayer: process.env.RELAYER_URL ?? "http://localhost:8788",
  vault: process.env.VAULT_URL ?? "http://localhost:8787",
  run: process.env.DEMO_RUN ?? D.newRunId(),
};
const rec: Record<string, unknown> = { run: ctx.run, startedAt: new Date().toISOString() };
const checks: [string, boolean, string][] = [];
const check = (name: string, ok: boolean, detail = "") => {
  checks.push([name, ok, detail]);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
};
const tx = (t: D.TxResult) => `${t.status ?? `http ${t.http}`} ${t.txHash ?? ""} ${t.decodedError ?? t.error ?? ""}`.trim();

console.log(`HARBR demo run ${ctx.run} — invoice INV-2026-${ctx.run}`);

// 1 ─ register + confirm
const inv = await D.exporterSealsInvoice(ctx);
rec.invoiceDoc = inv;
check("1a exporter seals invoice in client (hybrid ML-KEM-1024+X25519) and uploads ciphertext", inv.mode === "hybrid", `${inv.id} ${inv.containerBytes} B to ${inv.recipients.join(",")}`);
const reg = await D.registerObligation(ctx, inv.id);
rec.register = reg;
check("1b RegisterObligation (exporter ML-DSA) lands", reg.tx.status === "success" && !!reg.obligationId, `${tx(reg.tx)} id=${reg.obligationId}`);
const id = reg.obligationId!;
const bl = await D.carrierSealsBlAndConfirms(ctx, id);
rec.bl = bl;
check("1c carrier seals BL and confirms shipment (blHash = BL container id)", bl.tx.status === "success", `${bl.doc.id} · ${tx(bl.tx)}`);
const buyerOpen = await D.openFromVault(ctx, "BUYER", inv.id);
check("1d buyer opens the invoice client-side (signature checked against exporter's on-chain key)", buyerOpen.ok);
const conf = await D.confirmByBuyer(ctx, id);
rec.confirmBuyer = conf;
const o1 = await D.getObligation(id);
check("1e buyer confirms → status Confirmed", conf.status === "success" && o1.statusName === "Confirmed", `${tx(conf)} status=${o1.statusName}`);

// 2 ─ who can read
for (const [role, docId, want] of [["FIN_A", inv.id, true], ["FIN_A", bl.doc.id, true], ["OUTSIDER", inv.id, false], ["FIN_B", inv.id, false], ["OUTSIDER", bl.doc.id, false]] as const) {
  const r = await D.openFromVault(ctx, role, docId);
  check(`2 ${role} opens ${docId === inv.id ? "invoice" : "BL"} → ${want ? "reads it" : "fails"}`, r.ok === want, r.ok ? `${r.ms.toFixed(0)} ms` : r.error);
}

// 3 ─ double financing
const dup = await D.duplicateRegistration(ctx, inv.id);
rec.duplicate = dup;
check("3 financier B registers the same invoice → on-chain revert DuplicateFingerprint", dup.status === "reverted" && !!dup.decodedError?.startsWith("DuplicateFingerprint"), tx(dup));

// 4 ─ sealed offers, accept A, fund
const offA = await D.postSealedOffer(ctx, "FIN_A", id);
const offB = await D.postSealedOffer(ctx, "FIN_B", id);
rec.offers = { A: offA, B: offB };
check("4a financiers A and B post sealed offers (terms committed, sealed to exporter only)", offA.tx.status === "success" && offB.tx.status === "success", `A ${offA.tx.txHash} · B ${offB.tx.txHash}`);
const seeA = await D.exporterOpensOffer(ctx, offA.doc.id, offA.termsHash);
const seeB = await D.exporterOpensOffer(ctx, offB.doc.id, offB.termsHash);
check("4b exporter opens both offers client-side; terms match commitments", seeA.ok && seeB.ok && seeA.matchesCommitment && seeB.matchesCommitment,
  seeA.ok && seeB.ok ? `A ${seeA.terms.rateBps / 100}%/${seeA.terms.feeBps / 100}% · B ${seeB.terms.rateBps / 100}%/${seeB.terms.feeBps / 100}%` : "");
const bPeek = await D.openFromVault(ctx, "FIN_B", offA.doc.id);
check("4c financier B cannot read A's sealed offer", !bPeek.ok, bPeek.ok ? "" : bPeek.error);
const acc = await D.acceptOffer(ctx, offA.offerId!, (seeA as { terms: D.OfferTerms }).terms);
const accepted = await D.getAccepted(id);
rec.accept = acc;
check("4d exporter accepts A (ML-DSA) → terms hash on chain, status Financed", acc.status === "success" && accepted.termsHash === offA.termsHash && (await D.getObligation(id)).statusName === "Financed", `${tx(acc)} termsHash=${accepted.termsHash}`);
const fund = await D.financierFunds(ctx);
rec.fund = fund;
check("4e financier A funds $80,000 from its own account (approve exact + fund)", fund.txs.every((t) => t.status === "success"), fund.txs.map((t) => t.txHash).join(" "));

// 5, 6 ─ collateral limit
const ex = await keysOf("EXPORTER");
check("5a limit before draws = $80,000", (await D.limitOf(ex.evm)).limit === 80_000n * D.USD);
const d30 = await D.draw(ctx, D.DEMO.draws.ok1);
check("5b draw $30,000 → success", d30.status === "success", tx(d30));
const d60 = await D.draw(ctx, D.DEMO.draws.over);
check("5c draw $60,000 → on-chain revert OverLimit($60,000 > $50,000)", d60.status === "reverted" && d60.decodedError === "OverLimit(60000000000, 50000000000)", tx(d60));
const d50 = await D.draw(ctx, D.DEMO.draws.ok2);
const lim = await D.limitOf(ex.evm);
check("6 draw $50,000 → success; limit now $0", d50.status === "success" && lim.limit === 0n, `${tx(d50)} outstanding=${D.fmtUsd(lim.outstanding)}`);
rec.draws = { d30, d60, d50 };

// 7 ─ forged confirmation
const forged = await D.forgedConfirmation(ctx);
rec.forged = forged;
check("7 forged buyer confirmation (signed by exporter) → on-chain revert BadSignature", forged.forged.status === "reverted" && forged.forged.decodedError === "BadSignature()", `${tx(forged.forged)} (obligation ${forged.obligationId})`);

// 8 ─ payment waterfall
const pay = await D.buyerPays(ctx, id);
rec.pay = { txs: pay.tx.txs, windowTx: pay.tx.windowTx, toFinancier: pay.toFinancier.toString(), toExporter: pay.toExporter.toString() };
const o8 = await D.getObligation(id);
check("8 buyer pays $100,000 → financier $81,600 first, exporter $18,400, status Paid",
  pay.tx.txs.every((t) => t.status === "success") && pay.toFinancier === 81_600n * D.USD && pay.toExporter === 18_400n * D.USD && o8.statusName === "Paid",
  `${pay.tx.txs.map((t) => t.txHash).join(" ")} → A +${D.fmtUsd(pay.toFinancier)}, exporter +${D.fmtUsd(pay.toExporter)}, ${o8.statusName}`);

rec.checks = checks;
rec.finishedAt = new Date().toISOString();
mkdirSync(resolve(ROOT, "deployments/demo-runs"), { recursive: true });
writeFileSync(resolve(ROOT, `deployments/demo-runs/${ctx.run}.json`), JSON.stringify(rec, (_, v) => (typeof v === "bigint" ? v.toString() : v), 2) + "\n");
const failed = checks.filter(([, ok]) => !ok).length;
console.log(`\n${checks.length - failed}/${checks.length} checks passed — record: deployments/demo-runs/${ctx.run}.json`);
process.exit(failed ? 1 : 0);
