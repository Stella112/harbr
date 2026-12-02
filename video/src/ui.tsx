// Shared look for the HARBR demo video: palette, type, and small animated building blocks.
import React from "react";
import { AbsoluteFill, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig, Easing } from "remotion";

export const C = {
  bg: "#0b0d12", bg2: "#12151d", card: "#171b25", line: "#2a3040",
  ink: "#f5efe3", ink2: "#c9c2b4", muted: "#8a8f9c",
  amber: "#f2a33a", green: "#3fd08f", red: "#ff5f5f", blue: "#62a8ff", violet: "#a98bff",
};
export const FONT = "'Segoe UI Variable Display', 'Segoe UI', Inter, system-ui, sans-serif";
export const MONO = "'Cascadia Code', Consolas, 'SFMono-Regular', monospace";

export const useSpring = (delay = 0, cfg: { damping?: number; mass?: number; stiffness?: number } = {}) => {
  const f = useCurrentFrame(); const { fps } = useVideoConfig();
  return spring({ frame: f - delay, fps, config: { damping: 16, mass: 0.7, stiffness: 120, ...cfg } });
};
export const fadeIn = (f: number, start: number, len = 12) => interpolate(f, [start, start + len], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.out(Easing.cubic) });

/** Dark stage with a slow drifting glow and a faint grid. */
export const Stage: React.FC<{ children: React.ReactNode; glow?: string }> = ({ children, glow = C.amber }) => {
  const f = useCurrentFrame();
  const x = 50 + Math.sin(f / 90) * 18, y = 40 + Math.cos(f / 110) * 14;
  return (
    <AbsoluteFill style={{ background: C.bg, fontFamily: FONT, color: C.ink, overflow: "hidden" }}>
      <AbsoluteFill style={{ background: `radial-gradient(900px 600px at ${x}% ${y}%, ${glow}22, transparent 70%)` }} />
      <AbsoluteFill style={{ backgroundImage: `linear-gradient(${C.line}33 1px, transparent 1px), linear-gradient(90deg, ${C.line}33 1px, transparent 1px)`, backgroundSize: "80px 80px", maskImage: "radial-gradient(ellipse at center, black 30%, transparent 75%)" }} />
      {children}
    </AbsoluteFill>
  );
};

/** Words that rise in one after another. */
export const Words: React.FC<{ text: string; delay?: number; size?: number; weight?: number; color?: string; stagger?: number; highlight?: Record<string, string>; style?: React.CSSProperties }> =
  ({ text, delay = 0, size = 72, weight = 700, color = C.ink, stagger = 3, highlight = {}, style }) => {
    const f = useCurrentFrame(); const { fps } = useVideoConfig();
    return (
      <div style={{ fontSize: size, fontWeight: weight, lineHeight: 1.12, letterSpacing: "-0.02em", color, ...style }}>
        {text.split(" ").map((w, i) => {
          const s = spring({ frame: f - delay - i * stagger, fps, config: { damping: 18, stiffness: 140 } });
          const key = w.replace(/[.,:?!]/g, "");
          return <span key={i} style={{ display: "inline-block", marginRight: "0.26em", opacity: s, transform: `translateY(${(1 - s) * 40}px)`, color: highlight[key] ?? undefined }}>{w}</span>;
        })}
      </div>
    );
  };

/** A small uppercase label, like an eyebrow above a title. */
export const Eyebrow: React.FC<{ children: React.ReactNode; color?: string; delay?: number }> = ({ children, color = C.amber, delay = 0 }) => {
  const s = useSpring(delay);
  return <div style={{ fontSize: 26, fontWeight: 700, letterSpacing: "0.18em", textTransform: "uppercase", color, opacity: s, transform: `translateX(${(1 - s) * -30}px)`, marginBottom: 18 }}>{children}</div>;
};

/** A browser-like frame around real footage or a screenshot. */
export const Frame: React.FC<{ url: string; children: React.ReactNode; w?: number; h?: number; style?: React.CSSProperties }> = ({ url, children, w = 1500, h = 845, style }) => (
  <div style={{ width: w, borderRadius: 18, overflow: "hidden", background: C.card, border: `1px solid ${C.line}`, boxShadow: "0 50px 120px -30px rgba(0,0,0,.8), 0 0 0 1px rgba(255,255,255,.03)", ...style }}>
    <div style={{ height: 44, display: "flex", alignItems: "center", gap: 9, padding: "0 18px", background: "#10131a", borderBottom: `1px solid ${C.line}` }}>
      {["#ff5f57", "#febc2e", "#28c840"].map((c) => <span key={c} style={{ width: 12, height: 12, borderRadius: 99, background: c, opacity: 0.85 }} />)}
      <div style={{ marginLeft: 16, flex: 1, height: 26, borderRadius: 8, background: "#1a1f2a", color: C.muted, fontSize: 15, display: "flex", alignItems: "center", padding: "0 12px", fontFamily: MONO }}>{url}</div>
    </div>
    <div style={{ position: "relative", width: w, height: h, overflow: "hidden" }}>{children}</div>
  </div>
);

/** Screenshot that slowly pushes in toward a focus point (fx, fy in 0..1). */
export const Shot: React.FC<{ src: string; from?: number; to?: number; fx?: number; fy?: number; dur?: number }> = ({ src, from = 1, to = 1.12, fx = 0.5, fy = 0.4, dur = 240 }) => {
  const f = useCurrentFrame();
  const z = interpolate(f, [0, dur], [from, to], { extrapolateRight: "clamp", easing: Easing.inOut(Easing.cubic) });
  return <Img src={staticFile(src)} style={{ width: "100%", height: "100%", objectFit: "cover", transform: `scale(${z})`, transformOrigin: `${fx * 100}% ${fy * 100}%` }} />;
};

/** A stamp that slams in: REFUSED / PAID. */
export const Stamp: React.FC<{ text: string; sub?: string; color?: string; delay?: number; style?: React.CSSProperties }> = ({ text, sub, color = C.red, delay = 0, style }) => {
  const s = useSpring(delay, { damping: 11, stiffness: 180, mass: 0.6 });
  const f = useCurrentFrame();
  return (
    <div style={{ display: "inline-flex", flexDirection: "column", alignItems: "flex-start", padding: "14px 26px", border: `5px solid ${color}`, borderRadius: 14, color, background: `${C.bg}e6`,
      opacity: f < delay ? 0 : 1, transform: `scale(${2 - s}) rotate(${-6 + s * 2}deg)`, boxShadow: `0 0 60px ${color}44`, ...style }}>
      <span style={{ fontSize: 58, fontWeight: 900, letterSpacing: "0.06em" }}>{text}</span>
      {sub && <span style={{ fontSize: 24, fontFamily: MONO, fontWeight: 600, color: C.ink2 }}>{sub}</span>}
    </div>
  );
};

/** Number that counts up. */
export const Count: React.FC<{ to: number; delay?: number; dur?: number; prefix?: string; decimals?: number; style?: React.CSSProperties }> = ({ to, delay = 0, dur = 30, prefix = "$", decimals = 0, style }) => {
  const f = useCurrentFrame();
  const v = interpolate(f, [delay, delay + dur], [0, to], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.out(Easing.cubic) });
  return <span style={style}>{prefix}{v.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}</span>;
};

/** The HARBR anchor mark. */
export const Anchor: React.FC<{ size?: number; color?: string }> = ({ size = 64, color = C.ink }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="5" r="2.2" /><path d="M12 7.2V21M5 12H3a9 9 0 0 0 18 0h-2M8 10.5h8" />
  </svg>
);

/** Tx hash pill linking footage to the chain. */
export const TxPill: React.FC<{ hash: string; label: string; ok?: boolean; delay?: number }> = ({ hash, label, ok = false, delay = 0 }) => {
  const s = useSpring(delay);
  return (
    <div style={{ display: "inline-flex", alignItems: "center", gap: 14, padding: "12px 20px", borderRadius: 999, background: C.card, border: `1px solid ${ok ? C.green : C.red}66`, opacity: s, transform: `translateY(${(1 - s) * 20}px)`, fontSize: 24 }}>
      <span style={{ width: 12, height: 12, borderRadius: 99, background: ok ? C.green : C.red, boxShadow: `0 0 14px ${ok ? C.green : C.red}` }} />
      <span style={{ fontWeight: 700 }}>{label}</span>
      {hash && <span style={{ fontFamily: MONO, color: C.ink2 }}>{hash.slice(0, 10)}…{hash.slice(-8)}</span>}
    </div>
  );
};

/** Always-on honesty label (CLAUDE.md rule 5). */
export const Footer: React.FC = () => (
  <div style={{ position: "absolute", left: 40, bottom: 26, fontSize: 18, color: C.muted, letterSpacing: "0.02em", fontFamily: FONT }}>
    Live on QoreChain Diana testnet · fictional parties · hUSD is a testnet token with no value
  </div>
);
