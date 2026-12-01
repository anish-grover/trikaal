"use client";

import clsx from "clsx";
import { openSignal } from "@/components/layout/SignalDrawer";
import { Badge, Empty, ProbBar, Td, Th } from "@/components/ui";
import { num, TF_LABEL, time } from "@/lib/format";
import type { Signal } from "@/lib/types";

export default function SignalsTable({ rows, compact = false, highlight }: { rows: Signal[]; compact?: boolean; highlight?: Set<string> }) {
  if (!rows.length) return <Empty>No signals match. New crosses appear here as candles close.</Empty>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-[13px]">
        <thead className="border-b border-line bg-subtle">
          <tr>
            <Th>Time</Th>
            <Th>Stock</Th>
            <Th>Signal</Th>
            <Th right>Price</Th>
            <Th right>RVOL</Th>
            {!compact && <Th right>Quality</Th>}
            <Th>P(success)</Th>
            <Th right>Rank</Th>
            {!compact && <Th right>Stop</Th>}
            {!compact && <Th right>Target</Th>}
            <Th right>Status</Th>
          </tr>
        </thead>
        <tbody>
          {rows.map((s) => (
            <tr
              key={s.signal_id}
              onClick={() => openSignal(s.signal_id)}
              className={clsx("cursor-pointer border-b border-line last:border-0 hover:bg-hover", highlight?.has(s.signal_id) && "row-in")}
            >
              <Td className="num text-ink-2">{s.tf === "1d" ? s.ts.slice(5, 10) : time(s.ts)}</Td>
              <Td>
                <div className="font-medium">{s.symbol}</div>
                {!compact && <div className="text-[11px] text-ink-3">{s.sector}</div>}
              </Td>
              <Td>
                <span className="text-ink">SMA {s.pair.replace("x", "/")} ↑</span> <span className="text-ink-3">{TF_LABEL[s.tf]}</span>
              </Td>
              <Td right>{num(s.price)}</Td>
              <Td right className={s.rvol >= 1.5 ? "text-ink" : "text-ink-3"}>
                {s.rvol.toFixed(1)}×
              </Td>
              {!compact && (
                <Td right className={s.quality_pass ? "text-ink" : "text-ink-3"}>
                  {s.checks_passed}/7
                </Td>
              )}
              <Td>
                <ProbBar p={s.p_success} band={s.p_band} width={compact ? 60 : 80} />
              </Td>
              <Td right>{Math.round(s.score * 100)}</Td>
              {!compact && <Td right className="text-down">{num(s.stop)}</Td>}
              {!compact && <Td right className="text-up">{num(s.target)}</Td>}
              <Td right>{s.kind === "alert" ? <Badge tone="accent">Alert</Badge> : <Badge>Watch</Badge>}</Td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
