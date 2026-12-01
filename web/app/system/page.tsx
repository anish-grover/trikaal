"use client";

import clsx from "clsx";
import { Pause, Play } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Badge, Card, KV, Segmented, Td, Th } from "@/components/ui";
import { LEVEL_CLASS } from "@/lib/format";
import { useLive } from "@/lib/store";
import type { LogRec } from "@/lib/types";

const GROUPS: Record<string, string[]> = {
  all: [],
  pipeline: ["ingest", "candles", "pipeline", "features", "pit", "live"],
  signals: ["rules", "alerts", "model", "screener"],
  journal: ["journal"],
  research: ["lake", "bench", "stats", "leakage", "build"],
};

const STAGES = [
  { k: "candles", label: "Tick aggregation → 5m/15m/1h bars" },
  { k: "features", label: "Incremental features (SMA, ATR, RVOL)" },
  { k: "model", label: "Meta-label + rank scoring" },
  { k: "conformal_rank", label: "Confidence band + paper journal" },
  { k: "fanout", label: "Publish to API / WebSocket" },
  { k: "total", label: "Total per bar close" },
];

const COMPONENTS: [string, "Live" | "Stand-in" | "Planned", string][] = [
  ["Market data feed", "Stand-in", "Simulated ticks; broker WebSocket adapter next"],
  ["Candle builder (5m / 15m / 1h / 1D)", "Live", "Per-symbol tick accumulators"],
  ["Point-in-time lake (Parquet)", "Live", "known_time on every row"],
  ["Feature engine", "Live", "Same code for replay and live"],
  ["Ranking model", "Stand-in", "Trikaal-Net-lite (GBDT + MLP); full Trikaal-Net in Phase 2"],
  ["Meta-label model + confidence band", "Live", "Adaptive conformal band"],
  ["Paper journal", "Live", "Auto-resolves target / stop / time"],
  ["Explanations", "Stand-in", "Template text; LLM analyst agents in Phase 3"],
  ["Alerts: Telegram / email", "Planned", ""],
  ["Order hand-off (OpenAlgo)", "Planned", "Off by design in v1"],
];

export default function SystemPage() {
  const logs = useLive((s) => s.logs);
  const lat = useLive((s) => s.latency);
  const live = useLive((s) => s.status?.live);
  const connected = useLive((s) => s.connected);
  const [group, setGroup] = useState("all");
  const [q, setQ] = useState("");
  const [debug, setDebug] = useState(false);
  const [frozen, setFrozen] = useState<LogRec[] | null>(null);
  const box = useRef<HTMLDivElement>(null);

  const view = useMemo(() => {
    const mods = GROUPS[group];
    return (frozen ?? logs)
      .filter((l) => (debug || l.level !== "DEBUG") && (!mods.length || mods.includes(l.module)) && (!q || `${l.module} ${l.msg}`.toLowerCase().includes(q.toLowerCase())))
      .slice(-400);
  }, [logs, frozen, group, q, debug]);

  useEffect(() => {
    if (!frozen && box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [view, frozen]);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-[20px] font-semibold">System</h1>
        <p className="text-[13px] text-ink-2">Backend logs, pipeline latency and component status, streamed live from the API.</p>
      </div>

      <Card
        title="Backend logs"
        actions={
          <div className="flex items-center gap-2">
            <Segmented
              value={group}
              onChange={setGroup}
              items={Object.keys(GROUPS).map((g) => ({ value: g, label: g[0].toUpperCase() + g.slice(1) }))}
            />
            <label className="flex items-center gap-1.5 text-[12px]">
              <input type="checkbox" checked={debug} onChange={(e) => setDebug(e.target.checked)} className="accent-[var(--accent)]" />
              Debug
            </label>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter" className="h-8 w-40 rounded-md border border-line bg-bg px-2 text-[12px] text-ink outline-none focus:border-accent" />
            <button onClick={() => setFrozen((f) => (f ? null : logs))} className="flex h-8 items-center gap-1.5 rounded-md border border-line px-2.5 text-[12px] text-ink hover:bg-hover">
              {frozen ? <Play size={12} /> : <Pause size={12} />}
              {frozen ? "Resume" : "Pause"}
            </button>
          </div>
        }
      >
        <div ref={box} className="h-[440px] overflow-y-auto bg-subtle font-mono text-[12px] leading-[1.7]">
          <table className="w-full">
            <tbody>
              {view.map((l) => (
                <tr key={l.seq} className="align-top hover:bg-hover">
                  <td className="whitespace-nowrap pl-4 pr-3 text-ink-3">{l.ts.slice(11, 23)}</td>
                  <td className={clsx("w-14 pr-3 text-[11px] font-medium", LEVEL_CLASS[l.level])}>{l.level}</td>
                  <td className="w-24 whitespace-nowrap pr-3 text-ink-2">{l.module}</td>
                  <td className={clsx("pr-4", l.level === "DEBUG" ? "text-ink-3" : "text-ink")}>{l.msg}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between border-t border-line px-4 py-2 text-[12px] text-ink-3">
          <span>{view.length} lines shown</span>
          <span>{frozen ? "Paused" : "Following live output"}</span>
        </div>
      </Card>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card title="Pipeline latency per bar close" actions={<span className="text-[12px]">{lat?.bars ?? 0} bars measured</span>}>
          <table className="w-full text-[13px]">
            <thead className="border-b border-line bg-subtle">
              <tr>
                <Th>Stage</Th>
                <Th right>p50</Th>
                <Th right>p95</Th>
                <Th right>Budget</Th>
                <Th right>Status</Th>
              </tr>
            </thead>
            <tbody>
              {STAGES.map((s) => {
                const st = lat?.stages?.[s.k];
                const ok = st && st.budget ? st.p95 <= st.budget : null;
                return (
                  <tr key={s.k} className={clsx("border-b border-line last:border-0", s.k === "total" && "font-semibold")}>
                    <Td>{s.label}</Td>
                    <Td right>{st ? `${st.p50.toFixed(1)} ms` : "—"}</Td>
                    <Td right>{st ? `${st.p95.toFixed(1)} ms` : "—"}</Td>
                    <Td right className="text-ink-2">
                      {st?.budget ? `${st.budget.toLocaleString("en-IN")} ms` : "—"}
                    </Td>
                    <Td right>{ok == null ? "" : ok ? <Badge tone="up">Within</Badge> : <Badge tone="down">Over</Badge>}</Td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="border-t border-line px-4 py-2.5 text-[12px] text-ink-3">The product requirement is an alert within 3 seconds of a candle close for all 500 stocks (p95).</p>
        </Card>
        <Card title="Components">
          <table className="w-full text-[13px]">
            <tbody>
              {COMPONENTS.map(([name, st, note]) => (
                <tr key={name} className="border-b border-line last:border-0">
                  <Td>
                    <div>{name}</div>
                    {note && <div className="text-[11px] text-ink-3">{note}</div>}
                  </Td>
                  <Td right>
                    <Badge tone={st === "Live" ? "up" : st === "Stand-in" ? "warn" : "neutral"}>{st}</Badge>
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="border-t border-line px-4 py-2">
            <KV
              cols={1}
              rows={[
                ["Connection", connected ? "Connected" : "Reconnecting"],
                ["Session", `${live?.session ?? "—"} · ${live?.status ?? ""}`],
                ["Data snapshot", live?.versions?.data],
                ["Feature set", live?.versions?.features],
                ["Model", live?.versions?.model],
                ["Ticks processed", live?.ticks_total?.toLocaleString("en-IN")],
              ]}
            />
          </div>
        </Card>
      </div>
    </div>
  );
}
