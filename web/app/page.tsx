"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import SignalsTable from "@/components/market/SignalsTable";
import { Badge, Card, Change, FlashNum, Segmented, Stat, Td, Th } from "@/components/ui";
import { num, pct } from "@/lib/format";
import { useLive } from "@/lib/store";

const REGIME_TONE = { "RISK-ON": "up", "RISK-OFF": "down", NEUTRAL: "warn" } as const;
const REGIME_LABEL = { "RISK-ON": "Risk-on", "RISK-OFF": "Risk-off", NEUTRAL: "Neutral" } as const;

export default function Dashboard() {
  const r = useLive((s) => s.regime);
  const f = useLive((s) => s.funnel);
  const live = useLive((s) => s.status?.live);
  const signals = useLive((s) => s.signals);
  const [mv, setMv] = useState<"gainers" | "losers">("gainers");
  const alerts = useMemo(() => signals.filter((s) => s.kind === "alert").slice(0, 10), [signals]);
  const maxSec = Math.max(...(r?.sectors.map((s) => Math.abs(s.chg)) ?? [1]), 0.01);
  const card = live?.meta_card;
  const steps = f
    ? [
        { label: "Nifty 500 members (point-in-time)", v: f.universe },
        { label: "Pass the quality preset", v: f.quality },
        { label: "…and in a daily uptrend (SMA 50 > 200)", v: f.uptrend },
        { label: "SMA crosses detected today", v: f.triggers_today },
        { label: "Volume-confirmed alerts today", v: f.alerts_today },
      ]
    : [];

  return (
    <div className="space-y-5">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-[20px] font-semibold">Market overview</h1>
          <p className="text-[13px] text-ink-2">
            Session {live?.session} · data as of {live?.clock} IST
          </p>
        </div>
        {r && <Badge tone={REGIME_TONE[r.label]}>Regime: {REGIME_LABEL[r.label]}</Badge>}
      </div>

      <Card bodyClass="grid grid-cols-2 gap-6 px-5 py-4 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="SIM 500 (equal weight)" value={<FlashNum value={r?.level} fmt={(v) => num(v, 2)} />} sub={<Change value={r?.chg_pct} />} />
        <Stat
          label="Advances / declines"
          value={
            <span>
              <span className="text-up">{r?.adv ?? "—"}</span>
              <span className="text-ink-3"> / </span>
              <span className="text-down">{r?.dec ?? "—"}</span>
            </span>
          }
          sub={
            <span className="mt-1 flex h-1 overflow-hidden rounded-full">
              <span className="bg-up" style={{ flex: r?.adv ?? 1 }} />
              <span className="bg-down" style={{ flex: r?.dec ?? 1 }} />
            </span>
          }
        />
        <Stat label="Above 200-day average" value={pct(r?.breadth200, 0)} sub="share of members" />
        <Stat label="Volatility index*" value={r ? r.vix.toFixed(2) : "—"} sub="realised, annualised" />
        <Stat label="Index vs 200-DMA" value={<Change value={r ? r.trend * 100 : null} />} sub="trend filter" />
        <Stat label="Alerts today" value={f?.alerts_today ?? "—"} sub={`${f?.open ?? 0} open paper trades`} />
      </Card>

      <div className="grid gap-5 xl:grid-cols-3">
        <div className="space-y-5 xl:col-span-2">
          <Card
            title="Today's alerts"
            actions={
              <Link href="/signals" className="text-[12px] text-accent hover:underline">
                View all signals
              </Link>
            }
          >
            <SignalsTable rows={alerts} compact />
          </Card>

          <Card title="Sector performance">
            <table className="w-full text-[13px]">
              <thead className="border-b border-line bg-subtle">
                <tr>
                  <Th>Sector</Th>
                  <Th right>Change</Th>
                  <Th className="w-1/2" />
                </tr>
              </thead>
              <tbody>
                {r?.sectors.map((s) => (
                  <tr key={s.sector} className="border-b border-line last:border-0">
                    <Td>{s.sector}</Td>
                    <Td right>
                      <Change value={s.chg} />
                    </Td>
                    <Td>
                      <div className="relative h-1.5 rounded-full bg-hover">
                        <div className="absolute left-1/2 top-0 h-full w-px bg-line-strong" />
                        <div className={s.chg >= 0 ? "absolute inset-y-0 left-1/2 rounded-r-full bg-up" : "absolute inset-y-0 right-1/2 rounded-l-full bg-down"} style={{ width: `${(Math.abs(s.chg) / maxSec) * 50}%` }} />
                      </div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>

        <div className="space-y-5">
          <Card title="Top movers" actions={<Segmented value={mv} onChange={setMv} items={[{ value: "gainers", label: "Gainers" }, { value: "losers", label: "Losers" }]} />}>
            <ul>
              {(mv === "gainers" ? r?.gainers : r?.losers)?.map((g) => (
                <li key={g.symbol} className="border-b border-line last:border-0">
                  <Link href={`/stock/${g.symbol}`} className="flex items-center justify-between px-4 py-2.5 hover:bg-hover">
                    <span className="font-medium">{g.symbol}</span>
                    <span className="text-right">
                      <div className="num">₹{num(g.price)}</div>
                      <Change value={g.chg} className="text-[12px]" />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>

          <Card title="From 500 stocks to today's alerts">
            <ul className="space-y-3 px-4 py-4">
              {steps.map((s, i) => (
                <li key={s.label}>
                  <div className="flex justify-between text-[13px]">
                    <span className="text-ink-2">{s.label}</span>
                    <span className="num font-medium">{s.v.toLocaleString("en-IN")}</span>
                  </div>
                  <div className="mt-1 h-1 rounded-full bg-hover">
                    <div className="h-full rounded-full bg-accent" style={{ width: `${Math.max(1.5, (s.v / Math.max(steps[0].v, steps[3]?.v ?? 1)) * 100)}%`, opacity: 1 - i * 0.12 }} />
                  </div>
                </li>
              ))}
            </ul>
          </Card>

          <Card
            title="Signal model"
            actions={
              <Link href="/bench" className="text-[12px] text-accent hover:underline">
                Research
              </Link>
            }
          >
            <div className="grid grid-cols-2 gap-4 px-4 py-4">
              <Stat label="Hit rate, top 30%" value={pct(card?.precision_at_30)} sub={`base rate ${pct(card?.cal_hit_rate)}`} />
              <Stat label="AUC (held-out)" value={card ? card.auc.toFixed(3) : "—"} sub={`${card?.n_cal?.toLocaleString("en-IN") ?? "—"} triggers`} />
            </div>
            <p className="border-t border-line px-4 py-2.5 text-[12px] text-ink-3">Intraday meta-label model, evaluated on the last 10 warm-up sessions it never trained on.</p>
          </Card>
        </div>
      </div>
    </div>
  );
}
