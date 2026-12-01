"use client";

import { useEffect, useState } from "react";
import { openSignal } from "@/components/layout/SignalDrawer";
import { Badge, Card, Empty, Sparkline, Stat, Td, Th } from "@/components/ui";
import { num, pct, TF_LABEL } from "@/lib/format";
import { api, useLive } from "@/lib/store";

const OUTCOME = { target: { label: "Target hit", tone: "up" }, stop: { label: "Stopped out", tone: "down" }, time: { label: "Timed out", tone: "neutral" } } as const;

export default function Journal() {
  const summary = useLive((s) => s.journal);
  const barSeq = useLive((s) => s.barSeq);
  const [data, setData] = useState<any>(null);
  useEffect(() => {
    api("/v1/journal?limit=200").then(setData).catch(() => {});
  }, [Math.floor(barSeq / 3)]);
  const s = summary ?? data?.summary;
  const avgRet = data?.closed?.length ? data.closed.reduce((a: number, t: any) => a + t.ret, 0) / data.closed.length : null;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-[20px] font-semibold">Paper journal</h1>
        <p className="text-[13px] text-ink-2">Every alert is paper-traded at the next bar&apos;s open and closed automatically at its target, its stop or its time limit. No orders are placed.</p>
      </div>
      <Card bodyClass="grid grid-cols-2 gap-6 px-5 py-4 md:grid-cols-5">
        <Stat label="Closed trades" value={s?.closed ?? 0} sub={`${s?.open ?? 0} open`} />
        <Stat label="Hit rate" value={pct(s?.hit_rate)} sub={s ? `90% CI ${pct(s.ci[0], 0)}–${pct(s.ci[1], 0)}` : ""} />
        <Stat label="Average return per trade" value={avgRet == null ? "—" : `${avgRet >= 0 ? "+" : ""}${(avgRet * 100).toFixed(2)}%`} sub="before costs" />
        <Stat label="Band coverage" value={pct(s?.aci?.intraday_coverage)} sub="target 90% (adaptive)" />
        <div>
          <div className="text-[12px] text-ink-2">Equity, 10% per trade</div>
          <div className="mt-2">
            <Sparkline data={s?.equity?.length ? s.equity : [1, 1]} w={180} h={36} />
          </div>
        </div>
      </Card>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card title="By timeframe">
          <table className="w-full text-[13px]">
            <thead className="border-b border-line bg-subtle">
              <tr>
                <Th>Timeframe</Th>
                <Th right>Trades</Th>
                <Th right>Predicted</Th>
                <Th right>Realised</Th>
                <Th right>90% interval</Th>
                <Th right>Avg return</Th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(s?.by_tf ?? {}).map(([tf, v]: any) => (
                <tr key={tf} className="border-b border-line last:border-0">
                  <Td>{TF_LABEL[tf]}</Td>
                  <Td right>{v.n}</Td>
                  <Td right>{pct(v.avg_p)}</Td>
                  <Td right className="font-medium">
                    {pct(v.hit_rate)}
                  </Td>
                  <Td right className="text-ink-3">
                    {v.n ? `${pct(v.ci[0], 0)}–${pct(v.ci[1], 0)}` : "—"}
                  </Td>
                  <Td right className={v.avg_ret == null ? "" : v.avg_ret >= 0 ? "text-up" : "text-down"}>
                    {v.avg_ret == null ? "—" : `${(v.avg_ret * 100).toFixed(2)}%`}
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <Card title="Calibration" actions={<span className="text-[12px]">target: within 5 points per bucket</span>}>
          {s?.calibration?.length ? (
            <table className="w-full text-[13px]">
              <thead className="border-b border-line bg-subtle">
                <tr>
                  <Th>Predicted bucket</Th>
                  <Th right>Trades</Th>
                  <Th right>Mean predicted</Th>
                  <Th right>Realised</Th>
                  <Th right>Gap</Th>
                </tr>
              </thead>
              <tbody>
                {s.calibration.map((c: any) => {
                  const gap = (c.real - c.pred) * 100;
                  return (
                    <tr key={c.bin} className="border-b border-line last:border-0">
                      <Td className="num">{c.bin}</Td>
                      <Td right>{c.n}</Td>
                      <Td right>{pct(c.pred)}</Td>
                      <Td right>{pct(c.real)}</Td>
                      <Td right className={Math.abs(gap) <= 5 ? "text-up" : "text-warn"}>
                        {gap >= 0 ? "+" : ""}
                        {gap.toFixed(1)} pts
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <Empty>Calibration appears once trades resolve.</Empty>
          )}
        </Card>
      </div>

      <Card title="Closed trades">
        {data?.closed?.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead className="border-b border-line bg-subtle">
                <tr>
                  <Th>Closed</Th>
                  <Th>Stock</Th>
                  <Th>Timeframe</Th>
                  <Th right>P(success)</Th>
                  <Th right>Entry</Th>
                  <Th right>Exit</Th>
                  <Th right>Return</Th>
                  <Th right>Bars held</Th>
                  <Th right>Outcome</Th>
                </tr>
              </thead>
              <tbody className="zebra">
                {data.closed.map((t: any) => {
                  const o = OUTCOME[t.outcome as keyof typeof OUTCOME];
                  return (
                    <tr key={t.signal_id} onClick={() => openSignal(t.signal_id)} className="cursor-pointer hover:!bg-hover">
                      <Td className="num text-ink-2">{t.closed?.slice(5, 16).replace("T", " ")}</Td>
                      <Td className="font-medium">{t.symbol}</Td>
                      <Td>{TF_LABEL[t.tf]}</Td>
                      <Td right>{pct(t.p, 0)}</Td>
                      <Td right>{num(t.entry)}</Td>
                      <Td right>{num(t.exit)}</Td>
                      <Td right className={t.ret >= 0 ? "text-up" : "text-down"}>
                        {t.ret >= 0 ? "+" : ""}
                        {(t.ret * 100).toFixed(2)}%
                      </Td>
                      <Td right>{t.bars}</Td>
                      <Td right>
                        <Badge tone={o.tone}>{o.label}</Badge>
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty>No closed trades yet.</Empty>
        )}
      </Card>
    </div>
  );
}
