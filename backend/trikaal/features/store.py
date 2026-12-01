"""Feature store: wide features -> long (date, symbol) table, cross-sectionally normalised,
with labels kept in a separate column family that is never joined to live features."""
from __future__ import annotations

import numpy as np
import pandas as pd

from ..data.lake import Lake
from ..logbus import Timer, log
from ..settings import SETTINGS
from .daily import ALL_FEATURES, MARKET_COLS, build_daily_features, forward_return, robust_z

RAW_KEEP = ["x_5_20_bull", "x_50_200_bull", "state_5_20", "state_50_200", "rvol", "deliv_z", "deliv_pct",
            "quality_pct", "atr_pct", "roe", "roce", "de", "icr", "pe", "promoter", "pledge", "fscore_lite",
            "gap_5_20_atr", "mom_12_1", "roc5", "since_5_20", "peg", "rev_growth", "cfo_pat", "std20",
            "adx14", "pat_margin"]


def normalize(k: str, f: pd.DataFrame, member: pd.DataFrame) -> pd.DataFrame:
    """Model-input scaling, shared by the bench store and the live nightly rebuild."""
    if k in MARKET_COLS or k.startswith(("x_", "state_")):
        return f
    if k.startswith("since_"):
        return f / 60.0
    if k == "fscore_lite":
        return (f - 3.0) / 3.0
    return robust_z(f, member)


def compute_features(lake: Lake) -> dict[str, pd.DataFrame]:
    with Timer("features", f"computed {len(ALL_FEATURES)} daily features × {lake.close.shape[1]} symbols × "
                           f"{lake.close.shape[0]:,} dates (rules, volume, delivery, PiT fundamentals, alpha158, market)"):
        return build_daily_features(lake.open, lake.high, lake.low, lake.close, lake.volume, lake.deliv,
                                    lake.raw_close, lake.member, lake.fundamentals, lake.shareholding, lake.meta)


def to_long(lake: Lake, feats: dict[str, pd.DataFrame], start_row: int = 260) -> pd.DataFrame:
    """Normalised model inputs + raw display values + labels for PiT members."""
    member = lake.member
    dates = lake.dates[start_row:]
    mask = member.loc[dates].to_numpy() & lake.close.loc[dates].notna().to_numpy()
    rr, cc = np.nonzero(mask)
    out = {"date": dates.values[rr], "symbol": lake.symbols[cc]}
    with Timer("features", "cross-sectional robust z-scoring + stacking"):
        for k in ALL_FEATURES:
            z = normalize(k, feats[k].loc[dates], member.loc[dates])
            out[k] = z.to_numpy(dtype=np.float32)[rr, cc]
        for k in RAW_KEEP:
            out[f"raw_{k}"] = feats[k].loc[dates].to_numpy(dtype=np.float32)[rr, cc]
        out["raw_adv"] = lake.turnover.rolling(20, min_periods=5).mean().loc[dates].to_numpy(dtype=np.float32)[rr, cc]
        out["raw_close"] = lake.close.loc[dates].to_numpy(dtype=np.float32)[rr, cc]
        fwd = forward_return(lake.open, 5).loc[dates]
        out["fwd5"] = fwd.to_numpy(dtype=np.float32)[rr, cc]
        rank = fwd.where(member.loc[dates]).rank(axis=1, pct=True) - 0.5
        out["y_rank"] = rank.to_numpy(dtype=np.float32)[rr, cc]
    df = pd.DataFrame(out)
    df["sector"] = lake.meta.set_index("symbol")["sector"].reindex(df["symbol"]).values
    log("features", f"feature store: {len(df):,} rows · {len(ALL_FEATURES)} model inputs · "
                    f"{df['fwd5'].notna().mean():.1%} labelled", "OK")
    return df


def save_store(df: pd.DataFrame) -> None:
    df.to_parquet(SETTINGS.lake_dir / f"features_1d_{SETTINGS.feature_version}.parquet")


def load_store() -> pd.DataFrame:
    return pd.read_parquet(SETTINGS.lake_dir / f"features_1d_{SETTINGS.feature_version}.parquet")
