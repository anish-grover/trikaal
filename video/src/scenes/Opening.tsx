import React from "react";
import { AbsoluteFill, interpolate, random, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { Arrow, ChartCard, clamp, ease, easeInOut, Env, Hand, Ink, Label, Marker, Paper, roughEllipse, roughRect, Serif, Sticky, Stroke } from "../components/paper";
import { f, hand, inter, lineAt, P, serif, type SceneT } from "../theme";

/* ───────────── Hook ───────────── */
export const Hook: React.FC<{ sc: SceneT; dur: number }> = ({ sc, dur }) => {
  const fr = useCurrentFrame();
  const { fps } = useVideoConfig();
  const L1 = lineAt(sc, 1),
    L2 = lineAt(sc, 2);
  const N = 84,
    cols = 14,
    rows = 6;
  const toGrid = easeInOut(fr, L1 - 6, L1 + 22);
  const block = easeInOut(fr, L2 - 8, L2 + 8);
  return (
    <Env dur={dur} inF={2}>
      <Paper />
      {Array.from({ length: N }, (_, i) => {
        const land = 6 + Math.pow(i / N, 0.7) * (L1 - 30);
        const p = spring({ frame: fr - land, fps, config: { damping: 14, stiffness: 110 } });
        if (fr < land) return null;
        const sx = random(`x${i}`) * 1760 - 40,
          sy = random(`y${i}`) * 940 - 20,
          rot = (random(`r${i}`) - 0.5) * 36;
        const c = i % cols,
          r = Math.floor(i / cols);
        const gx = 40 + c * 134,
          gy = 250 + r * 120;
        const x = sx + (gx - sx) * toGrid,
          y = sy + (gy - sy) * toGrid;
        const flick = fr > L1 + 25 && random(`${i}-${Math.floor(fr / 7)}`) > 0.8;
        return (
          <div key={i} style={{ position: "absolute", left: x, top: y, transform: `rotate(${rot * (1 - toGrid)}deg) scale(${(0.9 + (1 - p) * 0.6) * (1 - toGrid * 0.45)}) translateY(${(1 - p) * -120}px)`, opacity: Math.min(1, p * 2) * (flick ? 0.65 : 1), transformOrigin: "0 0" }}>
            <ChartCard seed={i * 7 + (fr > L1 + 25 ? Math.floor(fr / 20) : 0)} />
          </div>
        );
      })}
      {/* part A */}
      <AbsoluteFill style={{ opacity: 1 - ease(fr, L1 - 14, L1 - 2) }}>
        <AbsoluteFill style={{ background: "radial-gradient(ellipse 42% 36% at 50% 50%, rgba(243,238,228,0.96), rgba(243,238,228,0.6) 60%, transparent)" }} />
        <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", flexDirection: "column" }}>
          <Serif text="9:15 am." a={4} size={230} align="center" italic={["am"]} />
          <div style={{ position: "relative", width: 900, height: 70 }}>
            <Hand a={46} x={120} y={0} size={56} color={P.ink2} rotate={-2}>
              …and <span style={{ color: P.saffron }}>500 stocks</span> start moving at once.
            </Hand>
          </div>
        </AbsoluteFill>
      </AbsoluteFill>
      {/* part B */}
      <AbsoluteFill style={{ opacity: ease(fr, L1 + 4, L1 + 14) * (1 - block) }}>
        <div style={{ position: "absolute", left: 80, top: 60, display: "flex", alignItems: "baseline", gap: 30 }}>
          <span style={{ fontFamily: serif, fontSize: 190, color: P.ink, lineHeight: 1 }}>
            {Math.round(interpolate(fr, [L1 + 6, L1 + 60], [500, 2000], clamp)).toLocaleString("en-IN")}
          </span>
          <span style={{ fontFamily: serif, fontSize: 80, color: P.ink2, fontStyle: "italic" }}>charts</span>
        </div>
        <Hand a={L1 + 50} x={1150} y={110} size={54} color={P.red} rotate={-4}>
          changing every 5 minutes!
        </Hand>
        <Ink>
          <Stroke d={roughLine(1150, 182, 1700, 176)} a={L1 + 64} b={L1 + 80} color={P.red} width={4} />
        </Ink>
      </AbsoluteFill>
      {/* part C: ink colour block */}
      <AbsoluteFill style={{ background: P.ink, clipPath: `inset(${(1 - block) * 100}% 0 0 0)` }}>
        <Paper tone={P.ink} />
        <AbsoluteFill style={{ background: P.ink, opacity: 0.86 }} />
        <AbsoluteFill style={{ justifyContent: "center", alignItems: "center" }}>
          <div style={{ fontFamily: serif, fontSize: 150, color: "#f6f1e7", textAlign: "center", lineHeight: 1.02, opacity: ease(fr, L2, L2 + 10) }}>
            So… which signal
            <br />
            do you actually <i><Marker a={L2 + 30} color="rgba(255,138,31,0.85)">trust?</Marker></i>
          </div>
        </AbsoluteFill>
      </AbsoluteFill>
    </Env>
  );
};

function roughLine(x1: number, y1: number, x2: number, y2: number) {
  return `M${x1},${y1} Q${(x1 + x2) / 2},${y1 + 8} ${x2},${y2}`;
}

/* ───────────── Problem ───────────── */
const SketchCard: React.FC<{ x: number; a: number; title: string; note: React.ReactNode; rot: number; children: React.ReactNode }> = ({ x, a, title, note, rot, children }) => {
  const fr = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = spring({ frame: fr - a, fps, config: { damping: 15, stiffness: 100 } });
  return (
    <div style={{ position: "absolute", left: x, top: 330, width: 500, height: 500, transform: `rotate(${rot}deg) translateY(${(1 - p) * 90}px)`, opacity: Math.min(1, p * 1.6) }}>
      <div style={{ position: "absolute", inset: 0, background: P.card, boxShadow: P.shadow, borderRadius: 6 }} />
      <div style={{ position: "absolute", left: 34, top: 28, fontFamily: serif, fontSize: 46, color: P.ink }}>{title}</div>
      <div style={{ position: "absolute", left: 0, top: 100 }}>{children}</div>
      <div style={{ position: "absolute", left: 34, right: 30, bottom: 30, fontFamily: hand, fontSize: 30, color: P.ink2, lineHeight: 1.2 }}>{note}</div>
    </div>
  );
};

export const Problem: React.FC<{ sc: SceneT; dur: number }> = ({ sc, dur }) => {
  const fr = useCurrentFrame();
  const L0 = lineAt(sc, 0),
    L1 = lineAt(sc, 1);
  return (
    <Env dur={dur}>
      <Paper />
      <div style={{ position: "absolute", left: 150, top: 110 }}>
        <Label a={2}>The gap</Label>
        <div style={{ marginTop: 16 }}>
          <Serif text="Today's tools stop halfway." a={6} size={92} italic={["halfway"]} />
        </div>
      </div>
      <SketchCard x={150} a={L0 + 4} rot={-3} title="Broker app" note="“Here's the chart. Good luck.”">
        <svg width={500} height={260}>
          <g filter="url(#ink)">
            <Stroke d={roughRect(140, 0, 220, 250, "ph", 2)} a={L0 + 10} b={L0 + 30} color={P.pencil} width={3} />
            <Stroke d="M160,190 C190,170 205,120 230,130 S280,60 340,70" a={L0 + 24} b={L0 + 44} color={P.green} width={3} />
            <Stroke d="M160,200 C200,190 240,160 340,140" a={L0 + 30} b={L0 + 48} color={P.saffron} width={2.5} />
          </g>
        </svg>
      </SketchCard>
      <SketchCard x={710} a={L0 + 52} rot={2} title="Screener" note="“Here are the ratios. Not the timing.”">
        <svg width={500} height={260}>
          {Array.from({ length: 6 }, (_, i) => (
            <g key={i}>
              <Stroke d={`M40,${20 + i * 38} L200,${21 + i * 38}`} a={L0 + 58 + i * 3} b={L0 + 70 + i * 3} color={P.pencil} width={6} opacity={0.5} />
              <Stroke d={`M250,${20 + i * 38} L320,${20 + i * 38}`} a={L0 + 60 + i * 3} b={L0 + 70 + i * 3} color={P.pencil} width={6} opacity={0.35} />
              <Stroke d={`M360,${20 + i * 38} L450,${21 + i * 38}`} a={L0 + 62 + i * 3} b={L0 + 72 + i * 3} color={P.pencil} width={6} opacity={0.35} />
            </g>
          ))}
        </svg>
      </SketchCard>
      <SketchCard x={1270} a={L1} rot={-1.5} title="Nobody" note={<span style={{ color: P.red }}>tells you which crossovers actually worked. Or why.</span>}>
        <div style={{ position: "absolute", left: 180, top: -10, fontFamily: serif, fontSize: 250, color: P.red, lineHeight: 1, opacity: ease(fr, L1 + 6, L1 + 16) }}>?</div>
        <Ink w={500} h={300}>
          <Stroke d={roughEllipse(250, 120, 120, 125, "q")} a={L1 + 14} b={L1 + 34} color={P.red} width={4} />
        </Ink>
      </SketchCard>
      <Sticky x={1500} y={190} a={L1 + 70} rotate={6} w={300}>
        this is the
        <br />
        part we built.
      </Sticky>
    </Env>
  );
};

/* ───────────── Brand ───────────── */
export const Brand: React.FC<{ sc: SceneT; dur: number }> = ({ sc, dur }) => {
  const fr = useCurrentFrame();
  const { fps } = useVideoConfig();
  const wipe = easeInOut(fr, 0, 14);
  const L0 = lineAt(sc, 0);
  const bars = [
    { h: 90, c: "rgba(29,31,36,0.45)" },
    { h: 150, c: "rgba(29,31,36,0.7)" },
    { h: 205, c: P.ink },
  ];
  return (
    <Env dur={dur} inF={1}>
      <Paper />
      <AbsoluteFill style={{ background: P.saffron, clipPath: `circle(${wipe * 130}% at 50% 55%)` }}>
        <Paper tone={P.saffron} />
        <AbsoluteFill style={{ background: P.saffron, opacity: 0.82 }} />
        <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", flexDirection: "column" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 44 }}>
            <div style={{ display: "flex", alignItems: "flex-end", gap: 15, height: 205 }}>
              {bars.map((b, i) => {
                const p = spring({ frame: fr - L0 + 4 - i * 5, fps, config: { damping: 12, stiffness: 120 } });
                return <div key={i} style={{ width: 52, height: b.h * Math.max(0, p), background: b.c, borderRadius: 8 }} />;
              })}
            </div>
            <div style={{ display: "flex", fontFamily: inter, fontWeight: 700, fontSize: 200, letterSpacing: "-0.055em", color: P.ink }}>
              {"trikaal".split("").map((ch, i) => {
                const p = spring({ frame: fr - L0 - 2 - i * 2.2, fps, config: { damping: 200 } });
                return (
                  <span key={i} style={{ display: "inline-block", transform: `translateY(${(1 - p) * 50}px)`, opacity: p }}>
                    {ch}
                  </span>
                );
              })}
            </div>
          </div>
          <div style={{ position: "relative", width: 900, height: 80, marginTop: 20 }}>
            <Hand a={L0 + 30} x={210} y={0} size={58} color={P.ink} rotate={-2}>
              past · present · future
            </Hand>
          </div>
          <div style={{ marginTop: 26, fontFamily: serif, fontSize: 50, color: P.ink, opacity: ease(fr, L0 + 52, L0 + 70), fontStyle: "italic" }}>Stock intelligence for the Nifty 500, built point-in-time.</div>
        </AbsoluteFill>
      </AbsoluteFill>
    </Env>
  );
};

export const _unused = { f, Arrow };
