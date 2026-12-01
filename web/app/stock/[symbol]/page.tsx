"use client";

import clsx from "clsx";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { openSignal } from "@/components/layout/SignalDrawer";
import { type Candles, PriceChart, SMA_STYLE } from "@/components/market/charts";
import SignalsTable from "@/components/market/SignalsTable";
import { Badge, Card, Change, Empty, FlashNum, KV, ProbBar, RangeBar, Segmented, Skeleton, Tabs, Td, Th } from "@/components/ui";
import { num, pct, spct, TF_LABEL } from "@/lib/format";
import { api, useLive } from "@/lib/store";
import type { Signal } from "@/lib/types";

type TabKey = "overview" | "financials" | "signals" | "filings";

export default function StockPage() {
  const { symbol } = useParams<{ symbol: string }>();
  const [tf, setTf] = useState<"5m" | "15m" | "1h" | "1d">("15m");
  const [tab, setTab] = useState<TabKey>("overview");
  const [show, setShow] = useState<Record<string, boolean>>({ sma5: false, sma20: true, sma50: true, sma200: true });
  const [candles, setCandles] = useState<Candles | null>(null);
  const [daily, setDaily] = useState<Candles | null>(null);
  const [q, setQ] = useState<any>(null);
  const [sigs, setSigs] = useState<Signal[]>([]);
  const barSeq = useLive((s) => s.barSeq);
  const symbols = useLive((s) => s.symbols);
  const quotes = useLive((s) => s.quotes);
  const prevClose = useLive((s) => s.prevClose);
  const i = symbols.indexOf(symbol);

  useEffect(() => {
    setCandles(null);
  }, [tf, symbol]);
  useEffect(() => {
    api(`/v1/candles/${symbol}?tf=${tf}&n=${tf === "1d" ? 260 : 300}`).then(setCandles).catch(() => {});
    api(`/v1/signals?symbol=${symbol}&limit=50`).then(setSigs).catch(() => {});
  }, [symbol, tf, barSeq]);
  useEffect(() => {
    api(`/v1/quality/${symbol}`).then(setQ).catch(() => {});
    api(`/v1/candles/${symbol}?tf=1d&n=260`).then(setDaily).catch(() => {});
  }, [symbol]);

  const s = q?.snapshot;
  const px = quotes?.px[i];
  const chg = quotes?.chg[i];
  const prev = prevClose[i];
  const yr = useMemo(() => {
    const b = daily?.bars ?? [];
    return b.length ? { lo: Math.min(...b.map((x) => x.l)), hi: Math.max(...b.map((x) => x.h)) } : null;
  }, [daily]);
  const lastSig = sigs[0];
  const avgVol = useMemo(() => {
    const b = daily?.bars?.slice(-21, -1) ?? [];
    return b.length ? b.reduce((a, x) => a + (x.v ?? 0), 0) / b.length : null;
  }, [daily]);

  return (
    <div className="space-y-4">
      <div className="text-[12px] text-ink-3">
        <Link href="/screener" className="hover:text-ink">
          Stocks
        </Link>{" "}
        / {s?.sector ?? "…"}
      </div>

      <div className="flex flex-wrap items-end gap-x-8 gap-y-3">
        <div className="flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-md border border-line bg-bg text-[13px] font-semibold text-ink-2">{symbol.slice(0, 2)}</div>
          <div>
            <h1 className="text-[20px] font-semibold leading-tight">{s?.name ?? symbol}</h1>
            <div className="text-[12px] text-ink-2">
              {symbol} · SIM · {s?.sector}
              {s?.is_fin && " · bank / NBFC rules"}
            </div>
          </div>
        </div>
        <div>
          <div className="num text-[26px] font-semibold leading-none">
            <FlashNum value={px} fmt={(v) => `₹${num(v)}`} />
          </div>
          <div className="mt-1 text-[13px]">
            <span className={clsx("num", (chg ?? 0) >= 0 ? "text-up" : "text-down")}>
              {px != null && prev != null ? `${px - prev >= 0 ? "+" : ""}${num(px - prev)}` : "—"} ({spct(chg)})
            </span>{" "}
            <span className="text-ink-3">today</span>
          </div>
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[1fr_340px]">
        <div className="min-w-0 space-y-5">
          <Card
            bodyClass="px-2 pb-2"
            title={
              <Segmented
                value={tf}
                onChange={setTf}
                items={(["5m", "15m", "1h", "1d"] as const).map((v) => ({ value: v, label: TF_LABEL[v] }))}
              />
            }
            actions={
              <div className="flex items-center gap-3 text-[12px]">
                {SMA_STYLE.map((x) => (
                  <label key={x.k} className="flex cursor-pointer select-none items-center gap-1.5">
                    <input type="checkbox" checked={show[x.k]} onChange={(e) => setShow((m) => ({ ...m, [x.k]: e.target.checked }))} className="accent-[var(--accent)]" />
                    <span className="inline-block h-0.5 w-3" style={{ background: x.color }} />
                    <span className="text-ink-2">{x.label}</span>
                  </label>
                ))}
              </div>
            }
          >
            {candles ? <PriceChart key={tf} data={candles} intraday={tf !== "1d"} show={show} /> : <Skeleton className="m-2 h-[404px]" />}
            <div className="px-2 pt-1 text-[11px] text-ink-3">Arrows mark crosses on closed candles: SMA 5/20 (unlabelled) and SMA 50/200 (golden / death cross).</div>
          </Card>

          <Tabs
            id="stock"
            value={tab}
            onChange={setTab}
            items={[
              { value: "overview", label: "Overview" },
              { value: "financials", label: "Financials" },
              { value: "signals", label: `Signals (${sigs.length})` },
              { value: "filings", label: "Filings" },
            ]}
          />

          {tab === "overview" && (
            <div className="space-y-6">
              <section>
                <h2 className="mb-3 text-[15px] font-semibold">Performance</h2>
                <div className="space-y-5">
                  {quotes && i >= 0 && <RangeBar lowLabel="Today's low" highLabel="Today's high" low={quotes.lo[i]} high={quotes.hi[i]} value={quotes.px[i]} />}
                  {yr && px != null && <RangeBar lowLabel="52 week low" highLabel="52 week high" low={yr.lo} high={yr.hi} value={px} />}
                </div>
                <div className="mt-5 grid grid-cols-2 gap-4 md:grid-cols-5">
                  {[
                    ["Previous close", prev != null ? num(prev) : "—"],
                    ["Relative volume", s?.rvol != null ? `${s.rvol.toFixed(2)}×` : "—"],
                    ["20-day avg volume", avgVol ? Math.round(avgVol).toLocaleString("en-IN") : "—"],
                    ["Delivery %", pct(s?.deliv_pct)],
                    ["12-1 momentum", pct(s?.mom_12_1)],
                  ].map(([k, v]) => (
                    <div key={k}>
                      <div className="text-[12px] text-ink-2">{k}</div>
                      <div className="num mt-0.5 font-medium">{v}</div>
                    </div>
                  ))}
                </div>
              </section>
              <section>
                <h2 className="mb-1 text-[15px] font-semibold">Fundamentals</h2>
                <p className="mb-2 text-[12px] text-ink-3">From filings public before today&apos;s open.</p>
                {s ? (
                  <KV
                    rows={[
                      ["P/E (TTM)", s.pe?.toFixed(1) ?? "—"],
                      ["PEG", s.peg?.toFixed(2) ?? "—"],
                      ["Return on equity", pct(s.roe)],
                      ["Return on capital employed", pct(s.roce)],
                      ["Revenue growth (YoY)", pct(s.rev_growth)],
                      ["Debt to equity", s.de?.toFixed(2) ?? "n/a"],
                      ["Interest coverage", s.icr?.toFixed(1) ?? "n/a"],
                      ["Cash conversion (CFO/PAT)", s.cfo_pat?.toFixed(2) ?? "—"],
                      ["Promoter holding", pct(s.promoter)],
                      ["Promoter pledge", pct(s.pledge)],
                    ]}
                  />
                ) : (
                  <Skeleton className="h-40" />
                )}
              </section>
            </div>
          )}

          {tab === "financials" && q && (
            <div className="space-y-5">
              <Card title="Quarterly results" actions={<span className="text-[12px]">₹ crore, trailing twelve months</span>}>
                <div className="overflow-x-auto">
                  <table className="w-full text-[13px]">
                    <thead className="border-b border-line bg-subtle">
                      <tr>
                        <Th />
                        {q.history.map((h: any) => (
                          <Th key={h.filing_id} right>
                            {new Date(h.period_end).toLocaleString("en-IN", { month: "short", year: "numeric" })}
                          </Th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="zebra">
                      {[
                        ["Revenue", (h: any) => num(h.revenue_cr, 0)],
                        ["Net profit", (h: any) => num(h.pat_cr, 0)],
                        ["Revenue growth YoY", (h: any) => pct(h.rev_growth)],
                        ["Return on equity", (h: any) => pct(h.roe)],
                        ["Debt to equity", (h: any) => h.de?.toFixed(2)],
                        ["Published", (h: any) => h.known_time.slice(0, 10)],
                      ].map(([label, f]: any) => (
                        <tr key={label}>
                          <Td className={label === "Net profit" ? "font-semibold" : "text-ink-2"}>{label}</Td>
                          {q.history.map((h: any) => (
                            <Td key={h.filing_id} right className={clsx(label === "Net profit" && "font-semibold", label === "Published" && "text-ink-3")}>
                              {f(h)}
                            </Td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
              <Card title="Shareholding pattern">
                <div className="overflow-x-auto">
                  <table className="w-full text-[13px]">
                    <thead className="border-b border-line bg-subtle">
                      <tr>
                        <Th />
                        {q.shareholding.map((h: any) => (
                          <Th key={h.quarter} right>
                            {new Date(h.quarter).toLocaleString("en-IN", { month: "short", year: "numeric" })}
                          </Th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="zebra">
                      {(["promoter", "pledge", "fii", "dii", "mf"] as const).map((k) => (
                        <tr key={k}>
                          <Td className="text-ink-2">{{ promoter: "Promoters", pledge: "Pledged (of promoter)", fii: "FIIs", dii: "DIIs", mf: "Mutual funds" }[k]}</Td>
                          {q.shareholding.map((h: any) => (
                            <Td key={h.quarter} right>
                              {pct(h[k], 2)}
                            </Td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </div>
          )}

          {tab === "signals" && (
            <Card>
              <SignalsTable rows={sigs} />
            </Card>
          )}

          {tab === "filings" && (
            <Card>
              {q?.filings?.length ? (
                <ul className="divide-y divide-line">
                  {q.filings.map((f: any, k: number) => (
                    <li key={f.filing_id + k} className="flex gap-4 px-4 py-3 text-[13px]">
                      <div className="num w-32 shrink-0 text-[12px] text-ink-3">{f.known_time.slice(0, 16).replace("T", " ")}</div>
                      <div className="min-w-0">
                        <div className="font-medium">{f.category}</div>
                        <div className="text-ink-2">{f.text}</div>
                        <div className="mt-0.5 font-mono text-[11px] text-ink-3">{f.filing_id}</div>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <Empty>No filings yet.</Empty>
              )}
            </Card>
          )}
        </div>

        <aside className="space-y-5 xl:sticky xl:top-0 xl:self-start">
          <Card title="Trikaal view">
            <div className="space-y-4 px-4 py-4">
              <div className="flex items-center justify-between">
                <span className="text-[13px] text-ink-2">Quality preset</span>
                {s ? <Badge tone={s.quality_pass ? "up" : "neutral"}>{s.quality_pass ? "Passes" : `${s.checks.filter(Boolean).length}/7 checks`}</Badge> : <Skeleton className="h-4 w-16" />}
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[13px] text-ink-2">Daily trend (SMA 50 vs 200)</span>
                {s && <Badge tone={s.uptrend ? "up" : "down"}>{s.uptrend ? "Uptrend" : "Downtrend"}</Badge>}
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[13px] text-ink-2">Model rank (of 500)</span>
                <span className="num font-semibold">{s ? `${Math.round(s.score * 100)}th pct` : "—"}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[13px] text-ink-2">Sector quality percentile</span>
                <span className="num font-semibold">{pct(s?.quality_pct, 0)}</span>
              </div>
            </div>
            <div className="border-t border-line px-4 py-4">
              <div className="mb-2 text-[12px] font-medium text-ink-2">Latest signal</div>
              {lastSig ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[13px]">
                    <span>
                      SMA {lastSig.pair.replace("x", "/")} ↑ <span className="text-ink-3">{TF_LABEL[lastSig.tf]}</span>
                    </span>
                    <span className="num text-ink-3">{lastSig.ts.slice(11, 16)}</span>
                  </div>
                  <ProbBar p={lastSig.p_success} band={lastSig.p_band} width={150} />
                  <button onClick={() => openSignal(lastSig.signal_id)} className="mt-1 w-full rounded-md bg-accent py-2 text-[13px] font-medium text-white hover:opacity-90">
                    View explanation
                  </button>
                </div>
              ) : (
                <div className="text-[13px] text-ink-3">No crosses on this stock yet today.</div>
              )}
            </div>
          </Card>
          {s && (
            <Card title="Fundamental checks">
              <ul className="px-4 py-2">
                {Object.entries(q.checks).map(([k, v]: any) => (
                  <li key={k} className="flex items-center justify-between border-b border-line py-2 text-[13px] last:border-0">
                    <span className="text-ink-2">{k}</span>
                    <span className={v ? "text-up" : "text-down"}>{v ? "Pass" : "Fail"}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <p className="px-1 text-[11px] leading-relaxed text-ink-3">Simulated market data with invented company names. Not investment advice.</p>
        </aside>
      </div>
    </div>
  );
}
