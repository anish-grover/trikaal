import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { Device } from "../components/Device";
import { LockScreen, Phone } from "../components/Phone";
import { Arrow, clamp, ease, easeInOut, Env, Hand, Ink, Label, Marker, Paper, roughEllipse, roughRect, Serif, Stamp, Sticky, Stroke } from "../components/paper";
import { hand, inter, lineAt, P, serif, type SceneT } from "../theme";

/* ───────────── Point-in-time ───────────── */
export const PointInTime: React.FC<{ sc: SceneT; dur: number }> = ({ sc, dur }) => {
  const fr = useCurrentFrame();
  const L1 = lineAt(sc, 1);
  const Y = 560,
    xA = 380,
    xB = 880,
    xC = 1380,
    R = 1780;
  const tick = (x: number, a: number, top: string, sub: string, color: string) => (
    <>
      <Stroke d={`M${x},${Y - 30} L${x + 1},${Y + 30}`} a={a} b={a + 8} color={color} width={4} />
      <div style={{ position: "absolute", left: x - 200, width: 400, top: Y - 110, textAlign: "center", fontFamily: serif, fontSize: 46, color: P.ink, opacity: ease(fr, a, a + 10) }}>{top}</div>
      <div style={{ position: "absolute", left: x - 200, width: 400, top: Y + 44, textAlign: "center", fontFamily: hand, fontSize: 32, color, opacity: ease(fr, a + 4, a + 14) }}>{sub}</div>
    </>
  );
  return (
    <Env dur={dur}>
      <Paper />
      <div style={{ position: "absolute", left: 120, top: 80 }}>
        <Label a={2}>Point-in-time</Label>
        <div style={{ marginTop: 14 }}>
          <Serif text="It never peeks." a={6} size={100} italic={["never"]} marker={{ never: 18 }} />
        </div>
      </div>
      {/* regions */}
      <div style={{ position: "absolute", left: xB, top: Y - 40, height: 80, width: (xC - xB) * ease(fr, 60, 84), background: "rgba(42,91,215,0.13)", borderRadius: 6 }} />
      <div style={{ position: "absolute", left: xB, width: xC - xB, top: Y - 16, textAlign: "center", fontFamily: hand, fontSize: 30, color: P.blue, opacity: ease(fr, 78, 90) }}>what the model can see</div>
      <Ink>
        <Stroke d={`M120,${Y} Q960,${Y + 6} ${R + 40},${Y - 2}`} a={6} b={30} color={P.ink} width={3} />
        {Array.from({ length: 16 }, (_, i) => (
          <Stroke key={`h${i}`} d={`M${xA + 10 + i * 30},${Y + 36} L${xA + 40 + i * 30},${Y - 36}`} a={88 + i} b={94 + i} color={P.pencil} width={2} opacity={0.5} />
        ))}
        {Array.from({ length: 12 }, (_, i) => (
          <Stroke key={`r${i}`} d={`M${xC + 12 + i * 32},${Y + 36} L${xC + 44 + i * 32},${Y - 36}`} a={100 + i} b={106 + i} color={P.red} width={2.5} opacity={0.55} />
        ))}
      </Ink>
      <div style={{ position: "absolute", left: xA, width: xB - xA, top: Y + 120, textAlign: "center", fontFamily: hand, fontSize: 28, color: P.pencil, opacity: ease(fr, 95, 106) }}>happened, not public yet</div>
      <div style={{ position: "absolute", left: xC, width: R - xC, top: Y + 120, textAlign: "center", fontFamily: hand, fontSize: 28, color: P.red, opacity: ease(fr, 112, 122) }}>the future: off limits</div>
      {tick(xA, 18, "Quarter ends", "30 Sep", P.pencil)}
      {tick(xB, 34, "Results published", "3 Nov, 16:21", P.blue)}
      {tick(xC, 50, "Signal", "3 Dec, 13:00", P.saffron)}
      <Sticky x={1380} y={150} a={70} rotate={4} w={360}>
        known_time = the minute
        <br />
        it went public
      </Sticky>
      {/* proof */}
      <AbsoluteFill style={{ opacity: ease(fr, L1 - 4, L1 + 6) }}>
        <div style={{ position: "absolute", left: 0, right: 0, top: 690, height: 260, background: "rgba(243,238,228,0.92)" }} />
        <Stamp x={400} y={790} a={L1 + 8} color={P.ink} rotate={-4} size={36}>
          1,000 moments rebuilt
        </Stamp>
        <Stamp x={950} y={830} a={L1 + 34} color={P.ink} rotate={3} size={36}>
          72,000 values checked
        </Stamp>
        <Stamp x={1520} y={790} a={L1 + 110} color={P.green} rotate={-7} size={54}>
          0 mismatches
        </Stamp>
      </AbsoluteFill>
    </Env>
  );
};

/* ───────────── Honest research ───────────── */
export const Research: React.FC<{ sc: SceneT; dur: number }> = ({ dur }) => {
  const rows = [357, 390, 423, 501, 543];
  return (
    <Env dur={dur}>
      <Paper />
      <Device
        src="research"
        url="trikaal.app/research"
        cam={[
          { f: 0, x: 800, y: 450, z: 0.9, ry: -6, rz: -1 },
          { f: 34, x: 735, y: 430, z: 1.42, rz: 0 },
          { f: 150, x: 760, y: 420, z: 1.46 },
          { f: 185, x: 900, y: 250, z: 1.2 },
          { f: dur, x: 900, y: 255, z: 1.22 },
        ]}
        overlay={(z) => {
          const k = 1 / z;
          return (
            <>
              <Ink w={1600} h={900}>
                {rows.map((y, i) => (
                  <Stroke key={y} d={roughEllipse(1053, y, 34, 17, `fl${i}`)} a={44 + i * 8} b={58 + i * 8} color={P.red} width={3.6 * k} />
                ))}
                <Stroke d={roughEllipse(950, 118, 50, 20, "oo")} a={186} b={202} color={P.red} width={3.6 * k} />
              </Ink>
              <Hand a={92} x={1100} y={480} size={40 * k} color={P.red} rotate={-4}>
                we kept every fail.
              </Hand>
              <Hand a={200} x={1010} y={92} size={34 * k} color={P.red} rotate={-3}>
                ← honest over impressive
              </Hand>
            </>
          );
        }}
      />
    </Env>
  );
};

/* ───────────── Speed ───────────── */
export const Speed: React.FC<{ sc: SceneT; dur: number }> = ({ dur }) => {
  const fr = useCurrentFrame();
  const hand1 = fr * 34;
  const steps = ["Ticks", "Candles", "Features", "Model", "Alert"];
  return (
    <Env dur={dur}>
      <Paper />
      {/* stopwatch sketch */}
      <Ink>
        <Stroke d={roughEllipse(430, 520, 190, 190, "sw", 1.05)} a={4} b={24} color={P.ink} width={5} />
        <Stroke d={roughRect(400, 290, 60, 34, "bt", 2)} a={14} b={24} color={P.ink} width={4} />
        {Array.from({ length: 12 }, (_, i) => {
          const a = (i / 12) * Math.PI * 2;
          return <Stroke key={i} d={`M${430 + Math.cos(a) * 160},${520 + Math.sin(a) * 160} L${430 + Math.cos(a) * 178},${520 + Math.sin(a) * 178}`} a={16 + i} b={20 + i} color={P.pencil} width={3} />;
        })}
      </Ink>
      <div style={{ position: "absolute", left: 430, top: 520, width: 6, height: 150, marginLeft: -3, marginTop: -150, background: P.red, borderRadius: 3, transformOrigin: "50% 100%", transform: `rotate(${hand1}deg)`, opacity: ease(fr, 20, 26) }} />
      <div style={{ position: "absolute", left: 420, top: 510, width: 20, height: 20, borderRadius: 10, background: P.ink }} />
      <div style={{ position: "absolute", left: 760, top: 300 }}>
        <div style={{ fontFamily: serif, fontSize: 230, lineHeight: 0.9, color: P.ink }}>
          ≈{Math.round(interpolate(fr, [10, 50], [0, 30], clamp))}
          <span style={{ fontSize: 110, fontStyle: "italic" }}> ms</span>
        </div>
        <Hand a={40} x={10} y={235} size={44} color={P.ink2} rotate={-2} width={1000}>
          candle close → alert, for all 500 stocks
        </Hand>
        <div style={{ position: "absolute", top: 340, left: 10, width: 900, fontFamily: inter, fontSize: 22, color: P.ink2 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
            <span style={{ width: 150 }}>Trikaal</span>
            <div style={{ height: 22, width: `${1.2 * ease(fr, 60, 80)}%`, minWidth: 12 * ease(fr, 60, 80), background: P.saffron, borderRadius: 4 }} />
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 18, marginTop: 14 }}>
            <span style={{ width: 150 }}>Allowed</span>
            <div style={{ height: 22, width: `${82 * easeInOut(fr, 66, 110)}%`, background: "rgba(29,31,36,0.18)", borderRadius: 4 }} />
            <span style={{ opacity: ease(fr, 100, 110), fontFamily: hand, fontSize: 30 }}>3,000 ms</span>
          </div>
        </div>
      </div>
      <div style={{ position: "absolute", left: 0, right: 0, top: 790, display: "flex", justifyContent: "center", gap: 28, fontFamily: hand, fontSize: 34, color: P.ink }}>
        {steps.map((s, i) => (
          <span key={s} style={{ opacity: ease(fr, 90 + i * 10, 100 + i * 10) }}>
            {s}
            {i < steps.length - 1 && <span style={{ color: P.saffron }}> →</span>}
          </span>
        ))}
      </div>
    </Env>
  );
};

/* ───────────── Outro ───────────── */
export const Outro: React.FC<{ sc: SceneT; dur: number; symbol: string }> = ({ sc, dur, symbol }) => {
  const fr = useCurrentFrame();
  const { fps } = useVideoConfig();
  const L1 = lineAt(sc, 1);
  const card = easeInOut(fr, L1 - 18, L1 + 2);
  const bars = [
    { h: 70, c: "rgba(29,31,36,0.45)" },
    { h: 116, c: "rgba(29,31,36,0.7)" },
    { h: 160, c: P.ink },
  ];
  return (
    <Env dur={dur} outF={30}>
      <Paper />
      <AbsoluteFill style={{ transform: `translateY(${card * 140}px)`, opacity: 1 - card }}>
        <Device src="dashboard" url="trikaal.app" base={0.5} cam={[{ f: 0, x: 1150, y: 260, z: 1, ry: 12, rz: -2 }, { f: dur, x: 1130, y: 260, z: 1.04, ry: 8, rz: -2 }]} />
        <Phone x={1330} y={300} scale={0.78} rotate={6} a={6}>
          <LockScreen a={12} notes={[{ sym: symbol, line: "64% chance of target before stop", p: 0.64 }]} />
        </Phone>
        <div style={{ position: "absolute", left: 110, top: 90, display: "flex", flexDirection: "column", gap: 0 }}>
          <Serif text="Know what to buy." a={8} size={88} />
          <Serif text="Know when." a={30} size={88} />
          <Serif text="And know why." a={52} size={88} italic={["why"]} marker={{ why: 16 }} />
        </div>
      </AbsoluteFill>
      <AbsoluteFill style={{ background: P.saffron, clipPath: `inset(${(1 - card) * 100}% 0 0 0)` }}>
        <Paper tone={P.saffron} />
        <AbsoluteFill style={{ background: P.saffron, opacity: 0.82 }} />
        <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", flexDirection: "column" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 34 }}>
            <div style={{ display: "flex", alignItems: "flex-end", gap: 12, height: 160 }}>
              {bars.map((b, i) => {
                const p = spring({ frame: fr - L1 - i * 4, fps, config: { damping: 12 } });
                return <div key={i} style={{ width: 42, height: b.h * Math.max(0, p), background: b.c, borderRadius: 7 }} />;
              })}
            </div>
            <span style={{ fontFamily: inter, fontWeight: 700, fontSize: 160, letterSpacing: "-0.055em", color: P.ink }}>trikaal</span>
          </div>
          <div style={{ position: "relative", width: 1000, height: 70, marginTop: 16 }}>
            <Hand a={L1 + 20} x={260} y={0} size={52} color={P.ink}>
              past · present · future
            </Hand>
          </div>
          <div style={{ marginTop: 30, fontFamily: serif, fontStyle: "italic", fontSize: 44, color: P.ink, opacity: ease(fr, L1 + 40, L1 + 56) }}>Point-in-time stock intelligence for the Nifty 500</div>
          <div style={{ position: "absolute", bottom: 50, fontFamily: inter, fontSize: 18, color: "rgba(29,31,36,0.75)", opacity: ease(fr, L1 + 60, L1 + 76) }}>
            Research prototype · simulated market data with invented company names · not investment advice
          </div>
        </AbsoluteFill>
      </AbsoluteFill>
    </Env>
  );
};

export const _keep = { Arrow, Marker, roughRect };
