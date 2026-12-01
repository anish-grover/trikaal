import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { Device } from "../components/Device";
import { ExplainSheet, LockScreen, Phone, SignalList, Tap, WireSketch } from "../components/Phone";
import { Arrow, clamp, ease, easeInOut, Env, Hand, Ink, Label, Marker, Paper, roughEllipse, roughRect, Serif, Stamp, Sticky, Stroke } from "../components/paper";
import { hand, inter, lineAt, P, serif, type SceneT } from "../theme";

/* ───────────── Hero: laptop live + phone alerts ───────────── */
export const Hero: React.FC<{ sc: SceneT; dur: number; symbol: string }> = ({ sc, dur, symbol }) => {
  const fr = useCurrentFrame();
  return (
    <Env dur={dur}>
      <Paper />
      <Device
        src={(x) => `live_${String(Math.min(13, Math.floor(x / 17))).padStart(2, "0")}`}
        url="trikaal.app/dashboard"
        base={0.66}
        cam={[
          { f: 0, x: 1290, y: 440, z: 0.96, ry: 10, rz: -1 },
          { f: dur, x: 1250, y: 440, z: 1.02, ry: 5, rz: -1 },
        ]}
      />
      <Phone x={1340} y={130} scale={0.92} rotate={5} a={8} sketch={1 - easeInOut(fr, 26, 46)} wire={<WireSketch a={10} kind="lock" />}>
        <LockScreen
          a={52}
          notes={[
            { sym: symbol, line: "64% chance of hitting target before stop · volume 3.5×", p: 0.64 },
            { sym: "TUNGABESTA", line: "62% · volume 3.4× · quality 7/7", p: 0.62 },
            { sym: "JYOTIKELEC", line: "58% · volume 2.6× · 5-minute chart", p: 0.58 },
          ]}
        />
      </Phone>
      <div style={{ position: "absolute", left: 90, top: 60 }}>
        <Label a={4}>Live</Label>
      </div>
      <Hand a={70} x={90} y={930} size={44} color={P.ink} rotate={-3}>
        every tick, all 500 stocks
      </Hand>
      <Ink>
        <Arrow from={[200, 920]} to={[262, 790]} a={84} color={P.ink} seed="h1" />
        <Arrow from={[1270, 960]} to={[1355, 880]} a={120} color={P.red} seed="h2" bend={-0.3} />
      </Ink>
      <Hand a={108} x={930} y={950} size={44} color={P.red} rotate={-2}>
        …and in your pocket
      </Hand>
    </Env>
  );
};

/* ───────────── Flow: three questions ───────────── */
const Col: React.FC<{ x: number; a: number; n: string; q: string; children: React.ReactNode }> = ({ x, a, n, q, children }) => {
  const fr = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = spring({ frame: fr - a, fps, config: { damping: 16, stiffness: 90 } });
  return (
    <div style={{ position: "absolute", left: x, top: 290, width: 530, height: 620, transform: `translateY(${(1 - p) * 80}px) rotate(${(1 - p) * 3}deg)`, opacity: Math.min(1, p * 1.5) }}>
      <div style={{ position: "absolute", inset: 0, background: P.card, boxShadow: P.shadow, borderRadius: 8 }} />
      <div style={{ position: "absolute", left: 36, top: 28, fontFamily: hand, fontSize: 30, color: P.saffron }}>{n}</div>
      <div style={{ position: "absolute", left: 36, top: 62, fontFamily: serif, fontSize: 58, color: P.ink }}>{q}</div>
      <div style={{ position: "absolute", left: 36, right: 36, top: 150, bottom: 30 }}>{children}</div>
    </div>
  );
};

const CHECKS = ["Return on equity ≥ 15%", "Return on capital ≥ 15%", "Debt / equity ≤ 1", "Interest cover ≥ 3", "Cash flow ≥ 70% of profit", "Promoter pledge ≤ 10%", "Promoter holding ≥ 30%"];

export const Flow: React.FC<{ sc: SceneT; dur: number }> = ({ sc, dur }) => {
  const fr = useCurrentFrame();
  const L0 = lineAt(sc, 0),
    L1 = lineAt(sc, 1),
    L2 = lineAt(sc, 2);
  const cross = { x: 236, y: 132 };
  return (
    <Env dur={dur}>
      <Paper />
      <div style={{ position: "absolute", left: 110, top: 80 }}>
        <Label a={2}>How it works</Label>
        <div style={{ marginTop: 14 }}>
          <Serif text="Three questions, answered every five minutes." a={6} size={74} italic={["every"]} />
        </div>
      </div>
      {/* 1 · what to buy */}
      <Col x={110} a={L0} n="one" q="What to buy?">
        <div style={{ fontFamily: serif, fontSize: 64, color: P.ink, lineHeight: 1 }}>
          {Math.round(interpolate(fr, [L0 + 150, L0 + 230], [500, 137], clamp))}
          <span style={{ fontSize: 30, color: P.ink2, fontStyle: "italic" }}> of 500 stocks pass</span>
        </div>
        <div style={{ marginTop: 22, display: "flex", flexDirection: "column", gap: 9 }}>
          {CHECKS.map((c, i) => {
            const at = L0 + 40 + i * 16;
            return (
              <div key={c} style={{ display: "flex", alignItems: "center", gap: 14, fontFamily: inter, fontSize: 22, color: P.ink2, opacity: ease(fr, at - 8, at) }}>
                <svg width={28} height={28}>
                  <Stroke d={roughRect(3, 3, 22, 22, `c${i}`, 1.5)} a={at - 8} b={at} color={P.pencil} width={2} />
                  <Stroke d="M7,15 L12,21 L24,5" a={at + 2} b={at + 10} color={P.green} width={3.5} />
                </svg>
                {c}
              </div>
            );
          })}
        </div>
        <Hand a={L0 + 170} x={0} y={385} size={30} color={P.red} rotate={-2}>
          only filings public at that minute
        </Hand>
      </Col>
      {/* 2 · when to buy */}
      <Col x={695} a={L1} n="two" q="When to buy?">
        <svg width={460} height={250} style={{ overflow: "visible" }}>
          <g filter="url(#ink)">
            <Stroke d="M0,180 C40,170 70,190 110,160 S170,120 200,140 S260,90 300,80 S380,40 458,30" a={L1 + 6} b={L1 + 30} color={P.ink} width={3} />
            <Stroke d="M0,150 C80,150 150,150 236,132 S380,90 458,70" a={L1 + 14} b={L1 + 36} color={P.saffron} width={3} />
            <Stroke d="M0,185 C100,170 170,150 236,132 S380,105 458,95" a={L1 + 18} b={L1 + 40} color={P.blue} width={3} />
            <Stroke d={roughEllipse(cross.x, cross.y, 34, 26, "x")} a={L1 + 44} b={L1 + 58} color={P.red} width={3.5} />
            {[30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330, 360, 390, 420, 450].map((x, i) => (
              <Stroke key={x} d={`M${x},250 L${x},${250 - (i === 7 ? 70 : 14 + ((i * 37) % 26))}`} a={L1 + 50 + i} b={L1 + 58 + i} color={i === 7 ? P.green : P.pencil} width={i === 7 ? 9 : 6} opacity={i === 7 ? 1 : 0.45} />
            ))}
          </g>
        </svg>
        <Hand a={L1 + 54} x={262} y={150} size={28} color={P.red} rotate={-4}>
          5/20 cross!
        </Hand>
        <Hand a={L1 + 80} x={150} y={238} size={26} color={P.green} rotate={-2}>
          volume 3.4× normal ✓
        </Hand>
        <div style={{ position: "absolute", top: 300, display: "flex", gap: 10, opacity: ease(fr, L1 + 70, L1 + 82) }}>
          {["5m", "15m", "1H", "1D"].map((t) => (
            <span key={t} style={{ fontFamily: inter, fontSize: 20, fontWeight: 600, color: P.ink, border: `2px solid ${P.ink}`, borderRadius: 20, padding: "4px 14px" }}>
              {t}
            </span>
          ))}
        </div>
        <div style={{ position: "absolute", top: 370, fontFamily: serif, fontSize: 40, color: P.ink, opacity: ease(fr, L1 + 100, L1 + 115) }}>
          753 crosses → <Marker a={L1 + 120}>28 alerts</Marker>
        </div>
      </Col>
      {/* 3 · worth acting on */}
      <Col x={1280} a={L2} n="three" q="Worth acting on?">
        <svg width={460} height={230} style={{ overflow: "visible" }}>
          <path d="M60,200 A170,170 0 0 1 400,200" fill="none" stroke="rgba(0,0,0,0.08)" strokeWidth={26} strokeLinecap="round" />
          <path d="M60,200 A170,170 0 0 1 400,200" fill="none" stroke="rgba(42,91,215,0.25)" strokeWidth={26} strokeLinecap="round" pathLength={1} strokeDasharray="0.27 1" strokeDashoffset={-0.45} opacity={ease(fr, L2 + 30, L2 + 44)} />
          <path d="M60,200 A170,170 0 0 1 400,200" fill="none" stroke={P.green} strokeWidth={10} strokeLinecap="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - 0.62 * easeInOut(fr, L2 + 10, L2 + 40)} />
          <text x={230} y={180} textAnchor="middle" fontFamily={serif} fontSize={86} fill={P.ink}>
            {Math.round(62 * easeInOut(fr, L2 + 10, L2 + 40))}%
          </text>
        </svg>
        <div style={{ fontFamily: hand, fontSize: 30, color: P.ink2, marginTop: 2, opacity: ease(fr, L2 + 40, L2 + 52) }}>chance of target before stop · band 45–72%</div>
        <div style={{ marginTop: 24, display: "flex", flexDirection: "column", gap: 12 }}>
          {[
            ["ILAVARAUTO", 0.64],
            ["TUNGABESTA", 0.62],
            ["JYOTIKELEC", 0.58],
          ].map(([s, p], i) => (
            <div key={s as string} style={{ display: "flex", alignItems: "center", gap: 14, fontFamily: inter, fontSize: 21, color: P.ink, opacity: ease(fr, L2 + 60 + i * 10, L2 + 72 + i * 10) }}>
              <span style={{ width: 24, color: P.pencil }}>{i + 1}</span>
              <span style={{ width: 170, fontWeight: 600 }}>{s}</span>
              <div style={{ flex: 1, height: 8, borderRadius: 4, background: "rgba(0,0,0,0.07)" }}>
                <div style={{ width: `${(p as number) * 100 * ease(fr, L2 + 64 + i * 10, L2 + 84 + i * 10)}%`, height: 8, borderRadius: 4, background: P.green }} />
              </div>
              <b>{Math.round((p as number) * 100)}%</b>
            </div>
          ))}
        </div>
      </Col>
      <Ink>
        <Arrow from={[645, 600]} to={[690, 600]} a={L1 - 6} seed="f1" bend={0.1} color={P.pencil} />
        <Arrow from={[1230, 600]} to={[1275, 600]} a={L2 - 6} seed="f2" bend={0.1} color={P.pencil} />
      </Ink>
    </Env>
  );
};

/* ───────────── Stock page, annotated ───────────── */
export const Stock: React.FC<{ sc: SceneT; dur: number; symbol: string }> = ({ dur, symbol }) => (
  <Env dur={dur}>
    <Paper />
    <Device
      src="stock"
      url={`trikaal.app/stock/${symbol}`}
      cam={[
        { f: 0, x: 800, y: 450, z: 0.9, ry: -6, rz: 1 },
        { f: 40, x: 790, y: 400, z: 1.3, rz: 0 },
        { f: 110, x: 790, y: 400, z: 1.34 },
        { f: 150, x: 1405, y: 330, z: 1.65 },
        { f: dur, x: 1405, y: 340, z: 1.7 },
      ]}
      overlay={(z) => {
        const k = 1 / z;
        return (
          <>
            <Ink w={1600} h={900}>
              <Stroke d={roughEllipse(460, 482, 95, 34, "gc")} a={52} b={70} color={P.red} width={4 * k} />
              <Stroke d={roughRect(1236, 143, 350, 332, "tv", 4)} a={150} b={172} color={P.green} width={4.5 * k} />
            </Ink>
            <Hand a={66} x={560} y={500} size={36 * k} color={P.red} rotate={-3}>
              golden cross
            </Hand>
          </>
        );
      }}
    />
    <Sticky x={1450} y={700} a={178} rotate={4} w={360}>
      quality ✓ uptrend ✓
      <br />
      model rank: 90th of 500
    </Sticky>
  </Env>
);

/* ───────────── Explanation: phone tap + desktop drawer ───────────── */
export const Drawer: React.FC<{ sc: SceneT; dur: number }> = ({ sc, dur }) => {
  const fr = useCurrentFrame();
  const L1 = lineAt(sc, 1);
  const tapAt = 22;
  return (
    <Env dur={dur}>
      <Paper />
      <Device
        src="drawer"
        url="trikaal.app/signals"
        base={0.78}
        cam={[
          { f: 0, x: 1560, y: 400, z: 0.98, ry: 8 },
          { f: 120, x: 1540, y: 430, z: 1.12, ry: 6 },
          { f: dur, x: 1540, y: 440, z: 1.16, ry: 6 },
        ]}
        overlay={(z) => {
          const k = 1 / z;
          return (
            <>
              <Ink w={1600} h={900}>
                <Stroke d={roughRect(1052, 84, 538, 100, "pb", 4)} a={60} b={80} color={P.green} width={4 * k} />
                <Stroke d="M1068,437 Q1300,444 1580,434" a={110} b={135} color={P.red} width={4.5 * k} />
              </Ink>
              <Hand a={132} x={560} y={404} size={30 * k} color={P.red} rotate={-3}>
                the exact filing it used →
              </Hand>
            </>
          );
        }}
      />
      <Phone x={1440} y={110} scale={0.98} rotate={-4} a={0} sketch={1 - easeInOut(fr, 2, 16)} wire={<WireSketch a={0} kind="list" />}>
        <SignalList press={tapAt} />
        <ExplainSheet a={tapAt + 8} />
        <Tap x={180} y={292} at={tapAt} />
      </Phone>
      <Stamp x={760} y={840} a={L1 + 20} color={P.green} rotate={-5} size={44}>
        computed, not generated
      </Stamp>
    </Env>
  );
};
