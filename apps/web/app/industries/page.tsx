"use client";
// Where HARBR applies. Potential applications only: HARBR has no commercial integrations, and every party in the
// testnet deployment is fictional. Each card lists the HARBR features that exist today and would serve that sector.
import { AppShell } from "../shell";

const S = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
const I = {
  agri: <svg viewBox="0 0 24 24"><path {...S} d="M12 21V9M12 9c0-3 2-5 5-5 0 3-2 5-5 5ZM12 13c0-3-2-5-5-5 0 3 2 5 5 5ZM12 17c0-2.5 1.8-4 4.5-4 0 2.5-1.8 4-4.5 4Z" /></svg>,
  ship: <svg viewBox="0 0 24 24"><path {...S} d="M3 17l2 3h14l2-3M5 17V11h14v6M8 11V7h8v4M12 4v3M2 21c2 0 2-1 4-1s2 1 4 1 2-1 4-1 2 1 4 1 2-1 4-1" /></svg>,
  factory: <svg viewBox="0 0 24 24"><path {...S} d="M3 21V10l5 3V10l5 3V10l5 3V5h3v16H3ZM7 17h2M12 17h2M17 17h1" /></svg>,
  build: <svg viewBox="0 0 24 24"><path {...S} d="M4 21h16M6 21V9l6-5 6 5v12M10 21v-6h4v6M9 11h1M14 11h1" /></svg>,
  shop: <svg viewBox="0 0 24 24"><path {...S} d="M4 9l1.5-5h13L20 9M4 9h16v2a2.5 2.5 0 0 1-5 0 2.5 2.5 0 0 1-5 0 2.5 2.5 0 0 1-5 0V9ZM5 13v8h14v-8M10 21v-5h4v5" /></svg>,
  shield: <svg viewBox="0 0 24 24"><path {...S} d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6l8-3ZM9 12l2 2 4-4" /></svg>,
};

const CARDS: { icon: keyof typeof I; title: string; need: string; uses: string[]; future?: boolean }[] = [
  { icon: "agri", title: "Agriculture & commodity exports", need: "Finance cocoa, coffee, cashew and other crops before overseas buyers pay, often 60–120 days later.",
    uses: ["Advance rises with the cargo: 60% at shipment, 80% at buyer acceptance", "Sealed invoice and bill of lading, readable only by the parties", "Nigeria e-invoice reference (IRN) field, as a format placeholder"] },
  { icon: "ship", title: "Shipping & logistics", need: "Carriers' signed shipment and delivery evidence lets lenders trust the goods moved.",
    uses: ["Carrier confirms shipment and delivery with ML-DSA-87", "Sealed proof of delivery", "Pool committee can refuse unapproved carriers"] },
  { icon: "factory", title: "Manufacturing", need: "Working capital against unpaid customer invoices, without the same invoice being financed twice.",
    uses: ["Duplicate-invoice guard (fingerprint, invoice key, IRN)", "Competing sealed offers from lenders", "On-chain limit refuses over-borrowing"] },
  { icon: "build", title: "Construction & procurement", need: "Supplier contracts paid in milestones, with credit notes and disputes when work is short.",
    uses: ["Credit notes signed by seller and buyer", "Disputes with sealed evidence; both sign to resolve", "Limits recalculate at once (margin shortfall)"] },
  { icon: "shop", title: "SMEs & wholesale", need: "Small firms borrow against receivables and carry a verified repayment record to any lender.",
    uses: ["Portable credit history (on-time payments, defaults)", "Tier 1 earns +5% advance", "Buyer programs: early payment at the buyer's cheaper rate"] },
  { icon: "shield", title: "Trade credit insurance", need: "Insurers would assess insured obligations and review claims against signed evidence.",
    uses: ["Not built: HARBR has no insurer party or contract", "Would reuse the auditor's sealed-evidence access and the default records"], future: true },
];

export default function Industries() {
  return (
    <AppShell here="/industries" title="Industries"
      subtitle="Where verified, sealed trade obligations help. These are potential applications: HARBR runs on testnet with fictional parties and has no commercial integrations.">
      <div className="ind-grid">
        {CARDS.map((c) => (
          <div key={c.title} className="card">
            <h3>{I[c.icon]}{c.title}{c.future && <span className="tag-future">Future integration</span>}</h3>
            <p className="muted small" style={{ margin: 0 }}>{c.need}</p>
            <ul>{c.uses.map((u) => <li key={u}>{u}</li>)}</ul>
          </div>
        ))}
      </div>
      <p className="muted small">Features listed are live on QoreChain Diana testnet unless marked future. See <a href="/evidence">Verify &amp; evidence</a> for the transactions.</p>
    </AppShell>
  );
}
