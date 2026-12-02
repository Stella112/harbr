"use client";
// Landing page (separate from the app: the dashboard lives at /dashboard). Layout: announcement bar, small nav, a
// centred headline with small coloured icons between the words, a black pill call to action, an app-window preview
// drawn in HTML, then three labelled sections (documents, financing, privacy), a bento grid and a closing call to
// action. All icons and drawings are HARBR's own, drawn here in SVG; no external images.
import { ThemeToggle } from "./theme";
import { Anchor } from "./shell";
import { ConnectButton, ConnectLink } from "./connect";
import "./landing.css";

const GITHUB = "https://github.com/Stella112/harbr";

/* ---------------------------------------------------------------- icons */
const IconDoc = () => (
  <svg className="hi hi-green" viewBox="0 0 48 48" aria-hidden="true">
    <g className="float">
      <path d="M13 6h15l9 9v25a3 3 0 0 1-3 3H13a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3Z" fill="currentColor" opacity=".16" />
      <path d="M13 6h15l9 9v25a3 3 0 0 1-3 3H13a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3Z M28 6v9h9" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinejoin="round" />
      <path d="M17 26l4.5 4.5L31 21" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
    </g>
  </svg>
);
const IconShip = () => (
  <svg className="hi hi-orange" viewBox="0 0 48 48" aria-hidden="true">
    <g className="bob">
      <path d="M8 27h32l-4.5 10.5a3 3 0 0 1-2.8 1.8H15.3a3 3 0 0 1-2.8-1.8Z" fill="currentColor" />
      <rect x="15" y="17" width="8" height="8" rx="1.5" fill="currentColor" opacity=".55" />
      <rect x="25" y="13" width="8" height="12" rx="1.5" fill="currentColor" opacity=".8" />
    </g>
    <path className="wave" d="M4 43c4 0 4-2.4 8-2.4s4 2.4 8 2.4 4-2.4 8-2.4 4 2.4 8 2.4 4-2.4 8-2.4" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
  </svg>
);

const Feat = ({ icon, tone, title, children, soon }: { icon: React.ReactNode; tone: string; title: string; children: React.ReactNode; soon?: string }) => (
  <div className="lp-feat">
    <span className={`lp-ico t-${tone}`}>{icon}</span>
    <h5>{title}{soon && <em>{soon}</em>}</h5>
    <p>{children}</p>
  </div>
);
const g = (d: string) => <svg viewBox="0 0 20 20" aria-hidden="true"><path d={d} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const I = {
  lock: g("M5.5 9V7a4.5 4.5 0 0 1 9 0v2M4.5 9h11v8h-11z"),
  pen: g("M4 16l1-4 8.5-8.5a2.1 2.1 0 0 1 3 3L8 15l-4 1ZM12 5l3 3"),
  eyeOff: g("M3 3l14 14M8.3 8.4a2.4 2.4 0 0 0 3.3 3.3M6 5.6C4.3 6.7 3 8.3 2.4 10c1.3 3.4 4.4 5.6 7.6 5.6 1.4 0 2.8-.4 4-1.1M9 4.5c.3 0 .7-.1 1-.1 3.2 0 6.3 2.2 7.6 5.6-.4 1-1 2-1.7 2.8"),
  steps: g("M3 16h4v-4h4V8h4V4h2"),
  copy: g("M7 7h9v9H7zM4 13V4h9"),
  envelope: g("M3 5.5h14v10H3zM3.5 6l6.5 5 6.5-5"),
  scale: g("M10 3v14M5 17h10M3 7h14M5 7l-2.5 5a2.6 2.6 0 0 0 5 0Zm10 0-2.5 5a2.6 2.6 0 0 0 5 0Z"),
  bolt: g("M11 2 4 11h5l-1 7 7-9h-5z"),
  pool: g("M2 13c2 0 2-1.5 4-1.5s2 1.5 4 1.5 2-1.5 4-1.5 2 1.5 4 1.5M2 16.5c2 0 2-1.5 4-1.5s2 1.5 4 1.5 2-1.5 4-1.5 2 1.5 4 1.5M6 11V4h8v7"),
  browser: g("M3 4h14v12H3zM3 7.5h14"),
  db: g("M4 5c0-1.4 2.7-2.5 6-2.5s6 1.1 6 2.5-2.7 2.5-6 2.5S4 6.4 4 5Zm0 0v10c0 1.4 2.7 2.5 6 2.5s6-1.1 6-2.5V5M4 10c0 1.4 2.7 2.5 6 2.5s6-1.1 6-2.5"),
  key: g("M12.5 7.5a3.5 3.5 0 1 1-3.4 4.3L3 17.9V15h2v-2h2l1.2-1.2A3.5 3.5 0 0 1 12.5 7.5Z"),
  shield: g("M10 2.5 16 5v4.5c0 4-2.6 6.6-6 8-3.4-1.4-6-4-6-8V5Z M7.5 10l1.8 1.8L12.8 8"),
};

/* ---------------------------------------------------------------- doodles (HARBR's own: waves, containers, a buoy) */
const Doodles = ({ side }: { side: "l" | "r" }) => (
  <svg className={`lp-doodles d-${side}`} viewBox="0 0 220 560" aria-hidden="true">
    {side === "l" ? (
      <>
        <path className="dd green" d="M20 60c18-14 36 14 54 0s36 14 54 0" />
        <rect className="dd orange" x="40" y="130" width="70" height="42" rx="8" transform="rotate(-12 75 151)" />
        <path className="dd blue" d="M130 230c18-14 36 14 54 0" />
        <circle className="dd orange" cx="70" cy="320" r="22" />
        <path className="dd green" d="M30 410c18-14 36 14 54 0s36 14 54 0" />
        <rect className="dd blue" x="110" y="470" width="60" height="38" rx="8" transform="rotate(10 140 489)" />
      </>
    ) : (
      <>
        <rect className="dd blue" x="70" y="40" width="74" height="44" rx="8" transform="rotate(14 107 62)" />
        <path className="dd orange" d="M40 170c18-14 36 14 54 0s36 14 54 0" />
        <circle className="dd green" cx="150" cy="260" r="20" />
        <rect className="dd orange" x="40" y="330" width="64" height="40" rx="8" transform="rotate(-8 72 350)" />
        <path className="dd blue" d="M90 450c18-14 36 14 54 0" />
        <circle className="dd green" cx="60" cy="520" r="14" />
      </>
    )}
  </svg>
);

/* ---------------------------------------------------------------- app-window preview (drawn in HTML) */
function Preview() {
  return (
    <div className="lp-window" aria-label="Preview of the HARBR dashboard">
      <div className="lp-chrome">
        <span /><span /><span />
        <div className="lp-url">harbr · dashboard</div>
      </div>
      <div className="lp-win-body">
        <aside className="lp-win-side">
          <b><Anchor /> harbr</b>
          <small>Pages</small>
          <i className="on">Demo</i><i>Lender pool</i><i>Buyer program</i><i>Credit profile</i><i>Evidence</i>
          <small>Acting as</small>
          <i className="on">EX · Exporter</i><i>BU · Buyer</i><i>CA · Carrier</i><i>FA · Financier A</i>
        </aside>
        <div className="lp-win-main">
          <div className="lp-win-head">
            <div><h4>Cocoa invoice</h4><span>$100,000 · INV-2026 · sealed to 3 parties</span></div>
            <em className="st">Accepted</em>
          </div>
          <div className="lp-win-grid">
            <div className="lp-win-card">
              <small>Borrowing limit</small>
              <b>$80,000</b>
              <div className="lp-meter"><i style={{ width: "37.5%" }} className="u" /><i style={{ width: "62.5%" }} className="f" /></div>
              <span>$30,000 drawn · $50,000 left</span>
            </div>
            <div className="lp-win-card">
              <small>Milestones</small>
              <ul className="lp-ms"><li className="on">Sealed</li><li className="on">Shipped · 60%</li><li className="on">Accepted · 80%</li><li>Paid</li></ul>
            </div>
          </div>
          <div className="lp-win-card">
            <small>On chain</small>
            <div className="lp-row"><span>Draw $50,000</span><em className="ok">success</em></div>
            <div className="lp-row"><span>Draw $60,000</span><em className="no">OverLimit</em></div>
            <div className="lp-row"><span>Same invoice, second lender</span><em className="no">DuplicateFingerprint</em></div>
            <div className="lp-row"><span>Forged buyer acceptance</span><em className="no">BadSignature</em></div>
          </div>
        </div>
      </div>
    </div>
  );
}

const REFUSALS: [string, string][] = [
  ["The same invoice, registered by a second lender", "DuplicateFingerprint"],
  ["One invoice split into $60,000 + $40,000", "DuplicateInvoiceKey"],
  ["A $60,000 draw with $50,000 left", "OverLimit"],
  ["A buyer acceptance signed by someone else", "BadSignature"],
  ["A pool loan above the buyer limit", "ExposureLimit"],
];

export function Landing() {
  return (
    <div className="lp">
      <div className="lp-announce">Judging? <a href="/judges">Test HARBR in 3 minutes →</a> · live on QoreChain Diana testnet · parties are fictional · hUSD has no value</div>

      <header className="lp-nav">
        <a className="lp-brand" href="/"><Anchor /> harbr</a>
        <nav>
          <a href="/judges">For judges</a>
          <a href="/evidence">Evidence</a>
          <a href={GITHUB} target="_blank" rel="noreferrer">GitHub</a>
          <ThemeToggle />
          <ConnectButton compact />
        </nav>
      </header>

      <section className="lp-hero">
        <h1>
          Your <IconDoc /> invoices &amp; <IconShip /> cargo
          <br />
          financed before it docks
        </h1>
        <p className="lp-lead">
          HARBR seals your trade documents in the browser, has the carrier and buyer sign with post-quantum keys, and lets
          lenders advance cash against a limit the chain enforces.
        </p>
        <div className="lp-ctas">
          <a className="lp-pill" href="/judges"><Anchor /> Test it in 3 minutes</a>
          <a className="lp-pill ghost" href="/dashboard">Open the platform</a>
        </div>
        <span className="lp-note">No sign-up · runs on testnet with demo keys · or <ConnectLink /> to act as yourself</span>
        <div className="lp-stage">
          <Doodles side="l" />
          <Preview />
          <Doodles side="r" />
        </div>
      </section>

      {/* ------------------------------------------------ documents */}
      <section className="lp-sec">
        <div className="lp-sec-head">
          <h5 className="eb green">Documents</h5>
          <h2>Sealed for the people who need them</h2>
          <p>
            Small exporters wait 60 to 120 days to be paid, and lenders hold back because they can&apos;t trust the papers.
            HARBR turns every invoice into an obligation with a signed history that only the right parties can read.
          </p>
        </div>
        <div className="lp-feats three">
          <Feat icon={I.lock} tone="green" title="Sealed in your browser">Invoice and bill of lading are encrypted with ML-KEM-1024 to the buyer, the chosen lender and the auditor before upload.</Feat>
          <Feat icon={I.pen} tone="green" title="Signed by every party">Exporter, carrier and buyer each sign with ML-DSA-87. The chain checks every signature.</Feat>
          <Feat icon={I.eyeOff} tone="green" title="Outsiders get nothing">A key that isn&apos;t on the envelope fails to open it. Try it yourself on the Evidence page.</Feat>
        </div>
      </section>

      {/* ------------------------------------------------ financing */}
      <section className="lp-sec">
        <div className="lp-sec-head">
          <h5 className="eb orange">Financing</h5>
          <h2>Credit that rises as the cargo moves</h2>
          <p>
            A $100,000 cocoa invoice backs a $60,000 limit once the carrier confirms shipment, and $80,000 once the buyer
            accepts. Anything over the limit is refused on chain, not by a policy document.
          </p>
        </div>
        <div className="lp-feats six">
          <Feat icon={I.steps} tone="orange" title="Milestone limits">60% at shipment, 80% at acceptance, 85% for exporters with a strong repayment record.</Feat>
          <Feat icon={I.copy} tone="orange" title="No double financing">The same invoice, or one split into parts, is refused the second time it is registered.</Feat>
          <Feat icon={I.envelope} tone="orange" title="Sealed competing offers">Lenders seal their offers to the exporter only. The accepted terms are fixed on chain by hash.</Feat>
          <Feat icon={I.scale} tone="orange" title="Lockbox waterfall">The buyer pays the lockbox. The lender is repaid first, the exporter gets the rest.</Feat>
          <Feat icon={I.bolt} tone="orange" title="Paid early by the buyer's credit">A buyer program pays a supplier $49,260.28 today on a $50,000 invoice due in 60 days.</Feat>
          <Feat icon={I.pool} tone="orange" title="A pool of lenders">Lenders share an ERC-4626 vault with exposure limits and a first-loss reserve.</Feat>
        </div>
      </section>

      {/* ------------------------------------------------ privacy */}
      <section className="lp-sec lp-split">
        <div className="lp-sec-head left">
          <h5 className="eb blue">Privacy</h5>
          <h2>Your documents. Your keys. Nobody else reads them.</h2>
          <p>
            Plaintext never leaves the browser. The storage service, the relayer and the chain only ever see ciphertext and
            hashes. QoreSeal hides what a document says, not who sent it to whom; we state that plainly.
          </p>
        </div>
        <div className="lp-feats two">
          <Feat icon={I.browser} tone="blue" title="Client-side">Sealing, opening and signing all happen in your browser.</Feat>
          <Feat icon={I.db} tone="blue" title="Ciphertext only">The vault stores sealed envelopes; the chain stores their hashes.</Feat>
          <Feat icon={I.key} tone="blue" title="Keys on chain">Each party&apos;s encryption key is bound to its signing identity, with an expiry date.</Feat>
          <Feat icon={I.shield} tone="blue" title="Quantum-safe">ML-DSA-87 signatures and ML-KEM-1024 encryption, both NIST standards.</Feat>
        </div>
      </section>

      {/* ------------------------------------------------ bento */}
      <section className="lp-sec">
        <div className="lp-sec-head">
          <h2>Built so anyone can check it</h2>
        </div>
        <div className="lp-bento">
          <div className="lp-tile wide">
            <h5>Refused on chain</h5>
            <p>Every refusal is a mined transaction that reverted, with its hash on the Evidence page.</p>
            <div className="lp-ledger">
              {REFUSALS.map(([what, err]) => <div key={err}><span>{what}</span><code>{err}</code></div>)}
            </div>
          </div>
          <div className="lp-tile">
            <h5>One command</h5>
            <p>The judge kit re-checks every claim against the live chain and the vault, no keys needed.</p>
            <pre className="lp-term"><span>$</span> npm run judge{"\n"}<b>PASS / FAIL per claim</b></pre>
          </div>
          <div className="lp-tile">
            <h5>No single gatekeeper</h5>
            <p>If the relayer is down, your own account sends the same signed action. A tampered one still fails.</p>
          </div>
          <div className="lp-tile">
            <h5>Shared duplicate check</h5>
            <p>Any lender can ask whether an invoice is already financed, through a public read-only endpoint.</p>
          </div>
          <div className="lp-tile span2">
            <h5>Light or dark</h5>
            <p>Cream for daylight, dark for the night shift. Your choice is remembered.</p>
            <ThemeToggle className="in-tile" />
          </div>
        </div>
      </section>

      <footer className="lp-foot">
        <div className="lp-foot-cta">
          <h2>Run the cocoa demo</h2>
          <p>Register a $100,000 invoice, finance it and see it repaid on QoreChain testnet in about five minutes.</p>
          <a className="lp-pill" href="/dashboard"><Anchor /> Open the platform</a>
        </div>
        <div className="lp-foot-links">
          <a className="lp-brand" href="/"><Anchor /> harbr</a>
          <nav>
            <a href="/evidence">Evidence</a>
            <a href="/try">Try with your wallet</a>
            <a href={GITHUB} target="_blank" rel="noreferrer">GitHub</a>
          </nav>
          <span>Testnet only · MIT licence</span>
        </div>
      </footer>
    </div>
  );
}
