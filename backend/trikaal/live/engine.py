"""Live engine (TRD §9): ticks -> candles -> incremental features -> rule triggers ->
meta-label + rank scoring -> conformal band -> alerts -> paper journal, on an accelerated
exchange clock. Every stage is timed against the TRD latency budget and logged to the bus.
"""
from __future__ import annotations

import math
import pickle
import threading
import time
from collections import defaultdict, deque

import numpy as np
import pandas as pd

from ..calib.conformal import AdaptiveBand
from ..data.lake import load_lake, load_sim, trading_days
from ..data.synthetic import BARS_PER_SESSION, session_slots
from ..features.daily import ALL_FEATURES, LOOKBACK, build_daily_features
from ..features.labels import triple_barrier
from ..features.store import normalize
from ..logbus import BUS, IST, Timer, log
from ..pit.asof import BAR_CLOSE
from ..settings import SETTINGS
from .bars import GROUPS, LAST_SLOT, PAIRS, TF_CODE, TF_MINUTES, CandleBuilder, TFBuffer
from .meta import META_COLS, MetaHead

PER_SESSION = {"5m": BARS_PER_SESSION, "15m": len(GROUPS["15m"]), "1h": len(GROUPS["1h"])}
BUDGET_MS = {"candles": 200, "features": 300, "model": 300, "conformal_rank": 100, "fanout": 500, "total": 2400}
FRAME_KEYS = ("open", "high", "low", "close", "volume", "deliv", "raw_close", "member")


def _f(x, nd=4):
    try:
        x = float(x)
    except (TypeError, ValueError):
        return None
    return None if not math.isfinite(x) else round(x, nd)


def wilson(k: int, n: int, z: float = 1.645) -> tuple[float, float]:
    if n == 0:
        return (0.0, 1.0)
    p = k / n
    den = 1 + z * z / n
    c = (p + z * z / (2 * n)) / den
    h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / den
    return (max(0.0, c - h), min(1.0, c + h))


class LiveEngine:
    def __init__(self) -> None:
        S = SETTINGS
        self.lock = threading.RLock()
        self.th = S.thresholds
        self.bar_seconds = S.bar_seconds
        self.paused = False
        self.stop_flag = threading.Event()
        self.status = "loading"
        log("live", "starting live engine · loading PiT lake, production model and simulator state")
        self.lake = load_lake()
        with open(S.artifacts_dir / "production.pkl", "rb") as fh:
            self.prod = pickle.load(fh)
        self.sim = load_sim()
        L = self.lake
        last_ok = L.member.iloc[-1].to_numpy() & L.close.iloc[-1].notna().to_numpy()
        self.mi = np.flatnonzero(last_ok)
        self.n = len(self.mi)
        self.syms = L.symbols[self.mi]
        meta = L.meta.set_index("symbol").loc[self.syms]
        self.names = meta["name"].to_numpy()
        self.sectors = meta["sector"].to_numpy()
        self.is_fin = meta["is_fin"].to_numpy(dtype=bool)
        self.sym_pos = {s: i for i, s in enumerate(self.syms)}
        self.frames = {k: getattr(L, k).iloc[-(LOOKBACK + 60):].copy() for k in FRAME_KEYS}
        self.slots = session_slots()
        self.signals: deque = deque(maxlen=6000)
        self.sig_index: dict[str, dict] = {}
        self.sig_x: dict[str, np.ndarray] = {}
        self.journal: list[dict] = []
        self.open_trades: list[dict] = []
        self.cooldown: dict[tuple, int] = {}
        self.lat: dict[str, deque] = defaultdict(lambda: deque(maxlen=300))
        self.counters = defaultdict(int)
        self.bar_count = 0
        self.session_date = pd.Timestamp(S.live_date)
        self.bar_idx = -1
        self.regime: dict = {}
        self.heat: list = []
        self.quotes: dict = {}
        self.funnel: dict = {}
        self.today_triggers = 0
        self.today_alerts = 0
        self.ticks_total = 0
        self._build_daily_context(emit_signals=False)
        self._replay_and_train()
        band_p, band_y = self.prod["meta_1d_cal"]
        self.band_1d = AdaptiveBand(band_p, band_y)
        self._daily_triggers(self.ctx_date)            # yesterday's 1D triggers enter the feed
        self.day_high, self.day_low = self.prev_close.copy(), self.prev_close.copy()
        px = [round(float(x), 2) for x in self.prev_close]
        self.quotes = {"chg": [0.0] * self.n, "px": px, "hi": px, "lo": px}
        self.status = "pre-open"
        log("live", f"engine ready · {self.n} PiT members · bar = {self.bar_seconds:.1f}s wall-clock per 5m", "OK")

    # ================================================================== daily context (nightly path)
    def _build_daily_context(self, emit_signals: bool) -> None:
        fr = {k: v.iloc[-LOOKBACK:] for k, v in self.frames.items()}
        date = fr["close"].index[-1]
        cutoff = date + BAR_CLOSE
        L = self.lake
        fund = L.fundamentals[L.fundamentals["known_time"] <= cutoff]
        shp = L.shareholding[L.shareholding["known_time"] <= cutoff]
        with Timer("features", f"PiT daily feature rebuild as of {date:%Y-%m-%d} ({len(ALL_FEATURES)} features, "
                               f"filings known ≤ {cutoff:%d %b %H:%M})"):
            feats = build_daily_features(fr["open"], fr["high"], fr["low"], fr["close"], fr["volume"], fr["deliv"],
                                         fr["raw_close"], fr["member"], fund, shp, L.meta)
        self.daily_feats = feats
        cols = self.mi
        raw = {k: feats[k].iloc[-1].to_numpy()[cols].astype(float) for k in ALL_FEATURES}
        mem = fr["member"]
        z = {k: normalize(k, feats[k].iloc[[-1]], mem.iloc[[-1]]).iloc[0].to_numpy()[cols] for k in ALL_FEATURES}
        zdf = pd.DataFrame(z)
        zdf["date"] = np.datetime64(date)
        with Timer("model", f"Trikaal-Net-lite rank head scored {self.n} members"):
            score = self.prod["ranker"].predict(zdf)
        self.daily_z = zdf
        self.ctx_date = date
        self.raw = raw
        self.score_pct = pd.Series(score).rank(pct=True).to_numpy()
        self.sma200d = fr["close"].iloc[-200:].mean().to_numpy()[cols]
        self.prev_close = fr["close"].iloc[-1].to_numpy()[cols]
        idx_ret = fr["close"].pct_change(fill_method=None).where(mem).mean(axis=1).fillna(0)
        self.idx_series = (1 + idx_ret).cumprod()
        base = 10000.0 / float(self.idx_series.iloc[-200])
        self.idx_level_prev = float(self.idx_series.iloc[-1] * base)
        self.idx_sma200 = float(self.idx_series.iloc[-200:].mean() * base)
        self._quality_checks()
        if emit_signals:
            self._daily_triggers(date)

    def _quality_checks(self) -> None:
        q = self.th["quality"]
        r = self.raw
        checks = {
            "ROE ≥ 15%": r["roe"] >= q["min_roe"],
            "ROCE ≥ 15%": r["roce"] >= q["min_roce"],
            "D/E ≤ 1": np.where(self.is_fin, True, np.nan_to_num(r["de"], nan=9) <= q["max_de"]),
            "ICR ≥ 3": np.where(self.is_fin, True, np.nan_to_num(r["icr"], nan=0) >= q["min_icr"]),
            "CFO/PAT ≥ 0.7": np.nan_to_num(r["cfo_pat"], nan=0) >= q["min_cfo_pat"],
            "Pledge ≤ 10%": np.nan_to_num(r["pledge"], nan=1) <= q["max_pledge"],
            "Promoter ≥ 30%": np.nan_to_num(r["promoter"], nan=0) >= q["min_promoter"],
        }
        self.check_names = list(checks)
        self.check_matrix = np.stack([np.asarray(v, dtype=bool) for v in checks.values()], axis=1)
        self.n_checks = self.check_matrix.sum(1)
        self.quality_pass = (self.n_checks == len(checks)) & (np.nan_to_num(r["quality_pct"]) >= 0.5)
        self.uptrend = np.nan_to_num(r["state_50_200"]) > 0

    # ================================================================== replay + meta training
    def _replay_and_train(self) -> None:
        L = self.lake
        b5 = L.bars_5m
        with Timer("live", "pivoted warm-up 5m history"):
            wide = {c: b5.pivot(index="ts_open", columns="symbol", values=c).reindex(columns=self.syms)
                    for c in ("open", "high", "low", "close", "volume")}
        ts = list(wide["close"].index)
        O, H, Lo, C, V = (wide[c].to_numpy() for c in ("open", "high", "low", "close", "volume"))
        T = len(ts)
        S = T // BARS_PER_SESSION
        self.buf = {tf: TFBuffer(tf, *(np.empty((0, self.n)) for _ in range(5)), [], PER_SESSION[tf])
                    for tf in ("5m", "15m", "1h")}
        dates = pd.DatetimeIndex(sorted({t.normalize() for t in ts}))
        fdates = self.daily_feats["close_sma200"].index
        rows_X, rows_meta = [], []
        t0 = time.perf_counter()
        for k in range(S):
            d = dates[k]
            prow = fdates.get_indexer([d])[0] - 1          # previous trading day's PiT context
            ctx = {n: self.daily_feats[n].iloc[prow].to_numpy()[self.mi].astype(float)
                   for n in ("deliv_z", "quality_pct", "close_sma200", "roc20")}
            prev_close = C[k * BARS_PER_SESSION - 1] if k > 0 else self.frames["close"].loc[:d].iloc[-2].to_numpy()[self.mi]
            for b in range(BARS_PER_SESSION):
                t = k * BARS_PER_SESSION + b
                closed = self._on_5m_bar(O[t], H[t], Lo[t], C[t], V[t], ts[t], b)
                sess_ret = C[t] / prev_close - 1
                mret = float(np.nanmean(sess_ret))
                for tf, feat in closed:
                    for pair, idx, X in self._trigger_rows(tf, feat, ctx, sess_ret, mret, b):
                        rows_X.append(X)
                        rows_meta.append(np.column_stack([np.full(len(idx), TF_CODE[tf]), np.full(len(idx), feat["t"]),
                                                          idx, np.full(len(idx), k),
                                                          feat["atr"][idx] / feat["close"][idx]]))
        X = np.vstack(rows_X)
        M = np.vstack(rows_meta)
        y = np.zeros(len(X), dtype=int)
        valid = np.zeros(len(X), dtype=bool)
        for tf in ("5m", "15m", "1h"):
            m = M[:, 0] == TF_CODE[tf]
            B = self.buf[tf]
            cfg = self.th["triple_barrier"][tf]
            tb = triple_barrier(B.O[:B.t], B.H[:B.t], B.L[:B.t], M[m, 1].astype(int), M[m, 2].astype(int),
                                M[m, 4], cfg["H"], cfg["k"])
            y[m], valid[m] = tb["label"], tb["valid"]
        log("live", f"replayed {T:,} warm-up 5m bars × {self.n} symbols through the live code path · "
                    f"{len(X):,} rule triggers ({valid.sum():,} labelled) · {(time.perf_counter() - t0):.1f} s", "OK")
        self.meta = MetaHead()
        card = self.meta.fit(X[valid], y[valid], M[valid, 3], cal_from=S - 10)
        self.meta_card = card
        log("model", f"intraday meta-label head: AUC {card['auc']:.3f} · precision@30% {card['precision_at_30']:.1%} vs "
                     f"base {card['cal_hit_rate']:.1%} ({card['lift_pp']:+.1f} pp) · {card['n_train']:,} train / "
                     f"{card['n_cal']:,} calibration triggers", "OK")
        self.last_close_5m = C[-1]
        self.today_open = None

    # ================================================================== shared bar path
    def _on_5m_bar(self, o, h, l, c, v, ts, slot) -> list[tuple[str, dict]]:
        b5 = self.buf["5m"]
        b5.append(o, h, l, c, v, ts)
        closed = [("5m", b5.step_features())]
        for tf in ("15m", "1h"):
            j = LAST_SLOT[tf].get(slot)
            if j is None:
                continue
            g = GROUPS[tf][j]
            lo = b5.t - len(g)
            B = self.buf[tf]
            B.append(b5.O[lo], b5.H[lo:b5.t].max(0), b5.L[lo:b5.t].min(0), b5.C[b5.t - 1], b5.V[lo:b5.t].sum(0),
                     b5.ts[lo])
            closed.append((tf, B.step_features()))
        return closed

    def _trigger_rows(self, tf, feat, ctx, sess_ret, mret, slot):
        out = []
        for pi, (f, s) in enumerate(PAIRS):
            idx = np.flatnonzero(feat[f"bull_{f}_{s}"])
            if len(idx) == 0:
                continue
            X = np.column_stack([
                np.full(len(idx), TF_CODE[tf]), np.full(len(idx), pi), feat["rvol"][idx], ctx["deliv_z"][idx],
                ctx["quality_pct"][idx], feat[f"gap_{f}_{s}"][idx], (feat["atr"] / feat["close"])[idx], sess_ret[idx],
                np.full(len(idx), mret), np.full(len(idx), slot / BARS_PER_SESSION), feat[f"since_{f}_{s}"][idx],
                ctx["close_sma200"][idx], ctx["roc20"][idx]]).astype(np.float64)
            out.append(((f, s), idx, X))
        return out

    # ================================================================== live loop
    def run(self) -> None:
        cal = trading_days(SETTINGS.live_date, "2027-12-31")
        di = 0
        while not self.stop_flag.is_set():
            self.session_date = cal[di]
            self._session(self.session_date)
            if self.stop_flag.is_set():
                break
            self._nightly(self.session_date)
            di += 1

    def _wait(self, seconds: float) -> None:
        end = time.time() + seconds
        while (time.time() < end or self.paused) and not self.stop_flag.is_set():
            time.sleep(0.05)

    def _session(self, date: pd.Timestamp) -> None:
        self.status = "pre-open"
        self.today_triggers = self.today_alerts = 0
        self._publish_status()
        log("ingest", f"pre-open {date:%a %d %b %Y} · broker WebSocket (simulated feed) connected · "
                      f"subscribed {self.n} instruments in 1 connection (limit 3,000)")
        log("pit", f"universe as of {date:%Y-%m-%d}: {self.n} Nifty 500 members (PiT, survivorship-free) · "
                   f"context from close of {self.ctx_date:%Y-%m-%d}")
        log("screener", f"quality preset (the brief): {int(self.quality_pass.sum())} pass · "
                        f"{int((self.quality_pass & self.uptrend).sum())} also in a 1D 50/200 uptrend")
        self._wait(self.bar_seconds * 1.5)
        self.sim.start_session(date)
        self.status = "open"
        self._publish_status()
        log("live", f"market open 09:15 IST · {date:%d %b %Y}", "OK")
        cb = CandleBuilder(self.sim.n)
        self.today_open = None
        for b in range(BARS_PER_SESSION):
            if self.stop_flag.is_set():
                return
            t_bar = time.perf_counter()
            self.bar_idx = b
            self._bar(cb, date, b)
            spent = time.perf_counter() - t_bar
            self._wait(max(0.05, self.bar_seconds - spent))
        self.status = "closed"
        self._publish_status()

    def _bar(self, cb: CandleBuilder, date: pd.Timestamp, b: int) -> None:
        lat = {}
        t0 = time.perf_counter()
        tick = self.sim.next_bar()
        px, vol = tick["ticks_px"], tick["ticks_vol"]
        for j in range(px.shape[0]):                       # ticks stream in
            cb.on_ticks(px[j:j + 1], vol[j:j + 1])
        n_ticks = cb.ticks
        o, h, l, c, v = (x[self.mi] for x in cb.close_bar())
        self.ticks_total += n_ticks
        ts_open = pd.Timestamp(f"{date:%Y-%m-%d} {self.slots[b]}")
        ts_close = ts_open + pd.Timedelta(minutes=5)
        lat["candles"] = (time.perf_counter() - t0) * 1000
        if self.today_open is None:
            self.today_open = o.copy()
            self.day_high, self.day_low = h.copy(), l.copy()
        else:
            self.day_high, self.day_low = np.maximum(self.day_high, h), np.minimum(self.day_low, l)

        t1 = time.perf_counter()
        with self.lock:
            closed = self._on_5m_bar(o, h, l, c, v, ts_open, b)
        lat["features"] = (time.perf_counter() - t1) * 1000

        t2 = time.perf_counter()
        sess_ret = c / self.prev_close - 1
        mret = float(np.nanmean(sess_ret))
        ctx = {"deliv_z": self.raw["deliv_z"], "quality_pct": self.raw["quality_pct"],
               "close_sma200": self.raw["close_sma200"], "roc20": self.raw["roc20"]}
        new_signals, n_trig = [], 0
        batch = [(tf, feat, pair, idx, X) for tf, feat in closed
                 for pair, idx, X in self._trigger_rows(tf, feat, ctx, sess_ret, mret, b)]
        if batch:
            P = self.meta.predict(np.vstack([x[4] for x in batch]))    # one batched forward per bar
            k = 0
            for tf, feat, pair, idx, X in batch:
                n_trig += len(idx)
                for j, i in enumerate(idx):
                    sig = self._make_signal(tf, pair, int(i), float(P[k + j]), X[j], feat, ts_close)
                    if sig:
                        new_signals.append(sig)
                k += len(idx)
        lat["model"] = (time.perf_counter() - t2) * 1000

        t3 = time.perf_counter()
        self.today_triggers += n_trig
        alerts = [s for s in new_signals if s["kind"] == "alert"]
        self.today_alerts += len(alerts)
        self._journal_step(o, h, l, c, ts_close)
        lat["conformal_rank"] = (time.perf_counter() - t3) * 1000

        t4 = time.perf_counter()
        self._update_regime(c, ts_close, b)
        clock = ts_close.strftime("%H:%M")
        log("candles", f"{clock} bar closed · {self.n} symbols · {n_ticks:,} ticks aggregated "
                       f"({', '.join(tf for tf, _ in closed)})", "DEBUG")
        tf_counts = defaultdict(int)
        for s in new_signals:
            tf_counts[s["tf"]] += 1
        if n_trig:
            log("rules", f"{clock} {n_trig} SMA bull crosses detected · "
                         f"{sum(1 for s in new_signals if s['confirmed'])} volume-confirmed on quality names · "
                         + " ".join(f"{k}:{v}" for k, v in sorted(tf_counts.items())))
        for s in sorted(alerts, key=lambda s: -s["p_success"])[:6]:
            log("alerts", f"▲ {s['symbol']} {s['tf']} SMA{s['pair'].replace('x', '×')} bull · ₹{s['price']:,.2f} · "
                          f"RVOL {s['rvol']:.1f}× · p={s['p_success']:.2f} [{s['p_band'][0]:.2f}, {s['p_band'][1]:.2f}] · "
                          f"rank {s['score']:.2f}", "OK")
        publish = alerts + sorted([s for s in new_signals if s["kind"] == "watch"], key=lambda s: -s["p_success"])[:3]
        for s in publish:
            BUS.publish({"type": "signal", "data": s})
        BUS.publish({"type": "bar", "data": {"ts": ts_close.isoformat(), "clock": clock, "bar": b,
                                             "session": f"{date:%Y-%m-%d}", "ticks": n_ticks,
                                             "triggers": n_trig, "alerts": len(alerts),
                                             "tfs": [tf for tf, _ in closed]}})
        BUS.publish({"type": "regime", "data": self.regime})
        BUS.publish({"type": "quotes", "data": self.quotes})
        self.funnel = self._funnel(n_trig)
        BUS.publish({"type": "funnel", "data": self.funnel})
        lat["fanout"] = (time.perf_counter() - t4) * 1000
        lat["total"] = (time.perf_counter() - t0) * 1000
        for k, v in lat.items():
            self.lat[k].append(v)
        self.bar_count += 1
        BUS.publish({"type": "latency", "data": {"last": {k: round(v, 2) for k, v in lat.items()}, **self.latency()}})
        if b % 6 == 0:
            log("pipeline", f"{clock} stage latency (ms) · candles {lat['candles']:.1f} · features {lat['features']:.1f} · "
                            f"model {lat['model']:.1f} · fan-out {lat['fanout']:.1f} · total {lat['total']:.1f} "
                            f"(budget {BUDGET_MS['total']:,})")
        if b % 12 == 6:
            r = self.regime
            log("regime", f"{clock} {r['label']} · index {r['level']:,.0f} ({r['chg_pct']:+.2f}%) · VIX* {r['vix']:.1f} · "
                          f"breadth>200DMA {r['breadth200']:.0%} · A/D {r['adv']}/{r['dec']}")

    # ================================================================== signals
    def _make_signal(self, tf, pair, i, p, x, feat, ts_close) -> dict | None:
        key = (i, tf)
        tf_bar = feat["t"]
        cd = self.th["alerts"]["cooldown_bars"]
        if key in self.cooldown and tf_bar - self.cooldown[key] < cd:
            return None
        self.cooldown[key] = tf_bar
        f, s = pair
        price = float(feat["close"][i])
        atr_pct = float(feat["atr"][i] / price)
        cfg = self.th["triple_barrier"][tf]
        lo, hi = self.meta.band.band(p)
        rvol = float(feat["rvol"][i]) if np.isfinite(feat["rvol"][i]) else 1.0
        confirmed = bool(rvol >= self.th["volume"]["min_rvol"]) and bool(self.quality_pass[i])
        return self._register(tf, f, s, i, price, atr_pct, cfg, p, (lo, hi), rvol, confirmed, x, ts_close, "meta_intraday")

    def _register(self, tf, f, s, i, price, atr_pct, cfg, p, band, rvol, confirmed, x, ts_close, head) -> dict:
        sym = self.syms[i]
        ts = ts_close.tz_localize(IST) if ts_close.tzinfo is None else ts_close
        sid = f"{ts.isoformat()}|{sym}|{tf}|{f}x{s}"
        sig = {
            "signal_id": sid, "ts": ts.isoformat(), "symbol": sym, "name": self.names[i], "sector": self.sectors[i],
            "tf": tf, "rule": f"SMA{f}x{s}_bull", "pair": f"{f}x{s}", "price": round(price, 2),
            "rvol": round(rvol, 2), "deliv_z": _f(self.raw["deliv_z"][i], 2), "quality_pct": _f(self.raw["quality_pct"][i], 2),
            "quality_pass": bool(self.quality_pass[i]), "checks_passed": int(self.n_checks[i]),
            "score": round(float(self.score_pct[i]), 3), "p_success": round(p, 3),
            "p_band": [round(band[0], 3), round(band[1], 3)],
            "stop": round(price * (1 - cfg["k"] * atr_pct), 2), "target": round(price * (1 + cfg["k"] * atr_pct), 2),
            "horizon_bars": cfg["H"], "confirmed": confirmed, "kind": "alert" if confirmed else "watch",
            "head": head, "regime": self.regime.get("label"),
            "versions": {"data": SETTINGS.data_version, "features": SETTINGS.feature_version,
                         "model": SETTINGS.model_version, "code": "dev"},
        }
        with self.lock:
            self.signals.append(sig)
            self.sig_index[sid] = sig
            self.sig_x[sid] = x
            if len(self.sig_index) > 7000:
                for old in list(self.sig_index)[:1000]:
                    self.sig_index.pop(old, None)
                    self.sig_x.pop(old, None)
            if confirmed:
                exp5 = cfg["H"] * (TF_MINUTES[tf] // 5) if tf != "1d" else cfg["H"] * BARS_PER_SESSION
                self.open_trades.append({"signal_id": sid, "symbol": sym, "i": i, "tf": tf, "p": p, "band": band,
                                         "stop": sig["stop"], "target": sig["target"], "entry": None,
                                         "opened": sig["ts"], "bars": 0, "expiry": exp5, "head": head})
        return sig

    def _daily_triggers(self, date: pd.Timestamp) -> None:
        r = self.raw
        cand = np.flatnonzero((np.nan_to_num(r["x_5_20_bull"]) == 1) | (np.nan_to_num(r["x_50_200_bull"]) == 1))
        if len(cand) == 0:
            return
        feats = self.prod["meta_1d_features"]
        X = self.daily_z[feats].to_numpy(dtype=np.float32)[cand]
        p = self.prod["meta_1d"].predict_proba(X)[:, 1]
        cfg = self.th["triple_barrier"]["1d"]
        ts_close = date + BAR_CLOSE
        n_alert = 0
        for j, i in enumerate(cand):
            pair = (50, 200) if r["x_50_200_bull"][i] == 1 else (5, 20)
            rvol = float(np.nan_to_num(r["rvol"][i], nan=1.0))
            confirmed = rvol >= self.th["volume"]["min_rvol"] and bool(self.quality_pass[i])
            band = self.band_1d.band(float(p[j]))
            sig = self._register("1d", pair[0], pair[1], int(i), float(self.prev_close[i]), float(r["atr_pct"][i]), cfg,
                                 float(p[j]), band, rvol, confirmed, X[j], ts_close, "meta_1d")
            n_alert += confirmed
            if confirmed:
                BUS.publish({"type": "signal", "data": sig})
        log("rules", f"1D close {date:%d %b}: {len(cand)} daily SMA bull crosses · {n_alert} volume-confirmed on "
                     f"quality names → scored by the 1D meta-label head", "OK")

    # ================================================================== journal
    def _journal_step(self, o, h, l, c, ts_close) -> None:
        done = []
        for tr in self.open_trades:
            i = tr["i"]
            if tr["entry"] is None:
                tr["entry"] = float(o[i])               # filled at the next bar's open
            tr["bars"] += 1
            outcome = None
            if l[i] <= tr["stop"]:
                outcome, px = "stop", tr["stop"]
            elif h[i] >= tr["target"]:
                outcome, px = "target", tr["target"]
            elif tr["bars"] >= tr["expiry"]:
                outcome, px = "time", float(c[i])
            if outcome:
                tr.update(outcome=outcome, exit=round(px, 2), ret=round(px / tr["entry"] - 1, 5), closed=ts_close.isoformat())
                y = 1 if outcome == "target" else 0
                band = self.band_1d if tr["head"] == "meta_1d" else self.meta.band
                band.observe(tr["p"], tr["band"], y)
                done.append(tr)
        if done:
            with self.lock:
                self.open_trades = [t for t in self.open_trades if "outcome" not in t]
                for tr in done:
                    rec = {k: v for k, v in tr.items() if k not in ("i",)}
                    rec["band"] = [round(tr["band"][0], 3), round(tr["band"][1], 3)]
                    self.journal.append(rec)
            for tr in done[:4]:
                icon = {"target": "✓ target", "stop": "✗ stop", "time": "◷ time-out"}[tr["outcome"]]
                log("journal", f"{icon} {tr['symbol']} {tr['tf']} · {tr['ret']:+.2%} after {tr['bars']} bars "
                               f"(p was {tr['p']:.2f})", "OK" if tr["outcome"] == "target" else "INFO")
            BUS.publish({"type": "journal", "data": self.journal_summary()})

    def journal_summary(self) -> dict:
        with self.lock:
            j = list(self.journal)
            open_n = len(self.open_trades)
        by_tf = {}
        for tf in ("5m", "15m", "1h", "1d"):
            rows = [r for r in j if r["tf"] == tf]
            n = len(rows)
            k = sum(r["outcome"] == "target" for r in rows)
            lo, hi = wilson(k, n)
            by_tf[tf] = {"n": n, "hits": k, "hit_rate": k / n if n else None, "ci": [lo, hi],
                         "avg_ret": float(np.mean([r["ret"] for r in rows])) if rows else None,
                         "avg_p": float(np.mean([r["p"] for r in rows])) if rows else None}
        calib = []
        if j:
            ps = np.array([r["p"] for r in j])
            ys = np.array([r["outcome"] == "target" for r in j], dtype=float)
            for a, b in [(0, .35), (.35, .45), (.45, .55), (.55, .65), (.65, 1.01)]:
                m = (ps >= a) & (ps < b)
                if m.sum():
                    calib.append({"bin": f"{a:.2f}–{min(b, 1):.2f}", "pred": float(ps[m].mean()),
                                  "real": float(ys[m].mean()), "n": int(m.sum())})
        eq = list(np.cumprod(1 + np.array([r["ret"] for r in j]) * 0.1)) if j else []
        n = len(j)
        k = sum(r["outcome"] == "target" for r in j)
        return {"closed": n, "open": open_n, "hits": k, "hit_rate": k / n if n else None, "ci": list(wilson(k, n)),
                "by_tf": by_tf, "calibration": calib, "equity": [round(float(x), 4) for x in eq[-300:]],
                "aci": {"intraday_alpha": self.meta.band.alpha_t, "intraday_coverage": _f(self.meta.band.coverage),
                        "daily_alpha": self.band_1d.alpha_t, "daily_coverage": _f(self.band_1d.coverage)}}

    # ================================================================== regime / heat / funnel
    def _update_regime(self, c, ts_close, b) -> None:
        chg = c / self.prev_close - 1
        mean = float(np.nanmean(chg))
        level = self.idx_level_prev * (1 + mean)
        b5 = self.buf["5m"]
        k = min(b5.t - 1, 75)
        closes = b5.C[b5.t - k - 1:b5.t]
        idx_r = np.nanmean(closes[1:] / closes[:-1] - 1, axis=1)
        vix = float(np.std(idx_r) * math.sqrt(BARS_PER_SESSION * 252) * 100)
        breadth = float(np.mean(c > self.sma200d))
        adv, dec = int((chg > 0).sum()), int((chg < 0).sum())
        trend = level / self.idx_sma200 - 1
        if trend > 0 and breadth > 0.5 and vix < 22:
            label = "RISK-ON"
        elif trend < 0 and breadth < 0.45:
            label = "RISK-OFF"
        else:
            label = "NEUTRAL"
        sec = pd.Series(chg).groupby(self.sectors).mean().sort_values(ascending=False)
        order = np.argsort(chg)
        self.regime = {"ts": ts_close.isoformat(), "level": round(level, 2), "chg_pct": round(mean * 100, 3),
                       "vix": round(vix, 2), "breadth200": round(breadth, 4), "adv": adv, "dec": dec,
                       "trend": round(trend, 4), "label": label,
                       "sectors": [{"sector": s, "chg": round(float(v) * 100, 3)} for s, v in sec.items()],
                       "gainers": [{"symbol": self.syms[i], "chg": round(float(chg[i]) * 100, 2), "price": round(float(c[i]), 2)}
                                   for i in order[::-1][:6]],
                       "losers": [{"symbol": self.syms[i], "chg": round(float(chg[i]) * 100, 2), "price": round(float(c[i]), 2)}
                                  for i in order[:6]]}
        self.heat = [round(float(x) * 100, 2) for x in chg]
        self.quotes = {"chg": self.heat, "px": [round(float(x), 2) for x in c],
                       "hi": [round(float(x), 2) for x in self.day_high], "lo": [round(float(x), 2) for x in self.day_low]}
        self.last_close_5m = c

    def _funnel(self, n_trig_bar: int) -> dict:
        with self.lock:
            open_alerts = len(self.open_trades)
        return {"universe": self.n, "quality": int(self.quality_pass.sum()),
                "uptrend": int((self.quality_pass & self.uptrend).sum()),
                "triggers_bar": n_trig_bar, "triggers_today": self.today_triggers, "alerts_today": self.today_alerts,
                "open": open_alerts}

    # ================================================================== nightly
    def _nightly(self, date: pd.Timestamp) -> None:
        self.status = "post-market"
        self._publish_status()
        d = self.sim.end_session()
        log("live", f"market closed 15:30 · {date:%d %b} · building daily bar from {self.buf['5m'].t:,} stored 5m bars", "OK")
        listed = self.frames["close"].iloc[-1].notna().to_numpy()
        row = {"open": d["open"], "high": d["high"], "low": d["low"], "close": d["close"], "volume": d["volume"],
               "deliv": d["deliv_pct"], "raw_close": d["close"]}
        for k in FRAME_KEYS:
            last = self.frames[k].iloc[[-1]].copy()
            last.index = pd.DatetimeIndex([date])
            if k != "member":
                last.iloc[0] = np.where(listed, row[k], np.nan)
            self.frames[k] = pd.concat([self.frames[k].iloc[1:], last])
        log("pit", f"bhavcopy for {date:%d %b} published 18:00 → delivery % joins at known_time; "
                   f"no new XBRL filings until the Q3 FY27 results season")
        with self.lock:
            self._build_daily_context(emit_signals=True)
        BUS.publish({"type": "screener", "data": {"as_of": f"{date:%Y-%m-%d}"}})
        self._wait(self.bar_seconds * 2)

    # ================================================================== views
    def _publish_status(self) -> None:
        BUS.publish({"type": "status", "data": self.status_dict()})

    def latency(self) -> dict:
        out = {}
        for k, dq in self.lat.items():
            if dq:
                a = np.array(dq)
                out[k] = {"p50": round(float(np.percentile(a, 50)), 2), "p95": round(float(np.percentile(a, 95)), 2),
                          "budget": BUDGET_MS.get(k)}
        return {"stages": out, "bars": self.bar_count}

    def status_dict(self) -> dict:
        return {"status": self.status, "session": f"{self.session_date:%Y-%m-%d}", "bar": self.bar_idx,
                "clock": (pd.Timestamp(f"{self.session_date:%Y-%m-%d} {self.slots[self.bar_idx]}") + pd.Timedelta(minutes=5)).strftime("%H:%M")
                if self.bar_idx >= 0 else "09:15",
                "bar_seconds": self.bar_seconds, "paused": self.paused, "members": self.n,
                "ticks_total": self.ticks_total, "versions": {"data": SETTINGS.data_version,
                                                              "features": SETTINGS.feature_version,
                                                              "model": SETTINGS.model_version},
                "meta_card": self.meta_card, "synthetic": True}

    def screener(self) -> list[dict]:
        r = self.raw
        last = self.last_close_5m
        out = []
        for i in range(self.n):
            out.append({
                "symbol": self.syms[i], "name": self.names[i], "sector": self.sectors[i], "is_fin": bool(self.is_fin[i]),
                "price": _f(last[i], 2), "chg_pct": _f((last[i] / self.prev_close[i] - 1) * 100, 2),
                "score": _f(self.score_pct[i], 3), "quality_pct": _f(r["quality_pct"][i], 3),
                "quality_pass": bool(self.quality_pass[i]), "checks": [bool(x) for x in self.check_matrix[i]],
                "uptrend": bool(self.uptrend[i]), "roe": _f(r["roe"][i]), "roce": _f(r["roce"][i]), "de": _f(r["de"][i], 2),
                "icr": _f(r["icr"][i], 1), "cfo_pat": _f(r["cfo_pat"][i], 2), "pe": _f(r["pe"][i], 1),
                "peg": _f(r["peg"][i], 2), "pledge": _f(r["pledge"][i]), "promoter": _f(r["promoter"][i]),
                "fscore": _f(r["fscore_lite"][i], 0), "rev_growth": _f(r["rev_growth"][i]), "rvol": _f(r["rvol"][i], 2),
                "deliv_z": _f(r["deliv_z"][i], 2), "deliv_pct": _f(r["deliv_pct"][i], 3), "mom_12_1": _f(r["mom_12_1"][i]),
            })
        return out

    def candles(self, symbol: str, tf: str, n: int = 240) -> dict:
        i = self.sym_pos[symbol]
        if tf == "1d":
            fr = self.frames
            j = self.mi[i]
            O, H, L, C, V = (fr[k].iloc[:, j].to_numpy() for k in ("open", "high", "low", "close", "volume"))
            ts = [pd.Timestamp(t) + BAR_CLOSE for t in fr["close"].index]
        else:
            B = self.buf[tf]
            with self.lock:
                O, H, L, C, V = (getattr(B, k)[:B.t, i].copy() for k in ("O", "H", "L", "C", "V"))
                ts = [pd.Timestamp(t) for t in B.ts[:B.t]]
        cs = pd.Series(C)
        smas = {k: cs.rolling(k).mean().to_numpy() for k in (5, 20, 50, 200)}
        lo = max(0, len(C) - n)
        bars, marks = [], []
        for t in range(lo, len(C)):
            if not np.isfinite(C[t]):
                continue
            tt = ts[t].tz_localize(IST) if ts[t].tzinfo is None else ts[t]
            sec = int(tt.timestamp())
            bars.append({"t": sec, "o": _f(O[t], 2), "h": _f(H[t], 2), "l": _f(L[t], 2), "c": _f(C[t], 2), "v": _f(V[t], 0),
                         **{f"sma{k}": _f(smas[k][t], 2) for k in smas}})
            for f, s in PAIRS:
                if t > 0 and np.isfinite(smas[s][t - 1]):
                    if smas[f][t - 1] <= smas[s][t - 1] and smas[f][t] > smas[s][t]:
                        marks.append({"t": sec, "kind": "bull", "pair": f"{f}x{s}"})
                    elif smas[f][t - 1] >= smas[s][t - 1] and smas[f][t] < smas[s][t]:
                        marks.append({"t": sec, "kind": "bear", "pair": f"{f}x{s}"})
        return {"symbol": symbol, "tf": tf, "bars": bars, "marks": marks}
