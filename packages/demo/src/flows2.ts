// HARBR v2 demo flows (change orders 8 and 9): disclosure tiers, the naive-registry control, milestones
// (scenario 9), credit history (10), buyer program / reverse factoring (11), lender pool (12) and its exposure
// limit (13). Browser-safe, like flows.ts. Every refusal is a mined on-chain revert; every decryption is local.
import { keccak256, encodePacked, encodeAbiParameters, toHex, getAddress, type Hex } from "viem";
import { type InvoiceIdentity } from "@harbr/pq";
import {
  publicClient, ADDRESSES, ABIS, holderTx, payCalls, programFundCalls, poolDepositCalls, poolRedeemCall, naiveRegisterCall, naiveFinanceCall,
} from "@harbr/chain";
import {
  type Ctx, type Role, type TxResult, type DocMeta, type OfferTerms, USD, ev, relay, nonceOf, deadline, sealAndUpload, openFromVault,
  registerFields, carrierSealsBlAndConfirms, confirmByBuyer, postSealedOffer, exporterOpensOffer, acceptOffer, financierFunds, draw,
  buyerPays, invoiceText, blBytes, invoiceIdentity, getObligation, limitOf, balanceOf, DEMO,
} from "./flows.js";

const enc = (o: unknown) => new TextEncoder().encode(JSON.stringify(o, null, 2));
const read = <T>(contract: keyof typeof ADDRESSES, functionName: string, args: unknown[] = []) =>
  publicClient.readContract({ address: ADDRESSES[contract], abi: ABIS[contract], functionName, args } as never) as Promise<T>;
export const nowChain = async () => (await publicClient.getBlock()).timestamp;

export const DEMO2 = {
  sbInvoice: 100_000n * USD,
  sbDraws: { over: 65_000n * USD, ok: 60_000n * USD },
  tierOffer: { maxAmount: 100_000n * USD, rateBps: 9000, feeBps: 150 },
  program: { rateBpsPerYear: 900, limit: 500_000n * USD, maxTenorDays: 120, fund: 100_000n * USD },
  programInvoices: [
    { who: "EXPORTER" as Role, amount: 50_000n * USD, days: 60 },
    { who: "SUPPLIER_B" as Role, amount: 20_000n * USD, days: 30 },
    { who: "SUPPLIER_B" as Role, amount: 30_000n * USD, days: 90 },
  ],
  standaloneRateBps: 1800, // the supplier's own 18% offer, for the saving comparison (UI)
  pool: { depositA: 100_000n * USD, depositB: 50_000n * USD, offer: { maxAmount: 50_000n * USD, rateBps: 5000, feeBps: 200 }, draw: 50_000n * USD },
  risk: { lowBuyer: 40_000n * USD, normal: { maxPerExporter: 100_000n * USD, maxPerBuyer: 150_000n * USD, maxSingle: 100_000n * USD } },
} as const;

/** discount = face × rate × days / (10000 × 365), rounded down to the cent (same as BuyerProgram.discountFor). */
export function discountFor(face: bigint, rateBps: number, days: number) {
  const d = (face * BigInt(rateBps) * BigInt(days)) / (10_000n * 365n);
  return d - (d % 10_000n);
}

// ================================================================== 8.2.1 disclosure tiers

const KIND = { FULL: 1, SUMMARY: 2, TOTALS: 3, FULL_ON_REQUEST: 4 } as const;

async function disclose(ctx: Ctx, from: Role, obligationId: string, to: Role, envelopeHash: Hex, kind: number, requestId = "0") {
  const [f, t] = await Promise.all([ctx.keys(from), ctx.keys(to)]);
  return relay(ctx, "Disclose", {
    obligationId, from: f.evm, to: t.evm, envelopeHash, kind: String(kind), requestId,
    nonce: (await nonceOf("DisclosureLog", f.evm)).toString(), deadline: (await deadline()).toString(),
  }, { signer: from, submitOnRevert: true });
}

/** After registration: the buyer already holds the full invoice; bidders get a SUMMARY, the auditor TOTALS.
 *  All three envelopes are sealed here and each hand-over is logged on chain (DisclosureLog). */
export async function sealDisclosureTiers(ctx: Ctx, obligationId: string, invoiceId: Hex) {
  const o = await getObligation(obligationId);
  const inv = JSON.parse(invoiceText(ctx.run));
  const summary = await sealAndUpload(ctx, {
    sender: "EXPORTER", recipients: ["FIN_A", "FIN_B"], purpose: "harbr/summary",
    plaintext: enc({ tier: "SUMMARY", obligationId, invoiceNumber: inv.invoiceNumber, amount: inv.total, currency: inv.currency, dueDate: inv.dueDate, status: o.statusName, note: "Summary for bidding financiers (fictional). Full pack only to the accepted financier." }),
  });
  const totals = await sealAndUpload(ctx, {
    sender: "EXPORTER", recipients: ["AUDITOR"], purpose: "harbr/totals",
    plaintext: enc({ tier: "TOTALS", obligations: 1, totalFaceUsd: inv.total, currency: inv.currency, note: "Totals only. The auditor may request the full pack; the request is logged on chain." }),
  });
  const txs = [
    await disclose(ctx, "EXPORTER", obligationId, "BUYER", invoiceId, KIND.FULL),
    await disclose(ctx, "EXPORTER", obligationId, "FIN_A", summary.id, KIND.SUMMARY),
    await disclose(ctx, "EXPORTER", obligationId, "FIN_B", summary.id, KIND.SUMMARY),
    await disclose(ctx, "EXPORTER", obligationId, "AUDITOR", totals.id, KIND.TOTALS),
  ];
  return { summary, totals, txs };
}

/** The exporter opens the BL (it is a recipient), packs it with the invoice and seals the FULL pack to `to`. */
export async function sealFullPack(ctx: Ctx, obligationId: string, blId: Hex, to: Role, requestId?: string) {
  const bl = await openFromVault(ctx, "EXPORTER", blId);
  if (!bl.ok) throw new Error(`exporter cannot open the BL: ${bl.error}`);
  let b64 = "";
  for (const x of bl.plaintext) b64 += String.fromCharCode(x);
  const pack = await sealAndUpload(ctx, {
    sender: "EXPORTER", recipients: [to], purpose: "harbr/full-pack",
    plaintext: enc({ tier: "FULL", obligationId, invoice: JSON.parse(invoiceText(ctx.run)), billOfLadingPdfBase64: btoa(b64), billOfLadingNote: "SIMULATED bill of lading (fictional carrier)" }),
  });
  const tx = await disclose(ctx, "EXPORTER", obligationId, to, pack.id, requestId ? KIND.FULL_ON_REQUEST : KIND.FULL, requestId ?? "0");
  return { pack, tx };
}

export async function auditorRequestsFullPack(ctx: Ctx, obligationId: string) {
  const a = await ctx.keys("AUDITOR");
  const tx = await relay(ctx, "RequestFullPack", {
    obligationId, requester: a.evm, reasonHash: keccak256(toHex("annual audit sample (fictional)")),
    nonce: (await nonceOf("DisclosureLog", a.evm)).toString(), deadline: (await deadline()).toString(),
  }, { signer: "AUDITOR" });
  return { tx, requestId: ev(tx, "FullPackRequested", "requestId") };
}

// ================================================================== 8.2.4 naive control

/** WEAK CONTROL: the same invoice number registered twice in NaiveInvoiceRegistry and financed by A and by B.
 *  Every step succeeds — that is the point. HARBR refuses the same invoice (scenario 3). */
export async function naiveDoubleFinance(ctx: Ctx) {
  const number = `INV-2026-${ctx.run}`;
  const reg = await holderTx(await ctx.keys("EXPORTER"), [naiveRegisterCall(number, DEMO.invoice), naiveRegisterCall(number, DEMO.invoice)]);
  const ids: string[] = [];
  for (const t of reg.txs) {
    const r = await publicClient.getTransactionReceipt({ hash: t.txHash });
    const log = r.logs.find((l) => getAddress(l.address) === getAddress(ADDRESSES.NaiveInvoiceRegistry));
    if (log?.topics[1]) ids.push(BigInt(log.topics[1]).toString());
  }
  const finA = await holderTx(await ctx.keys("FIN_A"), [naiveFinanceCall(BigInt(ids[0]!))]);
  const finB = await holderTx(await ctx.keys("FIN_B"), [naiveFinanceCall(BigInt(ids[1]!))]);
  return { invoiceNumber: number, ids, registerTxs: reg.txs, financeA: finA.txs[0]!, financeB: finB.txs[0]! };
}

// ================================================================== shared: supplier invoices

/** Fictional Nigerian supplier (SUPPLIER_B) invoice with an e-invoice IRN FORMAT PLACEHOLDER (change order 8.2.5).
 *  The IRN travels only inside the sealed document; its hash feeds the fingerprint. No government API is called. */
export function supplierBInvoice(run: string, n: number, amount: bigint, dueDate: string) {
  const total = `${(amount / USD).toString()}.00`;
  return {
    notice: "FICTIONAL — DEMO ONLY. Parties, numbers and goods are invented for the HARBR testnet demo.",
    type: "commercial-invoice",
    invoiceNumber: `NG-INV-${run}-${n}`,
    issueDate: "2026-12-01",
    dueDate,
    currency: "USD",
    seller: { name: "Ogun Cocoa Processors Ltd (fictional)", id: "NG-TIN-DEMO-000333", address: "Agbara Industrial Estate, Ogun State, Nigeria (fictional)" },
    buyer: JSON.parse(invoiceText(run)).buyer,
    eInvoice: { irn: `NGIRN-DEMO-${run}-${n}`, note: "FORMAT PLACEHOLDER — not issued by, or checked against, any government e-invoicing system" },
    lines: [{ description: "Cocoa butter, deodorised, 25 kg cartons", amountUsd: total }],
    total,
  };
}

const isoDay = (unix: bigint) => new Date(Number(unix) * 1000).toISOString().slice(0, 10);

/** Seal a supplier's invoice to the buyer, register it (with dueDate), optionally ship (carrier) and accept (buyer). */
export async function newObligation(
  ctx: Ctx,
  a: { who: Role; n: number; amount: bigint; dueInDays: number; ship?: boolean; accept?: boolean; tag: string; buyer?: Role; dueInSeconds?: number },
) {
  // v4: dueInSeconds lets the default scenario reach dueDate + grace + defaultAfter within minutes
  const due = (await nowChain()) + (a.dueInSeconds !== undefined ? BigInt(a.dueInSeconds) : BigInt(a.dueInDays) * 86_400n + 3_600n);
  let identity: InvoiceIdentity;
  let doc: DocMeta;
  if (a.who === "SUPPLIER_B") {
    const inv = supplierBInvoice(ctx.run, a.n, a.amount, isoDay(due));
    doc = await sealAndUpload(ctx, { sender: "SUPPLIER_B", recipients: ["BUYER"], purpose: "harbr/invoice", plaintext: enc(inv) });
    identity = { sellerId: inv.seller.id, buyerId: inv.buyer.id, invoiceNumber: inv.invoiceNumber, amount: inv.total, currency: inv.currency, issueDate: inv.issueDate, irn: inv.eInvoice.irn };
  } else {
    const base = JSON.parse(invoiceText(ctx.run));
    // v4: a history invoice may name the second allowed buyer (BUYER_B, fictional)
    const buyerParty = a.buyer === "BUYER_B" ? { ...base.buyer, name: "Demo Buyer B (fictional)", id: "DE-BUY-0003 (fictional)" } : base.buyer;
    const inv = { ...base, buyer: buyerParty, invoiceNumber: `${base.invoiceNumber}-${a.tag}`, total: `${(a.amount / USD).toString()}.00`, dueDate: isoDay(due), lines: [{ ...base.lines[0], amountUsd: `${(a.amount / USD).toString()}.00` }] };
    doc = await sealAndUpload(ctx, { sender: "EXPORTER", recipients: [a.buyer ?? "BUYER"], purpose: "harbr/invoice", plaintext: enc(inv) });
    identity = { ...invoiceIdentity(ctx.run, `-${a.tag}`), buyerId: buyerParty.id, amount: inv.total };
  }
  const buyerRole = a.buyer ?? "BUYER";
  const fields = await registerFields(ctx, a.who, identity, a.amount, doc.id, due, buyerRole);
  const register = await relay(ctx, "RegisterObligation", fields, { signer: a.who });
  const id = ev(register, "ObligationRegistered", "id");
  if (!id) throw new Error(`register failed: ${register.decodedError ?? register.error ?? register.http}`);
  const txs: TxResult[] = [register];
  let bl: DocMeta | undefined;
  if (a.ship !== false) {
    const s = await carrierSealsBlAndConfirms(ctx, id, a.who);
    bl = s.doc;
    txs.push(s.tx);
    if (a.accept !== false) txs.push(await confirmByBuyer(ctx, id, buyerRole, buyerRole));
  }
  const bad = txs.find((t) => t.status !== "success");
  if (bad) throw new Error(`setup of obligation ${id} failed: ${bad.decodedError ?? bad.error ?? bad.http}`);
  return { id, doc, bl, txs, dueDate: due };
}

/** Post an offer (sealed to `exporter`), open it there, accept it. Returns the accepted terms. */
export async function offerAndAccept(ctx: Ctx, fin: "FIN_A" | "FIN_B", exporter: Role, id: string, terms: { maxAmount: bigint; rateBps: number; feeBps: number }, o: { financier?: Hex; label?: string } = {}) {
  const off = await postSealedOffer(ctx, fin, id, { exporter, terms, ...o });
  const seen = await exporterOpensOffer(ctx, off.doc.id, off.termsHash, exporter);
  if (!seen.ok || !seen.matchesCommitment) throw new Error(`offer open failed: ${"error" in seen ? seen.error : "commitment mismatch"}`);
  const acc = await acceptOffer(ctx, off.offerId!, seen.terms, exporter);
  return { post: off.tx, accept: acc, terms: seen.terms as OfferTerms };
}

// ================================================================== scenario 9: Shipped 60%

/** SUPPLIER_B's own $100k invoice, shipped only: limit $60k → $65k reverts OverLimit, $60k succeeds.
 *  Then the buyer accepts (limit rises to $80k) and pays at the end (clean-up keeps later runs exact). */
export async function scenario9(ctx: Ctx) {
  const ob = await newObligation(ctx, { who: "SUPPLIER_B", n: 9, amount: DEMO2.sbInvoice, dueInDays: 90, accept: false, tag: "S9" });
  const oa = await offerAndAccept(ctx, "FIN_A", "SUPPLIER_B", ob.id, DEMO.offerA);
  const fund = await financierFunds(ctx, DEMO2.sbDraws.ok);
  const sb = await ctx.keys("SUPPLIER_B");
  const limitShipped = (await limitOf(sb.evm)).limit;
  const over = await draw(ctx, DEMO2.sbDraws.over, "SUPPLIER_B");
  const ok = await draw(ctx, DEMO2.sbDraws.ok, "SUPPLIER_B");
  const accept = await confirmByBuyer(ctx, ob.id);
  const limitAccepted = (await limitOf(sb.evm)).limit;
  return { obligationId: ob.id, setup: [...ob.txs, oa.post, oa.accept], fund, limitShipped, over, ok, accept, limitAccepted };
}

export async function scenario9Settle(ctx: Ctx, obligationId: string) {
  return buyerPays(ctx, obligationId, DEMO2.sbInvoice, { exporter: (await ctx.keys("SUPPLIER_B")).evm });
}

// ================================================================== scenario 10: Tier 1 → $85k

/** Three small on-time payments for `who` (labelled "demo history"): register, ship, accept, pay.
 *  v4: Tier 1 needs 2 distinct committee-allowed buyers, so the history alternates BUYER, BUYER_B, BUYER. */
export async function seedHistory(ctx: Ctx, who: Role = "EXPORTER", count = 3) {
  const out: { id: string; buyer: Role; txs: TxResult[]; pay: unknown }[] = [];
  for (let i = 1; i <= count; i++) {
    const buyer: Role = i % 2 === 0 ? "BUYER_B" : "BUYER";
    const ob = await newObligation(ctx, { who, n: 900 + i, amount: 1_000n * USD, dueInDays: 30, tag: `H${i}`, buyer });
    const pay = await holderTx(await ctx.keys(buyer), payCalls(BigInt(ob.id), 1_000n * USD));
    out.push({ id: ob.id, buyer, txs: ob.txs, pay });
  }
  return out;
}

/** A new Accepted $100k invoice; Financier B offers 90%. Tier 1 → 80% + 5% = 85% (capped) → limit $85,000. */
export async function scenario10(ctx: Ctx) {
  const ex = await ctx.keys("EXPORTER");
  const record = await creditRecord(ex.evm);
  const ob = await newObligation(ctx, { who: "EXPORTER", n: 10, amount: DEMO.invoice, dueInDays: 90, tag: "T10" });
  const before = (await limitOf(ex.evm)).limit;
  const oa = await offerAndAccept(ctx, "FIN_B", "EXPORTER", ob.id, DEMO2.tierOffer);
  const after = (await limitOf(ex.evm)).limit;
  return { obligationId: ob.id, record, txs: [...ob.txs, oa.post, oa.accept], limitAdded: after - before, rate: await read<number>("CollateralController", "milestoneRateOf", [BigInt(ob.id)]) };
}

export async function scenario10Settle(ctx: Ctx, obligationId: string) {
  return buyerPays(ctx, obligationId, DEMO.invoice, { financier: (await ctx.keys("FIN_B")).evm });
}

/** The exporter seals its history pack to a lender and logs consent on chain (HistoryShared). */
export async function shareHistory(ctx: Ctx, lender: Role = "FIN_B") {
  const ex = await ctx.keys("EXPORTER");
  const l = await ctx.keys(lender);
  const record = await creditRecord(ex.evm);
  const pack = await sealAndUpload(ctx, {
    sender: "EXPORTER", recipients: [lender], purpose: "harbr/history-pack",
    plaintext: enc({ exporter: ex.evm, record, note: "Repayment history pack (fictional demo history). Buyer names, amounts and dates of paid invoices are sealed to this lender only." }),
  });
  const tx = await relay(ctx, "ShareHistory", {
    exporter: ex.evm, lender: l.evm, packHash: pack.id,
    nonce: (await nonceOf("CreditHistory", ex.evm)).toString(), deadline: (await deadline()).toString(),
  }, { signer: "EXPORTER" });
  return { pack, tx };
}

// ================================================================== scenario 11: buyer program

export async function scenario11(ctx: Ctx) {
  const [b, fa] = await Promise.all([ctx.keys("BUYER"), ctx.keys("FIN_A")]);
  const programId = keccak256(toHex(`harbr-program-${ctx.run}`));
  const p = DEMO2.program;
  const terms = await sealAndUpload(ctx, {
    sender: "BUYER", recipients: ["FIN_A", "AUDITOR"], purpose: "harbr/program-terms",
    plaintext: enc({ programId, buyer: "Rotterdam Fine Chocolate BV (fictional)", financier: "Financier A (fictional)", rateBpsPerYear: p.rateBpsPerYear, programLimitUsd: Number(p.limit / USD), maxTenorDays: p.maxTenorDays, note: "Irrevocable payables program terms (fictional)." }),
  });
  const create = await relay(ctx, "CreateProgram", {
    programId, buyer: b.evm, financier: fa.evm, rateBpsPerYear: String(p.rateBpsPerYear), programLimit: p.limit.toString(),
    maxTenorDays: String(p.maxTenorDays), termsHash: terms.id,
    buyerNonce: (await nonceOf("BuyerProgram", b.evm)).toString(), financierNonce: (await nonceOf("BuyerProgram", fa.evm)).toString(),
    deadline: (await deadline()).toString(),
  }, { signer: "BUYER", signer2: "FIN_A" });
  const fund = await holderTx(fa, programFundCalls(p.fund));

  const obs = [];
  for (const [i, inv] of DEMO2.programInvoices.entries()) {
    obs.push(await newObligation(ctx, { who: inv.who, n: 110 + i, amount: inv.amount, dueInDays: inv.days, tag: `P${i}` }));
  }
  const ids = obs.map((o) => BigInt(o.id));
  const approve = await relay(ctx, "ApprovePayables", {
    programId, idsHash: keccak256(encodePacked(ids.map(() => "uint256" as const), ids)), buyer: b.evm,
    nonce: (await nonceOf("BuyerProgram", b.evm)).toString(), deadline: (await deadline()).toString(),
  }, { signer: "BUYER", extra: { ids: ids.map(String) } });

  const ex = await ctx.keys("EXPORTER");
  const first = obs[0]!;
  const before = await balanceOf(ex.evm);
  const early = await relay(ctx, "RequestEarlyPayment", {
    obligationId: first.id, programId, supplier: ex.evm,
    nonce: (await nonceOf("BuyerProgram", ex.evm)).toString(), deadline: (await deadline()).toString(),
  }, { signer: "EXPORTER" });
  const received = (await balanceOf(ex.evm)) - before;
  const adv = await read<{ advance: bigint; discount: bigint }>("BuyerProgram", "advanceOf", [BigInt(first.id)]);
  const days = Number(ev(early, "EarlyPaid", "daysToDue") ?? 0);
  return {
    programId, terms, create, fund, obligations: obs.map((o) => o.id), setup: obs.flatMap((o) => o.txs), approve, early,
    received, discount: adv.discount, days,
    standaloneDiscount: discountFor(DEMO2.programInvoices[0]!.amount, DEMO2.standaloneRateBps, days || 60),
  };
}

/** The buyer pays each approved payable at (or before) maturity; the early-paid one repays Financier A in full. */
export async function scenario11Settle(ctx: Ctx, obligationIds: string[]) {
  const fa = await ctx.keys("FIN_A");
  const out = [];
  for (const [i, id] of obligationIds.entries()) {
    const inv = DEMO2.programInvoices[i]!;
    out.push(await buyerPays(ctx, id, inv.amount, { financier: fa.evm, exporter: (await ctx.keys(inv.who)).evm }));
  }
  return out;
}

// ================================================================== scenarios 12 & 13: lender pool

export async function poolState() {
  const [totalAssets, idle, lent, supply, price, limits, riskNonce] = await Promise.all([
    read<bigint>("HarbrPoolVault", "totalAssets"), read<bigint>("HarbrPoolVault", "idle"), read<bigint>("HarbrPoolVault", "lent"),
    read<bigint>("HarbrPoolVault", "totalSupply"), read<bigint>("HarbrPoolVault", "sharePrice"),
    read<[bigint, bigint, bigint]>("HarbrPoolVault", "limits"), read<bigint>("PoolCommittee", "riskNonce"), // v3: the committee holds the nonce
  ]);
  return { totalAssets, idle, lent, supply, sharePrice: price, limits: { maxPerExporter: limits[0], maxPerBuyer: limits[1], maxSingle: limits[2] }, riskNonce };
}

export async function poolPosition(holder: Hex) {
  const shares = await read<bigint>("HarbrPoolVault", "balanceOf", [holder]);
  return { shares, value: shares ? await read<bigint>("HarbrPoolVault", "previewRedeem", [shares]) : 0n };
}

/** A deposits $100k, B $50k; SUPPLIER_B's Accepted invoice takes a pool offer (50%, 2% fee, signed by the pool
 *  manager FIN_A); SUPPLIER_B draws $50k from the pool; the buyer pays; A and B redeem everything. */
export async function scenario12(ctx: Ctx) {
  const [fa, fb, sb] = await Promise.all([ctx.keys("FIN_A"), ctx.keys("FIN_B"), ctx.keys("SUPPLIER_B")]);
  const start = await poolState();
  const depA = await holderTx(fa, poolDepositCalls(DEMO2.pool.depositA, fa.evm));
  const depB = await holderTx(fb, poolDepositCalls(DEMO2.pool.depositB, fb.evm));
  const afterDeposits = await poolState();
  const ob = await newObligation(ctx, { who: "SUPPLIER_B", n: 12, amount: DEMO2.sbInvoice, dueInDays: 90, tag: "L12" });
  const pool = ADDRESSES.HarbrPoolVault as Hex;
  const oa = await offerAndAccept(ctx, "FIN_A", "SUPPLIER_B", ob.id, DEMO2.pool.offer, { financier: pool, label: "HARBR lender pool" });
  const d = await draw(ctx, DEMO2.pool.draw, "SUPPLIER_B");
  const afterDraw = await poolState();
  const pay = await buyerPays(ctx, ob.id, DEMO2.sbInvoice, { financier: pool, exporter: sb.evm });
  const afterRepay = await poolState();
  const posA = await poolPosition(fa.evm), posB = await poolPosition(fb.evm);
  const redeemA = await holderTx(fa, [poolRedeemCall(posA.shares, fa.evm)]);
  const redeemB = await holderTx(fb, [poolRedeemCall(posB.shares, fb.evm)]);
  return {
    freshPool: start.supply === 0n, obligationId: ob.id, depA, depB, afterDeposits, setup: [...ob.txs, oa.post, oa.accept], draw: d, afterDraw, pay, afterRepay,
    redeemable: { A: posA.value, B: posB.value }, redeemA, redeemB, end: await poolState(),
  };
}

function riskFields(l: { maxPerExporter: bigint; maxPerBuyer: bigint; maxSingle: bigint }, buyers: Hex[], allowed: boolean[], riskNonce: bigint, dl: bigint) {
  return {
    maxPerExporter: l.maxPerExporter.toString(), maxPerBuyer: l.maxPerBuyer.toString(), maxSingle: l.maxSingle.toString(),
    buyersHash: keccak256(encodeAbiParameters([{ type: "address[]" }, { type: "bool[]" }], [buyers, allowed])),
    riskNonce: riskNonce.toString(), deadline: dl.toString(),
  };
}

/** Committee (AUDITOR + FIN_B, 2 of 3) lowers the per-buyer limit to $40k; a $50k pool-backed draw then reverts
 *  ExposureLimit("buyer"). The committee restores the limit; the buyer pays the obligation (clean-up). */
export async function scenario13(ctx: Ctx) {
  const [a, b, sb] = await Promise.all([ctx.keys("AUDITOR"), ctx.keys("FIN_B"), ctx.keys("SUPPLIER_B")]);
  const n = DEMO2.risk.normal;
  const low = { ...n, maxPerBuyer: DEMO2.risk.lowBuyer };
  const setLow = await relay(ctx, "SetRisk", riskFields(low, [], [], (await poolState()).riskNonce, await deadline()),
    { signer: "AUDITOR", signer2: "FIN_B", extra: { buyers: [], allowed: [], signerA: a.evm, signerB: b.evm } });
  const ob = await newObligation(ctx, { who: "SUPPLIER_B", n: 13, amount: DEMO2.sbInvoice, dueInDays: 90, tag: "L13" });
  const oa = await offerAndAccept(ctx, "FIN_A", "SUPPLIER_B", ob.id, DEMO2.pool.offer, { financier: ADDRESSES.HarbrPoolVault as Hex, label: "HARBR lender pool" });
  const refused = await draw(ctx, DEMO2.pool.draw, "SUPPLIER_B");
  const restore = await relay(ctx, "SetRisk", riskFields(n, [], [], (await poolState()).riskNonce, await deadline()),
    { signer: "AUDITOR", signer2: "FIN_B", extra: { buyers: [], allowed: [], signerA: a.evm, signerB: b.evm } });
  const settle = await buyerPays(ctx, ob.id, DEMO2.sbInvoice, { financier: ADDRESSES.HarbrPoolVault as Hex, exporter: sb.evm });
  return { obligationId: ob.id, setLow, setup: [...ob.txs, oa.post, oa.accept], refused, restore, settle };
}

// ================================================================== reads

export async function creditRecord(party: Hex) {
  const [r, tier] = await Promise.all([read<any>("CreditHistory", "getRecord", [party]), read<number>("CreditHistory", "tier", [party])]);
  return {
    paidOnTime: Number(r.paidOnTime), paidLate: Number(r.paidLate), totalDaysLate: Number(r.totalDaysLate), defaulted: Number(r.defaulted),
    disputed: Number(r.disputed), volumePaidUsd: Number(r.volumePaid) / 100, firstActivityAt: Number(r.firstActivityAt), lastActivityAt: Number(r.lastActivityAt),
    tier: Number(tier),
  };
}

export async function milestoneRates() {
  const [s, a] = await Promise.all([read<number>("CollateralController", "SHIPPED_RATE_BPS"), read<number>("CollateralController", "ACCEPTED_RATE_BPS")]);
  return { shipped: Number(s), accepted: Number(a), tier1Bonus: 500, cap: 8500 };
}

export async function bindingState(party: Hex) {
  const [state, b] = await Promise.all([read<number>("KeyBinding", "stateOf", [party]), read<any>("KeyBinding", "bindingOf", [party])]);
  return { state: ["None", "Valid", "Expired", "Stale"][Number(state)]!, validUntil: Number(b.validUntil), kemKeyHash: b.kemKeyHash as Hex };
}

/** Client-side guard (8.2.2): refuse to seal to a party whose binding is missing, expired or stale, and say why. */
export async function assertSealable(ctx: Ctx, roles: Role[]) {
  for (const r of roles) {
    const k = await ctx.keys(r);
    const s = await bindingState(k.evm);
    if (s.state !== "Valid") throw new Error(`refusing to seal to ${r}: key binding ${s.state}${s.validUntil ? ` (validUntil ${new Date(s.validUntil * 1000).toISOString()})` : ""}`);
  }
}

export { blBytes };
