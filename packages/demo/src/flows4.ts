// v4 limitation fixes, shown live on Diana (scenarios 19-22):
//   19 split-invoice and IRN duplicates refused on chain; public checkDuplicate view;
//   20 credit-history wash-trading guard (read-only: the run's own payments);
//   21 approved carriers: the 2-of-3 committee removes the carrier → a pool draw reverts; restored → it succeeds;
//   22 first-loss reserve: an obligation defaults for real (grace + defaultAfter are 600 s each in v4) and the pool's
//      write-off draws on the reserve first;
//   23 relayer outage: the signer's own account submits the same signed intent (fallback); a tampered one still reverts.
import { encodeAbiParameters, encodeFunctionData, keccak256, getAddress, type Hex } from "viem";
import { invoiceKey, irnKey, type InvoiceIdentity } from "@harbr/pq";
import { publicClient, signIntent, ADDRESSES, ObligationRegistryAbi, HarbrPoolVaultAbi, CreditHistoryAbi, holderTx, poolDepositCalls, poolRedeemCall } from "@harbr/chain";
import {
  type Ctx, type Role, USD, ev, relay, submitDirect, deadline, sealAndUpload, registerFields, invoiceText, draw, invoiceIdentity,
} from "./flows.js";
import { newObligation, offerAndAccept, poolState, poolPosition, nowChain } from "./flows2.js";

const enc = (o: unknown) => new TextEncoder().encode(JSON.stringify(o));
const reg = { address: ADDRESSES.ObligationRegistry as Hex, abi: ObligationRegistryAbi } as const;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ================================================================== 19: split invoices and IRN

async function registerAs(ctx: Ctx, who: Role, identity: InvoiceIdentity, amount: bigint, submitOnRevert = false) {
  const doc = await sealAndUpload(ctx, { sender: who, recipients: ["BUYER"], purpose: "harbr/invoice", plaintext: enc({ ...identity, note: "fictional v4 duplicate-guard demo" }) });
  const fields = await registerFields(ctx, who, identity, amount, doc.id);
  const tx = await relay(ctx, "RegisterObligation", fields, { signer: who, submitOnRevert });
  return { tx, id: ev(tx, "ObligationRegistered", "id"), invoiceKey: fields.invoiceKey as Hex, irnHash: fields.irnHash as Hex, fingerprint: fields.fingerprint as Hex };
}

export async function scenario19(ctx: Ctx) {
  // a) the same invoice number split into $60,000 + $40,000: two fingerprints, one invoice key
  const base = invoiceIdentity(ctx.run, "-SPLIT");
  const part1 = await registerAs(ctx, "EXPORTER", { ...base, amount: "60000.00" }, 60_000n * USD);
  const part2 = await registerAs(ctx, "EXPORTER", { ...base, invoiceNumber: ` ${base.invoiceNumber.toLowerCase()}`, amount: "40000.00" }, 40_000n * USD, true);
  // b) a new invoice number reusing an e-invoice reference (IRN) that already backs an obligation
  const sb = JSON.parse(invoiceText(ctx.run));
  const irn = `NGIRN-V4-${ctx.run}`;
  const withIrn: InvoiceIdentity = { sellerId: "NG-SUP-0002 (fictional)", buyerId: sb.buyer.id, invoiceNumber: `SB-${ctx.run}-IRN1`, amount: "5000.00", currency: "USD", issueDate: sb.issueDate, irn };
  const irn1 = await registerAs(ctx, "SUPPLIER_B", withIrn, 5_000n * USD);
  const irn2 = await registerAs(ctx, "SUPPLIER_B", { ...withIrn, invoiceNumber: `SB-${ctx.run}-IRN2`, amount: "7000.00", irn: ` ${irn.toLowerCase()} ` }, 7_000n * USD, true);
  // c) any lender can ask the public registry
  const [byFp, byKey, byIrn] = (await publicClient.readContract({
    ...reg, functionName: "checkDuplicate", args: [keccak256("0x01"), invoiceKey({ ...base, invoiceNumber: "  " + base.invoiceNumber }), irnKey({ irn })],
  })) as readonly [bigint, bigint, bigint];
  return { part1, part2, irn1, irn2, check: { byFingerprint: byFp, byInvoiceKey: byKey, byIrn } };
}

// ================================================================== 20: wash-trading guard (reads)

export async function tier1Inputs(party: Hex) {
  const ch = { address: ADDRESSES.CreditHistory as Hex, abi: CreditHistoryAbi } as const;
  const [rec, tier, q, d] = await Promise.all([
    publicClient.readContract({ ...ch, functionName: "getRecord", args: [party] }) as Promise<any>,
    publicClient.readContract({ ...ch, functionName: "tier", args: [party] }) as Promise<number>,
    publicClient.readContract({ ...ch, functionName: "qualifyingOnTime", args: [party] }) as Promise<number>,
    publicClient.readContract({ ...ch, functionName: "distinctCounterparties", args: [party] }) as Promise<number>,
  ]);
  return { paidOnTime: Number(rec.paidOnTime), defaulted: Number(rec.defaulted), qualifyingOnTime: Number(q), distinctCounterparties: Number(d), tier: Number(tier) };
}

// ================================================================== 21 + 22: carriers, default, reserve

function carrierFields(carriers: Hex[], allowed: boolean[], riskNonce: bigint, dl: bigint) {
  return { carriersHash: keccak256(encodeAbiParameters([{ type: "address[]" }, { type: "bool[]" }], [carriers, allowed])), riskNonce: riskNonce.toString(), deadline: dl.toString() };
}

async function setCarrier(ctx: Ctx, carrier: Hex, allowed: boolean) {
  const [a, b] = await Promise.all([ctx.keys("AUDITOR"), ctx.keys("FIN_B")]);
  return relay(ctx, "SetCarriers", carrierFields([carrier], [allowed], (await poolState()).riskNonce, await deadline()), {
    signer: "AUDITOR", signer2: "FIN_B", extra: { carriers: [carrier], allowed: [allowed], signerA: a.evm, signerB: b.evm },
  });
}

const call = (to: Hex, abi: any, functionName: string, args: unknown[]) => ({ to: getAddress(to), data: encodeFunctionData({ abi, functionName, args } as never) });

async function waitChainTime(t: bigint, log: (s: string) => void) {
  for (;;) {
    const now = await nowChain();
    if (now > t) return now;
    log(`waiting ${t - now + 1n}s of chain time…`);
    await sleep(Number(t - now + 5n) * 1000 > 60_000 ? 60_000 : Number(t - now + 5n) * 1000);
  }
}

/** SUPPLIER_B's $20,000 invoice to BUYER_B, due in 2 minutes, financed by the pool (50% → $10,000 draw).
 *  21: committee removes CARRIER → the pool draw reverts ExposureLimit(carrierNotAllowed); restored → it succeeds.
 *  22: nobody pays; after due + grace it is marked Overdue, after defaultAfter more it defaults, and anyone writes it
 *      off: the first-loss reserve (10% of the pool's earlier fees) absorbs the first part of the loss. */
export async function scenario21and22(ctx: Ctx, log: (s: string) => void = () => {}) {
  const [fa, sb, carrier, anyone] = await Promise.all([ctx.keys("FIN_A"), ctx.keys("SUPPLIER_B"), ctx.keys("CARRIER"), ctx.keys("AUDITOR")]);
  const pool = ADDRESSES.HarbrPoolVault as Hex;
  const dep = await holderTx(fa, poolDepositCalls(20_000n * USD, fa.evm));
  const ob = await newObligation(ctx, { who: "SUPPLIER_B", n: 22, amount: 20_000n * USD, dueInDays: 0, dueInSeconds: 120, tag: "D22", buyer: "BUYER_B" });
  const oa = await offerAndAccept(ctx, "FIN_A", "SUPPLIER_B", ob.id, { maxAmount: 10_000n * USD, rateBps: 5000, feeBps: 200 }, { financier: pool, label: "HARBR lender pool" });
  const removed = await setCarrier(ctx, carrier.evm, false);
  const refused = await draw(ctx, 10_000n * USD, "SUPPLIER_B");
  const restored = await setCarrier(ctx, carrier.evm, true);
  const drawn = await draw(ctx, 10_000n * USD, "SUPPLIER_B");
  const beforeDefault = { ...(await poolState()), reserve: (await publicClient.readContract({ address: pool, abi: HarbrPoolVaultAbi, functionName: "reserve" })) as bigint };

  const grace = (await publicClient.readContract({ address: ADDRESSES.CreditHistory as Hex, abi: CreditHistoryAbi, functionName: "grace" })) as bigint;
  const defaultAfter = (await publicClient.readContract({ ...reg, functionName: "defaultAfter" })) as bigint;
  await waitChainTime(ob.dueDate + grace, log);
  const overdue = await holderTx(anyone, [call(reg.address, ObligationRegistryAbi, "markOverdue", [BigInt(ob.id)])]);
  await waitChainTime(ob.dueDate + grace + defaultAfter, log);
  const defaulted = await holderTx(anyone, [call(reg.address, ObligationRegistryAbi, "markDefault", [BigInt(ob.id)])]);
  const writeOff = await holderTx(anyone, [call(pool, HarbrPoolVaultAbi, "writeOff", [BigInt(ob.id)])]);
  const afterDefault = { ...(await poolState()), reserve: (await publicClient.readContract({ address: pool, abi: HarbrPoolVaultAbi, functionName: "reserve" })) as bigint };
  const status = Number(await publicClient.readContract({ ...reg, functionName: "statusOf", args: [BigInt(ob.id)] }));
  // clean-up: Financier A redeems what is left (the pool keeps no stray shares for the next run)
  const pos = await poolPosition(fa.evm);
  const exit = pos.shares ? await holderTx(fa, [poolRedeemCall(pos.shares, fa.evm)]) : undefined;
  return {
    obligationId: ob.id, dueDate: ob.dueDate, deposit: dep, setup: [...ob.txs, oa.post, oa.accept], removed, refused, restored, drawn,
    beforeDefault, overdue, defaulted, writeOff, afterDefault, statusAfter: status, exporterRecord: await tier1Inputs(sb.evm), exit,
  };
}

// ================================================================== 23: relayer outage (LIMITS.md "Relayer as single sender")

/** Nothing listens here: every request is refused, as when the relayer is down. */
export const DEAD_RELAYER = "http://127.0.0.1:9";

/**
 * The relayer is unreachable. a) The exporter's browser falls back and its OWN account submits the same signed
 * registration through a window it opens itself (scoped to ObligationRegistry). b) The direct route adds no trust:
 * an intent changed after signing, sent the same way, is a mined revert BadSignature.
 */
export async function scenario23(ctx: Ctx) {
  const reasons: string[] = [];
  const down: Ctx = { ...ctx, relayer: DEAD_RELAYER, submit: "fallback", onDirect: (r) => reasons.push(r) };
  const identity = invoiceIdentity(ctx.run, "-OUTAGE");
  const ok = await registerAs(down, "EXPORTER", { ...identity, amount: "25000.00" }, 25_000n * USD);
  const sentBy = ok.tx.txHash ? (await publicClient.getTransaction({ hash: ok.tx.txHash })).from : undefined;

  const k = await ctx.keys("EXPORTER");
  const tIdentity = { ...identity, invoiceNumber: `${identity.invoiceNumber}-T`, amount: "10000.00" };
  const doc = await sealAndUpload(ctx, { sender: "EXPORTER", recipients: ["BUYER"], purpose: "harbr/invoice", plaintext: enc({ ...tIdentity, note: "fictional relayer-outage tamper test" }) });
  const fields = await registerFields(ctx, "EXPORTER", tIdentity, 10_000n * USD, doc.id);
  const { sig } = signIntent("RegisterObligation", fields, k.dsa.secretKey);
  const tamperedFields = { ...fields, amount: (90_000n * USD).toString() }; // changed after signing
  const tampered = await submitDirect(k, { intent: "RegisterObligation", fields: tamperedFields, sig } as never, true, "relayer down (tamper test)");

  // c) relay-self by ANOTHER account (the BRONT fix): the auditor's account submits the exporter's signed intent.
  //    The contract checks the exporter's ML-DSA signature, not the sender, so the relayer cannot censor anyone.
  const oIdentity = { ...identity, invoiceNumber: `${identity.invoiceNumber}-O`, amount: "12000.00" };
  const oDoc = await sealAndUpload(ctx, { sender: "EXPORTER", recipients: ["BUYER"], purpose: "harbr/invoice", plaintext: enc({ ...oIdentity, note: "fictional relay-self demo" }) });
  const oFields = await registerFields(ctx, "EXPORTER", oIdentity, 12_000n * USD, oDoc.id);
  const oSig = signIntent("RegisterObligation", oFields, k.dsa.secretKey).sig;
  const other = await ctx.keys("AUDITOR");
  const byOther = await submitDirect(other, { intent: "RegisterObligation", fields: oFields, sig: oSig } as never, false, "relay-self by another account");
  const byOtherFrom = byOther.txHash ? (await publicClient.getTransaction({ hash: byOther.txHash })).from : undefined;
  return { ok: { ...ok, sentBy }, exporterEvm: k.evm, reasons, tampered, byOther: { tx: byOther, from: byOtherFrom, submitter: other.evm, id: ev(byOther, "ObligationRegistered", "id") } };
}
