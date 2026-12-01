"""Daily feature engine (TRD §5).

All functions take wide (date x symbol) frames and are *row-causal with a finite
look-back*: the value at row t depends only on rows (t-330, t]. That property is what
the PiT audit (pit/audit.py) checks by recomputing from truncated data.
"""
from __future__ import annotations

import numpy as np
import pandas as pd

from ..pit.asof import asof_wide, latest_view

LOOKBACK = 330  # rows of history any feature may touch


# ----------------------------------------------------------------- primitives
def sma(x: pd.DataFrame, n: int) -> pd.DataFrame:
    return x.rolling(n, min_periods=n).mean()


def crosses(fast: pd.DataFrame, slow: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame]:
    """X_t = 1[SMA_f(t-1) <= SMA_s(t-1)] * 1[SMA_f(t) > SMA_s(t)]  (TRD §5.1)."""
    f1, s1 = fast.shift(1), slow.shift(1)
    valid = fast.notna() & slow.notna() & f1.notna() & s1.notna()
    bull = ((f1 <= s1) & (fast > slow) & valid).astype(np.float32)
    bear = ((f1 >= s1) & (fast < slow) & valid).astype(np.float32)
    return bull, bear


def bars_since(event: pd.DataFrame, cap: int = 60) -> pd.DataFrame:
    e = event.to_numpy() > 0
    out = np.empty(e.shape, dtype=np.float32)
    cnt = np.full(e.shape[1], cap, dtype=np.float32)
    for t in range(e.shape[0]):
        cnt = np.where(e[t], 0, np.minimum(cnt + 1, cap))
        out[t] = cnt
    return pd.DataFrame(out, index=event.index, columns=event.columns)


def atr(h: pd.DataFrame, l: pd.DataFrame, c: pd.DataFrame, n: int = 14) -> pd.DataFrame:
    pc = c.shift(1)
    tr = np.maximum(h - l, np.maximum((h - pc).abs(), (l - pc).abs()))
    return tr.rolling(n, min_periods=n).mean()


def adx(h: pd.DataFrame, l: pd.DataFrame, c: pd.DataFrame, n: int = 14) -> pd.DataFrame:
    up, dn = h.diff(), -l.diff()
    pdm = up.where((up > dn) & (up > 0), 0.0)
    mdm = dn.where((dn > up) & (dn > 0), 0.0)
    trn = atr(h, l, c, n) * n
    pdi = 100 * pdm.rolling(n).sum() / trn
    mdi = 100 * mdm.rolling(n).sum() / trn
    dx = 100 * (pdi - mdi).abs() / (pdi + mdi)
    return dx.rolling(n).mean()


# ----------------------------------------------------------------- blocks
def rule_block(o, h, l, c, v, deliv) -> dict[str, pd.DataFrame]:
    s5, s20, s50, s200 = sma(c, 5), sma(c, 20), sma(c, 50), sma(c, 200)
    a14 = atr(h, l, c, 14)
    b520, d520 = crosses(s5, s20)
    b50200, d50200 = crosses(s50, s200)
    rvol = v / v.shift(1).rolling(20, min_periods=20).mean()
    dz = (deliv - deliv.shift(1).rolling(20, min_periods=20).mean()) / deliv.shift(1).rolling(20, min_periods=20).std()
    ret = c.pct_change(fill_method=None)
    sgn = np.sign(ret)
    obv = (sgn * v).rolling(20).sum() / v.rolling(20).sum()
    tp = (h + l + c) / 3
    mf = tp * v
    pos = mf.where(tp > tp.shift(1), 0.0).rolling(14).sum()
    neg = mf.where(tp < tp.shift(1), 0.0).rolling(14).sum()
    mfi = 100 - 100 / (1 + pos / neg.replace(0, np.nan))
    return {
        "x_5_20_bull": b520, "x_5_20_bear": d520, "x_50_200_bull": b50200, "x_50_200_bear": d50200,
        "state_5_20": np.sign(s5 - s20), "state_50_200": np.sign(s50 - s200),
        "gap_5_20_atr": (s5 - s20) / a14, "gap_50_200_atr": (s50 - s200) / a14,
        "since_5_20": bars_since(b520 + d520), "since_50_200": bars_since(b50200 + d50200),
        "atr_pct": a14 / c, "adx14": adx(h, l, c), "rvol": rvol, "deliv_pct": deliv, "deliv_z": dz,
        "obv_slope20": obv, "mfi14": mfi,
        "close_sma200": c / s200 - 1, "close_sma50": c / s50 - 1,
    }


def alpha_block(o, h, l, c, v) -> dict[str, pd.DataFrame]:
    """A compact Alpha158-style set (kbar, rolling return / volatility / volume factors)."""
    ret = c.pct_change(fill_method=None)
    lv = np.log(v.where(v > 0))
    hi20, lo20 = h.rolling(20).max(), l.rolling(20).min()
    out = {
        "kmid": (c - o) / o, "klen": (h - l) / o, "kup": (h - np.maximum(o, c)) / o,
        "klow": (np.minimum(o, c) - l) / o, "ksft": (2 * c - h - l) / o,
        "roc5": c / c.shift(5) - 1, "roc10": c / c.shift(10) - 1, "roc20": c / c.shift(20) - 1,
        "roc60": c / c.shift(60) - 1, "mom_12_1": c.shift(21) / c.shift(252) - 1,
        "ma5": sma(c, 5) / c, "ma20": sma(c, 20) / c, "ma60": sma(c, 60) / c,
        "std5": ret.rolling(5).std(), "std20": ret.rolling(20).std(), "std60": ret.rolling(60).std(),
        "rsv20": (c - lo20) / (hi20 - lo20), "max20": hi20 / c, "min20": lo20 / c,
        "corr20": c.rolling(20).corr(lv), "cord20": ret.rolling(20).corr(lv.diff()),
        "vma5": v.rolling(5).mean() / v, "vma20": v.rolling(20).mean() / v,
        "vstd20": lv.rolling(20).std(),
    }
    up = ret.clip(lower=0).rolling(14).mean()
    dn = (-ret.clip(upper=0)).rolling(14).mean()
    out["rsi14"] = 100 - 100 / (1 + up / dn.replace(0, np.nan))
    return out


def fundamental_block(fund_long: pd.DataFrame, shp: pd.DataFrame, close_raw: pd.DataFrame,
                      meta: pd.DataFrame) -> dict[str, pd.DataFrame]:
    dates, syms = close_raw.index, close_raw.columns.to_numpy()
    fv = latest_view(fund_long)
    fcols = ["revenue", "pat", "ebit", "interest", "cfo", "equity", "debt", "total_assets", "shares",
             "revenue_prev4", "pat_prev4", "debt_prev4", "equity_prev4", "cfo_prev4"]
    F = asof_wide(fv, fcols, dates, syms)
    sh = shp.sort_values(["symbol", "known_time"]).copy()
    for c in ("fii_pct", "dii_pct", "mf_pct", "promoter_pct"):
        sh[f"{c}_chg"] = sh.groupby("symbol")[c].diff()
    scols = ["promoter_pct", "pledge_pct", "fii_pct", "dii_pct", "mf_pct", "fii_pct_chg", "dii_pct_chg",
             "mf_pct_chg", "promoter_pct_chg"]
    Sh = asof_wide(sh, scols, dates, syms)
    fin = meta.set_index("symbol")["is_fin"].reindex(syms).to_numpy(dtype=bool)
    is_fin = pd.DataFrame(np.broadcast_to(fin, close_raw.shape), index=dates, columns=syms)
    eq, debt, pat = F["equity"], F["debt"], F["pat"]
    roe = pat / eq
    roce = F["ebit"] / (eq + debt)
    de = (debt / eq).where(~is_fin, np.nan)                       # D/E rule skipped for banks/NBFCs
    icr = (F["ebit"] / F["interest"].replace(0, np.nan)).where(~is_fin, np.nan)
    eps = pat / F["shares"]
    mcap = close_raw * F["shares"]
    out = {
        "roe": roe, "roce": roce, "de": de, "icr": icr.clip(upper=50),
        "cfo_pat": (F["cfo"] / pat.where(pat > 0)).clip(-3, 5),
        "pat_margin": pat / F["revenue"], "rev_growth": F["revenue"] / F["revenue_prev4"] - 1,
        "pat_growth": (pat / F["pat_prev4"] - 1).clip(-2, 5),
        "pe": (close_raw / eps).where(eps > 0).clip(upper=300), "pb": mcap / eq,
        "earn_yield": eps / close_raw,
        "promoter": Sh["promoter_pct"], "pledge": Sh["pledge_pct"], "fii_chg": Sh["fii_pct_chg"],
        "dii_chg": Sh["dii_pct_chg"], "mf_chg": Sh["mf_pct_chg"], "log_mcap": np.log(mcap),
    }
    # Piotroski-style F-score (lite: 6 of 9 signals available from the XBRL subset)
    f = ((roe > 0).astype(int) + (F["cfo"] > 0).astype(int) + (F["cfo"] > pat).astype(int)
         + ((debt / eq) < (F["debt_prev4"] / F["equity_prev4"])).astype(int)
         + (roe > F["pat_prev4"] / F["equity_prev4"]).astype(int)
         + (out["rev_growth"] > 0).astype(int))
    out["fscore_lite"] = f.where(roe.notna()).astype(float)
    out["peg"] = (out["pe"] / (100 * out["pat_growth"].where(out["pat_growth"] > 0))).clip(upper=10)
    return out


def quality_percentile(fb: dict[str, pd.DataFrame], sector: pd.Series, member: pd.DataFrame) -> pd.DataFrame:
    """Sector-relative composite quality percentile (PRD F6)."""
    parts = {"roe": 1, "roce": 1, "de": -1, "icr": 1, "cfo_pat": 1, "rev_growth": 1, "pledge": -1, "fscore_lite": 1}
    acc, cnt = None, None
    secs = sector.reindex(member.columns)
    for name, sign in parts.items():
        x = (fb[name] * sign).where(member)
        r = pd.DataFrame(index=x.index, columns=x.columns, dtype=float)
        for s in secs.unique():
            cols = secs.index[secs == s]
            r[cols] = x[cols].rank(axis=1, pct=True)
        acc = r.fillna(0) if acc is None else acc + r.fillna(0)
        cnt = r.notna().astype(int) if cnt is None else cnt + r.notna().astype(int)
    q = acc / cnt.replace(0, np.nan)
    return q.where(member).rank(axis=1, pct=True)


def market_block(c: pd.DataFrame, member: pd.DataFrame, sector: pd.Series) -> dict[str, pd.DataFrame]:
    ret = c.pct_change(fill_method=None).where(member)
    idx_ret = ret.mean(axis=1)
    idx = (1 + idx_ret.fillna(0)).cumprod()
    s200 = sma(c, 200)
    breadth200 = ((c > s200).where(member & s200.notna())).mean(axis=1)
    breadth50 = ((c > sma(c, 50)).where(member)).mean(axis=1)
    vix = idx_ret.rolling(20).std() * np.sqrt(252)
    shape = c.shape

    def bc(s: pd.Series) -> pd.DataFrame:
        return pd.DataFrame(np.broadcast_to(s.to_numpy()[:, None], shape), index=c.index, columns=c.columns)

    secs = sector.reindex(c.columns)
    sec_mom = pd.DataFrame(index=c.index, columns=c.columns, dtype=float)
    for s in secs.unique():
        cols = secs.index[secs == s]
        sr = ret[cols].mean(axis=1).rolling(20).sum()
        sec_mom[cols] = np.broadcast_to(sr.to_numpy()[:, None], (len(c), len(cols)))
    roc20 = c / c.shift(20) - 1
    return {
        "mkt_ret20": bc(idx / idx.shift(20) - 1), "mkt_ret60": bc(idx / idx.shift(60) - 1),
        "mkt_trend": bc(idx / sma(idx.to_frame(), 200).iloc[:, 0] - 1), "mkt_vix": bc(vix),
        "mkt_breadth200": bc(breadth200), "mkt_breadth50": bc(breadth50),
        "sec_mom20": sec_mom, "rel_sec20": roc20 - sec_mom,
    }


BLOCKS = {
    "rules": ["x_5_20_bull", "x_5_20_bear", "x_50_200_bull", "x_50_200_bear", "state_5_20", "state_50_200",
              "gap_5_20_atr", "gap_50_200_atr", "since_5_20", "since_50_200", "close_sma200", "close_sma50",
              "atr_pct", "adx14"],
    "volume": ["rvol", "obv_slope20", "mfi14"],
    "delivery": ["deliv_pct", "deliv_z"],
    "fundamentals": ["roe", "roce", "de", "icr", "cfo_pat", "pat_margin", "rev_growth", "pat_growth", "pe", "pb",
                     "earn_yield", "promoter", "pledge", "fii_chg", "dii_chg", "mf_chg", "log_mcap", "fscore_lite",
                     "peg", "quality_pct"],
    "alpha158": ["kmid", "klen", "kup", "klow", "ksft", "roc5", "roc10", "roc20", "roc60", "mom_12_1", "ma5", "ma20",
                 "ma60", "std5", "std20", "std60", "rsv20", "max20", "min20", "corr20", "cord20", "vma5", "vma20",
                 "vstd20", "rsi14"],
    "market": ["mkt_ret20", "mkt_ret60", "mkt_trend", "mkt_vix", "mkt_breadth200", "mkt_breadth50", "sec_mom20",
               "rel_sec20"],
}
MARKET_COLS = set(BLOCKS["market"]) - {"rel_sec20"}
ALL_FEATURES = [f for b in BLOCKS.values() for f in b]


def build_daily_features(o, h, l, c, v, deliv, close_raw, member, fund_long, shp, meta) -> dict[str, pd.DataFrame]:
    sector = meta.set_index("symbol")["sector"]
    feats: dict[str, pd.DataFrame] = {}
    feats.update(rule_block(o, h, l, c, v, deliv))
    feats.update(alpha_block(o, h, l, c, v))
    fb = fundamental_block(fund_long, shp, close_raw, meta)
    feats.update(fb)
    feats["quality_pct"] = quality_percentile(fb, sector, member)
    feats.update(market_block(c, member, sector))
    return {k: feats[k].astype(np.float32) for k in ALL_FEATURES}


def robust_z(x: pd.DataFrame, member: pd.DataFrame) -> pd.DataFrame:
    """Cross-sectional robust z-score per date (MASTER preprocessing), clipped to ±3."""
    x = x.where(member)
    med = x.median(axis=1)
    mad = (x.sub(med, axis=0)).abs().median(axis=1) * 1.4826
    z = x.sub(med, axis=0).div(mad.replace(0, np.nan), axis=0)
    return z.clip(-3, 3)


def forward_return(o: pd.DataFrame, h: int = 5) -> pd.DataFrame:
    """r_{i,t}^{(h)} = O_{i,t+1+h} / O_{i,t+1} - 1 : enter at next open (TRD §6.2). Training only."""
    return o.shift(-(1 + h)) / o.shift(-1) - 1
