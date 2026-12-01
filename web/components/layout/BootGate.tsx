"use client";

import clsx from "clsx";
import { Check } from "lucide-react";
import { useMemo } from "react";
import { Logo } from "@/components/ui";
import { useLive } from "@/lib/store";

const LABEL: Record<string, string> = {
  lake: "Build point-in-time data lake",
  features: "Compute features",
  audit: "Run leakage audit",
  store: "Write feature store",
  bench: "Run NIFTY500-PiT Bench",
  export: "Export production model",
  ready: "Start live engine",
};

export default function BootGate({ connected }: { connected: boolean }) {
  const status = useLive((s) => s.status);
  const allLogs = useLive((s) => s.logs);
  const logs = useMemo(() => allLogs.filter((l) => l.level !== "DEBUG").slice(-8), [allLogs]);
  const stages = status?.stages ?? Object.keys(LABEL);
  const phase = status?.boot.phase;
  const cur = phase === "engine" ? stages.length - 1 : Math.max(0, stages.indexOf(status?.build.stage ?? "lake"));
  return (
    <div className="flex min-h-screen items-center justify-center bg-subtle p-6">
      <div className="w-[520px] rounded-md border border-line bg-bg">
        <div className="border-b border-line px-6 py-5">
          <Logo size={24} />
          <p className="mt-3 text-[13px] text-ink-2">
            {!connected && !status ? "Waiting for the Trikaal API on localhost:8000…" : "Starting up. The first run builds the data lake and benchmark (about 4 minutes); later starts take seconds."}
          </p>
        </div>
        <ol className="px-6 py-4">
          {stages.map((s, i) => {
            const done = i < cur;
            const active = i === cur && status != null;
            return (
              <li key={s} className="flex items-center gap-3 py-1.5 text-[13px]">
                <span className={clsx("grid h-4 w-4 place-items-center rounded-full border", done ? "border-up bg-up text-white" : active ? "border-accent" : "border-line-strong")}>
                  {done ? <Check size={10} strokeWidth={3} /> : active ? <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" /> : null}
                </span>
                <span className={done ? "text-ink" : active ? "font-medium text-ink" : "text-ink-3"}>{LABEL[s] ?? s}</span>
              </li>
            );
          })}
        </ol>
        <div className="border-t border-line bg-subtle px-6 py-3 font-mono text-[11px] leading-5 text-ink-2">
          {logs.length === 0 ? <div className="text-ink-3">no log output yet</div> : logs.map((l) => <div key={l.seq} className="truncate">[{l.module}] {l.msg}</div>)}
          {status?.boot.error && <div className="text-down">{status.boot.error}</div>}
        </div>
      </div>
    </div>
  );
}
