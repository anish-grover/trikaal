"use client";

import { X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Badge, KV, ProbBar, Skeleton } from "@/components/ui";
import { inr, pct, TF_LABEL } from "@/lib/format";
import { api } from "@/lib/store";

export function openSignal(id: string) {
  window.dispatchEvent(new CustomEvent("trikaal:signal", { detail: id }));
}

function Drivers({ rows, title, note }: { rows: { feature: string; delta: number }[]; title: string; note: string }) {
  const max = Math.max(...rows.map((r) => Math.abs(r.delta)), 1e-9);
  return (
    <section>
      <h3 className="text-[13px] font-semibold">{title}</h3>
      <p className="mb-2 text-[12px] text-ink-3">{note}</p>
      <table className="w-full text-[12px]">
        <tbody>
          {rows.map((r) => (
            <tr key={r.feature}>
              <td className="w-1/2 py-1 pr-2 text-ink-2">{r.feature}</td>
              <td className="py-1">
                <div className="flex items-center gap-2">
                  <div className="relative h-1.5 flex-1 rounded-full bg-hover">
                    <div className="absolute left-1/2 top-0 h-full w-px bg-line-strong" />
                    <div
                      className={r.delta >= 0 ? "absolute inset-y-0 left-1/2 rounded-r-full bg-up" : "absolute inset-y-0 right-1/2 rounded-l-full bg-down"}
                      style={{ width: `${(Math.abs(r.delta) / max) * 50}%` }}
                    />
                  </div>
                  <span className={`num w-14 text-right ${r.delta >= 0 ? "text-up" : "text-down"}`}>
                    {r.delta >= 0 ? "+" : ""}
                    {r.delta.toFixed(3)}
                  </span>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/** Right-side sheet with the full explanation of one signal (the PRD's "why-card"). */
export default function SignalDrawer() {
  const [id, setId] = useState<string | null>(null);
  const [d, setD] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    const h = (e: Event) => setId((e as CustomEvent).detail);
    const k = (e: KeyboardEvent) => e.key === "Escape" && setId(null);
    window.addEventListener("trikaal:signal", h);
    window.addEventListener("keydown", k);
    return () => {
      window.removeEventListener("trikaal:signal", h);
      window.removeEventListener("keydown", k);
    };
  }, []);
  useEffect(() => {
    if (!id) return;
    setD(null);
    setErr(null);
    api(`/v1/explain/${encodeURIComponent(id)}`)
      .then(setD)
      .catch((e) => setErr(String(e)));
  }, [id]);
  const s = d?.signal;
  return (
    <AnimatePresence>
      {id && (
        <>
          <motion.div className="fixed inset-0 z-40 bg-black/20" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setId(null)} />
          <motion.aside
            className="fixed inset-y-0 right-0 z-50 flex w-[560px] max-w-full flex-col border-l border-line bg-bg shadow-xl"
            initial={{ x: 40, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 40, opacity: 0 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
          >
            <header className="flex items-start justify-between border-b border-line px-5 py-4">
              {s ? (
                <div>
                  <div className="flex items-center gap-2">
                    <Link href={`/stock/${s.symbol}`} onClick={() => setId(null)} className="text-[17px] font-semibold hover:text-accent">
                      {s.symbol}
                    </Link>
                    <Badge tone={s.kind === "alert" ? "accent" : "neutral"}>{s.kind === "alert" ? "Alert" : "Watch"}</Badge>
                    <Badge>
                      {TF_LABEL[s.tf]} · SMA {s.pair.replace("x", "/")} cross
                    </Badge>
                  </div>
                  <div className="mt-0.5 text-[12px] text-ink-2">
                    {s.name} · {s.sector} · {new Date(s.ts).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })}
                  </div>
                </div>
              ) : (
                <Skeleton className="h-10 w-64" />
              )}
              <button onClick={() => setId(null)} className="grid h-8 w-8 place-items-center rounded-md text-ink-2 hover:bg-hover">
                <X size={16} />
              </button>
            </header>
            <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-5">
              {err && <div className="text-down">{err}</div>}
              {!d && !err && (
                <div className="space-y-3">
                  <Skeleton className="h-16 w-full" />
                  <Skeleton className="h-32 w-full" />
                  <Skeleton className="h-40 w-full" />
                </div>
              )}
              {d && s && (
                <>
                  <section className="grid grid-cols-3 gap-4 rounded-md border border-line p-4">
                    <div>
                      <div className="text-[12px] text-ink-2">P(target before stop)</div>
                      <div className="mt-1">
                        <ProbBar p={s.p_success} band={s.p_band} width={70} />
                      </div>
                      <div className="num mt-1 text-[11px] text-ink-3">
                        band {pct(s.p_band[0], 0)}–{pct(s.p_band[1], 0)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[12px] text-ink-2">Daily rank</div>
                      <div className="num mt-0.5 text-[18px] font-semibold">{Math.round(s.score * 100)}</div>
                      <div className="text-[11px] text-ink-3">percentile of 500</div>
                    </div>
                    <div>
                      <div className="text-[12px] text-ink-2">Quality preset</div>
                      <div className="num mt-0.5 text-[18px] font-semibold">{s.checks_passed}/7</div>
                      <div className="text-[11px] text-ink-3">{s.quality_pass ? "passes" : "does not pass"}</div>
                    </div>
                  </section>

                  <section>
                    <h3 className="mb-1 text-[13px] font-semibold">Trade levels</h3>
                    <KV
                      cols={2}
                      rows={[
                        ["Signal price", inr(s.price)],
                        ["Stop", <span key="s" className="text-down">{inr(s.stop)}</span>],
                        ["Target", <span key="t" className="text-up">{inr(s.target)}</span>],
                        ["Horizon", `${s.horizon_bars} × ${TF_LABEL[s.tf]} bars`],
                        ["Relative volume", `${s.rvol.toFixed(2)}×`],
                        ["Delivery z-score", s.deliv_z?.toFixed(2) ?? "—"],
                      ]}
                    />
                  </section>

                  <section>
                    <h3 className="mb-2 text-[13px] font-semibold">Summary</h3>
                    <div className="space-y-2 text-[13px] leading-relaxed text-ink">
                      {d.note.sentences.map((t: string, i: number) => (
                        <p key={i}>{t}</p>
                      ))}
                    </div>
                    {d.note.flags.length > 0 && (
                      <ul className="mt-3 space-y-1 rounded-md bg-warn-weak px-3 py-2 text-[12px] text-warn">
                        {d.note.flags.map((f: string) => (
                          <li key={f}>• {f}</li>
                        ))}
                      </ul>
                    )}
                    <p className="mt-2 text-[11px] text-ink-3">Generated from templates; every figure comes from the signal record and filings, not from a language model.</p>
                  </section>

                  <section>
                    <h3 className="mb-1 text-[13px] font-semibold">Fundamental checks</h3>
                    <div className="grid grid-cols-2 gap-x-8">
                      {Object.entries(d.checks).map(([k, v]: any) => (
                        <div key={k} className="flex items-center justify-between border-b border-line py-1.5 text-[12px]">
                          <span className="text-ink-2">{k}</span>
                          <span className={v ? "text-up" : "text-down"}>{v ? "Pass" : "Fail"}</span>
                        </div>
                      ))}
                    </div>
                  </section>

                  <Drivers rows={d.meta_drivers.slice(0, 7)} title="What moved the probability" note="Change in P(success) when each input is set to its typical value." />
                  <Drivers rows={d.rank_drivers.slice(0, 7)} title="What moved the daily rank" note="Change in the ranker's score when each feature is neutralised." />

                  <section>
                    <h3 className="mb-2 text-[13px] font-semibold">Filings available at signal time</h3>
                    <ul className="divide-y divide-line rounded-md border border-line">
                      {d.filings.slice(0, 4).map((f: any, i: number) => (
                        <li key={f.filing_id + i} className="px-3 py-2 text-[12px]">
                          <div className="flex justify-between text-ink-3">
                            <span className="font-medium text-ink-2">{f.category}</span>
                            <span className="num">{f.known_time.slice(0, 16).replace("T", " ")}</span>
                          </div>
                          <div className="mt-0.5 text-ink">{f.text}</div>
                          <div className="mt-0.5 font-mono text-[10px] text-ink-3">{f.filing_id}</div>
                        </li>
                      ))}
                    </ul>
                  </section>

                  <section className="border-t border-line pt-3 text-[11px] text-ink-3">
                    <div>{d.provenance.pit_rule}</div>
                    <div className="mt-1 font-mono">
                      {Object.entries(d.provenance.versions)
                        .map(([k, v]) => `${k}=${v}`)
                        .join("  ")}
                    </div>
                    <div className="mt-1 break-all font-mono">{s.signal_id}</div>
                  </section>
                </>
              )}
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
