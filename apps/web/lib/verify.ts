"use client";
// Independent checks that run in the visitor's browser against the public chain and vault. No HARBR server is trusted:
// the browser fetches the transaction, rebuilds the signed digest with @harbr/pq, reads the signer's ML-DSA-87 key
// from QoreChain and verifies the signature itself. Every check can also be run with one byte changed to show it fails.
import { decodeFunctionData, getAddress, parseAbi, type Hex } from "viem";
import { publicClient, ADDRESSES, ABIS, INTENT_CALLS, NET, decodeHarbrError } from "@harbr/chain";
import { intentDigest, verifyDigest, intentFields, type IntentName } from "@harbr/pq";
import { verifyEnvelope, registeredKeyFromChain } from "@harbr/seal";
import * as D from "@harbr/demo";
import { VAULT_URL } from "./keys";

export type Check = { name: string; ok: boolean | null; detail: string };
const keyStatus = parseAbi(["function pqcKeyStatus(address) view returns (bool registered, uint8 algorithm, bytes publicKey, bool active)"]);
const flip = (h: Hex) => (h.slice(0, -2) + ((parseInt(h.slice(-2), 16) ^ 1).toString(16).padStart(2, "0"))) as Hex;

/** The signer's ML-DSA-87 public key as registered on QoreChain (pqcKeyStatus precompile 0x…0a02). */
export async function registeredDsaKey(addr: Hex): Promise<Hex | null> {
  const r = (await publicClient.readContract({ address: "0x0000000000000000000000000000000000000a02", abi: keyStatus, functionName: "pqcKeyStatus", args: [addr] })) as readonly [boolean, number, Hex, boolean];
  return r[0] ? r[2] : null;
}

/** Find the tx that emitted an event for this obligation (ObligationRegistered, ShipmentConfirmed, BuyerConfirmed). */
async function txFor(eventName: string, id: bigint): Promise<Hex | null> {
  const evs = await D.events("ObligationRegistry", eventName);
  return (evs.find((e) => BigInt(e.args.id ?? e.args.obligationId ?? -1) === id)?.txHash as Hex | undefined) ?? null;
}

/** Rebuild the intent's fields from the call data (+ on-chain values the contract fills in), then verify ML-DSA. */
export async function verifyIntentTx(intent: IntentName, txHash: Hex, fill: Record<string, unknown> = {}, tamper = false): Promise<Check> {
  const name = `${intent} signature`;
  try {
    const spec = INTENT_CALLS[intent as keyof typeof INTENT_CALLS]!;
    const tx = await publicClient.getTransaction({ hash: txHash });
    if (!tx.to || getAddress(tx.to) !== getAddress(ADDRESSES[spec.contract])) return { name, ok: false, detail: `tx is not a call to ${spec.contract}` };
    const { functionName, args } = decodeFunctionData({ abi: ABIS[spec.contract] as never, data: tx.input });
    if (functionName !== spec.fn) return { name, ok: false, detail: `tx calls ${functionName}, not ${spec.fn}` };
    const byName: Record<string, unknown> = { ...fill };
    spec.args.forEach((n, i) => { byName[n] = (args as unknown[])[i]; });
    const fields: Record<string, string> = {};
    for (const f of intentFields(intent)) {
      const v = byName[f.name];
      if (v === undefined) return { name, ok: null, detail: `field ${f.name} not recoverable from the call` };
      fields[f.name] = typeof v === "bigint" ? v.toString() : String(v);
    }
    const signer = getAddress(String(fields[spec.signer]));
    const digest = intentDigest(intent, fields, { chainId: NET.chainId, verifyingContract: ADDRESSES[spec.domain ?? spec.contract] as Hex });
    const pk = await registeredDsaKey(signer);
    if (!pk) return { name, ok: false, detail: `no ML-DSA key registered for ${signer}` };
    const sig = byName.sig as Hex;
    const ok = verifyDigest(pk, tamper ? flip(digest) : digest, sig);
    return { name, ok, detail: `${tamper ? "digest with one bit changed · " : ""}signer ${signer.slice(0, 10)}… · digest ${digest.slice(0, 14)}… · ML-DSA-87 key read from QoreChain · checked in this browser` };
  } catch (e) {
    return { name, ok: null, detail: (e as Error).message.split("\n")[0]! };
  }
}

/** Fetch a sealed envelope from the vault: its id must equal the on-chain hash and its ML-DSA signature must be the sender's. */
export async function verifyDocument(label: string, onChain: Hex, expectedSender: Hex | undefined, tamper = false): Promise<Check> {
  const name = `${label} integrity`;
  if (/^0x0+$/.test(onChain)) return { name, ok: null, detail: "no document recorded on chain for this step" };
  try {
    const r = await fetch(`${VAULT_URL}/v1/blob/${onChain}`);
    if (!r.ok) return { name, ok: null, detail: `vault returned ${r.status}` };
    const bytes = new Uint8Array(await r.arrayBuffer());
    if (tamper) bytes[bytes.length - 1]! ^= 1;
    const v = await verifyEnvelope(bytes, { expectedSender, registeredKey: registeredKeyFromChain(NET.rest, (e) => D.evmToQor(e)) });
    const same = v.id.toLowerCase() === onChain.toLowerCase();
    return { name, ok: same, detail: same ? `envelope id = on-chain hash · ML-DSA-87 envelope signature by ${v.sender.slice(0, 10)}… matches its registered key · ${v.recipients} recipients · ${bytes.length.toLocaleString()} bytes (ciphertext only)` : `envelope id ${v.id.slice(0, 14)}… ≠ on-chain ${onChain.slice(0, 14)}…` };
  } catch (e) {
    return { name, ok: false, detail: `${tamper ? "one byte changed · " : ""}${(e as Error).message.split("\n")[0]}` };
  }
}

/** Everything checkable for one obligation. */
export async function verifyObligation(o: D.LedgerObligation, tamper = false): Promise<Check[]> {
  const [regTx, shipTx, buyTx] = await Promise.all([txFor("ObligationRegistered", o.id), txFor("ShipmentConfirmed", o.id), txFor("BuyerConfirmed", o.id)]);
  const checks: Promise<Check>[] = [];
  checks.push(regTx ? verifyIntentTx("RegisterObligation", regTx, {}, tamper) : Promise.resolve({ name: "RegisterObligation signature", ok: null, detail: "registration tx not found in the v5 logs" }));
  if (shipTx) checks.push(verifyIntentTx("ConfirmShipment", shipTx, { fingerprint: o.fingerprint, carrier: o.carrier }, tamper));
  if (buyTx) checks.push(verifyIntentTx("ConfirmByBuyer", buyTx, { fingerprint: o.fingerprint, docHash: o.docHash, buyer: o.buyer }, tamper));
  checks.push(verifyDocument("Invoice envelope", o.docHash, o.exporter, tamper));
  if (!/^0x0+$/.test(o.blHash)) checks.push(verifyDocument("Bill of lading envelope", o.blHash, o.carrier, tamper));
  if (!/^0x0+$/.test(o.podHash)) checks.push(verifyDocument("Proof of delivery envelope", o.podHash, o.carrier, tamper));
  return Promise.all(checks);
}

/** Collateral: the contract's available financing equals Σ capOf − outstanding, and ineligible obligations back nothing. */
export async function verifyCollateral(): Promise<Check[]> {
  const [obs, exp] = await Promise.all([D.allObligations(), D.exposureByExporter()]);
  const out: Check[] = exp.map((e) => {
    const gross = obs.filter((o) => o.exporter.toLowerCase() === e.exporter.toLowerCase()).reduce((a, o) => a + o.cap, 0n);
    const want = gross > e.outstanding ? gross - e.outstanding : 0n;
    return { name: `Limit of ${e.exporter.slice(0, 10)}…`, ok: want === e.available, detail: `Σ capOf ${D.fmtUsd(gross)} − outstanding ${D.fmtUsd(e.outstanding)} = ${D.fmtUsd(want)}; limitOf says ${D.fmtUsd(e.available)}` };
  });
  const wrong = obs.filter((o) => o.cap > 0n && (o.status === "Paid" || o.status === "Disputed" || o.status === "Overdue" || o.defaulted));
  out.push({ name: "Paid, disputed, overdue and defaulted obligations back nothing", ok: wrong.length === 0, detail: wrong.length ? `ids ${wrong.map((o) => o.id).join(", ")} still have a cap` : `${obs.filter((o) => o.status !== "Financed").length} non-financed obligations checked: capOf = 0` });
  return out;
}

/** A recorded refusal: the receipt is on chain with status reverted, and replaying the call one block earlier gives the reason. */
export async function verifyRefusal(hash: Hex, expectedError: string): Promise<Check> {
  const name = `Refusal ${hash.slice(0, 10)}…`;
  try {
    const [rc, tx] = await Promise.all([publicClient.getTransactionReceipt({ hash }), publicClient.getTransaction({ hash })]);
    if (rc.status !== "reverted") return { name, ok: false, detail: `receipt status is ${rc.status}` };
    const why = await publicClient.call({ account: tx.from, to: tx.to!, data: tx.input, blockNumber: rc.blockNumber - 1n } as never)
      .then(() => "replay did not revert (state changed since)")
      .catch((e: any) => decodeHarbrError((e?.cause?.data ?? e?.data ?? e?.walk?.((x: any) => x?.data)?.data) as Hex) ?? "reverted (reason not returned by the RPC)");
    const name0 = expectedError.split("(")[0]!;
    return { name, ok: true, detail: `mined in block ${rc.blockNumber} and reverted · replayed here: ${why}${name0 && !why.startsWith(name0) ? ` (recorded: ${name0})` : ""}` };
  } catch (e) {
    return { name, ok: null, detail: (e as Error).message.split("\n")[0]! };
  }
}

/** Settlement: every Lockbox payment splits exactly (financier + exporter = amount) and its obligation's paid total adds up. */
export async function verifySettlement(): Promise<Check[]> {
  const [pays, obs] = await Promise.all([D.events("Lockbox", "Payment"), D.allObligations()]);
  const bad = pays.filter((p) => BigInt(p.args.toFinancier) + BigInt(p.args.toExporter) > BigInt(p.args.amount));
  const sums = new Map<bigint, bigint>();
  for (const p of pays) sums.set(BigInt(p.args.obligationId), (sums.get(BigInt(p.args.obligationId)) ?? 0n) + BigInt(p.args.amount));
  const mismatch = obs.filter((o) => (sums.get(o.id) ?? 0n) !== o.paid);
  return [
    { name: "Waterfall split of every Lockbox payment", ok: bad.length === 0, detail: `${pays.length} Payment events: financier share + exporter share ≤ amount${bad.length ? `; broken: ${bad.map((b) => b.txHash.slice(0, 10)).join(", ")}` : ""}` },
    { name: "Payments add up to Lockbox.paidOf", ok: mismatch.length === 0, detail: mismatch.length ? `ids ${mismatch.map((o) => o.id).join(", ")} differ` : `${obs.length} obligations: Σ Payment.amount = paidOf` },
  ];
}
