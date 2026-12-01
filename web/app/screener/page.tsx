"use client";

import clsx from "clsx";
import { ArrowDown, ArrowUp } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Badge, Card, Change, Segmented, Td, Th } from "@/components/ui";
import { num, pct } from "@/lib/format";
import { api } from "@/lib/store";

type Row = any;
const COLS: { k: string; label: string; fmt: (r: Row) => React.ReactNode; title?: string }[] = [
  { k: "price", label: "Price", fmt: (r) => num(r.price) },
  { k: "chg_pct", label: "Today", fmt: (r) => <Change value={r.chg_pct} /> },
  { k: "score", label: "Rank", fmt: (r) => Math.round((r.score ?? 0) * 100), title: "Trikaal daily rank percentile" },
  { k: "quality_pct", label: "Quality", fmt: (r) => pct(r.quality_pct, 0), title: "Sector-relative quality percentile" },
  { k: "roe", label: "ROE", fmt: (r) => pct(r.roe) },
  { k: "roce", label: "ROCE", fmt: (r) => pct(r.roce) },
  { k: "de", label: "D/E", fmt: (r) => r.de?.toFixed(2) ?? "—" },
  { k: "icr", label: "Int. cover", fmt: (r) => r.icr?.toFixed(1) ?? "—" },
  { k: "cfo_pat", label: "CFO/PAT", fmt: (r) => r.cfo_pat?.toFixed(2) ?? "—" },
  { k: "pe", label: "P/E", fmt: (r) => r.pe?.toFixed(1) ?? "—" },
  { k: "rev_growth", label: "Rev. growth", fmt: (r) => pct(r.rev_growth) },
  { k: "pledge", label: "Pledge", fmt: (r) => <span className={(r.pledge ?? 0) > 0.1 ? "text-down" : ""}>{pct(r.pledge)}</span> },
  { k: "deliv_z", label: "Deliv. z", fmt: (r) => r.deliv_z?.toFixed(2) ?? "—", title: "Delivery % vs its 20-day norm" },
];

export default function Screener() {
  const [data, setData] = useState<{ rows: Row[]; checks: string[]; as_of: string } | null>(null);
  const [preset, setPreset] = useState<"pass" | "trend" | "all">("pass");
  const [sector, setSector] = useState("all");
  const [sort, setSort] = useState<{ k: string; dir: 1 | -1 }>({ k: "score", dir: -1 });
  const router = useRouter();
  useEffect(() => {
    const load = () => api("/v1/screener").then(setData).catch(() => {});
    load();
    const id = setInterval(load, 15000);
    return () => clearInterval(id);
  }, []);
  const sectors = useMemo(() => (data ? [...new Set(data.rows.map((r) => r.sector))].sort() : []), [data]);
  const rows = useMemo(() => {
    if (!data) return [];
    return data.rows
      .filter((r) => (preset === "all" || r.quality_pass) && (preset !== "trend" || r.uptrend) && (sector === "all" || r.sector === sector))
      .sort((a, b) => ((a[sort.k] ?? -1e9) - (b[sort.k] ?? -1e9)) * sort.dir);
  }, [data, preset, sector, sort]);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-[20px] font-semibold">Screener</h1>
        <p className="text-[13px] text-ink-2">
          The brief&apos;s fundamental checks, computed only from filings that were public on {data?.as_of ?? "the as-of date"}. D/E and interest cover are not applied to banks and NBFCs.
        </p>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {data?.checks.map((c) => (
          <Badge key={c}>{c}</Badge>
        ))}
      </div>
      <Card
        title={`${rows.length} stocks`}
        actions={
          <div className="flex items-center gap-2">
            <Segmented
              value={preset}
              onChange={setPreset}
              items={[
                { value: "pass", label: "Pass all checks" },
                { value: "trend", label: "Pass + uptrend" },
                { value: "all", label: "All 500" },
              ]}
            />
            <select value={sector} onChange={(e) => setSector(e.target.value)} className="h-8 rounded-md border border-line bg-bg px-2 text-[12px] text-ink">
              <option value="all">All sectors</option>
              {sectors.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </div>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead className="sticky top-0 border-b border-line bg-subtle">
              <tr>
                <Th>#</Th>
                <Th>Company</Th>
                <Th>Checks</Th>
                {COLS.map((c) => (
                  <Th key={c.k} right>
                    <button title={c.title} onClick={() => setSort((s) => ({ k: c.k, dir: s.k === c.k ? (-s.dir as 1 | -1) : -1 }))} className={clsx("inline-flex items-center gap-0.5 hover:text-ink", sort.k === c.k && "text-ink")}>
                      {c.label}
                      {sort.k === c.k && (sort.dir < 0 ? <ArrowDown size={11} /> : <ArrowUp size={11} />)}
                    </button>
                  </Th>
                ))}
              </tr>
            </thead>
            <tbody className="zebra">
              {rows.slice(0, 200).map((r, i) => (
                <tr key={r.symbol} onClick={() => router.push(`/stock/${r.symbol}`)} className="cursor-pointer hover:!bg-hover">
                  <Td className="num text-ink-3">{i + 1}</Td>
                  <Td>
                    <div className="font-medium text-accent">{r.symbol}</div>
                    <div className="text-[11px] text-ink-3">{r.sector}</div>
                  </Td>
                  <Td>
                    <div className="flex gap-0.5" title={data?.checks.filter((_, j) => !r.checks[j]).join(", ") || "all checks pass"}>
                      {r.checks.map((c: boolean, j: number) => (
                        <span key={j} className={clsx("h-2.5 w-1.5 rounded-[1px]", c ? "bg-up" : "bg-line-strong")} />
                      ))}
                    </div>
                  </Td>
                  {COLS.map((c) => (
                    <Td key={c.k} right>
                      {c.fmt(r)}
                    </Td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
