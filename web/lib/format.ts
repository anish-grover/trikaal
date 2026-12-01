export const pct = (x: number | null | undefined, nd = 1) =>
  x == null || !isFinite(x) ? "—" : `${(x * 100).toFixed(nd)}%`;
export const spct = (x: number | null | undefined, nd = 2) =>
  x == null || !isFinite(x) ? "—" : `${x > 0 ? "+" : ""}${x.toFixed(nd)}%`;
export const num = (x: number | null | undefined, nd = 2) =>
  x == null || !isFinite(x) ? "—" : x.toLocaleString("en-IN", { maximumFractionDigits: nd, minimumFractionDigits: nd });
export const inr = (x: number | null | undefined, nd = 2) => (x == null || !isFinite(x) ? "—" : `₹${num(x, nd)}`);
export const signed = (x: number | null | undefined, nd = 4) =>
  x == null || !isFinite(x) ? "—" : `${x > 0 ? "+" : ""}${x.toFixed(nd)}`;
export const dirClass = (x: number | null | undefined) => (x == null || x === 0 ? "text-ink-2" : x > 0 ? "text-up" : "text-down");
export const time = (iso: string) => iso.slice(11, 16);

/** Indian grouping for large numbers: 1,23,45,678 → 1.23 Cr */
export function compactInr(x: number | null | undefined) {
  if (x == null || !isFinite(x)) return "—";
  if (Math.abs(x) >= 1e7) return `₹${(x / 1e7).toLocaleString("en-IN", { maximumFractionDigits: 0 })} Cr`;
  if (Math.abs(x) >= 1e5) return `₹${(x / 1e5).toFixed(2)} L`;
  return `₹${num(x, 0)}`;
}

export const TF_LABEL: Record<string, string> = { "5m": "5m", "15m": "15m", "1h": "1H", "1d": "1D" };

export const LEVEL_CLASS: Record<string, string> = {
  OK: "text-up",
  WARN: "text-warn",
  ERROR: "text-down",
  INFO: "text-ink-2",
  DEBUG: "text-ink-3",
};
