// Cover image for the submission (docs/COVER_BRIEF.md): 1920×1080 still, same look as the demo video.
// Render: npx remotion still src/index.ts Cover ../docs/cover.png
import React from "react";
import { AbsoluteFill } from "remotion";
import { C, FONT, MONO, Anchor } from "./ui";

const Lattice: React.FC<{ x: number; y: number }> = ({ x, y }) => (
  <g transform={`translate(${x} ${y})`}>
    <path d="M18 34 V22 a22 22 0 0 1 44 0 V34" fill="none" stroke={C.ink} strokeWidth={7} />
    <rect x={6} y={32} width={68} height={56} rx={8} fill={C.bg} stroke={C.ink} strokeWidth={4} />
    {[0, 1, 2, 3].map((i) => [0, 1, 2].map((j) => <circle key={`${i}${j}`} cx={20 + i * 13} cy={46 + j * 14} r={3.2} fill={C.amber} />))}
    {[0, 1, 2].map((i) => <path key={i} d={`M20 ${46 + i * 14} L59 ${46 + i * 14}`} stroke={C.amber} strokeOpacity={0.45} strokeWidth={1.5} />)}
    {[0, 1, 2, 3].map((i) => <path key={i} d={`M${20 + i * 13} 46 L${20 + i * 13} 74`} stroke={C.amber} strokeOpacity={0.45} strokeWidth={1.5} />)}
  </g>
);

const Ship: React.FC = () => (
  <svg width="860" height="520" viewBox="0 0 860 520">
    {/* containers */}
    {[
      [120, 170, C.amber], [250, 170, "#2f6fd6"], [380, 170, C.green], [510, 170, "#8b5cf6"],
      [185, 70, C.green], [315, 70, C.amber], [445, 70, "#2f6fd6"],
    ].map(([x, y, c], i) => (
      <g key={i}>
        <rect x={x as number} y={y as number} width={124} height={96} rx={6} fill={c as string} />
        {[1, 2, 3, 4, 5].map((k) => <rect key={k} x={(x as number) + k * 20} y={(y as number) + 10} width={6} height={76} rx={2} fill="#000" opacity={0.18} />)}
      </g>
    ))}
    <Lattice x={337} y={74} />
    {/* hull */}
    <path d="M40 270 H820 L740 400 H120 Z" fill={C.ink} />
    <path d="M40 270 H820" stroke={C.bg} strokeWidth={6} />
    <rect x={640} y={190} width={110} height={80} rx={6} fill={C.ink} />
    {[0, 1, 2].map((k) => <rect key={k} x={655 + k * 32} y={206} width={20} height={18} rx={3} fill={C.bg} />)}
    {/* sea */}
    {[0, 1, 2].map((i) => <path key={i} d={`M0 ${425 + i * 34} ${Array.from({ length: 12 }, (_, k) => `Q ${k * 72 + 36} ${425 + i * 34 + (k % 2 ? 12 : -12)} ${k * 72 + 72} ${425 + i * 34}`).join(" ")}`} stroke="#62a8ff" strokeOpacity={0.45 - i * 0.12} strokeWidth={4} fill="none" />)}
  </svg>
);

const Invoice: React.FC = () => (
  <div style={{ width: 600, padding: 40, borderRadius: 28, background: C.card, border: `1px solid ${C.line}`, boxShadow: "0 50px 120px -30px rgba(0,0,0,.8)" }}>
    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 24, color: C.muted, fontFamily: MONO }}><span>INVOICE · COCOA</span><span>sealed · ML-KEM</span></div>
    <div style={{ fontSize: 80, fontWeight: 800, marginTop: 10, letterSpacing: "-0.03em" }}>$100,000</div>
    <div style={{ display: "grid", gap: 16, marginTop: 26 }}>
      {["Seller", "Carrier", "Buyer"].map((r) => (
        <div key={r} style={{ display: "flex", alignItems: "center", gap: 18, fontSize: 32 }}>
          <span style={{ width: 46, height: 46, borderRadius: 99, background: `${C.green}22`, border: `3px solid ${C.green}`, color: C.green, display: "grid", placeItems: "center", fontWeight: 900, fontSize: 26 }}>✓</span>
          <b>{r}</b><span style={{ marginLeft: "auto", fontFamily: MONO, fontSize: 22, color: C.ink2 }}>ML-DSA-87</span>
        </div>
      ))}
    </div>
    <div style={{ marginTop: 34, display: "flex", justifyContent: "space-between", fontSize: 26 }}><span style={{ color: C.ink2 }}>Can be borrowed</span><b style={{ color: C.amber }}>80%</b></div>
    <div style={{ marginTop: 12, height: 28, borderRadius: 99, background: C.bg, border: `1px solid ${C.line}`, overflow: "hidden" }}>
      <div style={{ width: "80%", height: "100%", background: `linear-gradient(90deg, ${C.amber}, #ffd27a)` }} />
    </div>
  </div>
);

export const Cover: React.FC = () => (
  <AbsoluteFill style={{ background: C.bg, fontFamily: FONT, color: C.ink, overflow: "hidden" }}>
    <AbsoluteFill style={{ background: `radial-gradient(1100px 700px at 30% 35%, ${C.amber}26, transparent 70%), radial-gradient(900px 700px at 85% 70%, #62a8ff1c, transparent 70%)` }} />
    <AbsoluteFill style={{ backgroundImage: `linear-gradient(${C.line}40 1px, transparent 1px), linear-gradient(90deg, ${C.line}40 1px, transparent 1px)`, backgroundSize: "80px 80px", maskImage: "radial-gradient(ellipse at center, black 35%, transparent 80%)" }} />
    <div style={{ position: "absolute", left: 110, top: 96, display: "flex", alignItems: "center", gap: 24 }}>
      <Anchor size={104} color={C.amber} />
      <span style={{ fontSize: 150, fontWeight: 900, letterSpacing: "-0.045em", lineHeight: 1 }}>harbr</span>
    </div>
    <div style={{ position: "absolute", left: 116, top: 270, fontSize: 56, fontWeight: 700, letterSpacing: "-0.02em" }}>
      Quantum-safe <span style={{ color: C.amber }}>trade finance</span>
    </div>
    <div style={{ position: "absolute", left: 60, top: 420 }}><Ship /></div>
    <div style={{ position: "absolute", right: 110, top: 170, transform: "rotate(2deg)" }}><Invoice /></div>
    <div style={{ position: "absolute", right: 110, top: 840, display: "flex", gap: 16 }}>
      {["No double financing", "Limit enforced on chain", "Lender repaid first"].map((t) => (
        <span key={t} style={{ padding: "12px 22px", borderRadius: 99, background: C.card, border: `1px solid ${C.line}`, fontSize: 24, fontWeight: 600 }}>{t}</span>
      ))}
    </div>
    <div style={{ position: "absolute", left: 116, bottom: 44, fontSize: 24, color: C.muted, fontFamily: MONO }}>ML-DSA-87 · ML-KEM-1024 · QoreChain Diana testnet</div>
  </AbsoluteFill>
);
