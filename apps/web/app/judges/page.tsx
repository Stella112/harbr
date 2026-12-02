"use client";
// Start page for judges: what HARBR is in one breath, four things to try (each says what you should see and what it
// proves), what is real and what is simulated, and the terms used across the app. No figures here are invented: the
// worked numbers are the build brief's cocoa example, and every live figure is on the linked pages.
import { AppShell } from "../shell";

const GITHUB = "https://github.com/Stella112/harbr";

const STEPS: { n: number; time: string; title: string; href: string; cta: string; doIt: string; see: string; proves: string; optional?: boolean }[] = [
  {
    n: 1, time: "3 min", title: "Watch one invoice go from shipment to payment", href: "/lab", cta: "Open the Live test lab",
    doIt: "Press “or play all remaining steps”. Each step signs as the right party in your browser and lands on QoreChain Diana testnet.",
    see: "13 steps tick through: sealed, shipped, accepted, financed, paid. Three steps end “refused on chain”, each with its transaction link.",
    proves: "The chain itself refuses double financing, borrowing over the limit and a forged buyer signature. The lender is repaid first when the buyer pays.",
  },
  {
    n: 2, time: "1 min", title: "Check a signature yourself", href: "/assets", cta: "Open Trade assets",
    doIt: "Open any invoice, press “Verify in this browser”, then “Try with one byte changed”.",
    see: "A green tick for each signature (seller, carrier, buyer) and each sealed document, then a red cross on every one for the altered copy.",
    proves: "You are not trusting a HARBR server: your browser checks the post-quantum (ML-DSA-87) signatures against keys on chain.",
  },
  {
    n: 3, time: "30 s", title: "Try to read a sealed document", href: "/evidence", cta: "Open Verify & evidence",
    doIt: "Press “Try to open it in this browser”.",
    see: "Your browser makes its own ML-KEM-1024 key and fails to decrypt the pack, in red.",
    proves: "Documents are sealed to named parties only. The storage service and the chain hold ciphertext and hashes, never the invoice.",
  },
  {
    n: 4, time: "5 min", title: "Be the exporter, with your own wallet", href: "/try", cta: "Connect a wallet", optional: true,
    doIt: "Connect QoreX (or generate a test identity), claim a little testnet QOR, then register your own $100,000 invoice.",
    see: "Your keys and invoice on chain; registering the same invoice again is refused.",
    proves: "It works for a new party, not only the scripted demo accounts.",
  },
];

const TERMS: [string, string][] = [
  ["Obligation", "an invoice registered on chain, signed by the seller"],
  ["Shipped / Accepted", "the carrier signed that the goods left / the buyer signed that they arrived; the lender may advance 60% / 80%"],
  ["Limit", "how much an exporter may still borrow; the contract refuses anything above it"],
  ["Lockbox", "where the buyer pays; it repays the lender first and sends the rest to the exporter"],
  ["Sealed", "encrypted in the browser to named parties with ML-KEM-1024 (QoreSeal)"],
  ["hUSD", "the testnet token money moves in; it has no value"],
];

export default function Judges() {
  return (
    <AppShell here="/judges" title="Judge HARBR in 3 minutes"
      subtitle="Trade finance where an invoice cannot be financed twice, documents stay private, and borrowing limits are enforced by the chain, with post-quantum signatures and encryption.">
      <div className="card jg-why">
        <h3>The problem, in one line</h3>
        <p>Small exporters wait 60&ndash;120 days to be paid, and lenders won&rsquo;t advance cash because invoices get financed twice, buyers deny confirmations and sharing documents leaks prices. HARBR fixes each of those on chain.</p>
      </div>

      <ol className="jg-steps">
        {STEPS.map((s) => (
          <li key={s.n} className="card jg-step">
            <div className="jg-num">{s.n}</div>
            <div className="jg-body">
              <h3>{s.title} <span className="jg-time">{s.time}{s.optional ? " · optional" : ""}</span></h3>
              <dl>
                <dt>Do</dt><dd>{s.doIt}</dd>
                <dt>You should see</dt><dd>{s.see}</dd>
                <dt>This proves</dt><dd>{s.proves}</dd>
              </dl>
              <a className="primary jg-cta" href={s.href}>{s.cta} →</a>
            </div>
          </li>
        ))}
      </ol>

      <div className="card">
        <h3>From a terminal (no keys needed)</h3>
        <p className="muted small">Re-checks every claim against the live chain and the storage service and prints PASS or FAIL for each.</p>
        <pre className="jg-term">{`git clone --recurse-submodules ${GITHUB} && cd harbr
pnpm install && pnpm --filter "./packages/*" build
VAULT_URL=https://56.125.248.192.sslip.io/vault npm run judge`}</pre>
      </div>

      <div className="jg-two">
        <div className="card">
          <h3>Real or simulated</h3>
          <ul className="jg-list">
            <li><b className="ok">Real</b> Contracts, signatures, encryption and every transaction, live on QoreChain Diana testnet (chain 9800).</li>
            <li><b className="sim">Simulated</b> All companies are fictional demo accounts. hUSD is a testnet token with no value. The Nigeria e-invoice number is a format placeholder.</li>
            <li><b className="fut">Future</b> Real banks, insurers and e-invoice portals; Asset Kit native modules. See <a href={`${GITHUB}#future-integration-not-live-proposals-or-out-of-scope`} target="_blank" rel="noreferrer">the README</a>.</li>
          </ul>
        </div>
        <div className="card">
          <h3>Words used in the app</h3>
          <table className="kv"><tbody>
            {TERMS.map(([k, v]) => <tr key={k}><td>{k}</td><td>{v}</td></tr>)}
          </tbody></table>
        </div>
      </div>

      <p className="muted small">More: <a href="/dashboard">Overview</a> (live totals) · <a href="/scenarios">all 16 scenarios</a> · <a href={GITHUB} target="_blank" rel="noreferrer">source on GitHub</a></p>
    </AppShell>
  );
}
