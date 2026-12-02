// Timeline: each scene lasts its voice segment plus a short tail; scenes cross-fade. Total stays under 3:00.
import React from "react";
import { AbsoluteFill, Audio, Still, Composition, Sequence, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import timing from "../public/vo/timing.json";
import { Hook, Problem, Solution, Live, Duplicate, Limit, Privacy, Waterfall, More, QDay, Verify, Close } from "./scenes";
import { Footer } from "./ui";
import { Cover } from "./Cover";

const FPS = 30;
const LEAD = 0.35;  // silence before each voice line (s)
const TAIL = 0.55;  // hold after each line (s)
const XF = 10;      // cross-fade (frames)

const SCENES: Record<string, React.FC<any>> = { hook: Hook, problem: Problem, solution: Solution, live: Live, duplicate: Duplicate, limit: Limit, privacy: Privacy, waterfall: Waterfall, more: More, qday: QDay, verify: Verify, close: Close };
// Where the lab recording is sped through for the "live" scene (seconds into lab.webm, playback rate).
const LIVE = { startSec: 2, rate: 4 };

type T = { id: string; file: string; dur: number };
const plan = (timing as T[]).map((t) => ({ ...t, frames: Math.ceil((LEAD + t.dur + TAIL) * FPS) }));
let at = 0;
const placed = plan.map((p) => { const from = at; at += p.frames - XF; return { ...p, from }; });
export const TOTAL = at + XF;

const Fade: React.FC<{ frames: number; children: React.ReactNode }> = ({ frames, children }) => {
  const f = useCurrentFrame();
  const o = interpolate(f, [0, XF, frames - XF, frames], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return <AbsoluteFill style={{ opacity: o }}>{children}</AbsoluteFill>;
};

export const HarbrDemo: React.FC = () => {
  const { durationInFrames } = useVideoConfig();
  return (
    <AbsoluteFill style={{ background: "#0b0d12" }}>
      {placed.map((p) => {
        const S = SCENES[p.id]!;
        return (
          <Sequence key={p.id} from={p.from} durationInFrames={p.frames} name={p.id}>
            <Fade frames={p.frames}>{p.id === "live" ? <S {...LIVE} /> : <S />}</Fade>
            <Sequence from={Math.round(LEAD * FPS)}><Audio src={staticFile(p.file)} /></Sequence>
          </Sequence>
        );
      })}
      <Sequence from={0} durationInFrames={durationInFrames - 1}><Footer /></Sequence>
    </AbsoluteFill>
  );
};

export const Root: React.FC = () => (
  <>
    <Composition id="HarbrDemo" component={HarbrDemo} durationInFrames={TOTAL} fps={FPS} width={1920} height={1080} />
    <Still id="Cover" component={Cover} width={1920} height={1080} />
  </>
);
