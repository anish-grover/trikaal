"""As-of join library (TRD P1, §4.1).

Every table carries `known_time`. A value is visible at decision time `t` only if
`known_time <= t`. Daily features are stamped at the bar close (15:30 IST), so a filing
broadcast at 17:40 on day d first becomes visible on day d+1.
"""
from __future__ import annotations

import numpy as np
import pandas as pd

BAR_CLOSE = pd.Timedelta(hours=15, minutes=30)


def decision_times(dates: pd.DatetimeIndex) -> pd.DatetimeIndex:
    return pd.DatetimeIndex(dates.normalize() + BAR_CLOSE)


def latest_view(fund_long: pd.DataFrame) -> pd.DataFrame:
    """Pivot long XBRL rows to one row per filing version and keep, per symbol, only rows
    that are about the newest period seen so far (restatements of the newest period pass;
    a late restatement of an *older* period must not replace a newer period's figures)."""
    wide = fund_long.pivot_table(index=["symbol", "period_end", "known_time", "filing_id"],
                                 columns="item", values="value", aggfunc="last").reset_index()
    wide = wide.sort_values(["symbol", "known_time"])
    newest = wide.groupby("symbol")["period_end"].cummax()
    wide = wide[wide["period_end"] >= newest].copy()
    # value of the same item one year earlier, as it was known at this filing's known_time
    prev = wide[["symbol", "period_end", "known_time", "revenue", "pat", "debt", "equity", "cfo"]].copy()
    prev = prev.rename(columns={c: f"{c}_prev4" for c in ("revenue", "pat", "debt", "equity", "cfo")})
    prev = prev.rename(columns={"period_end": "pe_key"}).sort_values("known_time")
    left = wide.assign(pe_key=wide["period_end"] - pd.DateOffset(years=1))
    left["pe_key"] = left["pe_key"] + pd.offsets.QuarterEnd(0)
    left = left.sort_values("known_time")
    out = pd.merge_asof(left, prev, on="known_time", by=["symbol", "pe_key"], direction="backward")
    return out.drop(columns="pe_key").sort_values(["symbol", "known_time"]).reset_index(drop=True)


def asof_wide(table: pd.DataFrame, cols: list[str], dates: pd.DatetimeIndex, symbols: np.ndarray,
              time_col: str = "known_time") -> dict[str, pd.DataFrame]:
    """For every (date, symbol) take the latest row with known_time <= date's bar close."""
    cut = decision_times(dates)
    grid = pd.DataFrame({"symbol": np.tile(symbols, len(dates)),
                         "date": np.repeat(dates.values, len(symbols)),
                         "cutoff": np.repeat(cut.values, len(symbols))}).sort_values("cutoff")
    right = table[["symbol", time_col, *cols]].dropna(subset=[time_col]).sort_values(time_col)
    right = right.rename(columns={time_col: "cutoff"})
    grid["symbol"] = grid["symbol"].astype(str)
    right["symbol"] = right["symbol"].astype(str)
    m = pd.merge_asof(grid, right, on="cutoff", by="symbol", direction="backward", allow_exact_matches=True)
    out = {}
    for c in cols:
        out[c] = m.pivot(index="date", columns="symbol", values=c).reindex(index=dates, columns=symbols)
    return out


def asof_rows(table: pd.DataFrame, symbol: str, t: pd.Timestamp, time_col: str = "known_time") -> pd.DataFrame:
    """All rows for one symbol visible at instant t (used by the API / retrieval)."""
    sub = table[(table["symbol"] == symbol) & (table[time_col] <= t)]
    return sub.sort_values(time_col)
