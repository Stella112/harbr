// The twelve scenes of the HARBR demo video, one per voice-over segment (script.json). Footage in public/cap is real:
// recorded from the live site and the QoreChain explorer by capture/capture.mjs.
import React from "react";
import { AbsoluteFill, Img, OffthreadVideo, interpolate, staticFile, useCurrentFrame, useVideoConfig, Easing } from "remotion";
import { C, MONO, Stage, Words, Eyebrow, Frame, Shot, Stamp, Count, Anchor, TxPill, useSpring, fadeIn } from "./ui";
import TX from "../public/cap/explorer-txs.json";

const tx = TX as Record<string, string>;
const EX = "dashboard.qorechain.io/explorer/tx/";
const SITE = "harbr-trade-finance.vercel.app";
const LIVE_FRAMES = 482; // frames in public/cap/live (lab story, 4x)
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

/* 1 ─ hook: ship, 90 days, untrusted papers */
export const Hook: React.FC = () => {
  const f = useCurrentFrame();
  const shipX = interpolate(f, [0, 200], [-300, 2100], { ...clamp, easing: Easing.inOut(Easing.quad) });
  const days = Math.round(interpolate(f, [70, 150], [0, 90], clamp));
  const papers = fadeIn(f, 220, 16);
  return (
    <Stage glow={C.blue}>
      <svg style={{ position: "absolute", left: 0, top: 640, width: 1920, height: 200 }} viewBox="0 0 1920 200">
        {[0, 1, 2].map((i) => <path key={i} d={`M0 ${80 + i * 34} ${Array.from({ length: 25 }, (_, k) => `Q ${k * 80 + 40} ${80 + i * 34 + (k % 2 ? 14 : -14) * Math.sin(f / 14 + i)} ${k * 80 + 80} ${80 + i * 34}`).join(" ")}`} stroke={C.blue} strokeOpacity={0.35 - i * 0.09} strokeWidth={3} fill="none" />)}
      </svg>
      <div style={{ position: "absolute", left: shipX, top: 560, transform: `rotate(${Math.sin(f / 12) * 2}deg)` }}>
        <svg width="300" height="130" viewBox="0 0 300 130"><path d="M10 80h280l-38 46H48Z" fill={C.ink} /><rect x="70" y="40" width="50" height="40" rx="4" fill={C.amber} /><rect x="126" y="22" width="50" height="58" rx="4" fill={C.green} /><rect x="182" y="40" width="50" height="40" rx="4" fill={C.blue} /></svg>
      </div>
      <div style={{ position: "absolute", left: 140, top: 150, width: 1640 }}>
        <Eyebrow>The problem</Eyebrow>
        <Words text="$100,000 of cocoa ships today." size={84} highlight={{ "$100000": C.amber }} />
        <div style={{ marginTop: 26, fontSize: 84, fontWeight: 800, letterSpacing: "-0.02em", opacity: fadeIn(f, 60) }}>
          Paid in <span style={{ color: C.red, fontVariantNumeric: "tabular-nums" }}>{days}</span> days.
        </div>
        <div style={{ marginTop: 34, fontSize: 44, color: C.ink2, opacity: papers, transform: `translateY(${(1 - papers) * 20}px)` }}>
          Lenders could bridge the gap. They don&rsquo;t trust the papers.
        </div>
      </div>
    </Stage>
  );
};

/* 2 ─ three ways trade finance breaks */
const Broken: React.FC<{ i: number; title: string; body: string; icon: string }> = ({ i, title, body, icon }) => {
  const s = useSpring(10 + i * 55); const x = useSpring(40 + i * 55, { damping: 10, stiffness: 200 });
  const f = useCurrentFrame();
  return (
    <div style={{ width: 500, padding: 40, borderRadius: 26, background: C.card, border: `1px solid ${C.line}`, opacity: s, transform: `translateY(${(1 - s) * 80}px)`, position: "relative" }}>
      <div style={{ fontSize: 76 }}>{icon}</div>
      <div style={{ fontSize: 44, fontWeight: 800, marginTop: 14 }}>{title}</div>
      <div style={{ fontSize: 28, color: C.ink2, marginTop: 10, lineHeight: 1.35 }}>{body}</div>
      <div style={{ position: "absolute", top: 26, right: 30, width: 70, height: 70, borderRadius: 99, background: C.red, display: "grid", placeItems: "center", fontSize: 46, fontWeight: 900, color: C.bg, opacity: f > 40 + i * 55 ? 1 : 0, transform: `scale(${x})` }}>✕</div>
    </div>
  );
};
export const Problem: React.FC = () => (
  <Stage glow={C.red}>
    <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", gap: 60 }}>
      <Words text="Why lenders say no" size={64} />
      <div style={{ display: "flex", gap: 40 }}>
        <Broken i={0} icon="📄📄" title="Financed twice" body="The same invoice, pledged to two lenders." />
        <Broken i={1} icon="🙅" title="Buyer denies" body="“We never confirmed that shipment.”" />
        <Broken i={2} icon="👀" title="Prices leak" body="Sharing documents exposes margins to rivals." />
      </div>
    </AbsoluteFill>
  </Stage>
);

/* 3 ─ the solution: HARBR, the flow, the crypto */
const Node: React.FC<{ x: number; label: string; sub: string; color: string; delay: number }> = ({ x, label, sub, color, delay }) => {
  const s = useSpring(delay);
  return (
    <div style={{ position: "absolute", left: x - 140, top: 560, width: 280, textAlign: "center", opacity: s, transform: `scale(${0.6 + s * 0.4})` }}>
      <div style={{ width: 120, height: 120, margin: "0 auto", borderRadius: 32, background: `${color}22`, border: `3px solid ${color}`, display: "grid", placeItems: "center", fontSize: 40, fontWeight: 800, color }}>{label.slice(0, 2).toUpperCase()}</div>
      <div style={{ fontSize: 34, fontWeight: 800, marginTop: 18 }}>{label}</div>
      <div style={{ fontSize: 22, color: C.ink2, marginTop: 6 }}>{sub}</div>
    </div>
  );
};
export const Solution: React.FC = () => {
  const f = useCurrentFrame();
  const logo = useSpring(0, { damping: 12 });
  const lineW = interpolate(f, [90, 330], [0, 1380], { ...clamp, easing: Easing.inOut(Easing.cubic) });
  const tag = fadeIn(f, 380, 16);
  return (
    <Stage glow={C.amber}>
      <div style={{ position: "absolute", top: 120, width: "100%", display: "flex", justifyContent: "center", alignItems: "center", gap: 26, opacity: logo, transform: `scale(${0.7 + logo * 0.3})` }}>
        <Anchor size={110} color={C.amber} />
        <span style={{ fontSize: 150, fontWeight: 900, letterSpacing: "-0.04em" }}>harbr</span>
      </div>
      <div style={{ position: "absolute", top: 330, width: "100%", textAlign: "center", fontSize: 40, color: C.ink2, opacity: fadeIn(f, 30) }}>Quantum-safe trade finance on QoreChain</div>
      <div style={{ position: "absolute", left: 270, top: 619, height: 4, width: lineW, background: `linear-gradient(90deg, ${C.green}, ${C.amber}, ${C.blue}, ${C.violet})`, borderRadius: 4 }} />
      <Node x={270} label="Exporter" sub="signs the invoice" color={C.green} delay={95} />
      <Node x={730} label="Carrier" sub="confirms shipment" color={C.amber} delay={165} />
      <Node x={1190} label="Buyer" sub="accepts the goods" color={C.blue} delay={235} />
      <Node x={1650} label="Lender" sub="advances cash" color={C.violet} delay={305} />
      <div style={{ position: "absolute", top: 870, width: "100%", display: "flex", justifyContent: "center", gap: 30, opacity: tag, transform: `translateY(${(1 - tag) * 20}px)` }}>
        {[["ML-DSA-87", "every signature, checked on chain"], ["ML-KEM-1024", "documents sealed to named parties"]].map(([a, b]) => (
          <div key={a} style={{ padding: "16px 28px", borderRadius: 16, background: C.card, border: `1px solid ${C.line}`, fontSize: 28 }}><b style={{ color: C.amber, fontFamily: MONO }}>{a}</b> <span style={{ color: C.ink2 }}>· {b}</span></div>
        ))}
      </div>
    </Stage>
  );
};

/* Lower-third caption over footage */
const Caption: React.FC<{ at: number; until: number; n: string; text: string }> = ({ at, until, n, text }) => {
  const f = useCurrentFrame();
  const o = Math.min(fadeIn(f, at, 8), 1 - fadeIn(f, until, 8));
  return (
    <div style={{ position: "absolute", left: 110, bottom: 80, display: "flex", alignItems: "center", gap: 18, padding: "16px 28px", borderRadius: 16, background: `${C.bg}ee`, border: `1px solid ${C.line}`, opacity: o, transform: `translateX(${(1 - o) * -30}px)` }}>
      <span style={{ width: 46, height: 46, borderRadius: 99, background: C.amber, color: C.bg, display: "grid", placeItems: "center", fontWeight: 900, fontSize: 24 }}>{n}</span>
      <span style={{ fontSize: 34, fontWeight: 700 }}>{text}</span>
    </div>
  );
};

/* 4 ─ live: the real Live test lab recording, sped up */
export const Live: React.FC<{ startSec: number; rate: number }> = ({ startSec, rate }) => {
  const { durationInFrames, fps } = useVideoConfig();
  const f = useCurrentFrame();
  const s = useSpring(0);
  const z = interpolate(f, [0, durationInFrames], [1, 1.04], clamp);
  const third = durationInFrames / 3;
  return (
    <Stage glow={C.green}>
      <div style={{ position: "absolute", left: 40, top: 34, display: "flex", alignItems: "center", gap: 12, fontSize: 24, fontWeight: 700, color: C.green }}>
        <span style={{ width: 14, height: 14, borderRadius: 99, background: C.red, opacity: Math.round(f / 15) % 2 ? 1 : 0.35 }} /> LIVE · real testnet transactions · {rate}× speed
      </div>
      <AbsoluteFill style={{ justifyContent: "center", alignItems: "center" }}>
        <Frame url={`${SITE}/lab`} w={1560} h={878} style={{ transform: `scale(${(0.9 + s * 0.1) * z})`, opacity: s }}>
          <Img src={staticFile(`cap/live/${String(Math.min(LIVE_FRAMES, f + 1)).padStart(4, "0")}.jpg`)} style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "top" }} />
        </Frame>
      </AbsoluteFill>
      <Caption at={8} until={third} n="1" text="Exporter seals the invoice in the browser and registers it" />
      <Caption at={third} until={2 * third} n="2" text="Carrier signs the shipment · ML-DSA-87" />
      <Caption at={2 * third} until={durationInFrames} n="3" text="Buyer accepts the goods · every step is a transaction" />
    </Stage>
  );
};

/* Explorer screenshot inside a frame, pushing in on the status, with a stamp */
const Explorer: React.FC<{ img: string; hash: string; stamp: string; sub: string; ok?: boolean; title: React.ReactNode }> = ({ img, hash, stamp, sub, ok, title }) => {
  const s = useSpring(0);
  return (
    <Stage glow={ok ? C.green : C.red}>
      <div style={{ position: "absolute", left: 110, top: 70, width: 1700 }}>{title}</div>
      <div style={{ position: "absolute", left: 110, top: 250, opacity: s, transform: `translateY(${(1 - s) * 60}px) perspective(1800px) rotateX(${(1 - s) * 10}deg)` }}>
        <Frame url={EX + hash.slice(0, 18) + "…"} w={1320} h={680}>
          <Shot src={`cap/${img}`} from={1.12} to={1.3} fx={0.93} fy={0.27} dur={240} />
        </Frame>
      </div>
      <div style={{ position: "absolute", right: 90, top: 470 }}><Stamp text={stamp} sub={sub} color={ok ? C.green : C.red} delay={45} /></div>
      <div style={{ position: "absolute", right: 90, top: 700 }}><TxPill hash={hash} label={ok ? "success" : "reverted"} ok={ok} delay={60} /></div>
    </Stage>
  );
};

/* 5 ─ duplicate registration refused */
export const Duplicate: React.FC = () => (
  <Explorer img="ex-duplicate.png" hash={tx["ex-duplicate.png"] ?? ""} stamp="REFUSED" sub="DuplicateFingerprint"
    title={<><Eyebrow color={C.red}>Double financing</Eyebrow><Words text="Same invoice, second lender: refused on chain." size={64} highlight={{ refused: C.red }} /></>} />
);

/* 6 ─ the limit follows the cargo */
export const Limit: React.FC = () => {
  const f = useCurrentFrame(); const { fps } = useVideoConfig();
  const sec = (s: number) => s * fps;
  const W = 1500, X = 210, Y = 430;
  const cap = interpolate(f, [sec(1.5), sec(2.5), sec(3.6), sec(4.8)], [0, 0.6, 0.6, 0.8], { ...clamp, easing: Easing.inOut(Easing.cubic) });
  const d30 = interpolate(f, [sec(6), sec(6.8)], [0, 0.3], clamp);
  const tryOn = f > sec(8) && f < sec(11.2);
  const shake = tryOn ? Math.sin(f * 1.7) * interpolate(f, [sec(9.2), sec(10.4)], [0, 14], clamp) : 0;
  const d50 = interpolate(f, [sec(11.4), sec(12.4)], [0, 0.5], clamp);
  const forged = fadeIn(f, sec(13.6), 10);
  return (
    <Stage glow={C.amber}>
      <div style={{ position: "absolute", left: X, top: 90 }}>
        <Eyebrow>Borrowing limit, enforced by the contract</Eyebrow>
        <Words text="The limit follows the cargo." size={66} />
      </div>
      <div style={{ position: "absolute", left: X, top: Y - 60, width: W, display: "flex", justifyContent: "space-between", fontSize: 28, color: C.ink2 }}>
        <span>$100,000 cocoa invoice</span><span style={{ color: C.amber, fontWeight: 800 }}>limit <Count to={cap * 100000} dur={1} /></span>
      </div>
      <div style={{ position: "absolute", left: X, top: Y, width: W, height: 110, borderRadius: 18, background: C.card, border: `1px solid ${C.line}`, overflow: "hidden" }}>
        <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: W * cap, background: `${C.amber}26`, borderRight: `4px solid ${C.amber}` }} />
        <div style={{ position: "absolute", left: 0, top: 18, bottom: 18, width: W * d30, background: C.green, borderRadius: 10 }} />
        <div style={{ position: "absolute", left: W * 0.3, top: 18, bottom: 18, width: W * d50, background: C.green, opacity: 0.8, borderRadius: 10 }} />
        {tryOn && <div style={{ position: "absolute", left: W * 0.3 + shake, top: 18, bottom: 18, width: W * 0.6, background: `${C.red}cc`, borderRadius: 10, border: `3px dashed ${C.ink}` }} />}
      </div>
      <div style={{ position: "absolute", left: X, top: Y + 130, width: W, display: "flex", fontSize: 24, color: C.muted }}>
        <span style={{ position: "absolute", left: W * 0.6 - 60, opacity: fadeIn(f, sec(2)) }}>60% · shipped</span>
        <span style={{ position: "absolute", left: W * 0.8 - 60, opacity: fadeIn(f, sec(4.2)) }}>80% · accepted</span>
      </div>
      <div style={{ position: "absolute", left: X, top: 700, width: W, display: "flex", gap: 28, alignItems: "center", flexWrap: "wrap" }}>
        <TxPill label="Draw $30,000 ✓" hash={tx["draw30"] ?? ""} ok delay={sec(6.2)} />
        {f > sec(9) && <Stamp text="OverLimit" sub="$60,000 > $50,000 left" delay={sec(9)} style={{ margin: "0 20px" }} />}
        <TxPill label="Draw $50,000 ✓" hash={tx["draw50"] ?? ""} ok delay={sec(11.6)} />
      </div>
      <div style={{ position: "absolute", left: X, top: 900, opacity: forged, display: "flex", gap: 20, alignItems: "center" }}>
        <span style={{ fontSize: 32, fontWeight: 700 }}>Forged buyer signature</span>
        <TxPill label="BadSignature" hash={tx["ex-forged.png"] ?? ""} delay={sec(13.8)} />
      </div>
      <div style={{ position: "absolute", right: 110, top: 36, width: 460, opacity: fadeIn(f, sec(9.4)), transform: `rotate(2deg)` }}>
        <Frame url={EX + (tx["ex-overlimit.png"] ?? "").slice(0, 14) + "…"} w={460} h={240}><Shot src="cap/ex-overlimit.png" from={1.6} to={1.75} fx={0.95} fy={0.25} dur={150} /></Frame>
      </div>
    </Stage>
  );
};

/* 7 ─ privacy: an outsider's browser cannot open the sealed pack */
export const Privacy: React.FC = () => {
  const f = useCurrentFrame(); const s = useSpring(0);
  return (
    <Stage glow={C.blue}>
      <div style={{ position: "absolute", left: 110, top: 80, width: 700 }}>
        <Eyebrow color={C.blue}>Sealed documents</Eyebrow>
        <Words text="Plain text never leaves the browser." size={64} />
        <div style={{ marginTop: 40, display: "grid", gap: 18, fontSize: 30, color: C.ink2 }}>
          {[["Vault", "stores ciphertext only"], ["Chain", "stores the hash"], ["Your key", "not on the envelope → fails"]].map(([a, b], i) => (
            <div key={a} style={{ opacity: fadeIn(f, 40 + i * 25), transform: `translateX(${(1 - fadeIn(f, 40 + i * 25)) * -30}px)` }}><b style={{ color: i === 2 ? C.red : C.ink }}>{a}</b> · {b}</div>
          ))}
        </div>
      </div>
      <div style={{ position: "absolute", right: 90, top: 150, opacity: s, transform: `translateX(${(1 - s) * 120}px)` }}>
        <Frame url={`${SITE}/evidence`} w={1000} h={760}><Shot src="cap/evidence-denied.png" from={1.35} to={1.55} fx={0.3} fy={0.3} dur={300} /></Frame>
      </div>
    </Stage>
  );
};

/* 8 ─ waterfall: lender first */
export const Waterfall: React.FC = () => {
  const f = useCurrentFrame(); const { fps } = useVideoConfig();
  const fill = (a: number, b: number) => interpolate(f, [a * fps, b * fps], [0, 1], { ...clamp, easing: Easing.inOut(Easing.cubic) });
  const lender = fill(3, 5.5), exp = fill(6, 7.5);
  const Bar: React.FC<{ label: string; v: number; amt: number; color: string; top: number }> = ({ label, v, amt, color, top }) => (
    <div style={{ position: "absolute", left: 210, top, width: 1500 }}>
      <div style={{ fontSize: 30, display: "flex", justifyContent: "space-between", marginBottom: 12 }}><b>{label}</b><span style={{ color, fontWeight: 800, fontVariantNumeric: "tabular-nums" }}>${Math.round(amt * v).toLocaleString("en-US")}</span></div>
      <div style={{ height: 64, borderRadius: 14, background: C.card, border: `1px solid ${C.line}`, overflow: "hidden" }}><div style={{ height: "100%", width: `${(amt / 100000) * 100 * v}%`, background: color }} /></div>
    </div>
  );
  return (
    <Stage glow={C.green}>
      <div style={{ position: "absolute", left: 210, top: 90 }}>
        <Eyebrow color={C.green}>Lockbox waterfall</Eyebrow>
        <Words text="The buyer pays $100,000. The lender is repaid first." size={60} highlight={{ first: C.green }} />
      </div>
      <Bar label="1 · Lender: principal + fee" v={lender} amt={81600} color={C.violet} top={420} />
      <Bar label="2 · Exporter: the rest" v={exp} amt={18400} color={C.green} top={590} />
      <div style={{ position: "absolute", left: 210, top: 800 }}>{f > 7.8 * fps && <Stamp text="PAID" sub="status set once, on chain" color={C.green} delay={Math.round(7.8 * fps)} />}</div>
      <div style={{ position: "absolute", right: 210, top: 820 }}><TxPill label="Payment" hash={tx["ex-pay.png"] ?? ""} ok delay={Math.round(8 * fps)} /></div>
    </Stage>
  );
};

/* 9 ─ more: credit history, buyer program, pool */
const Panel: React.FC<{ i: number; at: number; img: string; title: string; children: React.ReactNode; color: string }> = ({ i, at, img, title, children, color }) => {
  const s = useSpring(at);
  return (
    <div style={{ width: 540, opacity: s, transform: `translateY(${(1 - s) * 90}px) rotate(${(i - 1) * 1.2}deg)` }}>
      <Frame url={`${SITE}/${img.replace(".png", "")}`} w={540} h={300}><Shot src={`cap/${img}`} from={1.0} to={1.15} fx={0.5} fy={0.25} dur={420} /></Frame>
      <div style={{ marginTop: 24, fontSize: 34, fontWeight: 800, color }}>{title}</div>
      <div style={{ marginTop: 8, fontSize: 26, color: C.ink2, lineHeight: 1.35 }}>{children}</div>
    </div>
  );
};
export const More: React.FC = () => {
  const { fps } = useVideoConfig();
  return (
    <Stage glow={C.violet}>
      <div style={{ position: "absolute", left: 110, top: 70 }}><Eyebrow color={C.violet}>And it goes further</Eyebrow></div>
      <div style={{ position: "absolute", left: 110, right: 110, top: 170, display: "flex", justifyContent: "space-between" }}>
        <Panel i={0} at={Math.round(1.5 * fps)} img="profile.png" title="Portable credit record" color={C.amber}>
          On-time repayments earn Tier 1: advance <b style={{ color: C.ink }}>80% → 85%</b>.<br />
          <span style={{ fontSize: 48, fontWeight: 900, color: C.amber }}>+<Count to={5000} delay={Math.round(3 * fps)} /></span> <span>more on $100k</span>
        </Panel>
        <Panel i={1} at={Math.round(8 * fps)} img="program.png" title="Paid early, at the buyer's rate" color={C.green}>
          $50,000 due in 60 days, paid today:<br />
          <span style={{ fontSize: 48, fontWeight: 900, color: C.green }}><Count to={49260.28} decimals={2} delay={Math.round(9.5 * fps)} dur={40} /></span><br />
          cost $739.72 at 9% vs $1,479.45 alone
        </Panel>
        <Panel i={2} at={Math.round(16 * fps)} img="pool.png" title="A pool of lenders" color={C.blue}>
          ERC-4626 vault. Exposure limits set by a <b style={{ color: C.ink }}>2-of-3 ML-DSA committee</b>, refused on chain when breached.
        </Panel>
      </div>
    </Stage>
  );
};

/* 10 ─ Q-Day drill: 12 attacks with the stolen classical key, 12 refused */
const ATTACKS = ["Send all QOR (classical sig)", "Send all QOR (attacker ML-DSA)", "Register attacker's ML-DSA key", "Replace the ML-KEM key", "Open an EVM window", "Open a window (attacker ML-DSA)",
  "Send QOR on the EVM lane", "Transfer all hUSD", "Approve the attacker", "Rebind the sealing key", "PQ token transfer, attacker key", "Race the owner's open window"];
export const QDay: React.FC = () => {
  const f = useCurrentFrame(); const { fps } = useVideoConfig();
  const start = 4.2 * fps, step = 0.42 * fps;
  const done = Math.max(0, Math.min(12, Math.floor((f - start) / step) + 1));
  const end = fadeIn(f, start + 12 * step + 6);
  return (
    <Stage glow={C.red}>
      <div style={{ position: "absolute", left: 110, top: 70, width: 900 }}>
        <Eyebrow color={C.red}>Q-Day drill · run on testnet</Eyebrow>
        <Words text="An attacker holds the stolen classical key." size={58} />
      </div>
      <div style={{ position: "absolute", right: 110, top: 80, textAlign: "right" }}>
        <div style={{ fontSize: 150, fontWeight: 900, lineHeight: 1, color: C.green, fontVariantNumeric: "tabular-nums" }}>{done}<span style={{ color: C.muted, fontSize: 80 }}>/12</span></div>
        <div style={{ fontSize: 28, color: C.ink2 }}>attacks refused</div>
      </div>
      <div style={{ position: "absolute", left: 110, right: 110, top: 330, display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 18 }}>
        {ATTACKS.map((a, i) => {
          const on = f >= start + i * step;
          const s = useSpring(start + i * step, { damping: 12, stiffness: 200 });
          return (
            <div key={a} style={{ padding: "20px 24px", borderRadius: 16, background: on ? `${C.green}14` : C.card, border: `1px solid ${on ? C.green : C.line}`, display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 25, opacity: fadeIn(f, 20 + i * 3) }}>
              <span>{a}</span>
              <b style={{ color: C.green, fontSize: 20, letterSpacing: "0.08em", transform: `scale(${on ? s : 0})` }}>REFUSED</b>
            </div>
          );
        })}
      </div>
      <div style={{ position: "absolute", left: 110, top: 800, display: "flex", gap: 30, alignItems: "center", opacity: end }}>
        <span style={{ fontSize: 64, fontWeight: 900 }}>$0 lost.</span>
        <TxPill label="window race → UsePQRoute" hash={tx["ex-qday-w1.png"] ?? ""} delay={Math.round(start + 12 * step + 10)} />
      </div>
      <div style={{ position: "absolute", right: 110, top: 760, opacity: end, transform: "rotate(-2deg)" }}>
        <Frame url={EX + (tx["ex-qday-w1.png"] ?? "").slice(0, 14) + "…"} w={520} h={260}><Shot src="cap/ex-qday-w1.png" from={1.6} to={1.75} fx={0.95} fy={0.25} dur={120} /></Frame>
      </div>
    </Stage>
  );
};

/* 11 ─ verify it yourself */
export const Verify: React.FC = () => {
  const f = useCurrentFrame(); const { fps } = useVideoConfig();
  const cmd = "npm run judge";
  const typed = cmd.slice(0, Math.max(0, Math.floor((f - 5.2 * fps) / 2)));
  const s = useSpring(0);
  return (
    <Stage glow={C.green}>
      <div style={{ position: "absolute", left: 110, top: 80 }}>
        <Eyebrow color={C.green}>Don&rsquo;t trust the video</Eyebrow>
        <Words text="Verify it yourself." size={70} />
      </div>
      <div style={{ position: "absolute", left: 110, top: 280, opacity: s, transform: `translateY(${(1 - s) * 50}px)` }}>
        <Frame url={`${SITE}/assets`} w={1050} h={640}><Shot src={f < 3.4 * fps ? "cap/assets-verified.png" : "cap/assets-tampered.png"} from={1.75} to={1.9} fx={0.2} fy={0.66} dur={300} /></Frame>
        <div style={{ marginTop: 18, fontSize: 26, color: C.ink2 }}>{f < 3.4 * fps ? "✓ ML-DSA signatures and sealed documents, checked in your browser" : "✗ one byte changed: every check fails"}</div>
      </div>
      <div style={{ position: "absolute", right: 110, top: 380, width: 600, padding: 34, borderRadius: 18, background: "#07090d", border: `1px solid ${C.line}`, fontFamily: MONO, fontSize: 34, opacity: fadeIn(f, 4.6 * fps) }}>
        <span style={{ color: C.green }}>$</span> {typed}<span style={{ opacity: Math.round(f / 12) % 2 }}>▋</span>
        <div style={{ fontFamily: "inherit", fontSize: 22, color: C.muted, marginTop: 18 }}>re-checks every claim against the live chain and vault · no keys</div>
      </div>
    </Stage>
  );
};

/* 12 ─ close */
export const Close: React.FC = () => {
  const f = useCurrentFrame(); const s = useSpring(0, { damping: 12 });
  return (
    <Stage glow={C.amber}>
      <AbsoluteFill style={{ justifyContent: "center", alignItems: "center" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 26, opacity: s, transform: `scale(${0.8 + s * 0.2})` }}>
          <Anchor size={120} color={C.amber} /><span style={{ fontSize: 170, fontWeight: 900, letterSpacing: "-0.04em" }}>harbr</span>
        </div>
        <div style={{ fontSize: 46, marginTop: 20, opacity: fadeIn(f, 25) }}>Trade finance you can trust, <span style={{ color: C.amber }}>even after Q-Day.</span></div>
        <div style={{ marginTop: 60, display: "flex", gap: 24, opacity: fadeIn(f, 55) }}>
          {[`${SITE}/judges`, "github.com/Stella112/harbr"].map((u) => <div key={u} style={{ padding: "16px 28px", borderRadius: 999, border: `1px solid ${C.line}`, background: C.card, fontFamily: MONO, fontSize: 28 }}>{u}</div>)}
        </div>
      </AbsoluteFill>
    </Stage>
  );
};

export { Img };
