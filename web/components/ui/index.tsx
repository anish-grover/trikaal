"use client";

import clsx from "clsx";
import { motion } from "motion/react";
import { type ReactNode, useEffect, useRef, useState } from "react";

export function Logo({ size = 22 }: { size?: number }) {
  return (
    <span className="flex items-center gap-2">
      <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
        <rect x="2" y="13" width="5" height="9" rx="1" fill="var(--text-3)" />
        <rect x="9.5" y="7" width="5" height="15" rx="1" fill="var(--text-2)" />
        <rect x="17" y="2" width="5" height="20" rx="1" fill="var(--brand)" />
      </svg>
      <span className="text-[15px] font-semibold tracking-tight text-ink">trikaal</span>
    </span>
  );
}

export function Card({
  title,
  actions,
  children,
  className,
  bodyClass,
}: {
  title?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClass?: string;
}) {
  return (
    <section className={clsx("min-w-0 overflow-hidden rounded-md border border-line bg-bg", className)}>
      {(title || actions) && (
        <header className="flex min-h-11 items-center justify-between gap-3 border-b border-line px-4 py-2">
          <h2 className="text-[13px] font-semibold text-ink">{title}</h2>
          <div className="flex items-center gap-2 text-ink-2">{actions}</div>
        </header>
      )}
      <div className={bodyClass}>{children}</div>
    </section>
  );
}

export function Tabs<T extends string>({ value, onChange, items, id }: { value: T; onChange: (v: T) => void; items: { value: T; label: ReactNode }[]; id: string }) {
  return (
    <div className="flex gap-5 border-b border-line">
      {items.map((it) => (
        <button
          key={it.value}
          onClick={() => onChange(it.value)}
          className={clsx("relative -mb-px py-2.5 text-[13px] transition-colors", value === it.value ? "font-medium text-accent" : "text-ink-2 hover:text-ink")}
        >
          {it.label}
          {value === it.value && <motion.span layoutId={`tab-${id}`} className="absolute inset-x-0 bottom-0 h-0.5 bg-accent" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
        </button>
      ))}
    </div>
  );
}

export function Segmented<T extends string | number>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { value: T; label: ReactNode }[] }) {
  return (
    <div className="inline-flex rounded-md border border-line bg-subtle p-0.5">
      {items.map((it) => (
        <button
          key={String(it.value)}
          onClick={() => onChange(it.value)}
          className={clsx("rounded px-2.5 py-1 text-[12px] transition-colors", value === it.value ? "bg-bg font-medium text-ink shadow-[0_0_0_1px_var(--border)]" : "text-ink-2 hover:text-ink")}
        >
          {it.label}
        </button>
      ))}
    </div>
  );
}

const TONES = {
  neutral: "bg-hover text-ink-2",
  up: "bg-up-weak text-up",
  down: "bg-down-weak text-down",
  accent: "bg-accent-weak text-accent",
  warn: "bg-warn-weak text-warn",
} as const;

export function Badge({ children, tone = "neutral", className }: { children: ReactNode; tone?: keyof typeof TONES; className?: string }) {
  return <span className={clsx("inline-flex items-center rounded px-1.5 py-px text-[11px] font-medium", TONES[tone], className)}>{children}</span>;
}

/** Number that flashes green/red when it ticks, like a broker watchlist. */
export function FlashNum({ value, fmt, className }: { value: number | null | undefined; fmt: (v: number) => string; className?: string }) {
  const prev = useRef<number | null | undefined>(value);
  const [cls, setCls] = useState("");
  const [k, setK] = useState(0);
  useEffect(() => {
    if (prev.current != null && value != null && value !== prev.current) {
      setCls(value > prev.current ? "flash-up" : "flash-down");
      setK((x) => x + 1);
    }
    prev.current = value;
  }, [value]);
  return (
    <span key={k} className={clsx("num rounded-sm px-0.5", cls, className)}>
      {value == null ? "—" : fmt(value)}
    </span>
  );
}

export function Change({ value, suffix = "%", className }: { value: number | null | undefined; suffix?: string; className?: string }) {
  if (value == null || !isFinite(value)) return <span className="text-ink-3">—</span>;
  return (
    <span className={clsx("num", value > 0 ? "text-up" : value < 0 ? "text-down" : "text-ink-2", className)}>
      {value > 0 ? "+" : ""}
      {value.toFixed(2)}
      {suffix}
    </span>
  );
}

/** Groww-style low ─▲─ high range. */
export function RangeBar({ lowLabel, highLabel, low, high, value }: { lowLabel: string; highLabel: string; low: number; high: number; value: number }) {
  const f = high > low ? Math.min(1, Math.max(0, (value - low) / (high - low))) : 0.5;
  return (
    <div>
      <div className="flex justify-between text-[12px] text-ink-2">
        <span>{lowLabel}</span>
        <span>{highLabel}</span>
      </div>
      <div className="num flex justify-between text-[13px] font-medium">
        <span>{low.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</span>
        <span>{high.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</span>
      </div>
      <div className="relative mt-2 h-1 rounded-full bg-line">
        <div className="absolute inset-y-0 left-0 rounded-full bg-up" style={{ width: `${f * 100}%` }} />
        <span className="absolute -top-[7px] -translate-x-1/2 text-[9px] leading-none text-ink" style={{ left: `${f * 100}%` }}>
          ▼
        </span>
      </div>
    </div>
  );
}

/** Probability with its confidence band: band = light track, point = dark tick. */
export function ProbBar({ p, band, width = 90 }: { p: number; band?: [number, number]; width?: number }) {
  return (
    <div className="flex items-center gap-2">
      <span className={clsx("num w-9 text-right font-medium", p >= 0.6 ? "text-up" : p < 0.45 ? "text-down" : "text-ink")}>{(p * 100).toFixed(0)}%</span>
      <div className="relative h-1.5 rounded-full bg-hover" style={{ width }}>
        {band && <div className="absolute inset-y-0 rounded-full bg-accent/25" style={{ left: `${band[0] * 100}%`, width: `${(band[1] - band[0]) * 100}%` }} />}
        <div className="absolute -top-0.5 h-2.5 w-0.5 rounded bg-ink" style={{ left: `${p * 100}%` }} />
      </div>
    </div>
  );
}

export function Sparkline({ data, w = 80, h = 24, color }: { data: number[]; w?: number; h?: number; color?: string }) {
  if (data.length < 2) return <svg width={w} height={h} />;
  const lo = Math.min(...data),
    hi = Math.max(...data);
  const c = color ?? (data[data.length - 1] >= data[0] ? "var(--up)" : "var(--down)");
  const d = data.map((v, i) => `${i ? "L" : "M"}${((i / (data.length - 1)) * w).toFixed(1)},${(h - 2 - ((v - lo) / (hi - lo || 1)) * (h - 4)).toFixed(1)}`).join("");
  return (
    <svg width={w} height={h}>
      <path d={d} fill="none" stroke={c} strokeWidth={1.3} />
    </svg>
  );
}

export function KV({ rows, cols = 2 }: { rows: [ReactNode, ReactNode][]; cols?: 1 | 2 }) {
  const half = Math.ceil(rows.length / cols);
  const groups = cols === 2 ? [rows.slice(0, half), rows.slice(half)] : [rows];
  return (
    <div className={clsx("grid gap-x-10", cols === 2 && "md:grid-cols-2")}>
      {groups.map((g, gi) => (
        <dl key={gi} className={clsx(gi === 1 && "md:border-l md:border-line md:pl-10")}>
          {g.map(([k, v], i) => (
            <div key={i} className="flex items-center justify-between py-2 text-[13px]">
              <dt className="text-ink-2">{k}</dt>
              <dd className="num font-medium text-ink">{v}</dd>
            </div>
          ))}
        </dl>
      ))}
    </div>
  );
}

export function Stat({ label, value, sub, className }: { label: ReactNode; value: ReactNode; sub?: ReactNode; className?: string }) {
  return (
    <div className={className}>
      <div className="text-[12px] text-ink-2">{label}</div>
      <div className="num mt-0.5 text-[20px] font-semibold leading-tight text-ink">{value}</div>
      {sub && <div className="mt-0.5 text-[12px] text-ink-3">{sub}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={clsx("skeleton", className)} />;
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="px-4 py-10 text-center text-[13px] text-ink-3">{children}</div>;
}

export function Th({ children, right, className }: { children?: ReactNode; right?: boolean; className?: string }) {
  return <th className={clsx("whitespace-nowrap px-3 py-2 text-[12px] font-medium text-ink-2", right ? "text-right" : "text-left", className)}>{children}</th>;
}
export function Td({ children, right, className }: { children?: ReactNode; right?: boolean; className?: string }) {
  return <td className={clsx("whitespace-nowrap px-3 py-2", right && "num text-right", className)}>{children}</td>;
}
