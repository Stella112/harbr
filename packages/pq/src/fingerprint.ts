// Canonical invoice fingerprint (prompt §4 data flow, step 1; v2 change order 8.2.5 adds the e-invoice IRN):
//   fingerprint = keccak256(abi.encode(sellerIdHash, buyerIdHash, invoiceNumber, amountCents, currency, issueDate, irnHash))
// after normalising: trim, upper-case, ISO dates, integer cents. irnHash = keccak256(normalised IRN) when the
// invoice carries a Nigerian e-invoice reference (IRN), else bytes32(0). The IRN itself travels only inside the
// sealed pack. FORMAT PLACEHOLDER: HARBR does not call any government e-invoicing API.
// The same invoice gives the same fingerprint, so the ObligationRegistry refuses a second registration.
import { encodeAbiParameters, keccak256, stringToHex, type Hex } from "viem";

export interface InvoiceIdentity {
  /** Exporter's tax / registry id (fictional in the demo). */
  sellerId: string;
  buyerId: string;
  invoiceNumber: string;
  /** Decimal string in major units, e.g. "100000.00". */
  amount: string;
  /** ISO 4217, e.g. "USD". */
  currency: string;
  /** YYYY-MM-DD (a full ISO timestamp is reduced to its date). */
  issueDate: string;
  /** Optional e-invoice reference (IRN). Format placeholder only; never validated against a government API. */
  irn?: string;
}

export const normText = (s: string) => s.trim().replace(/\s+/g, " ").toUpperCase();

/** Decimal major units → integer cents, by string parsing (no floats). Rejects exponents and >2 decimals. */
export function toCents(amount: string): bigint {
  const s = amount.trim().replace(/,/g, "");
  const m = s.match(/^(\d+)(?:\.(\d{1,2}))?$/);
  if (!m) throw new Error(`invalid amount: ${JSON.stringify(amount)} (digits with at most 2 decimals)`);
  return BigInt(m[1]!) * 100n + BigInt((m[2] ?? "").padEnd(2, "0"));
}

export function isoDate(d: string): string {
  const m = d.trim().match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ].*)?$/);
  if (!m) throw new Error(`invalid date: ${JSON.stringify(d)} (expected YYYY-MM-DD)`);
  const [, y, mo, da] = m;
  const t = new Date(`${y}-${mo}-${da}T00:00:00Z`);
  if (Number.isNaN(t.getTime()) || t.getUTCDate() !== Number(da)) throw new Error(`invalid date: ${d}`);
  return `${y}-${mo}-${da}`;
}

export const idHash = (id: string): Hex => keccak256(stringToHex(normText(id)));

export function normaliseInvoice(inv: InvoiceIdentity) {
  return {
    sellerIdHash: idHash(inv.sellerId),
    buyerIdHash: idHash(inv.buyerId),
    invoiceNumber: normText(inv.invoiceNumber),
    amountCents: toCents(inv.amount),
    currency: normText(inv.currency),
    issueDate: isoDate(inv.issueDate),
    irnHash: inv.irn && inv.irn.trim() ? idHash(inv.irn) : ZERO32,
  };
}

const ZERO32 = ("0x" + "00".repeat(32)) as Hex;

/**
 * v4 split-invoice guard: keccak256(abi.encode(sellerIdHash, buyerIdHash, normalised invoice number)), with NO amount,
 * currency or date. The same invoice split into two amounts has two fingerprints but one invoiceKey, so the registry
 * refuses the second part (DuplicateInvoiceKey). A genuinely new invoice needs a new number, as in real invoicing.
 */
export function invoiceKey(inv: Pick<InvoiceIdentity, "sellerId" | "buyerId" | "invoiceNumber">): Hex {
  return keccak256(
    encodeAbiParameters(
      [{ type: "bytes32" }, { type: "bytes32" }, { type: "string" }],
      [idHash(inv.sellerId), idHash(inv.buyerId), normText(inv.invoiceNumber)],
    ),
  );
}

/** v4: the IRN's own uniqueness key (bytes32(0) when the invoice has no IRN). Same normalisation as the fingerprint. */
export function irnKey(inv: Pick<InvoiceIdentity, "irn">): Hex {
  return inv.irn && inv.irn.trim() ? idHash(inv.irn) : ZERO32;
}

export function fingerprint(inv: InvoiceIdentity): Hex {
  const n = normaliseInvoice(inv);
  return keccak256(
    encodeAbiParameters(
      [{ type: "bytes32" }, { type: "bytes32" }, { type: "string" }, { type: "uint256" }, { type: "string" }, { type: "string" }, { type: "bytes32" }],
      [n.sellerIdHash, n.buyerIdHash, n.invoiceNumber, n.amountCents, n.currency, n.issueDate, n.irnHash],
    ),
  );
}
