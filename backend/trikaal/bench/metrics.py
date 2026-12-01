"""Metrics and statistical tests for NIFTY500-PiT Bench (TRD §8.2)."""
from __future__ import annotations

import math

import numpy as np
import pandas as pd
from scipy import stats


def daily_rank_ic(dates: np.ndarray, score: np.ndarray, label: np.ndarray) -> pd.Series:
    """RankIC_t = Spearman(score_{.,t}, r^{(5)}_{.,t}) for every date."""
    df = pd.DataFrame({"d": dates, "s": score, "y": label}).dropna()
    g = df.groupby("d")
    df["rs"] = g["s"].rank()
    df["ry"] = g["y"].rank()
    g = df.groupby("d")
    return g.apply(lambda x: np.corrcoef(x["rs"], x["ry"])[0, 1] if len(x) > 10 else np.nan,
                   include_groups=False).dropna()


def icir(ic: pd.Series) -> float:
    return float(ic.mean() / ic.std()) if ic.std() > 0 else float("nan")


def newey_west_se(x: np.ndarray, lag: int = 5) -> float:
    x = np.asarray(x, float)
    x = x[~np.isnan(x)]
    n = len(x)
    e = x - x.mean()
    s = e @ e / n
    for k in range(1, lag + 1):
        w = 1 - k / (lag + 1)
        s += 2 * w * (e[k:] @ e[:-k]) / n
    return math.sqrt(max(s, 1e-18) / n)


def newey_west_t(x: np.ndarray, lag: int = 5) -> tuple[float, float]:
    """t-stat and two-sided p-value of mean(x) with Newey-West SE (lag 5 for overlapping 5-day labels)."""
    x = np.asarray(x, float)
    x = x[~np.isnan(x)]
    t = float(x.mean() / newey_west_se(x, lag))
    return t, float(2 * (1 - stats.norm.cdf(abs(t))))


def diebold_mariano(e1: np.ndarray, e2: np.ndarray, lag: int = 5) -> tuple[float, float]:
    """DM test on squared forecast errors; positive stat => model 2 is more accurate."""
    d = np.asarray(e1) ** 2 - np.asarray(e2) ** 2
    return newey_west_t(d, lag)


def sharpe(r: np.ndarray, periods: float) -> float:
    r = np.asarray(r, float)
    return float(r.mean() / r.std(ddof=1) * math.sqrt(periods)) if r.std(ddof=1) > 0 else float("nan")


def deflated_sharpe(r: np.ndarray, n_trials: int, sr_trials_var: float) -> float:
    """Bailey & López de Prado (2014). Probability the true (per-period) SR > the expected
    max SR of `n_trials` unskilled strategies. Returns DSR in [0, 1]."""
    r = np.asarray(r, float)
    T = len(r)
    sr = r.mean() / r.std(ddof=1)
    g = 0.5772156649
    n = max(n_trials, 2)
    sr0 = math.sqrt(max(sr_trials_var, 1e-12)) * ((1 - g) * stats.norm.ppf(1 - 1 / n) + g * stats.norm.ppf(1 - 1 / (n * math.e)))
    sk, ku = stats.skew(r), stats.kurtosis(r, fisher=False)
    den = math.sqrt(max(1 - sk * sr + (ku - 1) / 4 * sr ** 2, 1e-12))
    return float(stats.norm.cdf((sr - sr0) * math.sqrt(T - 1) / den))


def max_drawdown(equity: np.ndarray) -> float:
    peak = np.maximum.accumulate(equity)
    return float((equity / peak - 1).min())


def precision_at_coverage(p: np.ndarray, y: np.ndarray, coverage: float = 0.3) -> float:
    k = max(1, int(len(p) * coverage))
    top = np.argsort(-p, kind="stable")[:k]
    return float(np.mean(y[top]))


def brier(p: np.ndarray, y: np.ndarray) -> float:
    return float(np.mean((p - y) ** 2))


def ece(p: np.ndarray, y: np.ndarray, bins: int = 10) -> float:
    edges = np.quantile(p, np.linspace(0, 1, bins + 1))
    idx = np.clip(np.searchsorted(edges, p, side="right") - 1, 0, bins - 1)
    tot = 0.0
    for b in range(bins):
        m = idx == b
        if m.any():
            tot += m.mean() * abs(p[m].mean() - y[m].mean())
    return float(tot)


def reliability(p: np.ndarray, y: np.ndarray, bins: int = 10) -> list[dict]:
    edges = np.quantile(p, np.linspace(0, 1, bins + 1))
    idx = np.clip(np.searchsorted(edges, p, side="right") - 1, 0, bins - 1)
    out = []
    for b in range(bins):
        m = idx == b
        if m.sum() >= 5:
            out.append({"p": round(float(p[m].mean()), 4), "hit": round(float(y[m].mean()), 4), "n": int(m.sum())})
    return out


def auc(p: np.ndarray, y: np.ndarray) -> float:
    from sklearn.metrics import roc_auc_score
    return float(roc_auc_score(y, p)) if 0 < y.mean() < 1 else float("nan")
