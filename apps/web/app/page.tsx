"use client";
import { useEffect, useMemo, useState } from "react";
import * as D from "@harbr/demo";
import { ADDRESSES, NET } from "@harbr/chain";
import { keysOf, ROLES, ROLE_LABEL, RELAYER_URL, VAULT_URL, type Role } from "../lib/keys";
import { useRun, addStep, type RunState, type StepResult } from "../lib/run";
import { Header, LocalOnlyGuard, StepCard, Verifiable, Confidential, type Mode } from "./components";

const ctxFor = (run: string): D.Ctx => ({ keys: (r) => keysOf(r), relayer: RELAYER_URL, vault: VAULT_URL, run });

export default function Home() {
  const { state, update, reset } = useRun();
  const [role, setRole] = useState<Role>("EXPORTER");
  const [mode, setMode] = useState<Mode>("verifiable");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0); // refresh chain reads after each action

  const ctx = useMemo(() => (state ? ctxFor(state.run) : null), [state?.run]); // eslint-disable-line react-hooks/exhaustive-deps

  async function act(step: string, label: string, actor: Role, f: (s: RunState) => Promise<{ result: Omit<StepResult, "label" | "role" | "at">; patch?: (s: RunState) => RunState }>) {
    if (!state || !ctx) return;
    setBusy(`${label}…`);
    setError(null);
    try {
      const { result, patch } = await f(state);
      update((s) => addStep(patch ? patch(s) : s, step, { label, role: ROLE_LABEL[actor], at: new Date().toLocaleTimeString(), ...result }));
    } catch (e) {
      setError(`${label}: ${(e as Error).message}`);
    } finally {
      setBusy(null);
      setTick((t) => t + 1);
    }
  }

  if (!state || !ctx) return <LocalOnlyGuard><main className="loading">Loading…</main></LocalOnlyGuard>;
  const s = state;
  const id = s.obligationId;
  const can = (r: Role) => role === r && !busy;

  const steps = [
    {
      n: 1, title: "Register the $100,000 cocoa invoice; buyer and carrier confirm", expect: "Obligation Confirmed",
      actions: [
        { who: "EXPORTER" as Role, label: "Seal invoice & register", enabled: can("EXPORTER") && !id, run: () => act("1", "Seal invoice & register", "EXPORTER", async () => {
          const doc = await D.exporterSealsInvoice(ctx);
          const reg = await D.registerObligation(ctx, doc.id);
          return { result: { ok: reg.tx.status === "success", tx: reg.tx, note: `obligation #${reg.obligationId} · docHash = invoice container id` }, patch: (st) => ({ ...st, invoice: doc, obligationId: reg.obligationId }) };
        }) },
        { who: "CARRIER" as Role, label: "Seal bill of lading & confirm shipment", enabled: can("CARRIER") && !!id && !s.bl, run: () => act("1", "Seal BL & confirm shipment", "CARRIER", async () => {
          const r = await D.carrierSealsBlAndConfirms(ctx, id!);
          return { result: { ok: r.tx.status === "success", tx: r.tx, note: "blHash = BL container id" }, patch: (st) => ({ ...st, bl: r.doc }) };
        }) },
        { who: "BUYER" as Role, label: "Confirm obligation", enabled: can("BUYER") && !!id, run: () => act("1", "Buyer confirms", "BUYER", async () => {
          const tx = await D.confirmByBuyer(ctx, id!);
          return { result: { ok: tx.status === "success", tx } };
        }) },
      ],
    },
    {
      n: 2, title: "Financier A opens the documents; an outsider tries", expect: "Financier reads them; outsider decrypt fails",
      hint: "Switch to Confidential mode and press “Open in this browser” as Financier A, then as Outsider or Financier B.",
      actions: [],
    },
    {
      n: 3, title: "Financier B registers the same invoice under a new id", expect: "Reverts: duplicate fingerprint",
      actions: [{ who: "FIN_B" as Role, label: "Register the same invoice", enabled: can("FIN_B") && !!s.invoice, run: () => act("3", "Register same invoice", "FIN_B", async () => {
        const tx = await D.duplicateRegistration(ctx, s.invoice!.id);
        return { result: { ok: tx.status === "reverted", expectedRevert: true, tx } };
      }) }],
    },
    {
      n: 4, title: "Sealed offers from A and B; exporter accepts A", expect: "Terms hash on-chain",
      actions: [
        ...(["FIN_A", "FIN_B"] as const).map((fin) => ({ who: fin as Role, label: "Seal & post offer", enabled: can(fin) && !!id && !s.offers[fin === "FIN_A" ? "A" : "B"], run: () => act("4", `${ROLE_LABEL[fin]} posts sealed offer`, fin, async () => {
          const r = await D.postSealedOffer(ctx, fin, id!);
          const k = fin === "FIN_A" ? "A" : "B";
          return { result: { ok: r.tx.status === "success", tx: r.tx, note: `sealed to exporter only · termsHash ${r.termsHash.slice(0, 18)}…` }, patch: (st) => ({ ...st, offers: { ...st.offers, [k]: { doc: r.doc, offerId: r.offerId, termsHash: r.termsHash } } }) };
        }) })),
        { who: "EXPORTER" as Role, label: "Open both offers", enabled: can("EXPORTER") && !!s.offers.A && !!s.offers.B, run: () => act("4", "Exporter opens offers in browser", "EXPORTER", async () => {
          const a = await D.exporterOpensOffer(ctx, s.offers.A!.doc.id, s.offers.A!.termsHash);
          const b = await D.exporterOpensOffer(ctx, s.offers.B!.doc.id, s.offers.B!.termsHash);
          const fmt = (o: typeof a) => (o.ok ? `${o.terms.rateBps / 100}% advance, ${o.terms.feeBps / 100}% fee, max ${D.fmtUsd(BigInt(o.terms.maxAmount))}${o.matchesCommitment ? " ✓ matches commitment" : " ✗"}` : o.error);
          return { result: { ok: a.ok && b.ok, note: `A: ${fmt(a)} · B: ${fmt(b)}` }, patch: (st) => ({ ...st, openedOffers: { A: a.ok ? a.terms : undefined, B: b.ok ? b.terms : undefined } }) };
        }) },
        { who: "EXPORTER" as Role, label: "Accept offer A", enabled: can("EXPORTER") && !!s.openedOffers?.A, run: () => act("4", "Exporter accepts A", "EXPORTER", async () => {
          const tx = await D.acceptOffer(ctx, s.offers.A!.offerId!, s.openedOffers!.A!);
          return { result: { ok: tx.status === "success", tx, note: "terms revealed and checked against A's commitment on chain" } };
        }) },
        { who: "FIN_A" as Role, label: "Fund $80,000 (own account)", enabled: can("FIN_A") && !!id, run: () => act("4", "Financier A funds $80,000", "FIN_A", async () => {
          const r = await D.financierFunds(ctx);
          return { result: { ok: r.txs.every((t) => t.status === "success"), txs: r.txs, note: `own window ${r.windowTx.slice(0, 10)}… · approve exact + fund` } };
        }) },
      ],
    },
    {
      n: 5, title: "Draw $30k, then $60k", expect: "$30k ok; $60k reverts over limit",
      actions: [
        { who: "EXPORTER" as Role, label: "Draw $30,000", enabled: can("EXPORTER") && !!id, run: () => act("5", "Draw $30,000", "EXPORTER", async () => {
          const tx = await D.draw(ctx, D.DEMO.draws.ok1);
          return { result: { ok: tx.status === "success", tx } };
        }) },
        { who: "EXPORTER" as Role, label: "Draw $60,000", enabled: can("EXPORTER") && !!id, run: () => act("5", "Draw $60,000", "EXPORTER", async () => {
          const tx = await D.draw(ctx, D.DEMO.draws.over);
          return { result: { ok: tx.status === "reverted", expectedRevert: true, tx } };
        }) },
      ],
    },
    {
      n: 6, title: "Draw $50k", expect: "Succeeds; limit now fully used",
      actions: [{ who: "EXPORTER" as Role, label: "Draw $50,000", enabled: can("EXPORTER") && !!id, run: () => act("6", "Draw $50,000", "EXPORTER", async () => {
        const tx = await D.draw(ctx, D.DEMO.draws.ok2);
        return { result: { ok: tx.status === "success", tx } };
      }) }],
    },
    {
      n: 7, title: "Forged buyer confirmation", expect: "Reverts: bad signature",
      actions: [{ who: "EXPORTER" as Role, label: "Forge buyer confirmation", enabled: can("EXPORTER") && !s.forged, run: () => act("7", "Exporter forges buyer confirmation", "EXPORTER", async () => {
        const r = await D.forgedConfirmation(ctx);
        return { result: { ok: r.forged.status === "reverted", expectedRevert: true, tx: r.forged, note: `on a second invoice (#${r.obligationId}, $10,000) signed by the exporter's key, not the buyer's` }, patch: (st) => ({ ...st, forged: { doc: r.doc, obligationId: r.obligationId } }) };
      }) }],
    },
    {
      n: 8, title: "Buyer pays $100k into the lockbox", expect: "Financier repaid first, exporter gets the rest, status Paid",
      actions: [{ who: "BUYER" as Role, label: "Pay $100,000 (own account)", enabled: can("BUYER") && !!id, run: () => act("8", "Buyer pays $100,000", "BUYER", async () => {
        const r = await D.buyerPays(ctx, id!);
        return { result: { ok: r.tx.txs.every((t) => t.status === "success"), txs: r.tx.txs, note: `financier A +${D.fmtUsd(r.toFinancier)} · exporter +${D.fmtUsd(r.toExporter)}` }, patch: (st) => ({ ...st, waterfall: { toFinancier: r.toFinancier.toString(), toExporter: r.toExporter.toString() } }) };
      }) }],
    },
  ];

  return (
    <LocalOnlyGuard>
      <Header role={role} setRole={setRole} mode={mode} setMode={setMode} run={s.run} onReset={() => { if (confirm("Start a new demo run? (new invoice number; the on-chain history of this run stays)")) reset(); }} />
      {busy && <div className="busy">⏳ {busy} <span>(signing in this browser · relayer → QoreChain Diana)</span></div>}
      {error && <div className="error-bar" onClick={() => setError(null)}>⚠ {error}</div>}
      <main className="layout">
        <section className="rail">
          <h2>Cocoa demo · INV-2026-{s.run}</h2>
          {steps.map((st) => (
            <StepCard key={st.n} n={st.n} title={st.title} expect={st.expect} hint={"hint" in st ? st.hint : undefined} actions={st.actions} results={s.steps[String(st.n)] ?? []} role={role} />
          ))}
        </section>
        <section className="panel">
          {mode === "verifiable" ? <Verifiable state={s} tick={tick} /> : <Confidential state={s} role={role} ctx={ctx} />}
        </section>
      </main>
      <footer className="foot">
        HARBR · QoreChain Diana testnet (chain {NET.chainId}) · contracts: registry {ADDRESSES.ObligationRegistry.slice(0, 10)}… ·
        hUSD is a <b>simulated</b> test token · all parties and documents are <b>fictional</b> · testnet demo keys, local only
      </footer>
    </LocalOnlyGuard>
  );
}

export { ROLES };
