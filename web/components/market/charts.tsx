"use client";

import {
  CandlestickSeries,
  ColorType,
  createChart,
  createSeriesMarkers,
  HistogramSeries,
  type IChartApi,
  LineSeries,
  LineStyle,
  type Time,
  type UTCTimestamp,
} from "lightweight-charts";
import { useEffect, useRef, useState } from "react";
import { cssVar } from "@/components/layout/theme";

const IST = 19800;
const FONT = "Inter, ui-sans-serif, system-ui, sans-serif";

function useThemeKey() {
  const [k, setK] = useState(0);
  useEffect(() => {
    const h = () => setK((x) => x + 1);
    window.addEventListener("trikaal:theme", h);
    return () => window.removeEventListener("trikaal:theme", h);
  }, []);
  return k;
}

function baseOptions(height: number, timeVisible: boolean) {
  return {
    height,
    autoSize: true,
    layout: { background: { type: ColorType.Solid, color: cssVar("--bg") }, textColor: cssVar("--text-2"), fontFamily: FONT, fontSize: 11, attributionLogo: false },
    grid: { vertLines: { visible: false }, horzLines: { color: cssVar("--border") } },
    rightPriceScale: { borderVisible: false },
    timeScale: { borderVisible: false, timeVisible, secondsVisible: false },
    crosshair: { vertLine: { color: cssVar("--text-3"), labelBackgroundColor: cssVar("--text-2") }, horzLine: { color: cssVar("--text-3"), labelBackgroundColor: cssVar("--text-2") } },
  };
}

export type Candles = { bars: any[]; marks: { t: number; kind: string; pair: string }[] };

export const SMA_STYLE = [
  { k: "sma5", label: "SMA 5", color: "#2f80ed" },
  { k: "sma20", label: "SMA 20", color: "#f2994a" },
  { k: "sma50", label: "SMA 50", color: "#9b51e0" },
  { k: "sma200", label: "SMA 200", color: "#828282" },
];

export function PriceChart({ data, height = 420, intraday = true, show }: { data: Candles | null; height?: number; intraday?: boolean; show: Record<string, boolean> }) {
  const el = useRef<HTMLDivElement>(null);
  const api = useRef<any>(null);
  const fitted = useRef(false);
  const themeKey = useThemeKey();

  useEffect(() => {
    const ch: IChartApi = createChart(el.current!, baseOptions(height, intraday));
    const up = cssVar("--up"),
      down = cssVar("--down");
    const c = ch.addSeries(CandlestickSeries, { upColor: up, downColor: down, borderVisible: false, wickUpColor: up, wickDownColor: down });
    const v = ch.addSeries(HistogramSeries, { priceScaleId: "vol", priceFormat: { type: "volume" }, lastValueVisible: false, priceLineVisible: false });
    ch.priceScale("vol").applyOptions({ scaleMargins: { top: 0.84, bottom: 0 } });
    const s = SMA_STYLE.map((x) => ch.addSeries(LineSeries, { color: x.color, lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }));
    const m = createSeriesMarkers(c, [] as any[]);
    api.current = { ch, c, v, s, m, up, down };
    fitted.current = false;
    return () => ch.remove();
  }, [height, intraday, themeKey]);

  useEffect(() => {
    const a = api.current;
    if (!data || !a) return;
    const t = (x: number) => (x + IST) as UTCTimestamp;
    a.c.setData(data.bars.map((b: any) => ({ time: t(b.t), open: b.o, high: b.h, low: b.l, close: b.c })));
    a.v.setData(data.bars.map((b: any) => ({ time: t(b.t), value: b.v ?? 0, color: b.c >= b.o ? `${a.up}55` : `${a.down}55` })));
    SMA_STYLE.forEach((x, i) => a.s[i].setData(show[x.k] ? data.bars.filter((b: any) => b[x.k] != null).map((b: any) => ({ time: t(b.t), value: b[x.k] })) : []));
    a.m.setMarkers(
      data.marks
        .filter((mk) => (mk.pair === "5x20" ? show.sma5 && show.sma20 : show.sma50 && show.sma200))
        .map((mk) => ({
          time: t(mk.t) as Time,
          position: mk.kind === "bull" ? "belowBar" : "aboveBar",
          color: mk.kind === "bull" ? a.up : a.down,
          shape: mk.kind === "bull" ? "arrowUp" : "arrowDown",
          text: mk.pair === "50x200" ? (mk.kind === "bull" ? "Golden cross" : "Death cross") : "",
        })),
    );
    if (!fitted.current) {
      a.ch.timeScale().fitContent();
      fitted.current = true;
    }
  }, [data, show, themeKey]);

  return <div ref={el} style={{ height }} />;
}

export type LineSeriesDef = { name: string; color: string; points: { d: string; v: number }[]; dashed?: boolean; width?: number };

/** Daily line chart (IC curves, equity curves). */
export function LinesChart({ series, height = 260, fmt }: { series: LineSeriesDef[]; height?: number; fmt?: (v: number) => string }) {
  const el = useRef<HTMLDivElement>(null);
  const themeKey = useThemeKey();
  useEffect(() => {
    const ch = createChart(el.current!, { ...baseOptions(height, false), localization: fmt ? { priceFormatter: fmt } : undefined });
    for (const s of series) {
      const ls = ch.addSeries(LineSeries, {
        color: s.color,
        lineWidth: (s.width ?? 1.5) as any,
        lineStyle: s.dashed ? LineStyle.Dashed : LineStyle.Solid,
        priceLineVisible: false,
        lastValueVisible: true,
        title: "",
      });
      ls.setData(s.points.map((p) => ({ time: p.d as Time, value: p.v })));
    }
    ch.timeScale().fitContent();
    return () => ch.remove();
  }, [series, height, fmt, themeKey]);
  return (
    <div>
      <div ref={el} style={{ height }} />
      <div className="mt-2 flex flex-wrap gap-4 text-[12px] text-ink-2">
        {series.map((s) => (
          <span key={s.name} className="flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-4" style={{ background: s.color, opacity: s.dashed ? 0.6 : 1 }} />
            {s.name}
          </span>
        ))}
      </div>
    </div>
  );
}
