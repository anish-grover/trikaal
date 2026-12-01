import { loadFont as loadInter } from "@remotion/google-fonts/Inter";
import { loadFont as loadSerif } from "@remotion/google-fonts/InstrumentSerif";
import { loadFont as loadHand } from "@remotion/google-fonts/Kalam";
import { loadFont as loadMono } from "@remotion/google-fonts/JetBrainsMono";
import timeline from "../public/timeline.json";

export const inter = loadInter("normal", { weights: ["400", "500", "600", "700"], subsets: ["latin"] }).fontFamily;
export const serif = loadSerif("normal", { weights: ["400"], subsets: ["latin"] }).fontFamily;
loadSerif("italic", { weights: ["400"], subsets: ["latin"] });
export const hand = loadHand("normal", { weights: ["400", "700"], subsets: ["latin"] }).fontFamily;
export const mono = loadMono("normal", { weights: ["400"], subsets: ["latin"] }).fontFamily;

/** Warm, human palette: paper, ink, pencil, red pen, green ink, saffron highlighter. */
export const P = {
  paper: "#f3eee4",
  paper2: "#ebe4d6",
  card: "#fbf9f4",
  ink: "#1d1f24",
  ink2: "#4a4e57",
  pencil: "#7b7f87",
  red: "#cf3a2b",
  green: "#1f8a4c",
  blue: "#2a5bd7",
  saffron: "#ff8a1f",
  marker: "rgba(255, 196, 61, 0.55)",
  shadow: "0 1px 2px rgba(60,40,20,0.10), 0 12px 24px -8px rgba(60,40,20,0.22), 0 40px 80px -20px rgba(60,40,20,0.30)",
};

export const FPS = 30;
export const f = (sec: number) => Math.round(sec * FPS);

export type Line = { file: string; start: number; dur: number; text: string };
export type SceneT = { id: string; start: number; dur: number; lines: Line[] };
export const TL = timeline as { fps: number; total: number; scenes: SceneT[] };
export const scene = (id: string) => TL.scenes.find((s) => s.id === id)!;
/** frame (scene-local) where narration line n starts */
export const lineAt = (sc: SceneT, n: number) => f(sc.lines[n]?.start ?? 0);
export const lineEnd = (sc: SceneT, n: number) => f((sc.lines[n]?.start ?? 0) + (sc.lines[n]?.dur ?? 0));
export const TOTAL = f(TL.total);
