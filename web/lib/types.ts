export type LogRec = {
  seq: number;
  ts: string;
  t: number;
  level: "INFO" | "OK" | "WARN" | "ERROR" | "DEBUG";
  module: string;
  msg: string;
  fields?: Record<string, unknown>;
};

export type Signal = {
  signal_id: string;
  ts: string;
  symbol: string;
  name: string;
  sector: string;
  tf: "5m" | "15m" | "1h" | "1d";
  rule: string;
  pair: string;
  price: number;
  rvol: number;
  deliv_z: number | null;
  quality_pct: number | null;
  quality_pass: boolean;
  checks_passed: number;
  score: number;
  p_success: number;
  p_band: [number, number];
  stop: number;
  target: number;
  horizon_bars: number;
  confirmed: boolean;
  kind: "alert" | "watch";
  head: string;
  regime: string | null;
  versions: Record<string, string>;
};

export type Regime = {
  ts: string;
  level: number;
  chg_pct: number;
  vix: number;
  breadth200: number;
  adv: number;
  dec: number;
  trend: number;
  label: "RISK-ON" | "RISK-OFF" | "NEUTRAL";
  sectors: { sector: string; chg: number }[];
  gainers: { symbol: string; chg: number; price: number }[];
  losers: { symbol: string; chg: number; price: number }[];
};

export type Funnel = {
  universe: number;
  quality: number;
  uptrend: number;
  triggers_bar: number;
  triggers_today: number;
  alerts_today: number;
  open: number;
};

export type Latency = {
  last?: Record<string, number>;
  stages: Record<string, { p50: number; p95: number; budget: number | null }>;
  bars: number;
};

export type JournalSummary = {
  closed: number;
  open: number;
  hits: number;
  hit_rate: number | null;
  ci: [number, number];
  by_tf: Record<string, { n: number; hits: number; hit_rate: number | null; ci: [number, number]; avg_ret: number | null; avg_p: number | null }>;
  calibration: { bin: string; pred: number; real: number; n: number }[];
  equity: number[];
  aci: { intraday_alpha: number; intraday_coverage: number | null; daily_alpha: number; daily_coverage: number | null };
};

export type LiveStatus = {
  status: "loading" | "pre-open" | "open" | "closed" | "post-market";
  session: string;
  bar: number;
  clock: string;
  bar_seconds: number;
  paused: boolean;
  members: number;
  ticks_total: number;
  versions: Record<string, string>;
  meta_card: { auc: number; precision_at_30: number; cal_hit_rate: number; lift_pp: number; n_train: number; n_cal: number; brier: number };
  synthetic: boolean;
};

export type StatusResp = {
  boot: { phase: string; t0: number; error: string | null; uptime: number };
  build: { stage: string; progress: number; error: string | null };
  stages: string[];
  live?: LiveStatus;
};

export type BarEvent = { ts: string; clock: string; bar: number; session: string; ticks: number; triggers: number; alerts: number; tfs: string[] };
