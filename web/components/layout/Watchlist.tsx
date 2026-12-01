"use client";

import clsx from "clsx";
import { Search } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Change, FlashNum, Logo } from "@/components/ui";
import { num } from "@/lib/format";
import { api, useLive } from "@/lib/store";

type Tab = "alerts" | "quality" | "all";

function IndexCell({ label, value, chg }: { label: string; value: string; chg?: number }) {
  return (
    <div className="flex items-baseline gap-1.5 text-[12px]">
      <span className="font-medium text-ink-2">{label}</span>
      <span className="num text-ink">{value}</span>
      {chg != null && <Change value={chg} className="text-[11px]" />}
    </div>
  );
}

/** Kite-style left column: index strip, search, and the 500-stock watchlist. */
export default function Watchlist() {
  const symbols = useLive((s) => s.symbols);
  const names = useLive((s) => s.names);
  const quotes = useLive((s) => s.quotes);
  const regime = useLive((s) => s.regime);
  const signals = useLive((s) => s.signals);
  const path = usePathname();
  const [tab, setTab] = useState<Tab>("alerts");
  const [q, setQ] = useState("");
  const [quality, setQuality] = useState<Set<string>>(new Set());

  useEffect(() => {
    api("/v1/screener")
      .then((d) => setQuality(new Set(d.rows.filter((r: any) => r.quality_pass).map((r: any) => r.symbol))))
      .catch(() => {});
  }, []);

  const idx = useMemo(() => Object.fromEntries(symbols.map((s, i) => [s, i])), [symbols]);
  const alertSyms = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const s of signals) if (s.kind === "alert" && !seen.has(s.symbol)) (seen.add(s.symbol), out.push(s.symbol));
    return out;
  }, [signals]);

  const list = useMemo(() => {
    const base = tab === "alerts" ? alertSyms : tab === "quality" ? symbols.filter((s) => quality.has(s)) : symbols;
    const ql = q.trim().toLowerCase();
    const src = ql ? symbols : base;
    return src.filter((s) => !ql || s.toLowerCase().includes(ql) || names[idx[s]]?.toLowerCase().includes(ql)).slice(0, 500);
  }, [tab, alertSyms, symbols, quality, q, names, idx]);

  return (
    <aside className="flex w-[330px] shrink-0 flex-col border-r border-line bg-bg">
      <div className="flex h-12 shrink-0 items-center justify-between border-b border-line px-4">
        <Link href="/">
          <Logo />
        </Link>
        <span className="rounded bg-warn-weak px-1.5 py-px text-[10px] font-medium text-warn" title="Simulated NSE-like market with invented tickers">
          SIMULATED
        </span>
      </div>
      <div className="flex shrink-0 items-center gap-4 border-b border-line px-4 py-2">
        <IndexCell label="SIM 500" value={regime ? num(regime.level, 2) : "—"} chg={regime?.chg_pct} />
        <IndexCell label="VIX*" value={regime ? regime.vix.toFixed(2) : "—"} />
      </div>
      <div className="shrink-0 border-b border-line px-3 py-2">
        <label className="flex h-8 items-center gap-2 rounded-md bg-subtle px-2.5 text-[12px] text-ink-3 focus-within:ring-1 focus-within:ring-accent">
          <Search size={14} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search eg: symbol or company" className="w-full bg-transparent text-ink outline-none placeholder:text-ink-3" />
        </label>
      </div>
      <div className="flex shrink-0 border-b border-line text-[12px]">
        {(
          [
            ["alerts", `Alerts ${alertSyms.length}`],
            ["quality", `Quality ${quality.size}`],
            ["all", `All ${symbols.length}`],
          ] as [Tab, string][]
        ).map(([t, l]) => (
          <button key={t} onClick={() => setTab(t)} className={clsx("flex-1 py-2 transition-colors", tab === t ? "border-b-2 border-accent font-medium text-accent" : "border-b-2 border-transparent text-ink-2 hover:text-ink")}>
            {l}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {list.length === 0 && <div className="px-4 py-8 text-center text-[12px] text-ink-3">{tab === "alerts" ? "No alerts yet this session." : "No matches."}</div>}
        {list.map((s) => {
          const i = idx[s];
          const chg = quotes?.chg[i] ?? 0;
          const px = quotes?.px[i];
          const active = path === `/stock/${s}`;
          return (
            <Link key={s} href={`/stock/${s}`} className={clsx("group flex h-10 items-center gap-2 border-b border-line/60 px-4 text-[13px] hover:bg-hover", active && "bg-active")}>
              <div className="min-w-0 flex-1">
                <div className={clsx("truncate font-medium", chg > 0 ? "text-up" : chg < 0 ? "text-down" : "text-ink")}>{s}</div>
              </div>
              {quality.has(s) && <span className="text-[10px] text-ink-3" title="Passes the quality preset">Q</span>}
              <Change value={chg} className="w-16 text-right text-[12px]" />
              <span className={clsx("w-3 text-[10px]", chg >= 0 ? "text-up" : "text-down")}>{chg >= 0 ? "▲" : "▼"}</span>
              <FlashNum value={px} fmt={(v) => num(v, 2)} className={clsx("w-20 text-right", chg > 0 ? "text-up" : chg < 0 ? "text-down" : "text-ink")} />
            </Link>
          );
        })}
      </div>
    </aside>
  );
}
