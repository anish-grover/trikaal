import React from "react";
import { AbsoluteFill, Img, interpolate, staticFile, useCurrentFrame } from "remotion";
import { mono, P } from "../theme";
import { ease, easeInOut } from "./paper";

/** Screenshots are 1600x900 CSS px (captured at 2x). Coordinates below use that space. */
export const SW = 1600;
export const SH = 900;
const CHROME = 40;

export type Key = { f: number; x: number; y: number; z: number; rx?: number; ry?: number; rz?: number };
export type CursorKey = { f: number; x: number; y: number; click?: boolean };

function camAt(keys: Key[], fr: number): Required<Key> {
  const full = (k: Key) => ({ rx: 0, ry: 0, rz: 0, ...k });
  if (fr <= keys[0].f) return full(keys[0]);
  for (let i = 0; i < keys.length - 1; i++) {
    const a = full(keys[i]),
      b = full(keys[i + 1]);
    if (fr <= b.f) {
      const t = easeInOut(fr, a.f, b.f);
      const l = (p: number, q: number) => p + (q - p) * t;
      return { f: fr, x: l(a.x, b.x), y: l(a.y, b.y), z: l(a.z, b.z), rx: l(a.rx, b.rx), ry: l(a.ry, b.ry), rz: l(a.rz, b.rz) };
    }
  }
  return full(keys[keys.length - 1]);
}

const Cursor: React.FC<{ path: CursorKey[]; z: number }> = ({ path, z }) => {
  const fr = useCurrentFrame();
  if (!path.length || fr < path[0].f - 6) return null;
  let p = path[path.length - 1];
  for (let i = 0; i < path.length - 1; i++) {
    if (fr <= path[i + 1].f) {
      const t = easeInOut(fr, path[i].f, path[i + 1].f);
      p = { f: fr, x: path[i].x + (path[i + 1].x - path[i].x) * t, y: path[i].y + (path[i + 1].y - path[i].y) * t };
      break;
    }
  }
  const click = path.find((c) => c.click && fr >= c.f && fr < c.f + 20);
  const k = 1 / Math.max(z, 0.8);
  return (
    <div style={{ position: "absolute", left: p.x, top: p.y, pointerEvents: "none", opacity: ease(fr, path[0].f - 6, path[0].f) }}>
      {click && (
        <div style={{ position: "absolute", width: 70 * k, height: 70 * k, borderRadius: "50%", border: `${3 * k}px solid ${P.saffron}`, transform: `translate(-50%,-50%) scale(${interpolate(fr - click.f, [0, 20], [0.2, 1.3])})`, opacity: interpolate(fr - click.f, [0, 20], [0.9, 0]) }} />
      )}
      <svg width={30 * k} height={30 * k} viewBox="0 0 24 24" style={{ filter: "drop-shadow(0 3px 5px rgba(0,0,0,0.3))" }}>
        <path d="M3 2l7.5 19 2.6-7.9L21 10.5z" fill="#111" stroke="#fff" strokeWidth="1.4" strokeLinejoin="round" />
      </svg>
    </div>
  );
};

/** Browser window on the paper desk. `overlay(z)` draws in screenshot coordinates (annotations). */
export const Device: React.FC<{
  src: string | ((fr: number) => string);
  cam: Key[];
  cursor?: CursorKey[];
  url?: string;
  enter?: number;
  base?: number;
  overlay?: (z: number) => React.ReactNode;
  dark?: boolean;
}> = ({ src, cam, cursor = [], url = "trikaal.app", enter = 0, base = 1.0, overlay, dark = false }) => {
  const fr = useCurrentFrame();
  const k = camAt(cam, fr);
  const sc = base * k.z;
  const tx = 960 - sc * k.x;
  const ty = 540 - sc * (k.y + CHROME);
  const inP = ease(fr, enter, enter + 24);
  const image = typeof src === "function" ? src(fr) : src;
  return (
    <AbsoluteFill style={{ perspective: 2600, perspectiveOrigin: "50% 35%" }}>
      <AbsoluteFill style={{ transform: `rotateX(${k.rx + (1 - inP) * 14}deg) rotateY(${k.ry}deg) rotateZ(${k.rz}deg) translateY(${(1 - inP) * 120}px)`, opacity: inP }}>
        <div style={{ position: "absolute", left: 0, top: 0, width: SW, height: SH + CHROME, transformOrigin: "0 0", transform: `translate(${tx}px, ${ty}px) scale(${sc})` }}>
          <div style={{ position: "absolute", inset: 0, borderRadius: 12, overflow: "hidden", background: dark ? "#111317" : "#fff", boxShadow: P.shadow + ", 0 0 0 1px rgba(0,0,0,0.06)" }}>
            <div style={{ height: CHROME, display: "flex", alignItems: "center", gap: 8, padding: "0 16px", background: dark ? "#1b1e23" : "#f1f2f4", borderBottom: `1px solid ${dark ? "#2a2f36" : "#e1e4e8"}` }}>
              {["#ff5f57", "#febc2e", "#28c840"].map((c) => (
                <span key={c} style={{ width: 12, height: 12, borderRadius: 6, background: c }} />
              ))}
              <div style={{ marginLeft: 90, flex: "0 1 520px", height: 24, borderRadius: 7, background: dark ? "#111317" : "#fff", border: `1px solid ${dark ? "#2a2f36" : "#e1e4e8"}`, display: "flex", alignItems: "center", padding: "0 12px", fontFamily: mono, fontSize: 12, color: dark ? "#8a93a3" : "#5c6675" }}>
                {url}
              </div>
            </div>
            <Img src={staticFile(`shots/${image}.png`)} style={{ width: SW, height: SH, display: "block" }} />
            <div style={{ position: "absolute", left: 0, top: CHROME, width: SW, height: SH }}>
              {overlay?.(k.z)}
              <Cursor path={cursor} z={k.z} />
            </div>
          </div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
