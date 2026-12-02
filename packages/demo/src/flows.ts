// HARBR cocoa demo flows (CLAUDE.md §3 demo scenarios 1–8; v2 scenarios 9–13 and disclosure tiers in flows2.ts). Browser-safe; used by the web app (one step per
// button, in the acting role's browser) and by scripts/demo.ts (headless end-to-end run on Diana).
// Every refusal is a MINED on-chain revert (relayer submitOnRevert / holderTx); every decryption is local.
// Amounts: labelled HarbrTestUSD, 6 decimals, 1 hUSD = $1 (OPEN_QUESTIONS Q7): exact worked-example numbers.
import { keccak256, stringToHex, toHex, encodeAbiParameters, type Hex } from "viem";
import { fingerprint, invoiceKey, irnKey, type InvoiceIdentity, type RoleKeys, type IntentName } from "@harbr/pq";
import { sealDoc, openDoc, verifyEnvelope, registeredKeyFromChain, isHarbrSealError } from "@harbr/seal";
import type { RecipientCard } from "@qorechain/qoreseal";
import {
  publicClient, signIntent, ADDRESSES, ObligationRegistryAbi, OfferBookAbi, CollateralControllerAbi, LockboxAbi, HarbrTestUSDAbi, type RelayedIntent,
  INTENT_CALLS, ABIS, holderTx, NET, type SentTx,
  encodeIntentCall, IntentError, decodeHarbrError, decodeHarbrEvents, type IntentRequest,
} from "@harbr/chain";
import { evmToQor } from "@qorechain/sdk";
import { INVOICE_TEMPLATE, BL_PDF_BASE64 } from "./fixtures.js";

export type Role = "EXPORTER" | "BUYER" | "CARRIER" | "FIN_A" | "FIN_B" | "AUDITOR" | "OUTSIDER" | "SUPPLIER_B" | "AUDITOR_B" | "BUYER_B";
export const USD = 1_000_000n; // hUSD base units per $1

export const DEMO = {
  invoice: 100_000n * USD,
  offerA: { maxAmount: 80_000n * USD, rateBps: 8000, feeBps: 200 },
  offerB: { maxAmount: 75_000n * USD, rateBps: 7500, feeBps: 150 },
  fund: 80_000n * USD,
  draws: { ok1: 30_000n * USD, over: 60_000n * USD, ok2: 50_000n * USD },
  forgedInvoice: 10_000n * USD,
} as const;

/** Who can open what (QoreSeal hides payloads, not metadata: these lists are public by design).
 *  v2 disclosure tiers (change order 8.2.1): the FULL pack goes to the buyer now and to the accepted financier
 *  after acceptance (flows2.sealFullPack); bidders get a SUMMARY; the auditor gets TOTALS, and the full pack only
 *  on a logged request. */
export const RECIPIENTS = {
  invoice: ["BUYER"] as Role[],
  bl: ["EXPORTER", "BUYER"] as Role[], // the exporter needs the BL to build the full pack for the financier
  summary: ["FIN_A", "FIN_B"] as Role[],
  totals: ["AUDITOR"] as Role[],
  offer: ["EXPORTER"] as Role[], // offers are sealed to the exporter only
};

export interface Ctx {
  keys: (r: Role) => Promise<RoleKeys>;
  relayer: string;
  vault: string;
  /** 5-char run id: keeps fixture byte lengths (and the BL PDF's xref offsets) unchanged. */
  run: string;
  /** How signed intents reach the chain (LIMITS.md "Relayer as single sender"):
   *  "fallback" (default) relayer first, and if it is unreachable, rate-limited or failing, the signer's own account
   *  submits the SAME signed intent through its own scoped EVM window; "direct" always self-submits; "relayer" never does. */
  submit?: "fallback" | "direct" | "relayer";
  /** Called when an intent goes the direct route, with the reason (for the UI). */
  onDirect?: (reason: string) => void;
}

export const newRunId = () => Array.from(crypto.getRandomValues(new Uint8Array(5)), (b) => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[b % 31]).join("");

// ------------------------------------------------------------------ documents

export function invoiceText(run: string) {
  return INVOICE_TEMPLATE.replaceAll("{RUN}", run);
}
export function blBytes(run: string) {
  const s = atob(BL_PDF_BASE64).replaceAll("{RUN}", run);
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}
export function invoiceIdentity(run: string, suffix = ""): InvoiceIdentity {
  const inv = JSON.parse(invoiceText(run));
  return { sellerId: inv.seller.id, buyerId: inv.buyer.id, invoiceNumber: inv.invoiceNumber + suffix, amount: inv.total, currency: inv.currency, issueDate: inv.issueDate };
}

export interface DocMeta {
  id: Hex;
  purpose: string;
  sender: Role;
  senderAddress: Hex;
  recipients: Role[];
  mode: string;
  containerBytes: number;
  envelopeBytes: number;
}

async function cardOf(ctx: Ctx, cosmos: string): Promise<RecipientCard | undefined> {
  const r = await fetch(`${ctx.vault}/v1/cards/${cosmos}`);
  return r.ok ? r.json() : undefined;
}

/** Seal in this client to the recipients' on-chain ML-KEM keys (hybrid via their cards), sign, upload ciphertext. */
export async function sealAndUpload(ctx: Ctx, a: { sender: Role; recipients: Role[]; purpose: string; plaintext: Uint8Array }): Promise<DocMeta> {
  const s = await ctx.keys(a.sender);
  const recipients = await Promise.all(a.recipients.map(async (r) => {
    const k = await ctx.keys(r);
    // 8.2.2: refuse to seal to a missing, expired or stale binding, and say why (KeyBinding.stateOf on chain)
    const [state, b] = await Promise.all([
      publicClient.readContract({ address: ADDRESSES.KeyBinding, abi: ABIS.KeyBinding, functionName: "stateOf", args: [k.evm] } as never) as Promise<number>,
      publicClient.readContract({ address: ADDRESSES.KeyBinding, abi: ABIS.KeyBinding, functionName: "bindingOf", args: [k.evm] } as never) as Promise<{ validUntil: bigint }>,
    ]);
    if (Number(state) !== 1) {
      const why = ["no key binding", "valid", "key binding expired", "key binding stale (ML-DSA key rotated)"][Number(state)];
      throw new Error(`refusing to seal to ${r}: ${why}${Number(state) === 2 ? ` on ${new Date(Number(b.validUntil) * 1000).toISOString()}` : ""}`);
    }
    return { address: k.cosmos, card: await cardOf(ctx, k.cosmos) };
  }));
  const d = await sealDoc({ plaintext: a.plaintext, purpose: a.purpose, sender: { evm: s.evm, dsa: s.dsa }, recipients, rest: NET.rest });
  const up = await fetch(`${ctx.vault}/v1/blob`, { method: "PUT", body: d.container as BodyInit });
  if (!up.ok) throw new Error(`vault refused upload: ${(await up.json()).error}`);
  return { id: d.id, purpose: a.purpose, sender: a.sender, senderAddress: s.evm, recipients: a.recipients, mode: d.mode, containerBytes: d.containerBytes, envelopeBytes: d.envelopeBytes };
}

export type OpenResult =
  | { ok: true; plaintext: Uint8Array; sender: Hex; signatureChecked: true; ms: number }
  | { ok: false; error: string; ms: number };

/** Download ciphertext and open it HERE: verify the ML-DSA envelope signature against the sender's on-chain key, then decrypt. */
export async function openFromVault(ctx: Ctx, role: Role, id: Hex): Promise<OpenResult> {
  const t0 = performance.now();
  const k = await ctx.keys(role);
  const r = await fetch(`${ctx.vault}/v1/blob/${id}`);
  if (!r.ok) return { ok: false, error: `vault ${r.status}`, ms: performance.now() - t0 };
  const bytes = new Uint8Array(await r.arrayBuffer());
  try {
    const { plaintext, meta } = await openDoc(bytes, k.seal, { registeredKey: registeredKeyFromChain(NET.rest, (e) => evmToQor(e)) });
    return { ok: true, plaintext, sender: meta.sender, signatureChecked: true, ms: performance.now() - t0 };
  } catch (e) {
    const code = isHarbrSealError(e) ? `${e.code}${e.qoresealCode ? ` / ${e.qoresealCode}` : ""}` : String(e);
    return { ok: false, error: code, ms: performance.now() - t0 };
  }
}

/** Public facts about a container anyone can check (no keys needed). */
export async function inspect(ctx: Ctx, id: Hex) {
  const r = await fetch(`${ctx.vault}/v1/blob/${id}`);
  const v = await verifyEnvelope(new Uint8Array(await r.arrayBuffer()));
  return { id: v.id, sender: v.sender, purpose: v.purpose, mode: v.mode, recipients: v.recipients, bytes: v.envelope.length };
}

// ------------------------------------------------------------------ relayed intents

export interface TxResult {
  intent?: string;
  txHash?: Hex;
  status?: "success" | "reverted";
  decodedError?: string;
  gasUsed?: string;
  explorerUrl?: string;
  events?: { contract: string; event: string; args: Record<string, string> }[];
  http?: number;
  error?: string;
  /** "relayer" (relayer's account sent it) or "direct" (the signer's own account sent it; relayer down or bypassed). */
  route?: "relayer" | "direct";
  /** Why the direct route was used. */
  fallbackReason?: string;
  /** EVM account that sent the transaction (direct route). */
  from?: Hex;
  /** The window the signer opened for a direct submission. */
  windowTx?: string;
}

// ------------------------------------------------------------------ v5: post-quantum token moves (Q-Day drill W1)
// Funding, paying and pool deposits are ML-DSA-signed pulls (HarbrTestUSD.receiveWithPQAuth) relayed like any other
// intent, so a token holder never opens an EVM window that a stolen classical key could race. The purpose binds each
// signature to one action; it must equal the receiving contract's constant (contracts/src: FUND_PURPOSE, payPurpose,
// DEPOSIT_PURPOSE), otherwise the token refuses it with BadSignature.
const purposeOf = (s: string) => keccak256(stringToHex(s));
export const PURPOSE = {
  fund: purposeOf("harbr.fund"),
  programFund: purposeOf("harbr.program.fund"),
  poolDeposit: purposeOf("harbr.pool.deposit"),
  pay: (obligationId: bigint) => keccak256(encodeAbiParameters([{ type: "string" }, { type: "uint256" }], ["harbr.pay", obligationId])),
};
type Moved = { windowTx: string; txs: (SentTx & { decodedError?: string; route?: TxResult["route"] })[]; relayed: TxResult[] };
/** The relayed result in the shape the old holder-window calls returned, so callers and checks stay the same. */
function asSent(r: TxResult): SentTx & { decodedError?: string; route?: TxResult["route"] } {
  return {
    txHash: (r.txHash ?? "0x") as Hex, status: (r.status ?? "reverted") as SentTx["status"], gasUsed: r.gasUsed ?? "0", block: "",
    decodedError: r.decodedError ?? r.error, route: r.route,
  } as SentTx & { decodedError?: string; route?: TxResult["route"] };
}
async function pqPull(ctx: Ctx, who: Role, intent: "FundCredit" | "FundProgram" | "PayInvoice" | "PoolDeposit", to: keyof typeof ADDRESSES, value: bigint, purpose: Hex, extra?: Record<string, unknown>) {
  const k = await ctx.keys(who);
  return relay(ctx, intent, {
    from: k.evm, to: ADDRESSES[to], value: value.toString(), purpose,
    nonce: (await nonceOf("HarbrTestUSD", k.evm)).toString(), deadline: (await deadline()).toString(),
  }, { signer: who, extra });
}
/** Financier → CollateralController.fundPQ. */
export async function fundPQ(ctx: Ctx, who: Role, amount: bigint): Promise<Moved> {
  const r = await pqPull(ctx, who, "FundCredit", "CollateralController", amount, PURPOSE.fund);
  return { windowTx: "", txs: [asSent(r)], relayed: [r] };
}
/** Program financier → BuyerProgram.fundPQ. */
export async function programFundPQ(ctx: Ctx, who: Role, amount: bigint): Promise<Moved> {
  const r = await pqPull(ctx, who, "FundProgram", "BuyerProgram", amount, PURPOSE.programFund);
  return { windowTx: "", txs: [asSent(r)], relayed: [r] };
}
/** Buyer → Lockbox.payPQ (waterfall in the same call). */
export async function payPQ(ctx: Ctx, who: Role, obligationId: bigint, amount: bigint): Promise<Moved> {
  const r = await pqPull(ctx, who, "PayInvoice", "Lockbox", amount, PURPOSE.pay(obligationId), { obligationId: obligationId.toString() });
  return { windowTx: "", txs: [asSent(r)], relayed: [r] };
}
/** Lender → HarbrPoolVault.depositPQ (shares minted to the lender). */
export async function poolDepositPQ(ctx: Ctx, who: Role, amount: bigint): Promise<Moved> {
  const r = await pqPull(ctx, who, "PoolDeposit", "HarbrPoolVault", amount, PURPOSE.poolDeposit);
  return { windowTx: "", txs: [asSent(r)], relayed: [r] };
}
/** Lender → HarbrPoolVault.redeemPQ (assets always go to the lender). */
export async function poolRedeemPQ(ctx: Ctx, who: Role, shares: bigint): Promise<Moved> {
  const k = await ctx.keys(who);
  const r = await relay(ctx, "PoolRedeem", {
    owner: k.evm, shares: shares.toString(), nonce: (await nonceOf("HarbrPoolVault", k.evm)).toString(), deadline: (await deadline()).toString(),
  }, { signer: who });
  return { windowTx: "", txs: [asSent(r)], relayed: [r] };
}
/** Any holder → HarbrTestUSD.transferPQ. */
export async function transferPQ(ctx: Ctx, who: Role, to: Hex, amount: bigint): Promise<Moved> {
  const k = await ctx.keys(who);
  const r = await relay(ctx, "TokenTransfer", {
    from: k.evm, to, value: amount.toString(), nonce: (await nonceOf("HarbrTestUSD", k.evm)).toString(), deadline: (await deadline()).toString(),
  }, { signer: who });
  return { windowTx: "", txs: [asSent(r)], relayed: [r] };
}

export async function nonceOf(contract: keyof typeof ADDRESSES, who: Hex): Promise<bigint> {
  return (await publicClient.readContract({ address: ADDRESSES[contract], abi: ABIS[contract], functionName: "nonces", args: [who] } as never)) as bigint;
}

export async function deadline(): Promise<bigint> {
  return (await publicClient.getBlock()).timestamp + 3600n;
}

/** Sign an intent in this client with `signer`'s ML-DSA key and send it to the relayer. */
export async function relay(
  ctx: Ctx,
  intent: RelayedIntent,
  fields: Record<string, string>,
  opts: { signer: Role; signer2?: Role; extra?: Record<string, unknown>; submitOnRevert?: boolean },
): Promise<TxResult> {
  const k = await ctx.keys(opts.signer);
  const { sig } = signIntent(intent, fields, k.dsa.secretKey);
  // two-signer intents (CreateProgram, SetRisk): the second party signs the same digest in its own client
  const sig2 = opts.signer2 ? signIntent(intent, fields, (await ctx.keys(opts.signer2)).dsa.secretKey).sig : undefined;
  const req = { intent, fields, extra: opts.extra, sig, sig2 } as IntentRequest;
  const mode = ctx.submit ?? "fallback";
  if (mode === "direct") return submitDirect(k, req, opts.submitOnRevert, "direct mode");
  // Transient testnet RPC errors (e.g. eth_gasPrice "failed to get rpc block") surface as HTTP 500 / fetch failures
  // before anything is sent. Retrying is safe: the intent's nonce makes a duplicate revert WrongNonce in simulation.
  let r: Response | undefined;
  let body: any;
  let down: string | undefined; // set when the relayer could not take the intent
  for (let attempt = 1; ; attempt++) {
    try {
      r = await fetch(`${ctx.relayer}/v1/intents`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ intent, fields, extra: opts.extra, sig, sig2, submitOnRevert: opts.submitOnRevert }),
        signal: AbortSignal.timeout(90_000),
      });
      body = await r.json().catch(() => ({ error: `HTTP ${r!.status}` }));
      down = RELAYER_DOWN.has(r.status) ? `relayer HTTP ${r.status}${body?.error ? ` ${body.error}` : ""}` : undefined;
      if (r.status !== 500 || attempt >= 3) break;
    } catch (e) {
      down = `relayer unreachable (${(e as Error).name === "TimeoutError" ? "timeout" : (e as Error).message.slice(0, 80)})`;
      // a timeout may mean the relayer is still sending: do not resend; fall through to the direct route, whose
      // simulation then refuses a second copy (WrongNonce) instead of double-submitting
      if (attempt >= 3 || (e as Error).name === "TimeoutError") break;
    }
    await new Promise((res) => setTimeout(res, 3_000 * attempt));
  }
  if (down) {
    if (mode === "relayer") return { http: r?.status ?? 0, error: down, route: "relayer" };
    ctx.onDirect?.(down);
    return submitDirect(k, req, opts.submitOnRevert, down);
  }
  r = r!;
  const out: TxResult = { http: r.status, route: "relayer", ...body };
  if (body.txHash && body.status === "success") {
    const rc = await (await fetch(`${ctx.relayer}/v1/tx/${body.txHash}`)).json();
    out.events = rc.events;
  }
  return out;
}

/** Revert data from a viem error (it can sit several causes deep). */
function revertData(e: any): Hex | undefined {
  const hit = typeof e?.walk === "function" ? e.walk((x: any) => typeof x?.data === "string" && x.data.startsWith("0x")) : undefined;
  return (hit?.data ?? e?.cause?.data ?? e?.data) as Hex | undefined;
}

/** Relayer statuses that mean "could not take it" (not "the intent is wrong"): fall back to the direct route. */
const RELAYER_DOWN = new Set([0, 429, 500, 502, 503, 504]);

/**
 * Direct route: the signer's own account submits the SAME signed intent, with the same calldata the relayer would
 * build (encodeIntentCall), through a window the signer opens with its hybrid ML-DSA-signed Cosmos tx, scoped to the
 * one target contract. Authorisation is unchanged: the contract checks the ML-DSA signature and nonce, never msg.sender,
 * so a tampered intent reverts exactly as it does through the relayer. Costs the signer's own QOR for gas.
 */
export async function submitDirect(k: RoleKeys, req: IntentRequest, submitOnRevert: boolean | undefined, reason: string): Promise<TxResult> {
  let call: ReturnType<typeof encodeIntentCall>;
  try {
    call = encodeIntentCall(req);
  } catch (e) {
    if (e instanceof IntentError) return { http: 400, error: e.code, intent: req.intent, route: "direct", fallbackReason: reason };
    throw e;
  }
  let simError: string | undefined;
  try {
    await publicClient.call({ account: k.evm, to: call.to, data: call.data });
  } catch (e: any) {
    simError = decodeHarbrError(revertData(e)) ?? "reverted in simulation";
    // same contract as the relayer: a failing intent is only mined when the caller asks for a visible refusal
    if (!submitOnRevert) return { http: 409, error: "SIMULATION_REVERTED", decodedError: simError, intent: req.intent, route: "direct", fallbackReason: reason };
  }
  const { windowTx, txs } = await holderTx(k, [{ to: call.to, data: call.data }]);
  const t = txs[0]!;
  const rc = await publicClient.getTransactionReceipt({ hash: t.txHash });
  return {
    http: 200, intent: req.intent, txHash: t.txHash, status: t.status, decodedError: t.decodedError ?? (t.status === "reverted" ? simError : undefined),
    gasUsed: rc.gasUsed.toString(), explorerUrl: NET.explorerTx + t.txHash,
    events: t.status === "success" ? decodeHarbrEvents(rc.logs) : undefined,
    route: "direct", fallbackReason: reason, from: k.evm, windowTx,
  };
}

export const ev = (t: TxResult, name: string, arg: string) => t.events?.find((e) => e.event === name)?.args[arg];

// ------------------------------------------------------------------ scenario 1

export async function exporterSealsInvoice(ctx: Ctx) {
  return sealAndUpload(ctx, { sender: "EXPORTER", recipients: RECIPIENTS.invoice, purpose: "harbr/invoice", plaintext: new TextEncoder().encode(invoiceText(ctx.run)) });
}

export async function registerFields(ctx: Ctx, exporterRole: Role, identity: InvoiceIdentity, amount: bigint, docHash: Hex, dueDate?: bigint, buyerRole: Role = "BUYER") {
  const [e, b, c] = await Promise.all([ctx.keys(exporterRole), ctx.keys(buyerRole), ctx.keys("CARRIER")]);
  return {
    fingerprint: fingerprint(identity),
    // v4: split-invoice guard (seller, buyer, number; no amount) and the IRN's own uniqueness key (0 if none).
    invoiceKey: invoiceKey(identity),
    irnHash: irnKey(identity),
    exporter: e.evm, buyer: b.evm, carrier: c.evm,
    amount: amount.toString(),
    dueDate: (dueDate ?? BigInt(Math.floor(Date.parse("2027-02-28T00:00:00Z") / 1000))).toString(),
    docHash,
    nonce: (await nonceOf("ObligationRegistry", e.evm)).toString(),
    deadline: (await deadline()).toString(),
  };
}

export async function registerObligation(ctx: Ctx, docHash: Hex) {
  const fields = await registerFields(ctx, "EXPORTER", invoiceIdentity(ctx.run), DEMO.invoice, docHash);
  const tx = await relay(ctx, "RegisterObligation", fields, { signer: "EXPORTER" });
  return { tx, obligationId: ev(tx, "ObligationRegistered", "id"), fingerprint: fields.fingerprint };
}

export async function carrierSealsBlAndConfirms(ctx: Ctx, obligationId: string, exporterRole: Role = "EXPORTER") {
  const recipients = RECIPIENTS.bl.map((r) => (r === "EXPORTER" ? exporterRole : r));
  const doc = await sealAndUpload(ctx, { sender: "CARRIER", recipients, purpose: "harbr/bl", plaintext: blBytes(ctx.run) });
  const o = await getObligation(obligationId);
  const c = await ctx.keys("CARRIER");
  const tx = await relay(ctx, "ConfirmShipment", {
    obligationId, fingerprint: o.fingerprint, blHash: doc.id, carrier: c.evm,
    nonce: (await nonceOf("ObligationRegistry", c.evm)).toString(), deadline: (await deadline()).toString(),
  }, { signer: "CARRIER" });
  return { doc, tx };
}

/** Buyer confirms; `signer` lets scenario 7 forge it with another key (must revert BadSignature on chain). */
export async function confirmByBuyer(ctx: Ctx, obligationId: string, signer: Role = "BUYER", buyerRole: Role = "BUYER") {
  const o = await getObligation(obligationId);
  const b = await ctx.keys(buyerRole);
  return relay(ctx, "ConfirmByBuyer", {
    obligationId, fingerprint: o.fingerprint, docHash: o.docHash, buyer: b.evm,
    nonce: (await nonceOf("ObligationRegistry", b.evm)).toString(), deadline: (await deadline()).toString(),
  }, { signer, submitOnRevert: signer !== buyerRole });
}

// ------------------------------------------------------------------ scenario 3

/** Financier B registers the same invoice under its own name: the fingerprint is already taken → mined revert. */
export async function duplicateRegistration(ctx: Ctx, docHash: Hex) {
  const fields = await registerFields(ctx, "FIN_B", invoiceIdentity(ctx.run), DEMO.invoice, docHash);
  return relay(ctx, "RegisterObligation", fields, { signer: "FIN_B", submitOnRevert: true });
}

// ------------------------------------------------------------------ scenario 4

export interface OfferTerms {
  obligationId: string;
  financier: Hex;
  maxAmount: string;
  rateBps: number;
  feeBps: number;
  salt: Hex;
  note: string;
}

export const termsHash = (t: OfferTerms) =>
  keccak256(encodeAbiParameters(
    [{ type: "uint256" }, { type: "address" }, { type: "uint256" }, { type: "uint16" }, { type: "uint16" }, { type: "bytes32" }],
    [BigInt(t.obligationId), t.financier, BigInt(t.maxAmount), t.rateBps, t.feeBps, t.salt],
  ));

export async function postSealedOffer(
  ctx: Ctx,
  fin: "FIN_A" | "FIN_B",
  obligationId: string,
  o: { exporter?: Role; terms?: { maxAmount: bigint; rateBps: number; feeBps: number }; financier?: Hex; label?: string } = {},
) {
  // `fin` is the ML-DSA signer; `financier` may be the lender pool, whose offers its manager (FIN_A) signs (9.4).
  const k = await ctx.keys(fin);
  const financier = o.financier ?? k.evm;
  const p = o.terms ?? (fin === "FIN_A" ? DEMO.offerA : DEMO.offerB);
  const label = o.label ?? (fin === "FIN_A" ? "Financier A" : "Financier B");
  const terms: OfferTerms = {
    obligationId, financier, maxAmount: p.maxAmount.toString(), rateBps: p.rateBps, feeBps: p.feeBps,
    salt: toHex(crypto.getRandomValues(new Uint8Array(32))),
    note: `${label} offer (fictional): advance ${p.rateBps / 100}%, fee ${p.feeBps / 100}%, up to $${(p.maxAmount / USD).toLocaleString("en-US")}`,
  };
  const doc = await sealAndUpload(ctx, { sender: fin, recipients: [o.exporter ?? "EXPORTER"], purpose: "harbr/offer", plaintext: new TextEncoder().encode(JSON.stringify(terms)) });
  const th = termsHash(terms);
  const tx = await relay(ctx, "PostOffer", {
    obligationId, sealedOfferHash: doc.id, termsHash: th, financier,
    nonce: (await nonceOf("OfferBook", k.evm)).toString(), deadline: (await deadline()).toString(),
  }, { signer: fin });
  return { doc, tx, offerId: ev(tx, "OfferPosted", "offerId"), termsHash: th, terms };
}

/** Exporter opens a sealed offer in its own client and checks it against the posted commitment. */
export async function exporterOpensOffer(ctx: Ctx, offerDocId: Hex, postedTermsHash: Hex, exporterRole: Role = "EXPORTER") {
  const r = await openFromVault(ctx, exporterRole, offerDocId);
  if (!r.ok) return { ok: false as const, error: r.error };
  const terms = JSON.parse(new TextDecoder().decode(r.plaintext)) as OfferTerms;
  return { ok: true as const, terms, matchesCommitment: termsHash(terms) === postedTermsHash };
}

export async function acceptOffer(ctx: Ctx, offerId: string, terms: OfferTerms, exporterRole: Role = "EXPORTER") {
  const e = await ctx.keys(exporterRole);
  return relay(ctx, "AcceptOffer", {
    obligationId: terms.obligationId, offerId, termsHash: termsHash(terms), rateBps: String(terms.rateBps), feeBps: String(terms.feeBps), exporter: e.evm,
    nonce: (await nonceOf("OfferBook", e.evm)).toString(), deadline: (await deadline()).toString(),
  }, { signer: exporterRole, extra: { maxAmount: terms.maxAmount, salt: terms.salt } });
}

/** A financier pre-funds its balance in the controller from its OWN account (approve exact + fund), own window. */
export async function financierFunds(ctx: Ctx, amount: bigint = DEMO.fund, fin: Role = "FIN_A") {
  return fundPQ(ctx, fin, amount); // v5: ML-DSA-signed pull, relayed (no holder window)
}

// ------------------------------------------------------------------ scenarios 5 & 6

export async function draw(ctx: Ctx, amount: bigint, exporterRole: Role = "EXPORTER") {
  const e = await ctx.keys(exporterRole);
  return relay(ctx, "Draw", {
    exporter: e.evm, amount: amount.toString(), to: e.evm,
    nonce: (await nonceOf("CollateralController", e.evm)).toString(), deadline: (await deadline()).toString(),
  }, { signer: exporterRole, submitOnRevert: true });
}

// ------------------------------------------------------------------ scenario 7

/** A second invoice (shipped, not yet accepted); the exporter then forges the buyer's acceptance with its own key. */
export async function forgedConfirmation(ctx: Ctx) {
  const doc = await sealAndUpload(ctx, {
    sender: "EXPORTER", recipients: RECIPIENTS.invoice, purpose: "harbr/invoice",
    plaintext: new TextEncoder().encode(invoiceText(ctx.run).replace(`"INV-2026-${ctx.run}"`, `"INV-2026-${ctx.run}-B"`).replaceAll("100000.00", "10000.00")),
  });
  const fields = await registerFields(ctx, "EXPORTER", { ...invoiceIdentity(ctx.run, "-B"), amount: "10000.00" }, DEMO.forgedInvoice, doc.id);
  const reg = await relay(ctx, "RegisterObligation", fields, { signer: "EXPORTER" });
  const id = ev(reg, "ObligationRegistered", "id")!;
  const shipped = await carrierSealsBlAndConfirms(ctx, id); // v2: the buyer can only accept after shipment
  const forged = await confirmByBuyer(ctx, id, "EXPORTER");
  return { doc, register: reg, shipped: shipped.tx, obligationId: id, forged };
}

// ------------------------------------------------------------------ scenario 8

export async function buyerPays(ctx: Ctx, obligationId: string, amount: bigint = DEMO.invoice, who: { financier?: Hex; exporter?: Hex } = {}) {
  const fa = who.financier ?? (await ctx.keys("FIN_A")).evm;
  const ex = who.exporter ?? (await ctx.keys("EXPORTER")).evm;
  const before = { financier: await balanceOf(fa), exporter: await balanceOf(ex) };
  const tx = await payPQ(ctx, "BUYER", BigInt(obligationId), amount); // v5: ML-DSA-signed pull, relayed
  const after = { financier: await balanceOf(fa), exporter: await balanceOf(ex) };
  return { tx, before, after, toFinancier: after.financier - before.financier, toExporter: after.exporter - before.exporter };
}

// ------------------------------------------------------------------ reads (public, Verifiable mode)

export const STATUS = ["None", "Draft", "Shipped", "Accepted", "Financed", "Paid", "Disputed", "Overdue"] as const;

export async function getObligation(id: string) {
  const o = (await publicClient.readContract({ address: ADDRESSES.ObligationRegistry, abi: ObligationRegistryAbi, functionName: "getObligation", args: [BigInt(id)] })) as any;
  return { ...o, statusName: STATUS[Number(o.status)], milestoneName: STATUS[Number(o.milestone)], amount: BigInt(o.amount) } as {
    exporter: Hex; buyer: Hex; carrier: Hex; amount: bigint; dueDate: bigint; status: number; statusName: string;
    milestone: number; milestoneName: string; financed: boolean; defaulted: boolean;
    fingerprint: Hex; docHash: Hex; blHash: Hex; disputeReasonHash: Hex;
  };
}

export async function getAccepted(id: string) {
  return (await publicClient.readContract({ address: ADDRESSES.OfferBook, abi: OfferBookAbi, functionName: "accepted", args: [BigInt(id)] })) as {
    offerId: bigint; financier: Hex; termsHash: Hex; rateBps: number; feeBps: number; maxAmount: bigint;
  };
}

export async function limitOf(exporter: Hex) {
  const [limit, outstanding] = await Promise.all([
    publicClient.readContract({ address: ADDRESSES.CollateralController, abi: CollateralControllerAbi, functionName: "limitOf", args: [exporter] }),
    publicClient.readContract({ address: ADDRESSES.CollateralController, abi: CollateralControllerAbi, functionName: "outstanding", args: [exporter] }),
  ]);
  return { limit: limit as bigint, outstanding: outstanding as bigint };
}

export async function lockboxPaid(id: string) {
  const [paid, toFin] = await Promise.all([
    publicClient.readContract({ address: ADDRESSES.Lockbox, abi: LockboxAbi, functionName: "paidOf", args: [BigInt(id)] }),
    publicClient.readContract({ address: ADDRESSES.Lockbox, abi: LockboxAbi, functionName: "paidToFinancier", args: [BigInt(id)] }),
  ]);
  return { paid: paid as bigint, toFinancier: toFin as bigint };
}

export async function balanceOf(a: Hex) {
  return (await publicClient.readContract({ address: ADDRESSES.HarbrTestUSD, abi: HarbrTestUSDAbi, functionName: "balanceOf", args: [a] })) as bigint;
}

export const fmtUsd = (v: bigint) => `$${(Number(v) / 1e6).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
export { INTENT_CALLS };
