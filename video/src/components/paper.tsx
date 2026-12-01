import React from "react";
import { AbsoluteFill, interpolate, random, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { hand, inter, P, serif, type SceneT } from "../theme";

export const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
export const ease = (fr: number, a: number, b: number, from = 0, to = 1) =>
  interpolate(fr, [a, b], [from, to], { ...clamp, easing: (t) => 1 - Math.pow(1 - t, 3) });
export const easeInOut = (fr: number, a: number, b: number, from = 0, to = 1) =>
  interpolate(fr, [a, b], [from, to], { ...clamp, easing: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2) });

/* ───────────── paper stage ───────────── */
export const Paper: React.FC<{ tone?: string; children?: React.ReactNode }> = ({ tone = P.paper, children }) => {
  const fr = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: tone }}>
      {/* fibres */}
      <AbsoluteFill
        style={{
          opacity: 0.55,
          mixBlendMode: "multiply",
          backgroundImage: `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='400'><filter id='p'><feTurbulence type='fractalNoise' baseFrequency='0.75' numOctaves='3' seed='4'/><feColorMatrix values='0 0 0 0 0.45  0 0 0 0 0.38  0 0 0 0 0.30  0 0 0 0.22 0'/></filter><rect width='100%' height='100%' filter='url(%23p)'/></svg>")`,
        }}
      />
      {/* soft daylight from the window, slowly drifting */}
      <AbsoluteFill style={{ background: `radial-gradient(1400px 900px at ${30 + Math.sin(fr / 200) * 6}% 10%, rgba(255,250,240,0.75), transparent 65%)` }} />
      <AbsoluteFill style={{ background: "radial-gradient(ellipse at center, transparent 60%, rgba(90,70,40,0.18) 100%)" }} />
      {children}
    </AbsoluteFill>
  );
};

/* ───────────── hand-drawn geometry ───────────── */
const j = (seed: string, amt: number) => (random(seed) - 0.5) * 2 * amt;

export function roughRect(x: number, y: number, w: number, h: number, seed = "r", amt = 3) {
  const p = (k: string, px: number, py: number) => [px + j(`${seed}${k}x`, amt), py + j(`${seed}${k}y`, amt)];
  const pts = [p("a", x, y), p("b", x + w, y), p("c", x + w, y + h), p("d", x, y + h), p("e", x + j(`${seed}o`, 6), y - 2)];
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1],
      [bx, by] = pts[i];
    const mx = (ax + bx) / 2 + j(`${seed}m${i}`, amt * 1.5),
      my = (ay + by) / 2 + j(`${seed}n${i}`, amt * 1.5);
    d += ` Q${mx},${my} ${bx},${by}`;
  }
  return d;
}

export function roughEllipse(cx: number, cy: number, rx: number, ry: number, seed = "e", turns = 1.12) {
  const n = 28;
  const pts: [number, number][] = [];
  const start = random(`${seed}s`) * Math.PI * 2;
  for (let i = 0; i <= n * turns; i++) {
    const a = start + (i / n) * Math.PI * 2;
    const k = 1 + j(`${seed}${i}`, 0.05) + (i / n) * 0.04;
    pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
  }
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [x1, y1] = pts[i],
      [x2, y2] = pts[i + 1];
    d += ` Q${x1},${y1} ${(x1 + x2) / 2},${(y1 + y2) / 2}`;
  }
  return d;
}

export function roughArrow(x1: number, y1: number, x2: number, y2: number, seed = "a", bend = 0.25) {
  const mx = (x1 + x2) / 2 - (y2 - y1) * bend + j(`${seed}m`, 6);
  const my = (y1 + y2) / 2 + (x2 - x1) * bend + j(`${seed}n`, 6);
  const ang = Math.atan2(y2 - my, x2 - mx);
  const L = 22;
  const h1 = [x2 - L * Math.cos(ang - 0.45), y2 - L * Math.sin(ang - 0.45)];
  const h2 = [x2 - L * Math.cos(ang + 0.45), y2 - L * Math.sin(ang + 0.45)];
  return { body: `M${x1},${y1} Q${mx},${my} ${x2},${y2}`, head: `M${h1[0]},${h1[1]} L${x2},${y2} L${h2[0]},${h2[1]}` };
}

export function roughLine(x1: number, y1: number, x2: number, y2: number, seed = "l") {
  const mx = (x1 + x2) / 2 + j(`${seed}x`, 3),
    my = (y1 + y2) / 2 + j(`${seed}y`, 4);
  return `M${x1},${y1} Q${mx},${my} ${x2},${y2}`;
}

/** SVG layer with an ink-wobble filter so strokes look drawn, not vector-perfect. */
export const Ink: React.FC<{ w?: number; h?: number; children: React.ReactNode; style?: React.CSSProperties }> = ({ w = 1920, h = 1080, children, style }) => (
  <svg width={w} height={h} style={{ position: "absolute", left: 0, top: 0, overflow: "visible", pointerEvents: "none", ...style }}>
    <defs>
      <filter id="ink" x="-5%" y="-5%" width="110%" height="110%">
        <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="3" result="n" />
        <feDisplacementMap in="SourceGraphic" in2="n" scale="2.2" />
      </filter>
    </defs>
    <g filter="url(#ink)">{children}</g>
  </svg>
);

/** A stroke that draws itself between frames a and b. */
export const Stroke: React.FC<{ d: string; a: number; b: number; color?: string; width?: number; opacity?: number }> = ({ d, a, b, color = P.ink, width = 3, opacity = 1 }) => {
  const fr = useCurrentFrame();
  const t = easeInOut(fr, a, b);
  if (t <= 0) return null;
  return <path d={d} fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - t} opacity={opacity} />;
};

export const Arrow: React.FC<{ from: [number, number]; to: [number, number]; a: number; color?: string; seed?: string; bend?: number; width?: number }> = ({ from, to, a, color = P.ink, seed = "ar", bend = 0.25, width = 3 }) => {
  const r = roughArrow(from[0], from[1], to[0], to[1], seed, bend);
  return (
    <>
      <Stroke d={r.body} a={a} b={a + 14} color={color} width={width} />
      <Stroke d={r.head} a={a + 12} b={a + 18} color={color} width={width} />
    </>
  );
};

/* ───────────── human marks ───────────── */
export const Hand: React.FC<{ children: React.ReactNode; a: number; x: number; y: number; size?: number; color?: string; rotate?: number; width?: number; align?: "left" | "center" }> = ({ children, a, x, y, size = 40, color = P.ink, rotate = -2, width, align = "left" }) => {
  const fr = useCurrentFrame();
  const t = ease(fr, a, a + 16);
  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        width,
        fontFamily: hand,
        fontSize: size,
        lineHeight: 1.15,
        color,
        transform: `rotate(${rotate}deg)`,
        textAlign: align,
        clipPath: `inset(-20% ${100 - t * 100}% -20% -5%)`,
      }}
    >
      {children}
    </div>
  );
};

/** Highlighter swipe behind text. */
export const Marker: React.FC<{ a: number; dur?: number; color?: string; children: React.ReactNode }> = ({ a, dur = 12, color = P.marker, children }) => {
  const fr = useCurrentFrame();
  const t = easeInOut(fr, a, a + dur);
  return (
    <span style={{ position: "relative", display: "inline-block" }}>
      <span style={{ position: "absolute", left: "-3%", right: `${103 - t * 106}%`, top: "52%", bottom: "2%", background: color, borderRadius: "40% 12% 38% 10%", transform: "rotate(-1.2deg)", zIndex: 0 }} />
      <span style={{ position: "relative", zIndex: 1 }}>{children}</span>
    </span>
  );
};

export const Sticky: React.FC<{ x: number; y: number; w?: number; a: number; rotate?: number; color?: string; children: React.ReactNode }> = ({ x, y, w = 300, a, rotate = 3, color = "#ffe38a", children }) => {
  const fr = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = spring({ frame: fr - a, fps, config: { damping: 13, stiffness: 140 } });
  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        width: w,
        padding: "26px 26px 30px",
        background: color,
        transform: `rotate(${rotate}deg) scale(${0.6 + 0.4 * p}) translateY(${(1 - p) * -40}px)`,
        opacity: Math.min(1, p * 1.5),
        boxShadow: "0 2px 3px rgba(0,0,0,0.08), 0 18px 30px -12px rgba(80,60,20,0.35)",
        fontFamily: hand,
        fontSize: 32,
        lineHeight: 1.25,
        color: P.ink,
        borderBottomRightRadius: "18px 6px",
      }}
    >
      {children}
    </div>
  );
};

export const Stamp: React.FC<{ x: number; y: number; a: number; color?: string; rotate?: number; children: React.ReactNode; size?: number }> = ({ x, y, a, color = P.green, rotate = -6, children, size = 46 }) => {
  const fr = useCurrentFrame();
  const t = fr - a;
  if (t < 0) return null;
  const s = interpolate(t, [0, 5, 9], [2.2, 0.94, 1], clamp);
  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        transform: `translate(-50%,-50%) rotate(${rotate}deg) scale(${s})`,
        opacity: interpolate(t, [0, 4], [0, 0.92], clamp),
        border: `5px solid ${color}`,
        borderRadius: 10,
        padding: "10px 22px",
        color,
        fontFamily: inter,
        fontWeight: 800,
        fontSize: size,
        letterSpacing: "0.06em",
        textTransform: "uppercase",
        maskImage: `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='300' height='300'><filter id='s'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' seed='8'/><feColorMatrix values='0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 -2.2 2.1'/></filter><rect width='100%' height='100%' filter='url(%23s)'/></svg>")`,
        whiteSpace: "nowrap",
        mixBlendMode: "multiply",
      }}
    >
      {children}
    </div>
  );
};

/** Editorial serif headline, words rise in. */
export const Serif: React.FC<{ text: string; a: number; size?: number; color?: string; italic?: string[]; marker?: Record<string, number>; align?: "left" | "center"; stagger?: number; style?: React.CSSProperties }> = ({ text, a, size = 96, color = P.ink, italic = [], marker = {}, align = "left", stagger = 3, style }) => {
  const fr = useCurrentFrame();
  const { fps } = useVideoConfig();
  return (
    <div style={{ fontFamily: serif, fontSize: size, lineHeight: 1.02, color, letterSpacing: "-0.01em", display: "flex", flexWrap: "wrap", gap: `0 ${size * 0.24}px`, justifyContent: align === "center" ? "center" : "flex-start", ...style }}>
      {text.split(" ").map((w, i) => {
        const p = spring({ frame: fr - a - i * stagger, fps, config: { damping: 200, stiffness: 110 } });
        const key = w.replace(/[.,?!…]/g, "");
        const el = (
          <span style={{ display: "inline-block", fontStyle: italic.includes(key) ? "italic" : "normal", transform: `translateY(${(1 - p) * 40}px)`, opacity: p, filter: `blur(${(1 - p) * 6}px)` }}>{w}</span>
        );
        return (
          <span key={i} style={{ display: "inline-block" }}>
            {marker[key] != null ? <Marker a={a + marker[key]}>{el}</Marker> : el}
          </span>
        );
      })}
    </div>
  );
};

/** Scene envelope: soft fade with a slight push-in. */
export const Env: React.FC<{ dur: number; children: React.ReactNode; inF?: number; outF?: number }> = ({ dur, children, inF = 10, outF = 10 }) => {
  const fr = useCurrentFrame();
  const o = Math.min(ease(fr, 0, inF), 1 - ease(fr, dur - outF, dur));
  return <AbsoluteFill style={{ opacity: o, transform: `scale(${interpolate(fr, [0, dur], [1, 1.025])})` }}>{children}</AbsoluteFill>;
};

/** Captions in sync with the narration: words light up as they are spoken. */
export const Captions: React.FC<{ sc: SceneT; dark?: boolean; bottom?: number }> = ({ sc, dark = false, bottom = 44 }) => {
  const fr = useCurrentFrame();
  const sec = fr / 30;
  const ln = sc.lines.find((l) => sec >= l.start - 0.1 && sec <= l.start + l.dur + 0.25);
  if (!ln) return null;
  const words = ln.text.replace(/…/g, "…").split(" ");
  const total = words.reduce((a, w) => a + w.length + 1, 0);
  let acc = 0;
  const prog = (sec - ln.start) / ln.dur;
  const o = Math.min(ease(fr, (ln.start - 0.1) * 30, ln.start * 30 + 4), 1 - ease(fr, (ln.start + ln.dur + 0.05) * 30, (ln.start + ln.dur + 0.25) * 30));
  return (
    <div style={{ position: "absolute", left: 0, right: 0, bottom, display: "flex", justifyContent: "center", opacity: o, pointerEvents: "none" }}>
      <div
        style={{
          maxWidth: 1300,
          fontFamily: inter,
          fontSize: 34,
          fontWeight: 600,
          lineHeight: 1.3,
          textAlign: "center",
          padding: "12px 26px",
          borderRadius: 14,
          background: dark ? "rgba(20,20,22,0.55)" : "rgba(251,249,244,0.86)",
          boxShadow: dark ? "none" : "0 8px 30px -10px rgba(60,40,20,0.25)",
          backdropFilter: "blur(8px)",
          color: dark ? "#fff" : P.ink,
        }}
      >
        {words.map((w, i) => {
          const s = acc / total;
          acc += w.length + 1;
          const on = prog >= s - 0.02;
          return (
            <span key={i} style={{ opacity: on ? 1 : 0.32, transition: "none" }}>
              {w}{" "}
            </span>
          );
        })}
      </div>
    </div>
  );
};

/** Printed chart card (pencil candles on paper). */
export const ChartCard: React.FC<{ seed: number; w?: number; h?: number; ink?: "dir" | string }> = ({ seed, w = 220, h = 140, ink = "dir" }) => {
  let p = 50;
  const n = 16;
  const bars = Array.from({ length: n }, (_, i) => {
    const o = p;
    p += (random(`${seed}-${i}`) - 0.47) * 12;
    return { o, c: p, hi: Math.max(o, p) + random(`${seed}h${i}`) * 5, lo: Math.min(o, p) - random(`${seed}l${i}`) * 5 };
  });
  const all = bars.flatMap((b) => [b.hi, b.lo]);
  const mn = Math.min(...all),
    mx = Math.max(...all);
  const y = (v: number) => 30 + (h - 44) * (1 - (v - mn) / (mx - mn || 1));
  const bw = (w - 24) / n;
  return (
    <div style={{ width: w, height: h, background: P.card, boxShadow: "0 1px 2px rgba(0,0,0,0.08), 0 10px 18px -8px rgba(60,40,20,0.3)", borderRadius: 4, position: "relative" }}>
      <div style={{ position: "absolute", left: 10, top: 7, width: w * 0.35, height: 6, borderRadius: 3, background: "rgba(0,0,0,0.12)" }} />
      <svg width={w} height={h} style={{ position: "absolute", inset: 0 }}>
        {bars.map((b, i) => {
          const up = b.c >= b.o;
          const col = ink === "dir" ? (up ? P.green : P.red) : ink;
          const x = 12 + i * bw + bw / 2;
          return (
            <g key={i}>
              <line x1={x} x2={x} y1={y(b.hi)} y2={y(b.lo)} stroke={col} strokeWidth={1.2} />
              <rect x={x - bw * 0.3} y={y(Math.max(b.o, b.c))} width={bw * 0.6} height={Math.max(1.5, Math.abs(y(b.o) - y(b.c)))} fill={up ? P.card : col} stroke={col} strokeWidth={1.2} />
            </g>
          );
        })}
      </svg>
    </div>
  );
};

export const Label: React.FC<{ children: React.ReactNode; color?: string; a?: number }> = ({ children, color = P.saffron, a = 0 }) => {
  const fr = useCurrentFrame();
  const o = ease(fr, a, a + 12);
  return (
    <div style={{ fontFamily: inter, fontSize: 18, fontWeight: 700, letterSpacing: "0.22em", textTransform: "uppercase", color, opacity: o, display: "flex", alignItems: "center", gap: 12 }}>
      <span style={{ width: 30 * o, height: 3, borderRadius: 2, background: color }} />
      {children}
    </div>
  );
};
