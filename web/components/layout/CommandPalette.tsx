"use client";

import clsx from "clsx";
import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useLive } from "@/lib/store";

const PAGES = [
  { label: "Dashboard", href: "/" },
  { label: "Signals", href: "/signals" },
  { label: "Screener", href: "/screener" },
  { label: "Journal", href: "/journal" },
  { label: "Research · NIFTY500-PiT Bench", href: "/bench" },
  { label: "System · logs and pipeline", href: "/system" },
];

export default function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const symbols = useLive((s) => s.symbols);
  const names = useLive((s) => s.names);
  const router = useRouter();

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
        setQ("");
        setSel(0);
      }
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  const results = useMemo(() => {
    const ql = q.toLowerCase();
    const stocks = q
      ? symbols
          .map((s, i) => ({ label: s, sub: names[i], href: `/stock/${s}` }))
          .filter((x) => x.label.toLowerCase().includes(ql) || x.sub?.toLowerCase().includes(ql))
          .slice(0, 8)
      : [];
    const pages = PAGES.filter((p) => p.label.toLowerCase().includes(ql)).map((p) => ({ ...p, sub: "Page" }));
    return [...stocks, ...pages];
  }, [q, symbols, names]);

  if (!open) return null;
  const go = (href: string) => {
    setOpen(false);
    router.push(href);
  };
  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center bg-black/25 pt-[14vh]" onClick={() => setOpen(false)}>
      <div className="w-[540px] overflow-hidden rounded-md border border-line bg-bg shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 border-b border-line px-3">
          <Search size={15} className="text-ink-3" />
          <input
            autoFocus
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setSel(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") setSel((s) => Math.min(s + 1, results.length - 1));
              if (e.key === "ArrowUp") setSel((s) => Math.max(s - 1, 0));
              if (e.key === "Enter" && results[sel]) go(results[sel].href);
            }}
            placeholder="Search a stock or jump to a page"
            className="h-11 flex-1 bg-transparent text-[14px] outline-none placeholder:text-ink-3"
          />
        </div>
        <ul className="max-h-80 overflow-y-auto py-1">
          {results.map((r, i) => (
            <li key={r.href}>
              <button onMouseEnter={() => setSel(i)} onClick={() => go(r.href)} className={clsx("flex w-full items-center justify-between px-4 py-2 text-left text-[13px]", i === sel && "bg-hover")}>
                <span className="font-medium">{r.label}</span>
                <span className="text-[12px] text-ink-3">{r.sub}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
