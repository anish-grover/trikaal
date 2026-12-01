import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { hand, inter, P } from "../theme";
import { ease, easeInOut, Ink, roughRect, Stroke } from "./paper";

const PW = 390,
  PH = 844;

/** Realistic phone shell. `sketch` 1→0 morphs a pencil wireframe into the finished screen. */
export const Phone: React.FC<{ x: number; y: number; scale?: number; rotate?: number; sketch?: number; children: React.ReactNode; a?: number; wire?: React.ReactNode }> = ({ x, y, scale = 1, rotate = 0, sketch = 0, children, a = 0, wire }) => {
  const fr = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = spring({ frame: fr - a, fps, config: { damping: 16, stiffness: 90 } });
  return (
    <div style={{ position: "absolute", left: x, top: y, width: PW, height: PH, transformOrigin: "50% 50%", transform: `translateY(${(1 - p) * 160}px) rotate(${rotate + (1 - p) * 8}deg) scale(${scale})`, opacity: Math.min(1, p * 1.4) }}>
      {/* shadow on paper */}
      <div style={{ position: "absolute", inset: 0, borderRadius: 62, boxShadow: "0 2px 4px rgba(0,0,0,0.12), 0 30px 50px -12px rgba(60,40,20,0.45), 0 70px 100px -30px rgba(60,40,20,0.35)" }} />
      {/* titanium frame */}
      <div style={{ position: "absolute", inset: 0, borderRadius: 62, background: "linear-gradient(145deg,#4a4d52,#1b1c1f 40%,#3b3d42)", padding: 4 }}>
        <div style={{ position: "absolute", inset: 4, borderRadius: 58, background: "#050506" }} />
        <div style={{ position: "absolute", inset: 15, borderRadius: 48, overflow: "hidden", background: "#fff" }}>
          <div style={{ position: "absolute", inset: 0, opacity: 1 - sketch }}>{children}</div>
          {sketch > 0 && (
            <div style={{ position: "absolute", inset: 0, background: P.card, opacity: sketch }}>
              <Ink w={PW - 30} h={PH - 30}>{wire}</Ink>
            </div>
          )}
          {/* dynamic island */}
          <div style={{ position: "absolute", top: 12, left: "50%", width: 112, height: 32, marginLeft: -56, borderRadius: 20, background: "#000" }} />
        </div>
        {/* glass glare */}
        <div style={{ position: "absolute", inset: 15, borderRadius: 48, background: "linear-gradient(115deg, rgba(255,255,255,0.18) 0%, transparent 32%)", pointerEvents: "none" }} />
      </div>
      {/* side buttons */}
      <div style={{ position: "absolute", left: -3, top: 180, width: 4, height: 60, borderRadius: 2, background: "#2a2c30" }} />
      <div style={{ position: "absolute", left: -3, top: 260, width: 4, height: 60, borderRadius: 2, background: "#2a2c30" }} />
      <div style={{ position: "absolute", right: -3, top: 220, width: 4, height: 90, borderRadius: 2, background: "#2a2c30" }} />
    </div>
  );
};

/** Pencil wireframe of a mobile screen (boxes + lines), drawn on. */
export const WireSketch: React.FC<{ a: number; kind: "lock" | "list" | "sheet" }> = ({ a, kind }) => {
  const W = PW - 30;
  const box = (x: number, y: number, w: number, h: number, i: number) => <Stroke key={`b${i}`} d={roughRect(x, y, w, h, `${kind}${i}`, 2.2)} a={a + i * 3} b={a + i * 3 + 14} color={P.pencil} width={2.2} />;
  const line = (x: number, y: number, w: number, i: number) => <Stroke key={`l${i}`} d={`M${x},${y} L${x + w},${y + 1}`} a={a + i * 3} b={a + i * 3 + 10} color={P.pencil} width={2} />;
  if (kind === "lock")
    return (
      <>
        {line(110, 120, 140, 0)}
        {box(95, 150, 170, 64, 1)}
        {box(20, 300, W - 40, 110, 2)}
        {line(40, 330, 160, 3)}
        {line(40, 360, 220, 4)}
        {box(20, 430, W - 40, 90, 5)}
        {line(40, 460, 150, 6)}
      </>
    );
  if (kind === "list")
    return (
      <>
        {line(24, 80, 120, 0)}
        {box(20, 120, W - 40, 190, 1)}
        {line(40, 150, 140, 2)}
        {box(40, 240, W - 80, 46, 3)}
        {box(20, 330, W - 40, 110, 4)}
        {box(20, 460, W - 40, 110, 5)}
      </>
    );
  return (
    <>
      {box(0, 300, W, 520, 0)}
      {line(150, 320, 60, 1)}
      {box(24, 360, W - 48, 70, 2)}
      {line(24, 470, W - 60, 3)}
      {line(24, 500, W - 90, 4)}
      {line(24, 530, W - 120, 5)}
      {box(24, 580, W - 48, 120, 6)}
    </>
  );
};

const AppIcon: React.FC<{ size?: number }> = ({ size = 38 }) => (
  <div style={{ width: size, height: size, borderRadius: size * 0.24, background: P.ink, display: "flex", alignItems: "flex-end", justifyContent: "center", gap: size * 0.07, padding: size * 0.2, boxSizing: "border-box" }}>
    {[0.35, 0.6, 0.85].map((h, i) => (
      <span key={i} style={{ width: size * 0.13, height: size * h * 0.75, borderRadius: 2, background: i === 2 ? P.saffron : i === 1 ? "#cfd5de" : "#7c8594" }} />
    ))}
  </div>
);

/** Lock screen with Trikaal alerts arriving. */
export const LockScreen: React.FC<{ a: number; notes: { sym: string; line: string; p: number }[] }> = ({ a, notes }) => {
  const fr = useCurrentFrame();
  const { fps } = useVideoConfig();
  return (
    <div style={{ position: "absolute", inset: 0, background: "linear-gradient(170deg,#e9c99a 0%,#d4875a 45%,#6b3b3a 100%)", fontFamily: inter }}>
      <div style={{ position: "absolute", top: 70, width: "100%", textAlign: "center", color: "rgba(255,255,255,0.9)", fontSize: 18, fontWeight: 600 }}>Thursday, 3 December</div>
      <div style={{ position: "absolute", top: 92, width: "100%", textAlign: "center", color: "#fff", fontSize: 92, fontWeight: 600, letterSpacing: "-0.02em" }}>13:30</div>
      <div style={{ position: "absolute", top: 300, left: 14, right: 14, display: "flex", flexDirection: "column", gap: 10 }}>
        {notes.map((n, i) => {
          const s = spring({ frame: fr - a - i * 26, fps, config: { damping: 15, stiffness: 120 } });
          return (
            <div key={n.sym} style={{ transform: `translateY(${(1 - s) * -60}px) scale(${0.9 + 0.1 * s})`, opacity: s, background: "rgba(250,248,244,0.86)", backdropFilter: "blur(12px)", borderRadius: 22, padding: "14px 16px", display: "flex", gap: 12, boxShadow: "0 8px 20px rgba(0,0,0,0.15)" }}>
              <AppIcon />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14, color: "#555" }}>
                  <b style={{ color: "#111" }}>Trikaal</b>
                  <span>now</span>
                </div>
                <div style={{ fontSize: 16, fontWeight: 650, color: "#111", marginTop: 2 }}>{n.sym} · SMA 5/20 ↑</div>
                <div style={{ fontSize: 14.5, color: "#333", marginTop: 1, lineHeight: 1.3 }}>{n.line}</div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

/** In-app signal list with a "View explanation" button. */
export const SignalList: React.FC<{ press?: number }> = ({ press = -999 }) => {
  const fr = useCurrentFrame();
  const pr = fr >= press && fr < press + 8 ? 0.95 : 1;
  const row = (sym: string, sub: string, p: number, tf: string) => (
    <div style={{ background: "#fff", borderRadius: 16, border: "1px solid #e6e8eb", padding: "14px 16px" }}>
      <div style={{ display: "flex", justifyContent: "space-between" }}>
        <b style={{ fontSize: 17 }}>{sym}</b>
        <span style={{ fontSize: 13, color: "#5c6675" }}>{tf}</span>
      </div>
      <div style={{ fontSize: 13.5, color: "#5c6675", marginTop: 2 }}>{sub}</div>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 10 }}>
        <b style={{ fontSize: 15, color: p >= 0.6 ? "#0a8f52" : "#1b1f24" }}>{Math.round(p * 100)}%</b>
        <div style={{ position: "relative", flex: 1, height: 6, borderRadius: 3, background: "#eef0f3" }}>
          <div style={{ position: "absolute", left: `${(p - 0.12) * 100}%`, width: "24%", top: 0, bottom: 0, borderRadius: 3, background: "rgba(36,87,197,0.22)" }} />
          <div style={{ position: "absolute", left: `${p * 100}%`, top: -3, width: 2.5, height: 12, background: "#1b1f24" }} />
        </div>
      </div>
    </div>
  );
  return (
    <div style={{ position: "absolute", inset: 0, background: "#f7f8fa", fontFamily: inter, color: "#1b1f24", padding: "64px 16px 0" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
        <AppIcon size={30} />
        <b style={{ fontSize: 24 }}>Signals</b>
        <span style={{ marginLeft: "auto", fontSize: 12, fontWeight: 600, color: "#a96500", background: "#fff5e0", padding: "3px 8px", borderRadius: 6 }}>SIM</span>
      </div>
      <div style={{ background: "#fff", borderRadius: 18, border: "1.5px solid #2457c5", padding: "16px 16px 14px", marginBottom: 12, boxShadow: "0 6px 18px -8px rgba(36,87,197,0.35)" }}>
        <div style={{ display: "flex", justifyContent: "space-between" }}>
          <b style={{ fontSize: 19 }}>TUNGABESTA</b>
          <span style={{ fontSize: 13, background: "#eaf0fb", color: "#2457c5", padding: "2px 8px", borderRadius: 6, fontWeight: 600 }}>Alert</span>
        </div>
        <div style={{ fontSize: 14, color: "#5c6675", marginTop: 3 }}>15m · SMA 5/20 cross · ₹313.96</div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6, marginTop: 14, fontSize: 12.5, color: "#5c6675" }}>
          <div>P(target)<div style={{ fontSize: 20, fontWeight: 700, color: "#0a8f52" }}>62%</div></div>
          <div>Rank<div style={{ fontSize: 20, fontWeight: 700, color: "#1b1f24" }}>90</div></div>
          <div>Quality<div style={{ fontSize: 20, fontWeight: 700, color: "#1b1f24" }}>7/7</div></div>
        </div>
        <div style={{ marginTop: 14, height: 46, borderRadius: 12, background: "#2457c5", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16, fontWeight: 600, transform: `scale(${pr})` }}>View explanation</div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {row("ILAVARAUTO", "Auto & Ancillaries · ₹1,782.16", 0.64, "15m")}
        {row("JYOTIKELEC", "Consumer Durables · ₹2,394.86", 0.58, "5m")}
      </div>
    </div>
  );
};

/** Explanation bottom sheet sliding over the list. */
export const ExplainSheet: React.FC<{ a: number }> = ({ a }) => {
  const fr = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({ frame: fr - a, fps, config: { damping: 20, stiffness: 120 } });
  const drv = [
    ["Time-of-day volume", 0.167],
    ["Market session", -0.053],
    ["Sector quality", 0.008],
  ] as const;
  return (
    <>
      <div style={{ position: "absolute", inset: 0, background: `rgba(0,0,0,${0.28 * s})` }} />
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 640, transform: `translateY(${(1 - s) * 660}px)`, background: "#fff", borderRadius: "26px 26px 0 0", padding: "12px 20px", fontFamily: inter, color: "#1b1f24", boxShadow: "0 -10px 30px rgba(0,0,0,0.15)" }}>
        <div style={{ width: 42, height: 5, borderRadius: 3, background: "#d3d8de", margin: "0 auto 16px" }} />
        <div style={{ fontSize: 22, fontWeight: 700 }}>Why this signal</div>
        <div style={{ fontSize: 14, color: "#5c6675", marginTop: 2 }}>TUNGABESTA · 15m · 3 Dec, 13:00</div>
        <div style={{ marginTop: 16, padding: 14, borderRadius: 14, border: "1px solid #e6e8eb" }}>
          <div style={{ fontSize: 13, color: "#5c6675" }}>Chance of target before stop</div>
          <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
            <b style={{ fontSize: 30, color: "#0a8f52" }}>62%</b>
            <span style={{ fontSize: 14, color: "#8b94a1" }}>band 45–72%</span>
          </div>
        </div>
        <div style={{ marginTop: 16, fontSize: 15, lineHeight: 1.45, color: "#1b1f24" }}>
          Volume 3.4× its usual 15-minute level. Fundamentals from the Q2 results (public 3 Nov, 16:21): ROE 16.6%, ROCE 21.7%, debt/equity 0.03.
        </div>
        <div style={{ fontSize: 12, color: "#8b94a1", marginTop: 6, fontFamily: "monospace" }}>source: XBRL-202609-0027412</div>
        <div style={{ marginTop: 18, fontSize: 14, fontWeight: 700 }}>What moved the probability</div>
        {drv.map(([k, v], i) => (
          <div key={k} style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 10, fontSize: 13.5 }}>
            <span style={{ width: 150, color: "#5c6675" }}>{k}</span>
            <div style={{ position: "relative", flex: 1, height: 6, background: "#eef0f3", borderRadius: 3 }}>
              <div style={{ position: "absolute", left: "50%", top: 0, bottom: 0, width: `${Math.abs(v) * 260 * ease(fr, a + 14 + i * 4, a + 30 + i * 4)}%`, maxWidth: "50%", background: v > 0 ? "#0a8f52" : "#d9363e", borderRadius: 3, transform: v < 0 ? "translateX(-100%)" : undefined }} />
            </div>
          </div>
        ))}
      </div>
    </>
  );
};

/** A fingertip tap with ripple, in phone-screen coordinates. */
export const Tap: React.FC<{ x: number; y: number; at: number }> = ({ x, y, at }) => {
  const fr = useCurrentFrame();
  const appear = easeInOut(fr, at - 18, at - 4);
  const gone = ease(fr, at + 10, at + 22);
  if (appear <= 0 || gone >= 1) return null;
  const r = fr >= at ? interpolate(fr - at, [0, 18], [10, 60]) : 0;
  return (
    <>
      {fr >= at && <div style={{ position: "absolute", left: x, top: y, width: r * 2, height: r * 2, marginLeft: -r, marginTop: -r, borderRadius: "50%", background: "rgba(255,255,255,0.45)", border: "2px solid rgba(255,138,31,0.8)", opacity: 1 - gone }} />}
      <div style={{ position: "absolute", left: x - 22, top: y - 22 + (1 - appear) * 40, width: 44, height: 44, borderRadius: "50%", background: "rgba(255,210,170,0.65)", boxShadow: "0 6px 14px rgba(0,0,0,0.25)", opacity: appear * (1 - gone) }} />
    </>
  );
};

export const HandNote: React.FC<{ text: string; color?: string; size?: number }> = ({ text, color = P.red, size = 30 }) => (
  <span style={{ fontFamily: hand, fontSize: size, color }}>{text}</span>
);
