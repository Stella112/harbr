// HARBR v3 demo flows (description 5.9 / change orders 9.5, 9.6): carrier delivery + credit note + margin shortfall
// (scenario 14), dispute with sealed evidence + two-party resolution (15), two lenders split one invoice 60/40 (16).
// Browser-safe. Every refusal is a mined on-chain revert; every decryption is local; two-party actions are signed by
// BOTH parties in their own keys (relay signer + signer2).
import { keccak256, encodeAbiParameters, toHex, type Hex } from "viem";
import { publicClient, ADDRESSES, ABIS, REVEAL_COMPONENTS } from "@harbr/chain";
import {
  type Ctx, type TxResult, type OfferTerms, USD, ev, relay, nonceOf, deadline, sealAndUpload, getObligation, limitOf, draw,
  financierFunds, buyerPays, DEMO, termsHash,
} from "./flows.js";
import { newObligation, offerAndAccept } from "./flows2.js";

const enc = (o: unknown) => new TextEncoder().encode(JSON.stringify(o, null, 2));

/** Events of a relayed tx, from its receipt (the relayer decodes them). */
const evArgs = (t: TxResult, name: string) => t.events?.find((e) => e.event === name)?.args;

async function twoParty(ctx: Ctx, intent: "IssueCreditNote" | "ResolveDispute", fields: Record<string, string>) {
  const [e, b] = await Promise.all([ctx.keys("EXPORTER" as never), ctx.keys("BUYER")]);
  return { e, b, fields };
}

// ================================================================== 14: delivery, credit note, margin shortfall

/** Supplier B's $100k invoice: shipped, carrier confirms DELIVERY (sealed proof of delivery), buyer accepts, financier
 *  A advances 80% ($80k drawn). Damaged bags: seller AND buyer sign a $10k credit note → face $90k, limit $72k,
 *  outstanding $80k → MarginShortfall($8,000); a further $1 draw reverts OverLimit(1, 0). The buyer then pays $90k. */
export async function scenario14(ctx: Ctx) {
  const sb = await ctx.keys("SUPPLIER_B");
  const ob = await newObligation(ctx, { who: "SUPPLIER_B", n: 14, amount: 100_000n * USD, dueInDays: 90, accept: false, tag: "D14" });
  const c = await ctx.keys("CARRIER");
  const pod = await sealAndUpload(ctx, {
    sender: "CARRIER", recipients: ["SUPPLIER_B", "BUYER"], purpose: "harbr/pod",
    plaintext: enc({ type: "proof-of-delivery", obligationId: ob.id, port: "Rotterdam, NL", condition: "12 of 400 bags water-damaged", note: "SIMULATED proof of delivery (fictional carrier)" }),
  });
  const o = await getObligation(ob.id);
  const delivered = await relay(ctx, "ConfirmDelivery", {
    obligationId: ob.id, fingerprint: o.fingerprint, podHash: pod.id, carrier: c.evm,
    nonce: (await nonceOf("ObligationRegistry", c.evm)).toString(), deadline: (await deadline()).toString(),
  }, { signer: "CARRIER" });
  const { confirmByBuyer } = await import("./flows.js");
  const accepted = await confirmByBuyer(ctx, ob.id);
  const oa = await offerAndAccept(ctx, "FIN_A", "SUPPLIER_B", ob.id, DEMO.offerA);
  const fund = await financierFunds(ctx, 80_000n * USD);
  const drawn = await draw(ctx, 80_000n * USD, "SUPPLIER_B");

  const note = await sealAndUpload(ctx, {
    sender: "SUPPLIER_B", recipients: ["BUYER", "FIN_A", "AUDITOR"], purpose: "harbr/credit-note",
    plaintext: enc({ type: "credit-note", obligationId: ob.id, amountUsd: "10000.00", reason: "12 bags water-damaged (see proof of delivery)", note: "fictional" }),
  });
  const b = await ctx.keys("BUYER");
  const credit = await relay(ctx, "IssueCreditNote", {
    obligationId: ob.id, amount: (10_000n * USD).toString(), reasonHash: note.id,
    sellerNonce: (await nonceOf("ObligationRegistry", sb.evm)).toString(), buyerNonce: (await nonceOf("ObligationRegistry", b.evm)).toString(),
    deadline: (await deadline()).toString(),
  }, { signer: "SUPPLIER_B", signer2: "BUYER", extra: { seller: sb.evm } });
  const shortfall = evArgs(credit, "MarginShortfall")?.amount;
  const after = await getObligation(ob.id);
  const blocked = await draw(ctx, 1n, "SUPPLIER_B");
  return { obligationId: ob.id, setup: [...ob.txs, delivered, accepted, oa.post, oa.accept, ...fund.txs, drawn], pod, note, delivered, credit,
    shortfall: shortfall ? BigInt(shortfall) : 0n, faceAfter: after.amount, limitAfter: (await limitOf(sb.evm)).limit, blocked };
}

export async function scenario14Settle(ctx: Ctx, obligationId: string) {
  return buyerPays(ctx, obligationId, 90_000n * USD, { exporter: (await ctx.keys("SUPPLIER_B")).evm });
}

// ================================================================== 15: dispute with sealed evidence, two-party resolution

/** Supplier B's financed $100k invoice: the buyer opens a dispute with evidence sealed to the supplier, financier A
 *  and the auditor (only the envelope id on chain). It leaves the limit. Both parties then sign a resolution: resume
 *  with a $5,000 adjustment → back to Financed, face $95,000. */
export async function scenario15(ctx: Ctx) {
  const [sb, b] = await Promise.all([ctx.keys("SUPPLIER_B"), ctx.keys("BUYER")]);
  const ob = await newObligation(ctx, { who: "SUPPLIER_B", n: 15, amount: 100_000n * USD, dueInDays: 90, tag: "X15" });
  const oa = await offerAndAccept(ctx, "FIN_A", "SUPPLIER_B", ob.id, DEMO.offerA);
  const limitBefore = (await limitOf(sb.evm)).limit;
  const evidence = await sealAndUpload(ctx, {
    sender: "BUYER", recipients: ["SUPPLIER_B", "FIN_A", "AUDITOR"], purpose: "harbr/dispute-evidence",
    plaintext: enc({ type: "dispute-evidence", obligationId: ob.id, claim: "short shipment: 380 of 400 bags received", photos: "(omitted in demo)", note: "fictional" }),
  });
  const opened = await relay(ctx, "MarkDisputed", {
    obligationId: ob.id, party: b.evm, reasonHash: evidence.id,
    nonce: (await nonceOf("ObligationRegistry", b.evm)).toString(), deadline: (await deadline()).toString(),
  }, { signer: "BUYER" });
  const limitDisputed = (await limitOf(sb.evm)).limit;
  const resolution = await sealAndUpload(ctx, {
    sender: "SUPPLIER_B", recipients: ["BUYER", "FIN_A", "AUDITOR"], purpose: "harbr/dispute-resolution",
    plaintext: enc({ type: "dispute-resolution", obligationId: ob.id, outcome: "resume", adjustmentUsd: "5000.00", note: "agreed: 5% price reduction (fictional)" }),
  });
  const resolved = await relay(ctx, "ResolveDispute", {
    obligationId: ob.id, outcome: "1", amountAdjust: (5_000n * USD).toString(), resolutionHash: resolution.id,
    sellerNonce: (await nonceOf("ObligationRegistry", sb.evm)).toString(), buyerNonce: (await nonceOf("ObligationRegistry", b.evm)).toString(),
    deadline: (await deadline()).toString(),
  }, { signer: "SUPPLIER_B", signer2: "BUYER", extra: { seller: sb.evm } });
  const after = await getObligation(ob.id);
  return { obligationId: ob.id, setup: [...ob.txs, oa.post, oa.accept], evidence, resolution, opened, resolved,
    limitBefore, limitDisputed, limitAfter: (await limitOf(sb.evm)).limit, statusAfter: after.statusName, faceAfter: after.amount };
}

export async function scenario15Settle(ctx: Ctx, obligationId: string) {
  return buyerPays(ctx, obligationId, 95_000n * USD, { exporter: (await ctx.keys("SUPPLIER_B")).evm });
}

// ================================================================== 16: two lenders split one invoice (60/40)

/** Exporter's $100k Accepted invoice; A and B each offer 80% / 2% (sealed); the exporter accepts BOTH as a 60/40
 *  syndicate in one signed transaction. A $60,000 draw: A funds $36,000, B $24,000. The buyer pays $100,000:
 *  A gets $36,720, B $24,480, the exporter $38,800. */
export async function scenario16(ctx: Ctx) {
  const ex = await ctx.keys("EXPORTER");
  const [fa, fb] = await Promise.all([ctx.keys("FIN_A"), ctx.keys("FIN_B")]);
  const ob = await newObligation(ctx, { who: "EXPORTER", n: 16, amount: 100_000n * USD, dueInDays: 90, tag: "S16" });
  const { postSealedOffer, exporterOpensOffer } = await import("./flows.js");
  const terms = { maxAmount: 100_000n * USD, rateBps: 8000, feeBps: 200 };
  const offA = await postSealedOffer(ctx, "FIN_A", ob.id, { terms });
  const offB = await postSealedOffer(ctx, "FIN_B", ob.id, { terms });
  const seeA = await exporterOpensOffer(ctx, offA.doc.id, offA.termsHash);
  const seeB = await exporterOpensOffer(ctx, offB.doc.id, offB.termsHash);
  if (!seeA.ok || !seeB.ok) throw new Error("exporter could not open the offers");
  const reveal = (offerId: string, t: OfferTerms, shareBps: number) => ({
    offerId: BigInt(offerId), rateBps: t.rateBps, feeBps: t.feeBps, maxAmount: BigInt(t.maxAmount), salt: t.salt, shareBps,
  });
  const reveals = [reveal(offA.offerId!, seeA.terms, 6000), reveal(offB.offerId!, seeB.terms, 4000)];
  const revealsHash = keccak256(encodeAbiParameters([{ type: "tuple[]", components: REVEAL_COMPONENTS }], [reveals]));
  const accept = await relay(ctx, "AcceptSyndicate", {
    obligationId: ob.id, revealsHash, exporter: ex.evm,
    nonce: (await nonceOf("OfferBook", ex.evm)).toString(), deadline: (await deadline()).toString(),
  }, { signer: "EXPORTER", extra: { reveals: reveals.map((r) => ({ ...r, offerId: r.offerId.toString(), maxAmount: r.maxAmount.toString() })) } });
  const fundA = await financierFunds(ctx, 36_000n * USD, "FIN_A");
  const fundB = await financierFunds(ctx, 24_000n * USD, "FIN_B");
  const d = await draw(ctx, 60_000n * USD);
  const read = (fin: Hex) => publicClient.readContract({ address: ADDRESSES.CollateralController, abi: ABIS.CollateralController, functionName: "drawnBy", args: [BigInt(ob.id), fin] } as never) as Promise<bigint>;
  const [drawnA, drawnB] = await Promise.all([read(fa.evm), read(fb.evm)]);
  const balA0 = await balance(fa.evm), balB0 = await balance(fb.evm);
  const pay = await buyerPays(ctx, ob.id, 100_000n * USD);
  const toA = (await balance(fa.evm)) - balA0, toB = (await balance(fb.evm)) - balB0;
  return { obligationId: ob.id, setup: [...ob.txs, offA.tx, offB.tx], accept, fund: [...fundA.txs, ...fundB.txs], draw: d, drawnA, drawnB, pay, toA, toB, toExporter: pay.toExporter };
}

async function balance(a: Hex) {
  const { balanceOf } = await import("./flows.js");
  return balanceOf(a);
}

void twoParty;
void termsHash;
void toHex;
void ev;
