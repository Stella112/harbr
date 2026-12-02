"use client";
// Shared by the story player (/dashboard) and the role desk (/desk): the run state, the acting party, QoreSign
// sign-in, "do this as that party", live chain reads, and the core cocoa actions written once. Results are stored
// under the same step keys and labels as the 16-scenario page (/scenarios), so all three pages show one invoice.
import { useEffect, useMemo, useState } from "react";
import * as D from "@harbr/demo";
import { keysOf, ROLE_LABEL, RELAYER_URL, VAULT_URL, type Role } from "./keys";
import { useRun, addStep, type RunState, type StepResult } from "./run";
import { signIn } from "./siwq";

export type Submit = "fallback" | "direct";
export type Session = { role: Role; address: string } | { role: Role; error: string } | null;
type Out = { result: Omit<StepResult, "label" | "role" | "at">; patch?: (s: RunState) => RunState };

export function useHarbr(initial: Role = "EXPORTER") {
  const { state, update, reset } = useRun();
  const [role, setRole] = useState<Role>(initial);
  const [session, setSession] = useState<Session>(null);
  const [submit, setSubmit] = useState<Submit>("fallback");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const ctx = useMemo<D.Ctx | null>(
    () => (state ? { keys: (r) => keysOf(r as Role), relayer: RELAYER_URL, vault: VAULT_URL, run: state.run, submit } : null),
    [state?.run, submit], // eslint-disable-line react-hooks/exhaustive-deps
  );

  // QoreSign (Sign-In-With-QoreChain) for the acting party
  useEffect(() => {
    let live = true;
    setSession(null);
    signIn(role).then((s) => live && setSession({ role, address: s.address })).catch((e) => live && setSession({ role, error: (e as Error).message }));
    return () => { live = false; };
  }, [role]);

  /** Run one action as `actor`: switch to that party and sign in first if needed, then record the result. */
  async function act(key: string, label: string, actor: Role, f: (s: RunState, ctx: D.Ctx) => Promise<Out>) {
    if (!state || !ctx || busy) return false;
    setError(null);
    try {
      if (actor !== role) {
        setRole(actor);
        setBusy(`Signing in as ${ROLE_LABEL[actor]}…`);
        const sess = await signIn(actor);
        setSession({ role: actor, address: sess.address });
      }
      setBusy(`${label}…`);
      const { result, patch } = await f(state, ctx);
      update((s) => addStep(patch ? patch(s) : s, key, { label, role: ROLE_LABEL[actor], at: new Date().toLocaleTimeString(), ...result }));
      return result.ok;
    } catch (e) {
      setError(`${label}: ${(e as Error).message}`);
      return false;
    } finally {
      setBusy(null);
      setTick((t) => t + 1);
    }
  }

  return { state, update, reset, ctx, role, setRole, session, submit, setSubmit, busy, error, setError, tick, act };
}

/** Live public reads for the current invoice and the exporter's limit. */
export type Chain = { ob: any; acc: any; lim: { limit: bigint; outstanding: bigint } | null; lb: any } | null;
export function useChain(state: RunState | null, tick: number): Chain {
  const [c, setC] = useState<Chain>(null);
  useEffect(() => {
    let live = true;
    (async () => {
      const id = state?.obligationId;
      const exporter = await keysOf("EXPORTER");
      const [ob, acc, lim, lb] = await Promise.all([
        id ? D.getObligation(id) : null,
        id ? D.getAccepted(id) : null,
        D.limitOf(exporter.evm),
        id ? D.lockboxPaid(id) : null,
      ]);
      if (live) setC({ ob, acc, lim, lb });
    })().catch(() => live && setC(null));
    return () => { live = false; };
  }, [state?.obligationId, tick]);
  return c;
}

/** Did an action with this label succeed in this run? */
export const did = (s: RunState | null, key: string, label: string) => !!s?.steps[key]?.some((r) => r.label === label && r.ok);

const allOk = (ts: { status?: string }[]) => ts.every((t) => t.status === "success");

// ---------------------------------------------------------------------------------------------------- core actions
// key/label match the 16-scenario page so its ticks and results stay in step.
export type Action = {
  id: string; key: string; label: string; who: Role;
  /** short button text, plain English */
  verb: string;
  /** one sentence: what this does */
  says: string;
  /** one sentence shown after it worked */
  after: string;
  refusal?: boolean;
  ready: (s: RunState, c: Chain) => boolean;
  done: (s: RunState) => boolean;
  run: (s: RunState, ctx: D.Ctx) => Promise<Out>;
};

export const ACTIONS: Action[] = [
  {
    id: "register", key: "1", label: "Seal invoice & register", who: "EXPORTER", verb: "Seal and register the invoice",
    says: "The exporter encrypts the $100,000 cocoa invoice in this browser, so only the buyer can read it, and registers it on chain with a post-quantum signature.",
    after: "The invoice is on chain. Only its fingerprint and a hash are public; the document itself is sealed.",
    ready: (s) => !s.obligationId, done: (s) => !!s.obligationId,
    run: async (_s, ctx) => {
      const doc = await D.exporterSealsInvoice(ctx);
      const reg = await D.registerObligation(ctx, doc.id);
      return { result: { ok: reg.tx.status === "success", tx: reg.tx, note: `obligation #${reg.obligationId} · invoice sealed to the buyer only` }, patch: (st) => ({ ...st, invoice: doc, obligationId: reg.obligationId }) };
    },
  },
  {
    id: "ship", key: "1", label: "Seal BL & confirm shipment", who: "CARRIER", verb: "Confirm the cocoa has shipped",
    says: "The carrier seals the bill of lading and signs that the goods are on board.",
    after: "Shipped. The invoice can now back a loan of up to 60% of its value.",
    ready: (s) => !!s.obligationId && !s.bl, done: (s) => !!s.bl,
    run: async (s, ctx) => {
      const r = await D.carrierSealsBlAndConfirms(ctx, s.obligationId!);
      return { result: { ok: r.tx.status === "success", tx: r.tx, note: "Shipped · 60% advance milestone" }, patch: (st) => ({ ...st, bl: r.doc }) };
    },
  },
  {
    id: "accept", key: "1", label: "Buyer accepts", who: "BUYER", verb: "Accept the goods",
    says: "The buyer signs that the cocoa arrived and the invoice is correct.",
    after: "Accepted. The invoice can now back up to 80% of its value.",
    ready: (s) => !!s.bl && !did(s, "1", "Buyer accepts"), done: (s) => did(s, "1", "Buyer accepts"),
    run: async (s, ctx) => {
      const tx = await D.confirmByBuyer(ctx, s.obligationId!);
      return { result: { ok: tx.status === "success", tx, note: "Accepted · 80% advance milestone" } };
    },
  },
  {
    id: "dup", key: "3", label: "Register same invoice", who: "FIN_B", verb: "Try to register the same invoice again", refusal: true,
    says: "A second lender tries to register the very same invoice, to finance it twice.",
    after: "Refused on chain: this invoice is already registered. No one can finance it twice.",
    ready: (s) => !!s.invoice && !did(s, "3", "Register same invoice"), done: (s) => did(s, "3", "Register same invoice"),
    run: async (s, ctx) => {
      const tx = await D.duplicateRegistration(ctx, s.invoice!.id);
      return { result: { ok: tx.status === "reverted", expectedRevert: true, tx } };
    },
  },
  {
    id: "offerA", key: "4", label: "Financier A posts sealed offer", who: "FIN_A", verb: "Send a sealed loan offer",
    says: "Financier A seals a loan offer so only the exporter can read its rate and fee.",
    after: "Offer sent. Other lenders cannot see Financier A's price.",
    ready: (s) => !!s.obligationId && !s.offers.A, done: (s) => !!s.offers.A,
    run: async (s, ctx) => {
      const r = await D.postSealedOffer(ctx, "FIN_A", s.obligationId!);
      return { result: { ok: r.tx.status === "success", tx: r.tx, note: "sealed to the exporter only" }, patch: (st) => ({ ...st, offers: { ...st.offers, A: { doc: r.doc, offerId: r.offerId, termsHash: r.termsHash } } }) };
    },
  },
  {
    id: "offerB", key: "4", label: "Financier B posts sealed offer", who: "FIN_B", verb: "Send a competing sealed offer",
    says: "Financier B sends a competing offer, also sealed to the exporter only.",
    after: "Second offer sent. The exporter now has two offers to compare.",
    ready: (s) => !!s.obligationId && !s.offers.B, done: (s) => !!s.offers.B,
    run: async (s, ctx) => {
      const r = await D.postSealedOffer(ctx, "FIN_B", s.obligationId!);
      return { result: { ok: r.tx.status === "success", tx: r.tx, note: "sealed to the exporter only" }, patch: (st) => ({ ...st, offers: { ...st.offers, B: { doc: r.doc, offerId: r.offerId, termsHash: r.termsHash } } }) };
    },
  },
  {
    id: "acceptA", key: "4", label: "Exporter accepts A", who: "EXPORTER", verb: "Open both offers and accept Financier A",
    says: "The exporter opens both offers in this browser, picks Financier A's, and sends A the full document pack.",
    after: "Offer accepted. The agreed terms are fixed on chain, and only Financier A received the documents.",
    ready: (s) => !!s.offers.A && !!s.offers.B && !!s.bl && !did(s, "4", "Exporter accepts A"), done: (s) => did(s, "4", "Exporter accepts A"),
    run: async (s, ctx) => {
      const a = await D.exporterOpensOffer(ctx, s.offers.A!.doc.id, s.offers.A!.termsHash);
      const b = await D.exporterOpensOffer(ctx, s.offers.B!.doc.id, s.offers.B!.termsHash);
      if (!a.ok) throw new Error(`could not open offer A: ${a.error}`);
      const tx = await D.acceptOffer(ctx, s.offers.A!.offerId!, a.terms);
      const pack = s.fullPack ? null : await D.sealFullPack(ctx, s.obligationId!, s.bl!.id, "FIN_A");
      const fmt = (o: typeof a | typeof b) => (o.ok ? `${o.terms.rateBps / 100}% advance, ${o.terms.feeBps / 100}% fee` : "could not open");
      return {
        result: { ok: tx.status === "success", txs: [tx, ...(pack ? [pack.tx] : [])].map((t) => ({ txHash: t.txHash!, status: t.status ?? "—", decodedError: t.decodedError, route: t.route })), note: `A: ${fmt(a)} · B: ${fmt(b)} · accepted A · full pack sealed to A only` },
        patch: (st) => ({ ...st, openedOffers: { A: a.ok ? a.terms : undefined, B: b.ok ? b.terms : undefined }, ...(pack ? { fullPack: pack.pack } : {}) }),
      };
    },
  },
  {
    id: "fund", key: "4", label: "Financier A funds $80,000", who: "FIN_A", verb: "Put $80,000 on the credit line",
    says: "Financier A moves $80,000 of test hUSD into the credit line the exporter can draw from.",
    after: "Funded. The exporter can now borrow.",
    ready: (s) => did(s, "4", "Exporter accepts A") && !did(s, "4", "Financier A funds $80,000"), done: (s) => did(s, "4", "Financier A funds $80,000"),
    run: async (_s, ctx) => {
      const r = await D.financierFunds(ctx);
      return { result: { ok: allOk(r.txs), txs: r.txs, note: "approve exact + fund" } };
    },
  },
  {
    id: "draw30", key: "5", label: "Draw $30,000", who: "EXPORTER", verb: "Borrow $30,000",
    says: "The exporter borrows $30,000 against the accepted invoice. The limit is $80,000.",
    after: "Paid out. $50,000 of the limit is left.",
    ready: (s) => did(s, "4", "Financier A funds $80,000") && !did(s, "5", "Draw $30,000"), done: (s) => did(s, "5", "Draw $30,000"),
    run: async (_s, ctx) => {
      const tx = await D.draw(ctx, D.DEMO.draws.ok1);
      return { result: { ok: tx.status === "success", tx } };
    },
  },
  {
    id: "draw60", key: "5", label: "Draw $60,000", who: "EXPORTER", verb: "Try to borrow $60,000 more", refusal: true,
    says: "The exporter asks for $60,000 more, but only $50,000 is left.",
    after: "Refused on chain: over the limit. The rule is enforced by the contract, not by a person.",
    ready: (s) => did(s, "5", "Draw $30,000") && !did(s, "5", "Draw $60,000"), done: (s) => did(s, "5", "Draw $60,000"),
    run: async (_s, ctx) => {
      const tx = await D.draw(ctx, D.DEMO.draws.over);
      return { result: { ok: tx.status === "reverted", expectedRevert: true, tx } };
    },
  },
  {
    id: "draw50", key: "6", label: "Draw $50,000", who: "EXPORTER", verb: "Borrow the remaining $50,000",
    says: "The exporter borrows exactly what is left.",
    after: "Paid out. The limit is fully used: $80,000 borrowed against a $100,000 invoice.",
    ready: (s) => did(s, "5", "Draw $60,000") && !did(s, "6", "Draw $50,000"), done: (s) => did(s, "6", "Draw $50,000"),
    run: async (_s, ctx) => {
      const tx = await D.draw(ctx, D.DEMO.draws.ok2);
      return { result: { ok: tx.status === "success", tx } };
    },
  },
  {
    id: "forge", key: "7", label: "Exporter forges buyer acceptance", who: "EXPORTER", verb: "Try to fake the buyer's approval", refusal: true,
    says: "On a second invoice, the exporter signs the buyer's approval with its own key, hoping to borrow more.",
    after: "Refused on chain: the signature is not the buyer's. Approvals cannot be faked.",
    ready: (s) => !!s.obligationId && !s.forged, done: (s) => !!s.forged,
    run: async (_s, ctx) => {
      const r = await D.forgedConfirmation(ctx);
      return { result: { ok: r.forged.status === "reverted", expectedRevert: true, tx: r.forged, note: `second invoice #${r.obligationId}, $10,000` }, patch: (st) => ({ ...st, forged: { doc: r.doc, obligationId: r.obligationId } }) };
    },
  },
  {
    id: "pay", key: "8", label: "Buyer pays $100,000", who: "BUYER", verb: "Pay the $100,000 invoice",
    says: "The buyer pays $100,000 into the lockbox. The lender is repaid first, with its fee; the exporter gets the rest.",
    after: "Paid. The lender got its money back plus the fee first, the exporter received the rest, and the invoice is closed.",
    ready: (s) => did(s, "1", "Buyer accepts") && !s.waterfall, done: (s) => !!s.waterfall,
    run: async (s, ctx) => {
      const r = await D.buyerPays(ctx, s.obligationId!);
      return { result: { ok: allOk(r.tx.txs), txs: r.tx.txs, note: `lender +${D.fmtUsd(r.toFinancier)} first · exporter +${D.fmtUsd(r.toExporter)}` }, patch: (st) => ({ ...st, waterfall: { toFinancier: r.toFinancier.toString(), toExporter: r.toExporter.toString() } }) };
    },
  },
];

export const actionById = (id: string) => ACTIONS.find((a) => a.id === id)!;

/** The story order (dashboard). */
export const STORY: string[] = ["register", "ship", "accept", "dup", "offerA", "offerB", "acceptA", "fund", "draw30", "draw60", "draw50", "forge", "pay"];

/** Latest recorded result for an action. */
export function resultOf(s: RunState | null, a: Action): StepResult | undefined {
  return s?.steps[a.key]?.filter((r) => r.label === a.label).at(-1);
}
