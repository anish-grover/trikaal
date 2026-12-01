"""PiT leakage audit (TRD §4.3, §12).

1. Truncation test: for ~1,000 random (symbol, t) pairs, rebuild every feature from raw
   data truncated at t (bars <= t, filings with known_time <= t's bar close) and require
   an exact match with the stored features.
2. Shuffle-future test: randomise every bar and filing after t; features at t must not move.
"""
from __future__ import annotations

import time

import numpy as np
import pandas as pd

from ..data.lake import Lake
from ..features.daily import ALL_FEATURES, LOOKBACK, build_daily_features
from ..logbus import log
from .asof import BAR_CLOSE


def _rebuild_at(lake: Lake, i: int, fut_rows: int = 0, fund=None, shp=None, frames=None) -> dict[str, np.ndarray]:
    lo = max(0, i - LOOKBACK + 1)
    hi = i + 1 + fut_rows
    fr = frames or {k: getattr(lake, k) for k in ("open", "high", "low", "close", "volume", "deliv", "raw_close", "member")}
    sl = {k: v.iloc[lo:hi] for k, v in fr.items()}
    cutoff = lake.dates[i] + BAR_CLOSE
    f = fund if fund is not None else lake.fundamentals[lake.fundamentals["known_time"] <= cutoff]
    s = shp if shp is not None else lake.shareholding[lake.shareholding["known_time"] <= cutoff]
    feats = build_daily_features(sl["open"], sl["high"], sl["low"], sl["close"], sl["volume"], sl["deliv"],
                                 sl["raw_close"], sl["member"], f, s, lake.meta)
    j = i - lo
    return {k: feats[k].iloc[j].to_numpy() for k in ALL_FEATURES}


def run_audit(lake: Lake, feats: dict[str, pd.DataFrame], n_dates: int = 8, per_date: int = 125,
              seed: int = 7) -> dict:
    t0 = time.perf_counter()
    rng = np.random.default_rng(seed)
    rows = rng.choice(np.arange(LOOKBACK + 10, len(lake.dates) - 20), n_dates, replace=False)
    checked = mismatched = 0
    worst = []
    for i in sorted(rows):
        rebuilt = _rebuild_at(lake, int(i))
        cols = rng.choice(len(lake.symbols), per_date, replace=False)
        for k in ALL_FEATURES:
            a = feats[k].iloc[i].to_numpy()[cols]
            b = rebuilt[k][cols].astype(np.float32)
            ok = np.isclose(a, b, rtol=1e-4, atol=1e-5, equal_nan=True)
            checked += len(cols)
            if not ok.all():
                mismatched += int((~ok).sum())
                worst.append({"date": str(lake.dates[i].date()), "feature": k, "n": int((~ok).sum())})
        log("leakage", f"truncation rebuild @ {lake.dates[i]:%Y-%m-%d}: {per_date} symbols × {len(ALL_FEATURES)} "
                       f"features → {'OK' if not worst or worst[-1]['date'] != str(lake.dates[i].date()) else 'MISMATCH'}",
            "OK" if not worst else "WARN")
    pairs = n_dates * per_date
    # ---- shuffle-future test
    shuffle_ok = True
    for i in sorted(rng.choice(np.arange(LOOKBACK + 10, len(lake.dates) - 60), 3, replace=False)):
        i = int(i)
        fut = 40
        frames = {}
        for k in ("open", "high", "low", "close", "volume", "deliv", "raw_close"):
            v = getattr(lake, k).copy()
            block = v.iloc[i + 1:i + 1 + fut].to_numpy()
            v.iloc[i + 1:i + 1 + fut] = block[rng.permutation(fut)] * rng.uniform(0.5, 1.5, block.shape)
            frames[k] = v
        frames["member"] = lake.member
        cutoff = lake.dates[i] + BAR_CLOSE
        f = lake.fundamentals.copy()
        fm = f["known_time"] > cutoff
        f.loc[fm, "value"] = f.loc[fm, "value"].to_numpy() * rng.uniform(0.2, 3.0, int(fm.sum()))
        s = lake.shareholding.copy()
        sm = s["known_time"] > cutoff
        s.loc[sm, "promoter_pct"] = rng.uniform(0, 0.75, int(sm.sum()))
        rebuilt = _rebuild_at(lake, i, fut_rows=fut, fund=f, shp=s, frames=frames)
        for k in ALL_FEATURES:
            if not np.allclose(feats[k].iloc[i].to_numpy(), rebuilt[k].astype(np.float32), rtol=1e-4, atol=1e-5,
                               equal_nan=True):
                shuffle_ok = False
                worst.append({"date": str(lake.dates[i].date()), "feature": k, "n": -1, "test": "shuffle"})
        log("leakage", f"shuffle-future @ {lake.dates[i]:%Y-%m-%d}: randomised {fut} future sessions + all later "
                       f"filings → features at t {'unchanged ✓' if shuffle_ok else 'CHANGED ✗'}",
            "OK" if shuffle_ok else "ERROR")
    passed = mismatched == 0 and shuffle_ok
    res = {"pairs": pairs, "feature_values_checked": checked, "mismatches": mismatched, "shuffle_future_ok": shuffle_ok,
           "passed": passed, "worst": worst[:20], "seconds": round(time.perf_counter() - t0, 1)}
    log("leakage", f"PiT audit {'PASSED' if passed else 'FAILED'} · {pairs:,} (symbol, t) pairs · {checked:,} values · "
                   f"{mismatched} mismatches", "OK" if passed else "ERROR")
    return res
