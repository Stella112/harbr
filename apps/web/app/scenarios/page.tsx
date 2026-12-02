"use client";
import { useEffect, useMemo, useState } from "react";
import * as D from "@harbr/demo";
import { ADDRESSES, NET } from "@harbr/chain";
import { keysOf, ROLE_LABEL, RELAYER_URL, VAULT_URL, type Role } from "../../lib/keys";
import { useRun, addStep, type RunState, type StepResult } from "../../lib/run";
import { signIn } from "../../lib/siwq";
import { LocalOnlyGuard, StepResults, Verifiable, Confidential, type Mode, type Submit } from "../components";
import { AppShell, Segmented } from "../shell";

// submit: "fallback" = relayer first, the signer's own account if the relayer is down; "direct" = always own account
const ctxFor = (run: string, submit: Submit): D.Ctx => ({ keys: (r) => keysOf(r as Role), relayer: RELAYER_URL, vault: VAULT_URL, run, submit });
type T = { txHash?: string; status?: string; decodedError?: string; route?: "relayer" | "direct" };
const flat = (ts: (T | undefined)[]) => ts.filter(Boolean).map((t) => ({ txHash: t!.txHash as `0x${string}`, status: t!.status ?? "—", decodedError: t!.decodedError, route: t!.route }));
const allOk = (ts: (T | undefined)[]) => ts.every((t) => t?.status === "success");
const BUYER_HEX = `0x${Array.from(new TextEncoder().encode("buyer"), (b) => b.toString(16).padStart(2, "0")).join("").padEnd(64, "0")}`;

// Plain-English story for each scenario, grouped into four chapters (dashboard guide).
type Chapter = { key: string; title: string; tone: "green" | "blue" | "orange" | "ink"; steps: number[] };
const CHAPTERS: Chapter[] = [
  { key: "ready", title: "Get the invoice ready", tone: "green", steps: [1, 2] },
  { key: "fraud", title: "Stop fraud", tone: "blue", steps: [3, 7] },
  { key: "borrow", title: "Borrow and repay", tone: "orange", steps: [4, 5, 6, 8] },
  { key: "more", title: "Go further", tone: "ink", steps: [9, 10, 11, 12, 13, 14, 15, 16] },
];
const STORY: Record<number, { title: string; lead: string }> = {
  1: { title: "Register the cocoa invoice", lead: "The exporter seals the $100,000 invoice to the buyer and registers it on chain. The carrier confirms shipment and the buyer accepts the goods, each signing with their own post-quantum key." },
  2: { title: "Who can read what", lead: "Each party opens only what was sealed to them. The auditor can ask for the full pack, and that request is logged on chain. Switch the view to Confidential to open documents as any party." },
  3: { title: "Try to finance it twice", lead: "Financier B registers the same invoice again under a new id. HARBR refuses it on chain. A deliberately weak registry, for comparison, accepts it twice." },
  4: { title: "Collect offers and accept one", lead: "Two lenders seal their offers to the exporter only. The exporter opens them in this browser, accepts Financier A's, and the accepted terms are fixed on chain." },
  5: { title: "Borrow within the limit", lead: "The accepted invoice backs an $80,000 limit. A $30,000 draw goes through; a further $60,000 would go over the limit, so the chain refuses it." },
  6: { title: "Use the rest of the limit", lead: "$50,000 is exactly what is left of the limit, so this draw succeeds." },
  7: { title: "Forge the buyer's signature", lead: "The exporter tries to accept a second invoice on the buyer's behalf. The signature does not match the buyer's key, so the chain refuses it." },
  8: { title: "The buyer pays", lead: "The buyer pays $100,000 into the lockbox. Financier A is repaid first, with its fee; the exporter receives the rest and the invoice is marked Paid." },
  9: { title: "Limits rise with each milestone", lead: "A second exporter's invoice backs 60% once shipped. A $65,000 draw is refused, $60,000 goes through, and the limit rises to 80% when the buyer accepts." },
  10: { title: "A good record earns a better rate", lead: "Three invoices paid on time, to two different approved buyers, lift the exporter to Tier 1. Its next $100,000 invoice backs $85,000 instead of $80,000." },
  11: { title: "Paid early on the buyer's credit", lead: "A large buyer and Financier A sign a program at 9% a year. The supplier takes $49,260.28 today on a $50,000 invoice due in 60 days." },
  12: { title: "A pool of lenders funds a draw", lead: "Financiers A and B deposit into a shared vault. The pool funds a draw, is repaid with a $1,000 fee, and both lenders redeem more than they put in." },
  13: { title: "The pool's risk limits hold", lead: "Two of the three committee members lower the per-buyer limit. A pool loan above it is refused on chain." },
  14: { title: "Damaged goods: a credit note", lead: "Seller and buyer both sign a $10,000 credit note. The invoice's value drops, the exporter is now over its limit, and new draws are blocked." },
  15: { title: "A dispute, settled by both sides", lead: "The buyer opens a dispute with sealed evidence. The invoice leaves the limit until seller and buyer both sign a resolution." },
  16: { title: "Two lenders share one invoice", lead: "Financiers A and B fund a $60,000 draw 60/40 and are repaid pro rata, with the fee." },
};
const TONE: Record<Chapter["tone"], string> = { green: "var(--green)", blue: "var(--blue)", orange: "var(--orange)", ink: "var(--muted)" };

export default function Home() {
  const { state, update, reset } = useRun();
  const [role, setRole] = useState<Role>("EXPORTER");
  const [mode, setMode] = useState<Mode>("verifiable");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0); // refresh chain reads after each action
  // Sign-In-With-QoreChain (8.2.6): switching role signs that role in (secp256k1 + ML-DSA-87, verified by the server
  // against the key registered on chain). Actions are enabled only for the signed-in role.
  const [session, setSession] = useState<{ role: Role; address: string } | { role: Role; error: string } | null>(null);
  useEffect(() => {
    let live = true;
    setSession(null);
    signIn(role).then((s) => live && setSession({ role, address: s.address })).catch((e) => live && setSession({ role, error: (e as Error).message }));
    return () => { live = false; };
  }, [role]);

  const [submit, setSubmit] = useState<Submit>("fallback");
  const ctx = useMemo(() => (state ? ctxFor(state.run, submit) : null), [state?.run, submit]); // eslint-disable-line react-hooks/exhaustive-deps
  const [sel, setSel] = useState<number | null>(null);
  const [glance, setGlance] = useState<{ ob: any; lim: any } | null>(null);
  useEffect(() => {
    let live = true;
    (async () => {
      const exporter = await keysOf("EXPORTER");
      const id = state?.obligationId;
      const [ob, lim] = await Promise.all([id ? D.getObligation(id) : null, D.limitOf(exporter.evm)]);
      if (live) setGlance({ ob, lim });
    })().catch(() => live && setGlance(null));
    return () => { live = false; };
  }, [state?.obligationId, tick]);

  async function act(step: string, label: string, actor: Role, f: (s: RunState) => Promise<{ result: Omit<StepResult, "label" | "role" | "at">; patch?: (s: RunState) => RunState }>) {
    if (!state || !ctx) return;
    setSel(Number(step)); // stay on the scenario being run
    setBusy(`${label}…`);
    setError(null);
    try {
      // the button names the party; switch to it and sign in as it (QoreSign) before acting
      if (actor !== role) {
        setRole(actor);
        setBusy(`Signing in as ${ROLE_LABEL[actor]}…`);
        const sess = await signIn(actor);
        setSession({ role: actor, address: sess.address });
        setBusy(`${label}…`);
      }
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
  const v2 = s.v2 ?? {};
  const signedIn = !!session && session.role === role && "address" in session;
  const can = (_r: Role) => !busy; // buttons switch to their party themselves
  void signedIn;
  const patchV2 = (k: string, v: unknown) => (st: RunState) => ({ ...st, v2: { ...(st.v2 ?? {}), [k]: v } });

  const steps = [
    {
      n: 1, title: "Register the $100,000 cocoa invoice; carrier ships, buyer accepts", expect: "Shipped (60%) → Accepted (80%)",
      actions: [
        { who: "EXPORTER" as Role, label: "Seal invoice & register", enabled: can("EXPORTER") && !id, run: () => act("1", "Seal invoice & register", "EXPORTER", async () => {
          const doc = await D.exporterSealsInvoice(ctx);
          const reg = await D.registerObligation(ctx, doc.id);
          return { result: { ok: reg.tx.status === "success", tx: reg.tx, note: `obligation #${reg.obligationId} · full invoice sealed to the buyer only · docHash = container id` }, patch: (st) => ({ ...st, invoice: doc, obligationId: reg.obligationId }) };
        }) },
        { who: "CARRIER" as Role, label: "Seal bill of lading & confirm shipment", enabled: can("CARRIER") && !!id && !s.bl, run: () => act("1", "Seal BL & confirm shipment", "CARRIER", async () => {
          const r = await D.carrierSealsBlAndConfirms(ctx, id!);
          return { result: { ok: r.tx.status === "success", tx: r.tx, note: "Shipped · 60% advance milestone · blHash = BL container id" }, patch: (st) => ({ ...st, bl: r.doc }) };
        }) },
        { who: "BUYER" as Role, label: "Accept goods & invoice", enabled: can("BUYER") && !!s.bl, run: () => act("1", "Buyer accepts", "BUYER", async () => {
          const tx = await D.confirmByBuyer(ctx, id!);
          return { result: { ok: tx.status === "success", tx, note: "Accepted · 80% advance milestone" } };
        }) },
        { who: "EXPORTER" as Role, label: "Seal disclosure tiers", enabled: can("EXPORTER") && !!s.invoice && !s.summary, run: () => act("1", "Disclosure tiers (summary → bidders, totals → auditor)", "EXPORTER", async () => {
          const r = await D.sealDisclosureTiers(ctx, id!, s.invoice!.id);
          return { result: { ok: allOk(r.txs), txs: flat(r.txs), note: "FULL → buyer · SUMMARY → Financiers A and B · TOTALS → auditor; each hand-over logged in DisclosureLog" }, patch: (st) => ({ ...st, summary: r.summary, totals: r.totals }) };
        }) },
      ],
    },
    {
      n: 2, title: "Who can read what: tiers, and an outsider", expect: "Each role opens only its tier; outsider decrypt fails",
      hint: "Confidential mode → “Open in this browser” as each role. After step 4 the accepted financier gets the full pack; the auditor gets it only on a logged request.",
      actions: [
        { who: "AUDITOR" as Role, label: "Request the full pack (logged)", enabled: can("AUDITOR") && !!id && !s.auditRequestId, run: () => act("2", "Auditor requests full pack", "AUDITOR", async () => {
          const r = await D.auditorRequestsFullPack(ctx, id!);
          return { result: { ok: r.tx.status === "success", tx: r.tx, note: `request #${r.requestId} on chain` }, patch: (st) => ({ ...st, auditRequestId: r.requestId }) };
        }) },
        { who: "EXPORTER" as Role, label: "Fulfil auditor request", enabled: can("EXPORTER") && !!s.auditRequestId && !s.auditPack, run: () => act("2", "Exporter fulfils the auditor's request", "EXPORTER", async () => {
          const r = await D.sealFullPack(ctx, id!, s.bl!.id, "AUDITOR", s.auditRequestId);
          return { result: { ok: r.tx.status === "success", tx: r.tx, note: "full pack sealed to the auditor · FULL_ON_REQUEST, fulfilled once" }, patch: (st) => ({ ...st, auditPack: r.pack }) };
        }) },
      ],
    },
    {
      n: 3, title: "Financier B registers the same invoice under a new id", expect: "Reverts: duplicate fingerprint (the naive registry is fooled)",
      actions: [
        { who: "FIN_B" as Role, label: "Register the same invoice", enabled: can("FIN_B") && !!s.invoice, run: () => act("3", "Register same invoice", "FIN_B", async () => {
          const tx = await D.duplicateRegistration(ctx, s.invoice!.id);
          return { result: { ok: tx.status === "reverted", expectedRevert: true, tx } };
        }) },
        { who: "EXPORTER" as Role, label: "Weak control: naive registry", enabled: can("EXPORTER") && !s.naive, run: () => act("3", "WEAK CONTROL · NaiveInvoiceRegistry", "EXPORTER", async () => {
          const r = await D.naiveDoubleFinance(ctx);
          return { result: { ok: allOk([...r.registerTxs, r.financeA, r.financeB]), txs: flat([...r.registerTxs, r.financeA, r.financeB]), note: `${r.invoiceNumber} registered twice (#${r.ids.join(", #")}) and financed by A AND B — no fingerprint check, trusts msg.sender` }, patch: (st) => ({ ...st, naive: { invoiceNumber: r.invoiceNumber, ids: r.ids } }) };
        }) },
      ],
    },
    {
      n: 4, title: "Sealed offers from A and B; exporter accepts A", expect: "Terms hash on-chain; full pack to A only",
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
        { who: "EXPORTER" as Role, label: "Seal full pack to A", enabled: can("EXPORTER") && !!s.openedOffers?.A && !!s.bl && !s.fullPack, run: () => act("4", "Full pack → accepted financier A", "EXPORTER", async () => {
          const r = await D.sealFullPack(ctx, id!, s.bl!.id, "FIN_A");
          return { result: { ok: r.tx.status === "success", tx: r.tx, note: "invoice + BL sealed to Financier A only · logged FULL" }, patch: (st) => ({ ...st, fullPack: r.pack }) };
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
      n: 7, title: "Forged buyer acceptance", expect: "Reverts: bad signature",
      actions: [{ who: "EXPORTER" as Role, label: "Forge buyer acceptance", enabled: can("EXPORTER") && !s.forged, run: () => act("7", "Exporter forges buyer acceptance", "EXPORTER", async () => {
        const r = await D.forgedConfirmation(ctx);
        return { result: { ok: r.forged.status === "reverted", expectedRevert: true, tx: r.forged, note: `on a second, shipped invoice (#${r.obligationId}, $10,000) signed by the exporter's key, not the buyer's` }, patch: (st) => ({ ...st, forged: { doc: r.doc, obligationId: r.obligationId } }) };
      }) }],
    },
    {
      n: 8, title: "Buyer pays $100k into the lockbox", expect: "Financier repaid first, exporter gets the rest, status Paid",
      actions: [{ who: "BUYER" as Role, label: "Pay $100,000 (own account)", enabled: can("BUYER") && !!id, run: () => act("8", "Buyer pays $100,000", "BUYER", async () => {
        const r = await D.buyerPays(ctx, id!);
        return { result: { ok: r.tx.txs.every((t) => t.status === "success"), txs: r.tx.txs, note: `financier A +${D.fmtUsd(r.toFinancier)} · exporter +${D.fmtUsd(r.toExporter)} · on-time payment recorded in CreditHistory` }, patch: (st) => ({ ...st, waterfall: { toFinancier: r.toFinancier.toString(), toExporter: r.toExporter.toString() } }) };
      }) }],
    },
    {
      n: 9, title: "Milestones: draw $65k at Shipped (Supplier B, NG)", expect: "Reverts OverLimit; $60k succeeds; acceptance lifts to 80%",
      hint: "One click runs every party's step with its own key: Supplier B registers (IRN placeholder in the sealed invoice), carrier ships, Financier A's 80% offer is accepted, then the draws.",
      actions: [
        { who: "SUPPLIER_B" as Role, label: "Run scenario 9", enabled: can("SUPPLIER_B") && !v2.s9, run: () => act("9", "Shipped limit $60k: $65k then $60k", "SUPPLIER_B", async () => {
          const r = await D.scenario9(ctx);
          const good = r.limitShipped === 60_000n * D.USD && r.over.status === "reverted" && r.ok.status === "success" && r.limitAccepted === 20_000n * D.USD;
          return { result: { ok: good, expectedRevert: true, txs: flat([...r.setup, ...r.fund.txs, r.over, r.ok, r.accept]), note: `limit at Shipped ${D.fmtUsd(r.limitShipped)} · $65k → ${r.over.decodedError} · $60k ${r.ok.status} · buyer accepts → +${D.fmtUsd(r.limitAccepted)}` }, patch: patchV2("s9", { id: r.obligationId, limitShipped: String(r.limitShipped) }) };
        }) },
        { who: "BUYER" as Role, label: "Pay Supplier B's invoice", enabled: can("BUYER") && !!v2.s9 && !v2.s9paid, run: () => act("9", "Buyer pays Supplier B $100,000", "BUYER", async () => {
          const r = await D.scenario9Settle(ctx, v2.s9.id);
          return { result: { ok: r.tx.txs.every((t) => t.status === "success"), txs: r.tx.txs, note: `A +${D.fmtUsd(r.toFinancier)} first · Supplier B +${D.fmtUsd(r.toExporter)}` }, patch: patchV2("s9paid", true) };
        }) },
      ],
    },
    {
      n: 10, title: "Portable credit history: Tier 1", expect: "Accepted limit becomes $85k",
      hint: "Tier 1 = ≥3 on-time payments from ≥2 committee-allowed buyers, no defaults → +5% on the Accepted rate, capped at 85%. Demo history (3 small paid invoices) is labelled as such.",
      actions: [
        { who: "EXPORTER" as Role, label: "Seed demo history (3 paid)", enabled: can("EXPORTER") && !v2.s10, run: () => act("10", "Demo history: 3 small invoices paid on time", "EXPORTER", async () => {
          const r = await D.seedHistory(ctx, "EXPORTER", 3);
          const rec = await D.creditRecord((await keysOf("EXPORTER")).evm);
          return { result: { ok: rec.tier === 1, txs: flat(r.flatMap((x) => [...x.txs, ...(x.pay as any).txs])), note: `LABELLED DEMO HISTORY · on time ${rec.paidOnTime} · Tier ${rec.tier}` } };
        }) },
        { who: "EXPORTER" as Role, label: "Tier-1 invoice: B offers 90%", enabled: can("EXPORTER") && !v2.s10, run: () => act("10", "Accepted $100k with a 90% offer", "EXPORTER", async () => {
          const r = await D.scenario10(ctx);
          return { result: { ok: r.limitAdded === 85_000n * D.USD, txs: flat(r.txs), note: `Tier ${r.record.tier} · rate ${r.rate / 100}% (80 + 5, capped 85) · limit +${D.fmtUsd(r.limitAdded)}` }, patch: patchV2("s10", { id: r.obligationId }) };
        }) },
        { who: "EXPORTER" as Role, label: "Share history with Financier B", enabled: can("EXPORTER") && !s.historyPack, run: () => act("10", "Share sealed history pack (consent on chain)", "EXPORTER", async () => {
          const r = await D.shareHistory(ctx, "FIN_B");
          return { result: { ok: r.tx.status === "success", tx: r.tx, note: "history pack sealed to Financier B · HistoryShared(exporter, lender, packHash)" }, patch: (st) => ({ ...st, historyPack: r.pack }) };
        }) },
        { who: "BUYER" as Role, label: "Pay the Tier-1 invoice", enabled: can("BUYER") && !!v2.s10 && !v2.s10paid, run: () => act("10", "Buyer pays $100,000", "BUYER", async () => {
          const r = await D.scenario10Settle(ctx, v2.s10.id);
          return { result: { ok: r.tx.txs.every((t) => t.status === "success"), txs: r.tx.txs, note: `exporter +${D.fmtUsd(r.toExporter)} (nothing drawn)` }, patch: patchV2("s10paid", true) };
        }) },
      ],
    },
    {
      n: 11, title: "Buyer program: early payment on a $50k invoice", expect: "Supplier receives $49,260.28",
      hint: "Buyer and Financier A both sign the program (9% a year); the buyer approves 3 invoices from 2 suppliers in one signed transaction; the exporter takes early payment.",
      actions: [
        { who: "BUYER" as Role, label: "Run scenario 11", enabled: can("BUYER") && !v2.s11, run: () => act("11", "Program, batch approval, early payment", "BUYER", async () => {
          const r = await D.scenario11(ctx);
          return { result: { ok: r.received === 49_260_280_000n, txs: flat([r.create, ...r.fund.txs, ...r.setup, r.approve, r.early]), note: `${r.days} days at 9%: discount ${D.fmtUsd(r.discount)} → supplier receives ${D.fmtUsd(r.received)} now · its own 18% offer would cost ${D.fmtUsd(r.standaloneDiscount)}` }, patch: patchV2("s11", { ids: r.obligations, received: String(r.received), discount: String(r.discount), standalone: String(r.standaloneDiscount) }) };
        }) },
        { who: "BUYER" as Role, label: "Pay at maturity", enabled: can("BUYER") && !!v2.s11 && !v2.s11paid, run: () => act("11", "Buyer pays the 3 payables", "BUYER", async () => {
          const r = await D.scenario11Settle(ctx, v2.s11.ids);
          return { result: { ok: r.every((p) => p.tx.txs.every((t) => t.status === "success")), txs: r.flatMap((p) => p.tx.txs), note: `Financier A repaid the full face ${D.fmtUsd(r[0]!.toFinancier)} (advance + discount earned)` }, patch: patchV2("s11paid", true) };
        }) },
      ],
    },
    {
      n: 12, title: "Lender pool (Asset Kit ERC-4626) funds a draw", expect: "Share value up; A and B redeem the exact amounts",
      actions: [{ who: "FIN_A" as Role, label: "Run scenario 12", enabled: can("FIN_A") && !v2.s12, run: () => act("12", "Pool: deposits, draw, repayment, redemptions", "FIN_A", async () => {
        const r = await D.scenario12(ctx);
        return { result: { ok: r.draw.status === "success" && r.afterRepay.totalAssets - r.afterDeposits.totalAssets === 1_000n * D.USD, txs: flat([...r.depA.txs, ...r.depB.txs, ...r.setup, r.draw, ...r.pay.tx.txs, ...r.redeemA.txs, ...r.redeemB.txs]), note: `pool ${D.fmtUsd(r.afterDeposits.totalAssets)} → ${D.fmtUsd(r.afterRepay.totalAssets)} after the $1,000 fee · A redeems ${D.fmtUsd(r.redeemable.A)} · B ${D.fmtUsd(r.redeemable.B)}${r.freshPool ? "" : " (pool not fresh: ±1¢ dust)"}` }, patch: patchV2("s12", { A: String(r.redeemable.A), B: String(r.redeemable.B) }) };
      }) }],
    },
    {
      n: 13, title: "Pool pull above the buyer exposure limit", expect: "Reverts ExposureLimit",
      hint: "2 of 3 committee members (Auditor + Financier B) sign the new limit with ML-DSA; the pool refuses a pull above it.",
      actions: [{ who: "AUDITOR" as Role, label: "Run scenario 13", enabled: can("AUDITOR") && !v2.s13, run: () => act("13", "Committee lowers buyer limit; pool refuses", "AUDITOR", async () => {
        const r = await D.scenario13(ctx);
        const good = r.refused.status === "reverted" && !!r.refused.decodedError?.startsWith(`ExposureLimit(${BUYER_HEX}`);
        return { result: { ok: good, expectedRevert: true, txs: flat([r.setLow, ...r.setup, r.refused, r.restore, ...r.settle.tx.txs]), note: `per-buyer limit → $40,000 · $50,000 pull → ExposureLimit("buyer", 50000, 40000) · limit restored · invoice paid (clean-up)` }, patch: patchV2("s13", true) };
      }) }],
    },
    {
      n: 14, title: "Delivery, credit note, margin shortfall", expect: "Face $90k; MarginShortfall $8k; further draws revert",
      hint: "Carrier confirms delivery (sealed proof of delivery); seller AND buyer sign a $10,000 credit note for damaged bags.",
      actions: [{ who: "SUPPLIER_B" as Role, label: "Run scenario 14", enabled: can("SUPPLIER_B") && !v2.s14, run: () => act("14", "Delivery → credit note → shortfall", "SUPPLIER_B", async () => {
        const r = await D.scenario14(ctx);
        const good = r.shortfall === 8_000n * D.USD && r.blocked.status === "reverted";
        const pay = await D.scenario14Settle(ctx, r.obligationId);
        return { result: { ok: good, expectedRevert: true, txs: flat([...r.setup, r.credit, r.blocked, ...pay.tx.txs]), note: `face → ${D.fmtUsd(r.faceAfter)} · MarginShortfall ${D.fmtUsd(r.shortfall)} · $1 draw → ${r.blocked.decodedError} · buyer paid the reduced face` }, patch: patchV2("s14", true) };
      }) }],
    },
    {
      n: 15, title: "Dispute with sealed evidence; both sides resolve", expect: "Leaves the limit; resumes at $95k after a $5k adjustment",
      hint: "Evidence is sealed to the supplier, Financier A and the auditor; resolution needs the seller's AND the buyer's ML-DSA signatures.",
      actions: [{ who: "BUYER" as Role, label: "Run scenario 15", enabled: can("BUYER") && !v2.s15, run: () => act("15", "Dispute → two-party resolution", "BUYER", async () => {
        const r = await D.scenario15(ctx);
        const pay = await D.scenario15Settle(ctx, r.obligationId);
        return { result: { ok: r.limitDisputed === 0n && r.statusAfter === "Financed", txs: flat([...r.setup, r.opened, r.resolved, ...pay.tx.txs]), note: `limit ${D.fmtUsd(r.limitBefore)} → ${D.fmtUsd(r.limitDisputed)} while disputed → ${D.fmtUsd(r.limitAfter)} after resolution · face ${D.fmtUsd(r.faceAfter)} · evidence ${r.evidence.id.slice(0, 14)}…` }, patch: patchV2("s15", true) };
      }) }],
    },
    {
      n: 16, title: "Two lenders split one invoice (60/40)", expect: "A funds $36k, B $24k; repaid $36,720 and $24,480",
      actions: [{ who: "EXPORTER" as Role, label: "Run scenario 16", enabled: can("EXPORTER") && !v2.s16, run: () => act("16", "Syndicate 60/40", "EXPORTER", async () => {
        const r = await D.scenario16(ctx);
        return { result: { ok: r.toA === 36_720n * D.USD && r.toB === 24_480n * D.USD, txs: flat([...r.setup, r.accept, ...r.fund, r.draw, ...r.pay.tx.txs]), note: `drawn A ${D.fmtUsd(r.drawnA)} · B ${D.fmtUsd(r.drawnB)} → repaid A ${D.fmtUsd(r.toA)} · B ${D.fmtUsd(r.toB)} · exporter ${D.fmtUsd(r.toExporter)}` }, patch: patchV2("s16", true) };
      }) }],
    },
  ];

  const resultsOf = (n: number) => s.steps[String(n)] ?? [];
  const doneSet = new Set(steps.filter((st) => resultsOf(st.n).length > 0).map((st) => st.n));
  const done = doneSet.size;
  const order = CHAPTERS.flatMap((c) => c.steps);
  const current = sel ?? order.find((n) => !doneSet.has(n)) ?? 1;
  const step = steps.find((st) => st.n === current)!;
  const chapter = CHAPTERS.find((c) => c.steps.includes(current))!;
  const pos = order.indexOf(current);
  const go = (n: number | undefined) => { if (n) { setSel(n); window.scrollTo({ top: 0, behavior: "smooth" }); } };
  const refusedOk = (n: number) => resultsOf(n).some((r) => r.expectedRevert && r.ok);
  const ob = glance?.ob;
  const lim = glance?.lim;
  const limit = lim ? Number(lim.limit) : 0;
  const out = lim ? Number(lim.outstanding) : 0;
  const total = limit + out;

  return (
    <LocalOnlyGuard>
      <AppShell
        here="/scenarios"
        title={<>All 16 scenarios <span className="run-id">INV-2026-{s.run}</span></>}
        subtitle={<>Every scenario from the build brief, for judges. The Live test lab plays the main ones in order; this page has them all. Each button switches to the right party and signs in this browser.</>}
        role={role} setRole={setRole} session={session}
        tools={<>
          <Segmented label="Details" value={mode} onChange={setMode} options={[
            ["verifiable", "On chain", "Public hashes and confirmations anyone can check"],
            ["confidential", "Sealed documents", "Open documents and offers in this browser as the party chosen on the left"],
          ]} />
          <Segmented label="Send via" value={submit} onChange={setSubmit}
            title="Who delivers your signed actions. The contracts check the ML-DSA signature, never the sender, so both routes are equally safe."
            options={[
              ["fallback", "Relayer", "The HARBR relayer; your own account if it is down"],
              ["direct", "My account", "Bypass the relayer; the signer's own account pays gas"],
            ]} />
          <div className="progress" aria-label={`${done} of ${steps.length} scenarios run`}><i style={{ width: `${(done / steps.length) * 100}%` }} /></div>
          <span className="muted small">{done}/{steps.length} run</span>
          <button className="ghost" onClick={() => { if (confirm("Start a new demo run? (new invoice number; the on-chain history of this run stays)")) { reset(); setSel(null); } }}>New run</button>
        </>}
        notice={<>
          {busy && <div className="busy">⏳ {busy} <span>(signing in this browser · {submit === "direct" ? "your own account" : "relayer, or your own account if it is down"} → QoreChain Diana)</span></div>}
          {error && <div className="error-bar" onClick={() => setError(null)}>⚠ {error}</div>}
        </>}
        footer={<>HARBR · QoreChain Diana testnet (chain {NET.chainId}) · registry <span className="mono">{ADDRESSES.ObligationRegistry.slice(0, 10)}…</span> · hUSD is a <b>testnet token with no value</b> · all parties and documents are <b>fictional</b> · IRN is a <b>format placeholder</b> · testnet demo keys</>}
      >
        <div className="guide">
          <nav className="chapters" aria-label="Scenarios">
            {CHAPTERS.map((c) => (
              <div key={c.key} className={`chapter c-${c.tone}`}>
                <h4>{c.title}</h4>
                <ol>
                  {c.steps.map((n) => (
                    <li key={n}>
                      <button className={n === current ? "on" : ""} aria-current={n === current ? "step" : undefined} onClick={() => go(n)}>
                        <span className={`tick ${doneSet.has(n) ? (refusedOk(n) ? "refused" : "done") : ""}`}>{doneSet.has(n) ? "✓" : n}</span>
                        {STORY[n]!.title}
                      </button>
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </nav>

          <div className="stage">
            <article className="stage-card">
              <div className="stage-eyebrow" style={{ color: TONE[chapter.tone] }}>{chapter.title} · scenario {current}</div>
              <h2>{STORY[current]!.title}</h2>
              <p className="lead">{STORY[current]!.lead}</p>
              <div className="expect-box"><b>What should happen</b><span>{step.expect}</span></div>
              <ol className="do-list">
                {step.actions.map((a, i) => (
                  <li key={i} className="do-item">
                    <span className="do-n">{i + 1}</span>
                    <span className="do-text"><b>{a.label}</b><small>as {ROLE_LABEL[a.who]}</small></span>
                    <button className="do-btn" disabled={!a.enabled} onClick={a.run}>Run</button>
                  </li>
                ))}
              </ol>
              {"hint" in step && step.hint && <p className="muted small" style={{ marginTop: 14 }}>{step.hint}</p>}
              {resultsOf(current).length > 0 && <div style={{ marginTop: 16 }}><StepResults results={resultsOf(current)} /></div>}
              <div className="stage-nav">
                <button className="ghost" disabled={pos <= 0} onClick={() => go(order[pos - 1])}>← Previous</button>
                <button className="ghost" disabled={pos >= order.length - 1} onClick={() => go(order[pos + 1])}>Next scenario →</button>
              </div>
            </article>
            <section className="panel" style={{ marginTop: 26 }}>
              {mode === "verifiable" ? <Verifiable state={s} tick={tick} /> : <Confidential state={s} role={role} ctx={ctx} />}
            </section>
          </div>

          <aside className="glance" aria-label="This invoice at a glance">
            <div className="card">
              <h3>The cocoa invoice</h3>
              {ob ? <>
                <div className="big-num">{D.fmtUsd(ob.amount)}</div>
                <div className="big-sub">#{s.obligationId} · <span className={`status s-${ob.statusName}`}>{ob.statusName}</span></div>
                <ul className="milestones">
                  <li className={s.invoice ? "on" : ""}><i />Sealed and registered</li>
                  <li className={ob.milestone >= 2 ? "on" : ""}><i />Shipped · 60% can be borrowed</li>
                  <li className={ob.milestone >= 3 ? "on" : ""}><i />Accepted · 80% can be borrowed</li>
                  <li className={ob.statusName === "Paid" ? "on" : ""}><i />Paid through the lockbox</li>
                </ul>
              </> : <p className="muted small" style={{ margin: 0 }}>Not registered yet. Start with scenario 1.</p>}
            </div>
            <div className="card">
              <h3>Exporter can borrow</h3>
              {lim ? <>
                <div className="big-num">{D.fmtUsd(lim.limit)}</div>
                <div className="big-sub">still available</div>
                <div className="bar-meter" aria-hidden="true">
                  <i className="used" style={{ width: total ? `${(out / total) * 100}%` : "0%" }} />
                  <i className="free" style={{ width: total ? `${(limit / total) * 100}%` : "0%" }} />
                </div>
                <div className="legend"><span>Borrowed {D.fmtUsd(lim.outstanding)}</span><span>Left {D.fmtUsd(lim.limit)}</span></div>
              </> : <p className="muted small" style={{ margin: 0 }}>Reading the chain…</p>}
            </div>
            <div className="card">
              <h3>How this works</h3>
              <p className="small" style={{ margin: 0, color: "var(--ink-2)" }}>
                Every button signs with that party&apos;s own ML-DSA-87 key, in this browser. Refusals (amber ticks) are real on-chain reverts with a tx hash.
                The party chosen on the left decides who opens sealed documents.
              </p>
            </div>
          </aside>
        </div>
      </AppShell>
    </LocalOnlyGuard>
  );
}
