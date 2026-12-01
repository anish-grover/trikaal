"use client";

import clsx from "clsx";
import { Moon, Pause, Play, Search, Sun } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { control, useLive } from "@/lib/store";
import { useTheme } from "./theme";

const NAV = [
  { href: "/", label: "Dashboard" },
  { href: "/signals", label: "Signals" },
  { href: "/screener", label: "Screener" },
  { href: "/journal", label: "Journal" },
  { href: "/bench", label: "Research" },
  { href: "/system", label: "System" },
];

const STATUS: Record<string, { label: string; cls: string }> = {
  open: { label: "Market open", cls: "bg-up" },
  "pre-open": { label: "Pre-open", cls: "bg-warn" },
  closed: { label: "Closed", cls: "bg-ink-3" },
  "post-market": { label: "Post-market", cls: "bg-accent" },
  loading: { label: "Starting", cls: "bg-ink-3" },
};

export default function TopBar() {
  const path = usePathname();
  const live = useLive((s) => s.status?.live);
  const [theme, setTheme] = useTheme();
  const st = STATUS[live?.status ?? "loading"];
  const speeds = [
    { v: 4, l: "0.5×" },
    { v: 2, l: "1×" },
    { v: 1, l: "2×" },
    { v: 0.5, l: "4×" },
  ];
  return (
    <header className="flex h-12 shrink-0 items-center gap-6 border-b border-line bg-bg px-5">
      <nav className="flex h-full items-center gap-5">
        {NAV.map((n) => {
          const active = n.href === "/" ? path === "/" : path.startsWith(n.href);
          return (
            <Link key={n.href} href={n.href} className={clsx("relative flex h-full items-center text-[13px] transition-colors", active ? "font-medium text-accent" : "text-ink-2 hover:text-ink")}>
              {n.label}
              {active && <span className="absolute inset-x-0 bottom-0 h-0.5 bg-accent" />}
            </Link>
          );
        })}
      </nav>
      <div className="ml-auto flex items-center gap-3">
        <button
          onClick={() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", metaKey: true }))}
          className="flex h-8 w-56 items-center gap-2 rounded-md border border-line bg-subtle px-2.5 text-[12px] text-ink-3 hover:border-line-strong"
        >
          <Search size={14} /> Search stocks
          <kbd className="ml-auto rounded border border-line bg-bg px-1 text-[10px]">⌘K</kbd>
        </button>
        <div className="flex items-center gap-1 rounded-md border border-line p-0.5">
          <button onClick={() => control(live?.paused ? "resume" : "pause")} className="grid h-6 w-6 place-items-center rounded text-ink-2 hover:bg-hover" title={live?.paused ? "Resume replay" : "Pause replay"}>
            {live?.paused ? <Play size={12} /> : <Pause size={12} />}
          </button>
          {speeds.map((s) => (
            <button
              key={s.l}
              onClick={() => control("speed", s.v)}
              title="Simulation speed"
              className={clsx("h-6 rounded px-1.5 text-[11px] num", Math.abs((live?.bar_seconds ?? 2) - s.v) < 0.01 ? "bg-hover font-medium text-ink" : "text-ink-3 hover:text-ink")}
            >
              {s.l}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 text-[12px]">
          <span className={clsx("h-1.5 w-1.5 rounded-full", st.cls)} />
          <span className="text-ink-2">{st.label}</span>
          <span className="num font-medium text-ink">{live?.clock ?? "--:--"}</span>
          <span className="num text-ink-3">{live?.session}</span>
        </div>
        <button onClick={() => setTheme(theme === "light" ? "dark" : "light")} className="grid h-8 w-8 place-items-center rounded-md text-ink-2 hover:bg-hover" title="Toggle theme">
          {theme === "light" ? <Moon size={15} /> : <Sun size={15} />}
        </button>
      </div>
    </header>
  );
}
