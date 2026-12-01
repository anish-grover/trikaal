# Trikaal — Nifty 500 point-in-time AI stock intelligence (MVP)

What to buy (fundamental quality rules), when to buy (SMA 5/20 and 50/200 crosses on
5m/15m/1h/1D, confirmed by volume), and which signals to trust (a PiT model that ranks
stocks and estimates P(target before stop)). Every claim is tested on **NIFTY500-PiT Bench**.

> **The MVP runs on a seeded synthetic NSE-like market.** Tickers and companies are invented,
> and the benchmark numbers say nothing about real Indian equities. Real data plugs in by
> writing the same lake tables (see "Swapping in real data"). This is not investment advice.

## Run it

```bash
./dev.sh          # API on :8000 (docs at /docs), dashboard on :3000
```

The first boot builds the lake, runs the PiT audit and the full benchmark, and exports the
production model (about 4 minutes; the boot screen streams the logs). Later boots take about 10 s.
To reproduce everything from scratch: `cd backend && .venv/bin/python -m trikaal.build --force`.

Replay speed is in the top bar (0.5× to 4×; 1× = 2 s per 5-minute bar). ⌘K searches stocks. Backend logs are on the System page and in the status bar.

## What runs

| Layer | MVP implementation | TRD target |
|---|---|---|
| Sources | Factor-model simulator: regimes incl. a 2020-style crash, sectors, splits/bonuses, delivery %, U-shaped intraday volume, flow shocks, quarterly XBRL-like filings (25–58-day lag, restatements), shareholding, announcements, index joiners/leavers/delistings | Kite/Upstox WS, bhavcopy (jugaad-data), NSE XBRL |
| Storage | Parquet PiT lake with `known_time` on every row | + TimescaleDB, Redis Streams, pgvector |
| Features | 72 daily features: rules, RVOL, delivery z, PiT fundamentals (ROE, ROCE, D/E, ICR, CFO/PAT, P/E, PEG, pledge, F-score lite, sector quality pct), Alpha158-style, market context | + Kronos embeddings, TSFM quantiles, text |
| Models | Rule baselines, factors, Ridge, GBDT (LightGBM-style), MLP, **Trikaal-Net-lite** (all blocks + market-gated inputs, GBDT ⊕ MLP); 1D and intraday meta-label heads; ACI conformal band | Full Trikaal-Net (Kronos + MASTER-style attention) |
| Live | Tick → candle builder → incremental multi-TF features → triggers → scoring → alerts → paper journal → nightly PiT rebuild after each close. Warm-up history is replayed through the same code path (P2). | same |
| Serving | FastAPI REST per TRD §11 + `/v1/stream` WebSocket (logs, bars, signals, regime, latency, journal) | + Telegram/email |
| UI | Next.js 16, broker-terminal layout (see `docs/DESIGN.md`): watchlist, dashboard, signals with explanation drawer, Groww-style stock pages, screener, paper journal, research report, system logs; light and dark themes | |

## PRD functional requirements

| ID | Status |
|---|---|
| F1 PiT universe | ✅ membership table with joiners/leavers; `/v1/universe?date=` |
| F2 Candles 5m/15m/1h/1D, CA-adjusted | ✅ tick-built (simulated ticks); backward adjustment factors |
| F3 SMA crosses, closed candles, no repaint | ✅ shared `TFBuffer.step_features` for replay and live |
| F4 RVOL (time-of-day), delivery z | ✅ |
| F5 Quality engine traceable to filings | ✅ filing ids + known_time in `/v1/quality` and why-cards |
| F6 Composite scores | ◐ sector quality pct + F-score lite; Altman Z / Beneish M need balance-sheet items the simulator lacks |
| F7 Ranking + meta-label probability | ✅ (lite model) |
| F8 Conformal band | ✅ ACI; coverage is reported on the bench and the journal |
| F9 Regime banner | ✅ every bar |
| F10 Alerts with cooldown | ◐ in-app with cooldown; Telegram/email pending |
| F11 Why-card, numbers from code | ✅ template analyst, occlusion attributions, citations |
| F12 Paper journal | ✅ auto-resolves target / stop / time |
| F13 Backtester shares live code | ✅ for features and triggers |
| F14 Bench, one command | ✅ `python -m trikaal.build --force` |
| F15 User presets | ◐ `configs/thresholds.yaml`; per-user UI pending |
| F16 Broker hand-off | ⛔ off by design in v1 |

## Benchmark honesty

The best baseline is chosen on validation, the test window (2023–2025) is scored once per
build, and the pre-registered criteria from TRD §8.6 are evaluated automatically. **On the
current synthetic seed, Trikaal-Net-lite does not beat the best baselines, and the bench
page shows those criteria as FAIL.** That is the protocol working, not a bug to tune away.

The PiT audit rebuilds 1,000 (symbol, t) pairs from truncated data and runs a shuffle-future
test on every build. You can rerun it from the bench page.

## Swapping in real data

`backend/trikaal/data/lake.py::build_lake` writes `bars_1d`, `bars_5m`, `delivery_daily`,
`fundamentals_pit`, `shareholding_pit`, `announcements`, `corporate_actions` and
`universe_membership`. A real loader that writes the same columns, with honest
`known_time` stamps, drops in unchanged. The live engine's `MarketSim.next_bar` is the
only place a broker WebSocket adapter has to replace.

## Layout

```
backend/trikaal/
  data/      synthetic market + PiT lake        pit/       as-of joins, leakage audit
  features/  daily engine, store, labels        models/    rankers (baselines, Trikaal-Net-lite)
  calib/     adaptive conformal band            bench/     walk-forward runner, metrics, costs, portfolios
  live/      candle builder, TF buffers, engine agents/     template analyst (why-card text)
  api/       FastAPI app
web/         Next.js dashboard
```
