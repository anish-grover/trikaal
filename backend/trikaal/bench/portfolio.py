"""T3 portfolio simulation: daily scores -> top-k long-only, equal weight, 5-day holding,
entry at next open, Indian delivery costs + slippage, capacity filter, rank buffer."""
from __future__ import annotations

import math

import numpy as np
import pandas as pd

from ..settings import SETTINGS
from .costs import delivery_side_cost, slippage
from .metrics import max_drawdown, sharpe

PPY = 252 / 5


def topk_backtest(df: pd.DataFrame, score: np.ndarray, k: int = 20, buffer: float = 2.0) -> dict:
    cfg = SETTINGS.costs
    aum = cfg["slippage"]["aum_inr"]
    min_adv = cfg["capacity"]["min_adv_inr"]
    buy_c, sell_c = delivery_side_cost("buy"), delivery_side_cost("sell")
    d = df[["date", "symbol", "fwd5", "raw_std20", "raw_adv"]].assign(score=score)
    d = d[d["fwd5"].notna()]
    dates = np.sort(d["date"].unique())
    rebal = dates[::5]
    groups = {t: g for t, g in d[d["date"].isin(rebal)].groupby("date")}
    holdings: list[str] = []
    rows = []
    for t in rebal:
        g = groups.get(t)
        if g is None or len(g) < 2 * k:
            continue
        bench = float(g["fwd5"].mean())
        elig = g[g["raw_adv"] >= min_adv].sort_values("score", ascending=False)
        pos = {s: i for i, s in enumerate(elig["symbol"].to_numpy())}
        keep = [s for s in holdings if pos.get(s, 1e9) < buffer * k]
        new = [s for s in elig["symbol"].to_numpy() if s not in keep][: k - len(keep)]
        book = keep + new
        sold = [s for s in holdings if s not in keep]
        gi = g.set_index("symbol")
        order = aum / k
        sb = slippage(gi.loc[new, "raw_std20"].to_numpy(), order, gi.loc[new, "raw_adv"].to_numpy()) if new else np.array([])
        sold_in = [s for s in sold if s in gi.index]
        ss = slippage(gi.loc[sold_in, "raw_std20"].to_numpy(), order, gi.loc[sold_in, "raw_adv"].to_numpy()) if sold_in else np.array([])
        cost = (len(new) * buy_c + sb.sum() + len(sold) * sell_c + ss.sum() + (len(sold) - len(sold_in)) * 0.0004) / k
        gross = float(gi.loc[book, "fwd5"].mean())
        rows.append({"date": t, "gross": gross, "cost": cost, "net": gross - cost, "bench": bench,
                     "turnover": len(new) / k})
        holdings = book
    r = pd.DataFrame(rows)
    if r.empty:
        return {}
    eq = np.cumprod(1 + r["net"].to_numpy())
    beq = np.cumprod(1 + r["bench"].to_numpy())
    n = len(r)
    ann = eq[-1] ** (PPY / n) - 1
    bann = beq[-1] ** (PPY / n) - 1
    ex = (r["net"] - r["bench"]).to_numpy()
    step = max(1, n // 120)
    return {
        "k": k, "periods": n, "ann_return": ann, "bench_ann_return": bann, "ann_excess": ann - bann,
        "ir": float(ex.mean() / ex.std(ddof=1) * math.sqrt(PPY)) if ex.std(ddof=1) > 0 else float("nan"),
        "sharpe": sharpe(r["net"].to_numpy(), PPY), "max_dd": max_drawdown(eq), "bench_max_dd": max_drawdown(beq),
        "turnover": float(r["turnover"].mean()), "cost_drag_ann": float(r["cost"].mean() * PPY),
        "gross_ann": float(np.prod(1 + r["gross"].to_numpy()) ** (PPY / n) - 1),
        "net_returns": r["net"].to_numpy(),
        "curve": [{"d": pd.Timestamp(x).strftime("%Y-%m-%d"),
                   "v": round(float(a), 4), "b": round(float(b), 4)}
                  for x, a, b in zip(r["date"].to_numpy()[::step], eq[::step], beq[::step])],
    }
