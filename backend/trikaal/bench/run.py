"""NIFTY500-PiT Bench runner (TRD §8) + production model export.

Walk-forward: expanding train from 2015, validation years 2019-2022, purge + 5-day embargo
at every boundary, test 2023-2025 opened once, 2026 = paper-trading window.
Train rows use every 5th date (non-overlapping 5-day labels).
"""
from __future__ import annotations

import json
import math
import pickle
import time
from datetime import datetime

import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingClassifier

from ..calib.conformal import AdaptiveBand
from ..data.lake import Lake
from ..features.daily import BLOCKS
from ..features.labels import triple_barrier
from ..logbus import IST, Timer, log
from ..models.rankers import PLANNED, SkRanker, TrikaalLite, model_zoo
from ..settings import SETTINGS
from .costs import cost_breakdown
from .metrics import (auc, brier, daily_rank_ic, deflated_sharpe, diebold_mariano, ece, icir, newey_west_t,
                      precision_at_coverage, reliability)
from .portfolio import topk_backtest

EMBARGO = 7  # trading days: 5-day label + next-open entry + 1 buffer
VAL_YEARS = [2019, 2020, 2021, 2022]
TEST = ("2023-01-01", "2025-12-31")
PAPER = ("2026-01-01", "2026-12-31")
META_FEATURES_BASE = BLOCKS["rules"] + BLOCKS["volume"] + BLOCKS["delivery"]
SEEDS = [0, 1, 2]


def _clean(o):
    if isinstance(o, dict):
        return {k: _clean(v) for k, v in o.items() if k != "net_returns"}
    if isinstance(o, list):
        return [_clean(v) for v in o]
    if isinstance(o, (np.floating, float)):
        return None if (o is None or not math.isfinite(float(o))) else round(float(o), 6)
    if isinstance(o, (np.integer,)):
        return int(o)
    if isinstance(o, (np.bool_,)):
        return bool(o)
    return o


class Folds:
    def __init__(self, dates: np.ndarray) -> None:
        self.dates = np.sort(np.unique(dates))
        self.train_dates = self.dates[::5]

    def _cut(self, start: str) -> np.datetime64:
        i = np.searchsorted(self.dates, np.datetime64(start))
        return self.dates[max(0, i - EMBARGO)]

    def train_mask(self, df: pd.DataFrame, before: str) -> np.ndarray:
        c = self._cut(before)
        return (df["date"].to_numpy() < c) & np.isin(df["date"].to_numpy(), self.train_dates)

    @staticmethod
    def window(df: pd.DataFrame, a: str, b: str) -> np.ndarray:
        d = df["date"].to_numpy()
        return (d >= np.datetime64(a)) & (d <= np.datetime64(b))

    def describe(self) -> list[dict]:
        out = [{"name": f"Fold {i + 1}", "train": ["2015-01-01", f"{y - 1}-12-31"], "val": [f"{y}-01-01", f"{y}-12-31"]}
               for i, y in enumerate(VAL_YEARS)]
        out.append({"name": "Final", "train": ["2015-01-01", "2022-12-31"], "test": list(TEST)})
        out.append({"name": "Live", "paper": [PAPER[0], SETTINGS.end_date]})
        return out


def _ic_stats(df: pd.DataFrame, score: np.ndarray) -> tuple[pd.Series, dict]:
    ic = daily_rank_ic(df["date"].to_numpy(), score, df["fwd5"].to_numpy())
    t, p = newey_west_t(ic.to_numpy())
    return ic, {"rankic": float(ic.mean()), "icir": icir(ic), "nw_t": t, "nw_p": p, "days": int(len(ic)),
                "hit_rate": float((ic > 0).mean())}


def run_bench(lake: Lake, store: pd.DataFrame, audit: dict | None = None) -> dict:
    t_start = time.perf_counter()
    df = store[store["date"] >= np.datetime64("2015-01-01")].reset_index(drop=True)
    folds = Folds(df["date"].to_numpy())
    zoo = model_zoo()
    log("bench", f"NIFTY500-PiT Bench · {len(zoo)} runnable models · {len(PLANNED)} planned · "
                 f"{len(VAL_YEARS)} walk-forward folds + once-only test {TEST[0][:4]}–{TEST[1][:4]}")
    test_m = folds.window(df, *TEST) & df["fwd5"].notna().to_numpy()
    paper_m = folds.window(df, PAPER[0], SETTINGS.end_date) & df["fwd5"].notna().to_numpy()
    test_df, paper_df = df[test_m].reset_index(drop=True), df[paper_m].reset_index(drop=True)

    t1_rows, preds_test, preds_paper, ic_test_series, oof = [], {}, {}, {}, {}
    for mdl in zoo:
        val_ics, val_series = [], []
        for y in VAL_YEARS:
            tr = df[folds.train_mask(df, f"{y}-01-01")]
            va_m = folds.window(df, f"{y}-01-01", f"{y}-12-31") & df["fwd5"].notna().to_numpy()
            va = df[va_m]
            if mdl.needs_fit:
                mdl.fit(tr, seed=0)
            s = mdl.predict(va)
            if isinstance(mdl, TrikaalLite):
                oof.update(dict(zip(zip(va["date"].to_numpy(), va["symbol"].to_numpy()), s)))
            ic, st = _ic_stats(va, s)
            val_ics.append(st["rankic"])
        # final fit (multi-seed for stochastic models)
        tr = df[folds.train_mask(df, TEST[0])]
        seed_ics, s0 = [], None
        for sd in (SEEDS if mdl.needs_fit and not (isinstance(mdl, SkRanker) and mdl.kind == "ridge") else [0]):
            if mdl.needs_fit:
                mdl.fit(tr, seed=sd)
            s = mdl.predict(test_df)
            ic, st = _ic_stats(test_df, s)
            seed_ics.append(st["rankic"])
            if s0 is None:
                s0, ic0, st0 = s, ic, st
                preds_paper[mdl.name] = mdl.predict(paper_df)
        preds_test[mdl.name] = s0
        ic_test_series[mdl.name] = ic0
        if isinstance(mdl, TrikaalLite):
            test_keys = zip(test_df["date"].to_numpy(), test_df["symbol"].to_numpy())
            oof.update(dict(zip(test_keys, s0)))
        _, pst = _ic_stats(paper_df, preds_paper[mdl.name])
        row = {"model": mdl.name, "family": mdl.family, "status": "run", "description": mdl.description,
               "val_rankic": float(np.mean(val_ics)), "val_rankic_std": float(np.std(val_ics)),
               "val_by_fold": [float(x) for x in val_ics],
               "test_rankic": float(np.mean(seed_ics)), "test_rankic_seed_std": float(np.std(seed_ics)),
               "seeds": len(seed_ics), "test_icir": st0["icir"], "test_nw_t": st0["nw_t"], "test_hit": st0["hit_rate"],
               "paper_rankic": pst["rankic"]}
        t1_rows.append(row)
        log("bench", f"T1 {mdl.name:<32} val RankIC {row['val_rankic']:+.4f} ± {row['val_rankic_std']:.4f} · "
                     f"test {row['test_rankic']:+.4f} (ICIR {row['test_icir']:.2f})", "OK")

    # ---- best baseline is chosen on VALIDATION (never on test)
    base_rows = [r for r in t1_rows if r["family"] != "Trikaal"]
    best = max(base_rows, key=lambda r: r["val_rankic"])
    tk = next(r for r in t1_rows if r["family"] == "Trikaal")
    ic_tk, ic_b = ic_test_series[tk["model"]], ic_test_series[best["model"]]
    d = (ic_tk - ic_b).dropna()
    nw_t, nw_p = newey_west_t(d.to_numpy())
    yr = test_df["y_rank"].to_numpy()
    dates_t = test_df["date"].to_numpy()

    def rk(x):
        return pd.Series(x).groupby(dates_t).rank(pct=True).to_numpy() - 0.5
    ok = ~np.isnan(yr)
    dm_t, dm_p = diebold_mariano((yr - rk(preds_test[best["model"]]))[ok], (yr - rk(preds_test[tk["model"]]))[ok])
    t1_comp = {"best_baseline": best["model"], "mean_diff": float(d.mean()), "nw_t": nw_t, "nw_p": nw_p,
               "dm_stat": dm_t, "dm_p": dm_p}
    log("stats", f"Trikaal − {best['model']}: ΔRankIC {d.mean():+.4f}, Newey–West t={nw_t:.2f} (p={nw_p:.3g}); "
                 f"Diebold–Mariano {dm_t:.2f} (p={dm_p:.3g})", "OK")
    for name, fam, note in PLANNED:
        t1_rows.append({"model": name, "family": fam, "status": "planned", "description": note})

    # ---- cumulative test IC curves (weekly)
    curves = {}
    for name, ic in ic_test_series.items():
        c = ic.cumsum()
        curves[name] = [{"d": pd.Timestamp(i).strftime("%Y-%m-%d"), "v": round(float(v), 4)} for i, v in c.iloc[::5].items()]

    # ---- ablation (validation folds)
    log("bench", "ablation: adding one block at a time (validation folds, GBDT)")
    steps = [("Rules (brief)", ["rules"], False), ("+ volume (RVOL)", ["rules", "volume"], False),
             ("+ delivery %", ["rules", "volume", "delivery"], False),
             ("+ PiT fundamentals", ["rules", "volume", "delivery", "fundamentals"], False),
             ("+ Alpha158 factors", ["rules", "volume", "delivery", "fundamentals", "alpha158"], False),
             ("+ market context", ["rules", "volume", "delivery", "fundamentals", "alpha158", "market"], False),
             ("+ market gate", ["rules", "volume", "delivery", "fundamentals", "alpha158", "market"], True)]
    ablation, prev = [], None
    for label, blocks, gate in steps:
        feats = [f for b in blocks for f in BLOCKS[b]]
        m = SkRanker(label, "", feats, "gbdt", "", gate=gate)
        ics = []
        for y in VAL_YEARS:
            m.fit(df[folds.train_mask(df, f"{y}-01-01")])
            va = df[folds.window(df, f"{y}-01-01", f"{y}-12-31") & df["fwd5"].notna().to_numpy()]
            ics.append(_ic_stats(va, m.predict(va))[1]["rankic"])
        mu = float(np.mean(ics))
        ablation.append({"step": label, "val_rankic": mu, "std": float(np.std(ics)),
                         "delta": None if prev is None else mu - prev, "n_features": len(feats) + (27 if gate else 0)})
        log("bench", f"ablation {label:<22} val RankIC {mu:+.4f}" + ("" if prev is None else f" (Δ {mu - prev:+.4f})"))
        prev = mu
    ablation.append({"step": "+ MLP stack = Trikaal-Net-lite", "val_rankic": tk["val_rankic"], "std": tk["val_rankic_std"],
                     "delta": tk["val_rankic"] - prev, "n_features": None})
    for lab in ["+ Kronos zero-shot", "+ Kronos NSE pre-training", "+ TSFM quantile features",
                "+ cross-stock attention", "+ filing text", "+ conformal / stack"]:
        ablation.append({"step": lab, "status": "planned"})

    # ---- T3 portfolios
    log("bench", "T3: top-k long-only portfolios with Indian delivery costs (STT, stamp, exchange, SEBI, GST, slippage)")
    t3_rows, all_sr = [], []
    for k in (20, 50):
        for name, s in preds_test.items():
            res = topk_backtest(test_df, s, k=k)
            if not res:
                continue
            r = res["net_returns"]
            all_sr.append(r.mean() / r.std(ddof=1))
            t3_rows.append({"model": name, **res})
    n_trials = len(t3_rows) + len(ablation)
    sr_var = float(np.var(all_sr)) if len(all_sr) > 1 else 0.0
    for row in t3_rows:
        row["dsr"] = deflated_sharpe(row["net_returns"], n_trials, sr_var)
    for row in t3_rows:
        if row["model"] == tk["model"]:
            log("bench", f"T3 {row['model']} top-{row['k']}: net {row['ann_return']:+.1%}/yr vs EW universe "
                         f"{row['bench_ann_return']:+.1%} · IR {row['ir']:.2f} · maxDD {row['max_dd']:.1%} · "
                         f"cost drag {row['cost_drag_ann']:.1%}/yr · DSR {row['dsr']:.2f}", "OK")

    # ---- T2 meta-labelling of daily rule triggers
    t2 = run_t2(lake, df, oof, folds)

    # ---- pre-registered criteria
    best_t3 = {k: max((r for r in t3_rows if r["k"] == k and r["model"] != tk["model"]), key=lambda r: r["ir"])
               for k in (20, 50)}
    tk_t3 = {k: next(r for r in t3_rows if r["k"] == k and r["model"] == tk["model"]) for k in (20, 50)}
    criteria = [
        {"task": "T1", "criterion": "Test RankIC above best baseline, Newey–West p < 0.05",
         "value": f"Δ {t1_comp['mean_diff']:+.4f}, p = {nw_p:.3g}", "passed": bool(t1_comp["mean_diff"] > 0 and nw_p < 0.05)},
        {"task": "T1", "criterion": "RankICIR ≥ 0.5 (daily IC mean / sd)",
         "value": f"{tk['test_icir']:.3f}", "passed": bool(tk["test_icir"] >= 0.5)},
        {"task": "T2", "criterion": "Precision ≥ raw-rule precision + 10 pp at 30% coverage",
         "value": f"{t2['lift_pp']:+.1f} pp", "passed": bool(t2["lift_pp"] >= 10)},
        {"task": "T2", "criterion": "Brier below the LightGBM-style meta-model",
         "value": f"{t2['trikaal_brier']:.4f} vs {t2['gbdt_brier']:.4f}", "passed": bool(t2["trikaal_brier"] < t2["gbdt_brier"])},
        {"task": "T3", "criterion": "After-cost IR above best baseline (top-20)",
         "value": f"{tk_t3[20]['ir']:.2f} vs {best_t3[20]['ir']:.2f} ({best_t3[20]['model']})",
         "passed": bool(tk_t3[20]["ir"] > best_t3[20]["ir"])},
        {"task": "T3", "criterion": "Max drawdown no worse than the index (top-20)",
         "value": f"{tk_t3[20]['max_dd']:.1%} vs {tk_t3[20]['bench_max_dd']:.1%}",
         "passed": bool(tk_t3[20]["max_dd"] >= tk_t3[20]["bench_max_dd"])},
        {"task": "T4", "criterion": "LLM analyst: no look-ahead interaction post-cutoff; ΔRankIC > 0",
         "value": "agent layer not yet built", "passed": None},
    ]
    for c in criteria:
        log("bench", f"criterion {c['task']}: {c['criterion']} → {c['value']} "
                     f"[{'PASS' if c['passed'] else 'PENDING' if c['passed'] is None else 'FAIL'}]",
            "OK" if c["passed"] else "WARN")

    out = {
        "meta": {"data_version": SETTINGS.data_version, "feature_version": SETTINGS.feature_version,
                 "model_version": SETTINGS.model_version, "generated_at": datetime.now(IST).isoformat(timespec="seconds"),
                 "synthetic": True, "folds": folds.describe(), "test_window": list(TEST), "embargo_days": EMBARGO,
                 "n_trials": n_trials, "rows": int(len(df)), "seconds": round(time.perf_counter() - t_start, 1),
                 "costs": cost_breakdown()},
        "T1": {"rows": t1_rows, "comparison": t1_comp, "curves": curves},
        "T2": t2,
        "T3": {"rows": t3_rows},
        "T4": {"status": "planned", "note": "LLM agents are evaluated only after each model's training cutoff (TRD §7.1)."},
        "ablation": ablation,
        "criteria": criteria,
        "leakage": audit,
    }
    return _clean(out)


def daily_events(df: pd.DataFrame) -> pd.DataFrame:
    ev = df[(df["raw_x_5_20_bull"] == 1) | (df["raw_x_50_200_bull"] == 1)].copy()
    ev["pair"] = np.where(ev["raw_x_50_200_bull"] == 1, "50x200", "5x20")
    return ev


def label_daily_events(lake: Lake, ev: pd.DataFrame, H: int = 10, k: float = 2.0) -> pd.DataFrame:
    O, Hh, L = (x.to_numpy() for x in (lake.open, lake.high, lake.low))
    rows = lake.dates.get_indexer(pd.DatetimeIndex(ev["date"]))
    cols = pd.Index(lake.symbols).get_indexer(ev["symbol"])
    tb = triple_barrier(O, Hh, L, rows, cols, ev["raw_atr_pct"].to_numpy(dtype=float), H, k)
    ev = ev.assign(y=tb["label"], tb_valid=tb["valid"], tb_ret=tb["ret"])
    return ev[ev["tb_valid"]]


def run_t2(lake: Lake, df: pd.DataFrame, oof: dict, folds: Folds) -> dict:
    with Timer("bench", "T2: triple-barrier labels for daily SMA-cross triggers (H=10, k=2·ATR)"):
        ev = label_daily_events(lake, daily_events(df))
    ev["tk_score"] = [oof.get(k, np.nan) for k in zip(ev["date"].to_numpy(), ev["symbol"].to_numpy())]
    d = ev["date"].to_numpy()
    tr = ev[d < np.datetime64("2022-12-20")]
    te = ev[(d >= np.datetime64(TEST[0])) & (d <= np.datetime64(TEST[1]))]
    cal = tr[tr["date"] >= np.datetime64("2021-01-01")]
    fit = tr[tr["date"] < np.datetime64("2021-01-01")]
    y_te = te["y"].to_numpy().astype(float)
    base = float(fit["y"].mean())
    rows = []
    # raw rule: every trigger gets the base rate
    p_raw = np.full(len(te), base)
    # rule + volume: 2-bucket lookup on RVOL ≥ 1.5
    hv = fit["raw_rvol"] >= 1.5
    p_vol = np.where(te["raw_rvol"] >= 1.5, fit.loc[hv, "y"].mean(), fit.loc[~hv, "y"].mean())
    gb_feats = META_FEATURES_BASE
    tk_feats = [f for b in ("rules", "volume", "delivery", "fundamentals", "alpha158", "market") for f in BLOCKS[b]] + ["tk_score"]

    def clf(feats, data):
        m = HistGradientBoostingClassifier(max_iter=200, learning_rate=0.04, max_leaf_nodes=15, min_samples_leaf=150,
                                           l2_regularization=1.0, random_state=0)
        m.fit(data[feats].to_numpy(dtype=np.float32), data["y"].to_numpy())
        return m
    m_gb = clf(gb_feats, fit)
    m_tk = clf(tk_feats, fit)
    p_gb = m_gb.predict_proba(te[gb_feats].to_numpy(dtype=np.float32))[:, 1]
    p_tk = m_tk.predict_proba(te[tk_feats].to_numpy(dtype=np.float32))[:, 1]
    for name, p in [("Raw rule trigger", p_raw), ("Rule + volume filter", p_vol),
                    ("GBDT meta-model (rules + volume)", p_gb), ("Trikaal meta-label", p_tk)]:
        rows.append({"model": name, "precision_at_30": precision_at_coverage(p, y_te, 0.3), "brier": brier(p, y_te),
                     "ece": ece(p, y_te) if np.std(p) > 0 else abs(p.mean() - y_te.mean()),
                     "auc": auc(p, y_te) if np.std(p) > 0 else 0.5, "n_events": int(len(te))})
    # adaptive conformal band on the test stream
    p_cal = m_tk.predict_proba(cal[tk_feats].to_numpy(dtype=np.float32))[:, 1]
    band = AdaptiveBand(p_cal, cal["y"].to_numpy())
    widths = []
    order = np.argsort(te["date"].to_numpy(), kind="stable")
    for i in order:
        b = band.band(float(p_tk[i]))
        widths.append(b[1] - b[0])
        band.observe(float(p_tk[i]), b, int(y_te[i]))
    raw_prec = rows[0]["precision_at_30"]
    tk_row, gb_row = rows[3], rows[2]
    log("bench", f"T2 meta-label: base rate {base:.1%} · Trikaal precision@30% {tk_row['precision_at_30']:.1%} "
                 f"({(tk_row['precision_at_30'] - raw_prec) * 100:+.1f} pp) · Brier {tk_row['brier']:.4f} · "
                 f"AUC {tk_row['auc']:.3f} · ACI coverage {band.coverage:.1%}", "OK")
    return {"rows": rows, "base_rate": base, "n_train": int(len(fit)), "n_cal": int(len(cal)), "n_test": int(len(te)),
            "lift_pp": (tk_row["precision_at_30"] - raw_prec) * 100, "trikaal_brier": tk_row["brier"],
            "gbdt_brier": gb_row["brier"], "reliability": reliability(p_tk, y_te),
            "conformal": {"nominal": 0.9, "empirical": band.coverage, "mean_width": float(np.mean(widths)),
                          "final_alpha": band.alpha_t},
            "by_pair": [{"pair": pr, "n": int((te["pair"] == pr).sum()), "hit": float(te.loc[te["pair"] == pr, "y"].mean())}
                        for pr in ("5x20", "50x200")]}


def export_production(lake: Lake, store: pd.DataFrame) -> dict:
    """Stage D: refit Trikaal-Net-lite on every labelled date (expanding window) and score today."""
    df = store[store["date"] >= np.datetime64("2015-01-01")]
    dates = np.sort(df["date"].unique())
    train = df[np.isin(df["date"].to_numpy(), dates[::5]) & df["y_rank"].notna().to_numpy()]
    with Timer("model", f"production fit Trikaal-Net-lite on {len(train):,} rows ({len(dates[::5])} dates)"):
        mdl = TrikaalLite().fit(train, seed=0)
    last = df[df["date"] == dates[-1]].copy()
    last["score"] = mdl.predict(last)
    last["score_pct"] = last["score"].rank(pct=True)
    parts = mdl.predict_parts(last)
    last["score_gbdt"], last["score_mlp"] = parts["gbdt"], parts["mlp"]
    # daily meta-label model for 1D triggers (all labelled events)
    ev = label_daily_events(lake, daily_events(df))
    feats = [f for b in ("rules", "volume", "delivery", "fundamentals", "alpha158", "market") for f in BLOCKS[b]]
    fit_ev = ev[ev["date"] < np.datetime64("2025-01-01")]
    cal_ev = ev[ev["date"] >= np.datetime64("2025-01-01")]
    meta = HistGradientBoostingClassifier(max_iter=200, learning_rate=0.04, max_leaf_nodes=15, min_samples_leaf=150,
                                          random_state=0).fit(fit_ev[feats].to_numpy(dtype=np.float32), fit_ev["y"].to_numpy())
    p_cal = meta.predict_proba(cal_ev[feats].to_numpy(dtype=np.float32))[:, 1]
    with open(SETTINGS.artifacts_dir / "production.pkl", "wb") as fh:
        pickle.dump({"ranker": mdl, "meta_1d": meta, "meta_1d_features": feats, "meta_1d_cal": (p_cal, cal_ev["y"].to_numpy()),
                     "as_of": str(dates[-1])[:10], "version": SETTINGS.model_version}, fh)
    last.to_parquet(SETTINGS.artifacts_dir / "daily_scores.parquet")
    log("model", f"exported {SETTINGS.model_version} · scored {len(last)} members as of {str(dates[-1])[:10]}", "OK")
    return {"as_of": str(dates[-1])[:10], "n": int(len(last))}


def save_bench(res: dict) -> None:
    (SETTINGS.artifacts_dir / "bench.json").write_text(json.dumps(res, indent=1, default=str))
