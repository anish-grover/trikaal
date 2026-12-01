"use client";

import clsx from "clsx";
import Link from "next/link";
import { useLive } from "@/lib/store";

/** Thin footer: connection, data version, the latest backend log line, pipeline latency. */
export default function StatusBar() {
  const connected = useLive((s) => s.connected);
  const last = useLive((s) => {
    for (let i = s.logs.length - 1; i >= 0; i--) if (s.logs[i].level !== "DEBUG") return s.logs[i];
    return null;
  });
  const lat = useLive((s) => s.latency?.stages?.total);
  const live = useLive((s) => s.status?.live);
  return (
    <footer className="flex h-7 shrink-0 items-center gap-4 border-t border-line bg-bg px-4 text-[11px] text-ink-2">
      <span className="flex items-center gap-1.5">
        <span className={clsx("h-1.5 w-1.5 rounded-full", connected ? "bg-up" : "bg-down")} />
        {connected ? "Connected" : "Reconnecting"}
      </span>
      <span className="text-ink-3">{live?.versions?.data}</span>
      <span className="text-ink-3">model {live?.versions?.model}</span>
      <Link href="/system" className="min-w-0 flex-1 truncate font-mono text-[11px] text-ink-3 hover:text-ink" title="Open system logs">
        {last ? `${last.ts.slice(11, 19)}  [${last.module}]  ${last.msg}` : ""}
      </Link>
      {lat && (
        <span className="num">
          bar latency p95 <span className="font-medium text-ink">{lat.p95.toFixed(0)} ms</span>
        </span>
      )}
    </footer>
  );
}
