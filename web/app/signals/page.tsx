"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import SignalsTable from "@/components/market/SignalsTable";
import { Card, Segmented } from "@/components/ui";
import { api, onSignal } from "@/lib/store";
import type { Signal } from "@/lib/types";

export default function SignalsPage() {
  const [rows, setRows] = useState<Signal[]>([]);
  const [tf, setTf] = useState("all");
  const [kind, setKind] = useState("alert");
  const [minP, setMinP] = useState(0);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const loaded = useRef(false);

  useEffect(() => {
    api<Signal[]>("/v1/signals?limit=1500").then((r) => {
      setRows(r);
      loaded.current = true;
    });
    return onSignal((s) => {
      setRows((xs) => [s, ...xs.filter((x) => x.signal_id !== s.signal_id)].slice(0, 2000));
      setFresh((f) => new Set(f).add(s.signal_id));
    });
  }, []);

  const view = useMemo(
    () => rows.filter((s) => (tf === "all" || s.tf === tf) && (kind === "all" || s.kind === kind) && s.p_success >= minP).slice(0, 300),
    [rows, tf, kind, minP],
  );
  const stats = useMemo(() => {
    const a = rows.filter((s) => s.kind === "alert");
    return { total: rows.length, alerts: a.length, avgP: a.length ? a.reduce((x, s) => x + s.p_success, 0) / a.length : 0 };
  }, [rows]);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-[20px] font-semibold">Signals</h1>
        <p className="text-[13px] text-ink-2">
          SMA 5/20 and 50/200 bullish crosses on closed candles. An <b>alert</b> is a cross on a stock that passes the quality preset with relative volume ≥ 1.5×. Click a row for the full explanation.
        </p>
      </div>
      <Card
        title={`${view.length} shown · ${stats.alerts} alerts of ${stats.total} crosses`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Segmented
              value={kind}
              onChange={setKind}
              items={[
                { value: "alert", label: "Alerts" },
                { value: "all", label: "All crosses" },
              ]}
            />
            <Segmented
              value={tf}
              onChange={setTf}
              items={[
                { value: "all", label: "All" },
                { value: "5m", label: "5m" },
                { value: "15m", label: "15m" },
                { value: "1h", label: "1H" },
                { value: "1d", label: "1D" },
              ]}
            />
            <Segmented
              value={minP}
              onChange={setMinP}
              items={[
                { value: 0, label: "Any P" },
                { value: 0.5, label: "P ≥ 50%" },
                { value: 0.6, label: "P ≥ 60%" },
              ]}
            />
          </div>
        }
      >
        <SignalsTable rows={view} highlight={fresh} />
      </Card>
    </div>
  );
}
