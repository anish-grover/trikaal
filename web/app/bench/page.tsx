"use client";

import clsx from "clsx";
import { useEffect, useMemo, useState } from "react";
import { LinesChart } from "@/components/market/charts";
import { Badge, Card, KV, Segmented, Skeleton, Stat, Td, Th } from "@/components/ui";
import { pct, signed } from "@/lib/format";
import { api, useLive } from "@/lib/store";

function Status({ passed }: { passed: boolean | null }) {
  return passed == null ? <Badge>Pending</Badge> : passed ? <Badge tone="up">Pass</Badge> : <Badge tone="down">Fail</Badge>;
}

const fmtDate = (d: string) => new Date(d).toLocaleString("en-IN", { month: "short", year: "numeric" });

export default function Research() {
  const [b, setB] = useState<any>(null);
  const [k, setK] = useState(20);
  const [running, setRunning] = useState(false);
  const audit = useLive((s) => s.audit);
  useEffect(() => {
    api("/v1/bench").then(setB).catch(() => {});
  }, []);
  useEffect(() => {
    if (audit) setRunning(false);
  }, [audit]);

  const icSeries = useMemo(() => {
    if (!b) return [];
    const names = [...new Set(["Trikaal-Net-lite", b.T1.comparison.best_baseline, "GBDT-Alpha158 (LightGBM-style)", "Rule: SMA crosses (brief)"])];
    const colors = ["#2457c5", "#0a8f52", "#f2994a", "#8b94a1"];
    return names.filter((n) => b.T1.curves[n]).map((n, i) => ({ name: n, color: colors[i], width: i === 0 ? 2 : 1.5, points: b.T1.curves[n] }));
  }, [b]);
  const t3 = useMemo(() => (b ? b.T3.rows.filter((r: any) => r.k === k).sort((x: any, y: any) => y.ir - x.ir) : []), [b, k]);
  const eq = useMemo(() => {
    const tk = t3.find((r: any) => r.model === "Trikaal-Net-lite");
    const best = t3.find((r: any) => r.model !== "Trikaal-Net-lite");
    if (!tk) return [];
    const out: any[] = [{ name: "Trikaal-Net-lite, after costs", color: "#2457c5", width: 2, points: tk.curve.map((p: any) => ({ d: p.d, v: p.v })) }];
    if (best) out.push({ name: `${best.model}, after costs`, color: "#0a8f52", points: best.curve.map((p: any) => ({ d: p.d, v: p.v })) });
    out.push({ name: "Equal-weight universe", color: "#8b94a1", dashed: true, points: tk.curve.map((p: any) => ({ d: p.d, v: p.b })) });
    return out;
  }, [t3]);

  if (!b)
    return (
      <div className="space-y-4">
        <Skeleton className="h-16" />
        <Skeleton className="h-64" />
      </div>
    );
  const cmp = b.T1.comparison;
  const passed = b.criteria.filter((c: any) => c.passed === true).length;
  const scored = b.criteria.filter((c: any) => c.passed !== null).length;
  const run = b.T1.rows.filter((r: any) => r.status === "run").sort((x: any, y: any) => y.test_rankic - x.test_rankic);
  const planned = b.T1.rows.filter((r: any) => r.status === "planned");
  const maxIc = Math.max(...run.map((r: any) => Math.max(r.test_rankic, r.val_rankic)), 0.001);
  const leak = audit ?? b.leakage;

  return (
    <div className="space-y-5">
      <div>
        <div className="flex items-center gap-2">
          <h1 className="text-[20px] font-semibold">NIFTY500-PiT Bench</h1>
          <Badge tone="warn">Simulated data</Badge>
        </div>
        <p className="mt-1 max-w-3xl text-[13px] text-ink-2">
          Walk-forward evaluation with point-in-time data, Indian transaction costs and a test window opened once. The best baseline is chosen on validation, not on test. On this run, Trikaal-Net-lite meets{" "}
          <b>
            {passed} of {scored}
          </b>{" "}
          pre-registered criteria.
        </p>
      </div>

      <Card bodyClass="grid grid-cols-2 gap-6 px-5 py-4 md:grid-cols-5">
        <Stat label="Test RankIC, Trikaal" value={signed(run.find((r: any) => r.family === "Trikaal")?.test_rankic)} sub={`best baseline: ${cmp.best_baseline}`} />
        <Stat label="Difference vs best baseline" value={signed(cmp.mean_diff)} sub={`Newey–West p = ${cmp.nw_p.toPrecision(2)}`} />
        <Stat label="Rows evaluated" value={b.meta.rows.toLocaleString("en-IN")} sub={`${b.meta.n_trials} configurations tried`} />
        <Stat label="Round-trip statutory cost" value={`${b.meta.costs.round_trip_statutory_bps} bp`} sub="delivery, before slippage" />
        <Stat label="Leakage audit" value={leak?.passed ? "Passed" : "Failed"} sub={`${leak?.mismatches ?? "—"} mismatches`} />
      </Card>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card title="Pre-registered success criteria">
          <table className="w-full text-[13px]">
            <thead className="border-b border-line bg-subtle">
              <tr>
                <Th>Task</Th>
                <Th>Criterion</Th>
                <Th right>Result</Th>
                <Th right>Status</Th>
              </tr>
            </thead>
            <tbody>
              {b.criteria.map((c: any, i: number) => (
                <tr key={i} className="border-b border-line last:border-0">
                  <Td className="font-medium">{c.task}</Td>
                  <Td className="!whitespace-normal text-ink-2">{c.criterion}</Td>
                  <Td right className="!whitespace-normal text-ink-2">
                    {c.value}
                  </Td>
                  <Td right>
                    <Status passed={c.passed} />
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <Card title="Protocol">
          <table className="w-full text-[13px]">
            <thead className="border-b border-line bg-subtle">
              <tr>
                <Th>Split</Th>
                <Th>Train</Th>
                <Th>Evaluate</Th>
              </tr>
            </thead>
            <tbody>
              {b.meta.folds.map((f: any) => (
                <tr key={f.name} className="border-b border-line last:border-0">
                  <Td className="font-medium">{f.name}</Td>
                  <Td className="text-ink-2">{f.train ? `${fmtDate(f.train[0])} – ${fmtDate(f.train[1])}` : "—"}</Td>
                  <Td className="text-ink-2">
                    {f.val ? `Validation ${f.val[0].slice(0, 4)}` : f.test ? `Test ${f.test[0].slice(0, 4)}–${f.test[1].slice(0, 4)} (once)` : `Paper trading ${f.paper[0].slice(0, 4)}`}
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="border-t border-line px-4 py-2.5 text-[12px] text-ink-3">Expanding window, every 5th date for training (non-overlapping 5-day labels), {b.meta.embargo_days}-day purge and embargo at each boundary.</p>
        </Card>
      </div>

      <Card title="T1 · Cross-sectional ranking of 5-day returns" actions={<span className="text-[12px]">daily Spearman rank correlation, test 2023–2025</span>}>
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead className="border-b border-line bg-subtle">
              <tr>
                <Th>Model</Th>
                <Th>Family</Th>
                <Th right>Validation</Th>
                <Th right>Test</Th>
                <Th className="w-[22%]" />
                <Th right>ICIR</Th>
                <Th right>t-stat</Th>
                <Th right>Days IC &gt; 0</Th>
              </tr>
            </thead>
            <tbody>
              {run.map((r: any) => {
                const tk = r.family === "Trikaal";
                return (
                  <tr key={r.model} className={clsx("border-b border-line", tk && "bg-accent-weak")}>
                    <Td className={clsx(tk && "font-semibold")}>{r.model}</Td>
                    <Td className="text-ink-2">{r.family}</Td>
                    <Td right className="text-ink-2">
                      {signed(r.val_rankic)}
                    </Td>
                    <Td right className="font-medium">
                      {signed(r.test_rankic)}
                      {r.seeds > 1 && <span className="text-ink-3"> ±{r.test_rankic_seed_std.toFixed(4)}</span>}
                    </Td>
                    <Td>
                      <div className="h-1.5 rounded-full bg-hover">
                        <div className={clsx("h-full rounded-full", tk ? "bg-accent" : "bg-ink-3")} style={{ width: `${(Math.max(0, r.test_rankic) / maxIc) * 100}%` }} />
                      </div>
                    </Td>
                    <Td right>{r.test_icir?.toFixed(2)}</Td>
                    <Td right>{r.test_nw_t?.toFixed(1)}</Td>
                    <Td right>{pct(r.test_hit, 0)}</Td>
                  </tr>
                );
              })}
              {planned.map((r: any) => (
                <tr key={r.model} className="border-b border-line text-ink-3 last:border-0">
                  <Td>{r.model}</Td>
                  <Td>{r.family}</Td>
                  <Td right>—</Td>
                  <Td right>—</Td>
                  <td colSpan={4} className="px-3 py-2 text-[12px]">
                    Not run yet · {r.description}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card title="Cumulative daily RankIC, test period" bodyClass="px-3 py-3">
          <LinesChart series={icSeries} height={250} />
        </Card>
        <Card title="Ablation · adding one block at a time" actions={<span className="text-[12px]">validation RankIC, mean of 4 folds</span>}>
          <table className="w-full text-[13px]">
            <thead className="border-b border-line bg-subtle">
              <tr>
                <Th>Step</Th>
                <Th right>RankIC</Th>
                <Th right>Change</Th>
                <Th right>Fold sd</Th>
              </tr>
            </thead>
            <tbody>
              {b.ablation.map((r: any) => (
                <tr key={r.step} className={clsx("border-b border-line last:border-0", r.status === "planned" && "text-ink-3")}>
                  <Td>{r.step}</Td>
                  <Td right>{r.status === "planned" ? "planned" : signed(r.val_rankic)}</Td>
                  <Td right className={r.delta == null ? "" : r.delta >= 0 ? "text-up" : "text-down"}>
                    {r.delta == null ? "—" : signed(r.delta)}
                  </Td>
                  <Td right className="text-ink-3">
                    {r.std == null ? "" : r.std.toFixed(4)}
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>

      <Card
        title="T3 · Top-k long-only portfolios after Indian costs"
        actions={
          <Segmented
            value={k}
            onChange={setK}
            items={[
              { value: 20, label: "Top 20" },
              { value: 50, label: "Top 50" },
            ]}
          />
        }
      >
        <div className="grid gap-5 p-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
          <LinesChart series={eq} height={260} fmt={(v) => v.toFixed(2)} />
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead className="border-b border-line bg-subtle">
                <tr>
                  <Th>Model</Th>
                  <Th right>Return / yr</Th>
                  <Th right>Excess</Th>
                  <Th right>IR</Th>
                  <Th right>Max DD</Th>
                  <Th right>Costs / yr</Th>
                  <Th right>DSR</Th>
                </tr>
              </thead>
              <tbody className="zebra">
                {t3.map((r: any) => (
                  <tr key={r.model} className={clsx(r.model === "Trikaal-Net-lite" && "font-semibold")}>
                    <Td className="max-w-[180px] truncate">{r.model}</Td>
                    <Td right>{pct(r.ann_return)}</Td>
                    <Td right className={r.ann_excess >= 0 ? "text-up" : "text-down"}>
                      {pct(r.ann_excess)}
                    </Td>
                    <Td right>{r.ir?.toFixed(2)}</Td>
                    <Td right className="text-down">
                      {pct(r.max_dd)}
                    </Td>
                    <Td right className="text-ink-2">
                      {pct(r.cost_drag_ann)}
                    </Td>
                    <Td right>{r.dsr?.toFixed(2)}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-[12px] text-ink-3">
              Equal weight, 5-day holding, entry at next open, ₹2 cr ADV capacity filter. Costs: STT 0.1% each side, stamp, exchange, SEBI, GST, half-spread and square-root impact. DSR is the Deflated Sharpe Ratio for {b.meta.n_trials} configurations.
            </p>
          </div>
        </div>
      </Card>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card title="T2 · Meta-labelling daily SMA-cross triggers" actions={<span className="text-[12px]">triple barrier, 10 days, 2 × ATR</span>}>
          <table className="w-full text-[13px]">
            <thead className="border-b border-line bg-subtle">
              <tr>
                <Th>Model</Th>
                <Th right>Precision at 30%</Th>
                <Th right>Brier</Th>
                <Th right>AUC</Th>
              </tr>
            </thead>
            <tbody>
              {b.T2.rows.map((r: any) => (
                <tr key={r.model} className={clsx("border-b border-line", r.model.startsWith("Trikaal") && "font-semibold")}>
                  <Td>{r.model}</Td>
                  <Td right>{pct(r.precision_at_30)}</Td>
                  <Td right>{r.brier.toFixed(4)}</Td>
                  <Td right>{r.auc.toFixed(3)}</Td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="px-4 py-3">
            <KV
              rows={[
                ["Test events", b.T2.n_test.toLocaleString("en-IN")],
                ["Base rate (target first)", pct(b.T2.base_rate)],
                ["Confidence-band coverage", `${pct(b.T2.conformal.empirical)} (target 90%)`],
                ["Mean band width", pct(b.T2.conformal.mean_width)],
              ]}
            />
          </div>
        </Card>
        <Card title="Calibration of the meta-label model, test period">
          <table className="w-full text-[13px]">
            <thead className="border-b border-line bg-subtle">
              <tr>
                <Th>Bucket</Th>
                <Th right>Events</Th>
                <Th right>Predicted</Th>
                <Th right>Realised</Th>
                <Th className="w-1/3" />
              </tr>
            </thead>
            <tbody>
              {b.T2.reliability.map((r: any, i: number) => (
                <tr key={i} className="border-b border-line last:border-0">
                  <Td className="text-ink-2">{i + 1}</Td>
                  <Td right>{r.n.toLocaleString("en-IN")}</Td>
                  <Td right>{pct(r.p)}</Td>
                  <Td right>{pct(r.hit)}</Td>
                  <Td>
                    <div className="relative h-1.5 rounded-full bg-hover">
                      <div className="absolute -top-0.5 h-2.5 w-0.5 bg-ink-3" style={{ left: `${r.p * 100}%` }} title="predicted" />
                      <div className="absolute -top-0.5 h-2.5 w-0.5 bg-accent" style={{ left: `${r.hit * 100}%` }} title="realised" />
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="border-t border-line px-4 py-2.5 text-[12px] text-ink-3">Grey tick: mean predicted probability. Blue tick: realised hit rate.</p>
        </Card>
      </div>

      <Card
        title="Point-in-time leakage audit"
        actions={
          <button
            disabled={running}
            onClick={() => {
              setRunning(true);
              api("/v1/leakage/run", { method: "POST" });
            }}
            className="rounded-md border border-line px-3 py-1.5 text-[12px] font-medium text-ink hover:bg-hover disabled:opacity-50"
          >
            {running ? "Running… (see System logs)" : "Run audit again"}
          </button>
        }
      >
        <div className="grid gap-6 px-5 py-4 md:grid-cols-[1fr_1.4fr]">
          <KV
            cols={1}
            rows={[
              ["Result", <Status key="s" passed={leak?.passed ?? null} />],
              ["(stock, date) pairs rebuilt", leak?.pairs?.toLocaleString("en-IN")],
              ["Feature values compared", leak?.feature_values_checked?.toLocaleString("en-IN")],
              ["Mismatches", leak?.mismatches],
              ["Future data randomised, features unchanged", leak?.shuffle_future_ok ? "Yes" : "No"],
            ]}
          />
          <p className="text-[13px] leading-relaxed text-ink-2">
            Each sampled (stock, date) is rebuilt from raw bars cut off at that date and from filings whose publication time is on or before that day&apos;s close. Every feature must match the stored value exactly. A second test randomises every later bar and filing and checks that the
            features at the cut-off do not change. A failing audit blocks training.
          </p>
        </div>
      </Card>
    </div>
  );
}
