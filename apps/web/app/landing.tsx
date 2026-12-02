"use client";
// Landing page. Visual language: a dark framed canvas on a dot grid, a halftone illustration that grows in from the
// corner, a large display headline with halftone-filled letters, and a white pill call to action. The art (a cocoa
// branch, HARBR's worked example) is drawn here in code; no external images.
import { useEffect, useRef, useState } from "react";
import "./landing.css";

const STEPS = [
  { n: "01", t: "Sealed", d: "Invoice and bill of lading are sealed in the browser to the buyer, the chosen lender and the auditor. An outsider's key fails to open them.", v: "3 recipients" },
  { n: "02", t: "Shipped", d: "The carrier signs the shipment with ML-DSA-87. The $100,000 cocoa invoice now backs a $60,000 limit.", v: "$60,000" },
  { n: "03", t: "Accepted", d: "The buyer signs acceptance. The limit rises to $80,000, or $85,000 for an exporter with a Tier 1 repayment record.", v: "$80,000" },
  { n: "04", t: "Paid", d: "The buyer pays the lockbox. The lender is repaid principal plus fee first; the exporter gets the rest.", v: "Paid" },
];

const REFUSALS: [string, string][] = [
  ["The same invoice registered by a second lender", "DuplicateFingerprint"],
  ["One invoice split into $60,000 + $40,000", "DuplicateInvoiceKey"],
  ["A $60,000 draw with $50,000 of headroom", "OverLimit"],
  ["A buyer confirmation signed by someone else", "BadSignature"],
  ["A pool loan for a shipment by an unapproved carrier", "ExposureLimit"],
];

const MARKS = ["ML-DSA-87", "ML-KEM-1024", "QoreSeal", "QoreSign", "Asset Kit", "Diana · 9800"];

export function Landing() {
  const [play, setPlay] = useState(0);
  return (
    <div className="lp">
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
      <link
        rel="stylesheet"
        href="https://fonts.googleapis.com/css2?family=Funnel+Display:wght@500;600;700;800&family=IBM+Plex+Mono:wght@400;500&family=Inter:wght@400;500;600&display=swap"
      />

      <section className="lp-frame lp-hero" key={play}>
        <a className="lp-brand" href="/">
          <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="4.2" r="2.2" fill="none" stroke="currentColor" strokeWidth="1.8" /><path d="M10 6.4V17M5.5 9.5h9M3.5 12.5c.8 3 3.4 4.7 6.5 4.7s5.7-1.7 6.5-4.7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
          harbr
        </a>
        <span className="lp-net">Testnet · QoreChain Diana</span>
        <Halftone />

        <h1 className="lp-title">
          <span className="lp-line">Get <span className="ht">p</span><span className="ht a2">a</span>id</span>
          <span className="lp-line">bef<span className="ht a3">o</span>re it d<span className="ht a4">o</span>cks</span>
        </h1>
        <p className="lp-sub">Quantum-safe trade finance for small exporters. Signed by every party, sealed to the right eyes, financed within a limit the chain enforces.</p>
        <div className="lp-ctas">
          <a className="lp-pill" href="/dashboard">
            Open the dashboard
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h9M8.5 4.5 12 8l-3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </a>
          <a className="lp-ghost" href="/try">Try with your wallet</a>
        </div>
        <ul className="lp-marks" aria-label="Built with">
          {MARKS.map((m) => <li key={m}>{m}</li>)}
        </ul>
        <button className="lp-replay" onClick={() => setPlay((p) => p + 1)} aria-label="Replay animation">
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8a4.5 4.5 0 1 0 1.3-3.2M3.5 2.5v2.6h2.6" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
          Replay
        </button>
      </section>

      <section className="lp-frame lp-flow">
        <p className="lp-eyebrow">How a $100,000 cocoa invoice moves</p>
        <h2 className="lp-h2">From a signed invoice to cash, with every step on chain.</h2>
        <ol className="lp-steps">
          {STEPS.map((s) => (
            <li key={s.n}>
              <span className="lp-n">{s.n}</span>
              <b className="lp-v">{s.v}</b>
              <h3>{s.t}</h3>
              <p>{s.d}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="lp-frame lp-refuse">
        <div>
          <p className="lp-eyebrow">Refused on chain</p>
          <h2 className="lp-h2">Every “no” is a real revert, with a transaction hash.</h2>
          <p className="lp-muted">Lenders can't trust papers they can't check. HARBR checks them where nobody can edit the answer, and anyone can query the same duplicate registry.</p>
          <a className="lp-pill sm" href="/evidence">See the evidence</a>
        </div>
        <ul className="lp-ledger">
          {REFUSALS.map(([what, err]) => (
            <li key={err}><span>{what}</span><code>{err}</code></li>
          ))}
        </ul>
      </section>

      <footer className="lp-foot">
        <span>© 2026 HARBR · MIT · testnet only · hUSD is a simulated test token · all parties are fictional</span>
        <nav>
          <a href="/dashboard">Dashboard</a>
          <a href="/pool">Pool</a>
          <a href="/program">Buyer program</a>
          <a href="/evidence">Evidence</a>
          <a href="https://github.com/Stella112/harbr" target="_blank" rel="noreferrer">GitHub</a>
        </nav>
      </footer>
    </div>
  );
}

/** A cocoa branch (two pods, leaves) rasterised to a dot grid; dots grow in from the corner. */
function Halftone() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const W = 460, H = 380, STEP = 5;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = W * dpr;
    cv.height = H * dpr;
    const ctx = cv.getContext("2d")!;
    ctx.scale(dpr, dpr);

    // 1. paint the source picture off screen
    const src = document.createElement("canvas");
    src.width = W;
    src.height = H;
    const g = src.getContext("2d", { willReadFrequently: true })!;
    g.lineCap = "round";
    g.strokeStyle = "#6b4a2e";
    g.lineWidth = 9;
    g.beginPath();
    g.moveTo(-10, 40);
    g.bezierCurveTo(90, 70, 170, 120, 250, 230);
    g.stroke();
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(120, 88);
    g.quadraticCurveTo(170, 60, 230, 70);
    g.stroke();
    const leaf = (x: number, y: number, len: number, w: number, rot: number, col: string) => {
      g.save();
      g.translate(x, y);
      g.rotate(rot);
      const gr = g.createLinearGradient(0, -w, 0, w);
      gr.addColorStop(0, col);
      gr.addColorStop(1, "#1f3a24");
      g.fillStyle = gr;
      g.beginPath();
      g.moveTo(0, 0);
      g.quadraticCurveTo(len * 0.5, -w, len, 0);
      g.quadraticCurveTo(len * 0.5, w, 0, 0);
      g.fill();
      g.restore();
    };
    leaf(60, 56, 120, 30, -0.35, "#5f8f5a");
    leaf(150, 102, 135, 34, 0.55, "#6f9c63");
    leaf(225, 70, 110, 26, -0.2, "#4f7a4c");
    leaf(30, 46, 90, 22, 0.9, "#4a7046");
    leaf(205, 190, 120, 28, 1.25, "#5f8f5a");
    const pod = (x: number, y: number, rx: number, ry: number, rot: number) => {
      g.save();
      g.translate(x, y);
      g.rotate(rot);
      const gr = g.createRadialGradient(-rx * 0.35, -ry * 0.4, 4, 0, 0, Math.max(rx, ry));
      gr.addColorStop(0, "#ffd36b");
      gr.addColorStop(0.55, "#e8a33a");
      gr.addColorStop(1, "#8a4b16");
      g.fillStyle = gr;
      g.beginPath();
      g.moveTo(0, -ry);
      g.bezierCurveTo(rx * 1.05, -ry * 0.75, rx * 1.05, ry * 0.75, 0, ry);
      g.bezierCurveTo(-rx * 1.05, ry * 0.75, -rx * 1.05, -ry * 0.75, 0, -ry);
      g.fill();
      g.strokeStyle = "rgba(90,45,10,.55)";
      g.lineWidth = 2;
      for (const k of [-0.5, 0, 0.5]) {
        g.beginPath();
        g.moveTo(0, -ry * 0.95);
        g.quadraticCurveTo(rx * k * 1.6, 0, 0, ry * 0.95);
        g.stroke();
      }
      g.restore();
    };
    pod(128, 168, 34, 62, -0.35);
    pod(196, 150, 28, 52, 0.25);
    const img = g.getImageData(0, 0, W, H).data;

    // 2. sample it into dots
    type Dot = { x: number; y: number; r: number; c: string; t: number };
    const dots: Dot[] = [];
    for (let y = STEP / 2; y < H; y += STEP) {
      for (let x = STEP / 2; x < W; x += STEP) {
        const i = (Math.floor(y) * W + Math.floor(x)) * 4;
        const a = img[i + 3] / 255;
        if (a < 0.1) continue;
        const [r, gg, b] = [img[i], img[i + 1], img[i + 2]];
        const lum = (0.3 * r + 0.59 * gg + 0.11 * b) / 255;
        const fade = Math.min(1, Math.hypot(W - x, H - y) / 260); // soften toward the inner edge
        dots.push({ x, y, r: (STEP / 2) * (0.35 + 0.65 * lum) * a * fade, c: `rgb(${r},${gg},${b})`, t: Math.hypot(x, y) / 520 + Math.random() * 0.12 });
      }
    }

    // 3. grow in from the top-left corner
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const DUR = 1.5;
    let raf = 0;
    const t0 = performance.now();
    const frame = (now: number) => {
      const t = reduce ? 9 : (now - t0) / 1000;
      ctx.clearRect(0, 0, W, H);
      for (const d of dots) {
        const p = Math.max(0, Math.min(1, (t - d.t) / 0.45));
        if (p <= 0) continue;
        const e = 1 - Math.pow(1 - p, 3);
        ctx.fillStyle = d.c;
        ctx.beginPath();
        ctx.arc(d.x, d.y, Math.max(0.1, d.r * e), 0, Math.PI * 2);
        ctx.fill();
      }
      if (t < DUR + 0.7) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={ref} className="lp-art" aria-hidden="true" />;
}
