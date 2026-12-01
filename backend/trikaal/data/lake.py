"""Point-in-time Parquet lake (TRD §4.1).

`build_lake()` runs the synthetic market and writes every table with explicit
`known_time` stamps. `load_lake()` reads them back into wide (date x symbol) frames
for the vectorised feature engine. A real-data loader (bhavcopy, broker candles,
XBRL) only has to write the same tables.
"""
from __future__ import annotations

import hashlib
import pickle
from dataclasses import dataclass

import numpy as np
import pandas as pd

from ..logbus import Timer, log
from ..settings import SETTINGS
from .synthetic import BARS_PER_SESSION, MarketSim, session_slots

HOLIDAYS_MMDD = {"01-26", "08-15", "10-02", "05-01", "12-25"}
FIN_ITEMS = ["revenue", "pat", "ebit", "interest", "cfo", "equity", "debt", "total_assets",
             "total_liabilities", "shares"]
SHP_ITEMS = ["promoter_pct", "pledge_pct", "fii_pct", "dii_pct", "mf_pct"]


def trading_days(start: str, end: str) -> pd.DatetimeIndex:
    d = pd.bdate_range(start, end)
    return d[~d.strftime("%m-%d").isin(HOLIDAYS_MMDD)]


def _fy_label(period_end: pd.Timestamp) -> str:
    fy = period_end.year + (1 if period_end.month > 3 else 0)
    q = {6: 1, 9: 2, 12: 3, 3: 4}[period_end.month]
    return f"Q{q} FY{str(fy)[-2:]}"


def build_lake(force: bool = False) -> None:
    S = SETTINGS
    marker = S.lake_dir / "_SUCCESS"
    if marker.exists() and not force:
        log("lake", f"PiT lake present at {S.lake_dir.name}/ ({S.data_version}) — skipping build", "OK")
        return
    rng = np.random.default_rng(S.seed + 1)
    log("lake", f"building synthetic PiT lake · {S.n_symbols} symbols · {S.start_date} → {S.end_date}")
    sim = MarketSim(S.n_symbols, S.start_date, S.seed)
    n = sim.n
    dates = trading_days(S.start_date, S.end_date)
    W = S.intraday_warmup_sessions
    daily_dates, intra_dates = dates[:-W], dates[-W:]

    # ---- membership: 40 joiners, 40 leavers (half delisted) -> ~500 members at any time
    idx = rng.permutation(n)
    joiners, leavers = idx[:40], idx[40:80]
    nat = np.datetime64("NaT", "ns")
    member_from = np.full(n, dates[0].to_datetime64(), dtype="datetime64[ns]")
    member_to = np.full(n, nat, dtype="datetime64[ns]")
    listed_from = member_from.copy()
    listed_to = np.full(n, nat, dtype="datetime64[ns]")
    span = len(dates)
    for i in joiners:
        k = rng.integers(int(0.1 * span), span - 30)
        member_from[i] = dates[k]
        listed_from[i] = dates[max(0, k - rng.integers(120, 500))]
    leave_k = {}
    for j, i in enumerate(leavers):
        k = int(rng.integers(int(0.12 * span), len(daily_dates) - 10))
        leave_k[i] = k
        member_to[i] = dates[k]
        if j % 2 == 0:
            listed_to[i] = dates[k]          # delisted: stops trading
    # ---- corporate actions: splits / bonuses
    ca_rows = []
    for _ in range(45):
        i = int(rng.integers(n))
        k = int(rng.integers(30, len(daily_dates) - 5))
        ratio = float(rng.choice([2.0, 5.0, 10.0, 2.0]))
        ca_rows.append((i, k, "split" if ratio != 2.0 or rng.random() < 0.5 else "bonus", ratio))
    ca_by_k: dict[int, list] = {}
    for i, k, typ, ratio in ca_rows:
        ca_by_k.setdefault(k, []).append((i, typ, ratio))

    O = np.empty((span, n)); H = np.empty((span, n)); L = np.empty((span, n)); C = np.empty((span, n))
    V = np.empty((span, n)); D = np.empty((span, n))
    fund_rows, shp_rows, ann_rows = [], [], []
    last_pledge = np.zeros(n)
    filing_seq = 0

    def quarter_end_hook(k: int, date: pd.Timestamp) -> None:
        nonlocal filing_seq, last_pledge
        period_end = date + pd.offsets.QuarterEnd(0)
        f = sim.fundamentals_snapshot()
        lag = rng.integers(25, 59, n)
        hour = rng.integers(15, 21, n)
        for i in range(n):
            kt = period_end + pd.Timedelta(days=int(lag[i]), hours=int(hour[i]), minutes=int(rng.integers(0, 60)))
            filing_seq += 1
            fid = f"XBRL-{period_end:%Y%m}-{filing_seq:07d}"
            for item in FIN_ITEMS:
                fund_rows.append((i, period_end, kt, fid, item, float(f[item][i])))
            if rng.random() < 0.03:  # restatement, stored as a new row with a later known_time
                kt2 = kt + pd.Timedelta(days=int(rng.integers(60, 120)))
                fid2 = fid + "-R"
                for item in FIN_ITEMS:
                    v = float(f[item][i]) * (1 + (rng.normal(0, 0.05) if item in ("pat", "cfo") else 0))
                    fund_rows.append((i, period_end, kt2, fid2, item, v))
                ann_rows.append((i, kt2, "Restatement", f"Restated {_fy_label(period_end)} financials; PAT revised.", fid2))
            g = f["pat"][i] / max(f["revenue"][i], 1)
            ann_rows.append((i, kt, "Financial Results",
                             f"{_fy_label(period_end)} results: revenue ₹{f['revenue'][i] / 1e7:,.0f} cr (TTM), "
                             f"PAT margin {g * 100:.1f}%.", fid))
            skt = period_end + pd.Timedelta(days=int(rng.integers(14, 22)), hours=18)
            shp_rows.append((i, period_end, skt, *[float(f[c][i]) for c in SHP_ITEMS]))
            dp = f["pledge_pct"][i] - last_pledge[i]
            if abs(dp) > 0.06:
                ann_rows.append((i, skt, "Pledge Change",
                                 f"Promoter pledge {'up' if dp > 0 else 'down'} {abs(dp) * 100:.1f} pp to "
                                 f"{f['pledge_pct'][i] * 100:.1f}% of promoter holding.", f"SHP-{period_end:%Y%m}-{i:04d}"))
        last_pledge = f["pledge_pct"].copy()

    def pre_step(k: int, date: pd.Timestamp) -> None:
        for i, kk in leave_k.items():
            sim.decay[i] = 0.0016 if kk - 120 <= k <= kk else 0.0
            if kk - 120 <= k <= kk:
                sim.q[i] = max(sim.q[i] - 0.015, -2.5)
        for i, typ, ratio in ca_by_k.get(k, []):
            sim.price[i] /= ratio
            sim.base_logvol[i] += np.log(ratio)
        # random announcements (order wins / auditor exits)
        for i in np.flatnonzero(rng.random(n) < 0.0009):
            sec = sim.sector_names[i]
            if sec in ("Capital Goods", "Realty & Infra", "Energy & Power", "IT Services") and sim.q[i] > -0.5:
                val = rng.uniform(150, 4000)
                ann_rows.append((i, date + pd.Timedelta(hours=int(rng.integers(9, 19))), "Order Win",
                                 f"Bags order worth ₹{val:,.0f} cr.", f"ANN-{date:%Y%m%d}-{i:04d}"))
            elif sim.q[i] < -1.2 and rng.random() < 0.3:
                ann_rows.append((i, date + pd.Timedelta(hours=int(rng.integers(9, 19))), "Auditor Resignation",
                                 "Statutory auditor resigns citing information access issues.", f"ANN-{date:%Y%m%d}-{i:04d}A"))

    is_qend = pd.Series(dates).groupby([dates.year, dates.quarter]).transform("max").values == dates.values
    is_qend &= (dates + pd.offsets.QuarterEnd(0)) <= dates[-1]      # current quarter has not ended yet

    with Timer("lake", f"simulated {len(daily_dates):,} daily sessions"):
        for k, date in enumerate(daily_dates):
            pre_step(k, date)
            r = sim.step_day(date)
            O[k], H[k], L[k], C[k], V[k], D[k] = r["open"], r["high"], r["low"], r["close"], r["volume"], r["deliv_pct"]
            if is_qend[k]:
                quarter_end_hook(k, date)

    # ---- intraday warm-up sessions (also produce the final daily bars)
    slots = session_slots()
    i5_rows = {c: [] for c in ("o", "h", "l", "c", "v")}
    i5_ts = []
    with Timer("lake", f"simulated {W} intraday sessions × {BARS_PER_SESSION} bars × {n} symbols (5m, tick-built)"):
        for j, date in enumerate(intra_dates):
            k = len(daily_dates) + j
            pre_step(k, date)
            sim.start_session(date)
            while not sim.session_done:
                b = sim.next_bar()
                px, tv = b["ticks_px"], b["ticks_vol"]
                i5_rows["o"].append(px[0]); i5_rows["h"].append(px.max(0)); i5_rows["l"].append(px.min(0))
                i5_rows["c"].append(px[-1]); i5_rows["v"].append(tv.sum(0))
                i5_ts.append(pd.Timestamp(f"{date:%Y-%m-%d} {slots[b['bar']]}"))
            r = sim.end_session()
            O[k], H[k], L[k], C[k], V[k], D[k] = r["open"], r["high"], r["low"], r["close"], r["volume"], r["deliv_pct"]
            if is_qend[k]:
                quarter_end_hook(k, date)

    # ---- listing masks
    di = dates.values[:, None]
    listed = (di >= listed_from[None, :]) & (np.isnat(listed_to)[None, :] | (di <= listed_to[None, :]))
    for arr in (O, H, L, C, V, D):
        arr[~listed] = np.nan

    # ---- adjustment factors (backward from ex_date)
    adj = np.ones((span, n))
    ca_out = []
    for i, k, typ, ratio in ca_rows:
        adj[:k, i] /= ratio
        ca_out.append({"symbol": sim.symbols[i], "ex_date": dates[k], "type": typ, "ratio": ratio, "dividend": 0.0})

    S.lake_dir.mkdir(parents=True, exist_ok=True)
    with Timer("lake", "wrote Parquet tables"):
        sym = sim.symbols
        meta = pd.DataFrame({"symbol": sym, "name": sim.names, "sector": sim.sector_names, "is_fin": sim.is_fin,
                             "group": sim.group, "listed_from": listed_from, "listed_to": listed_to})
        meta.to_parquet(S.lake_dir / "universe_meta.parquet")
        um = pd.DataFrame({"symbol": sym, "index": "NIFTY500", "start_date": member_from, "end_date": member_to,
                           "source_notice": [f"NSE-IDX-NOTICE-SYN-{i:04d}" for i in range(n)]})
        um.to_parquet(S.lake_dir / "universe_membership.parquet")
        long = pd.DataFrame({
            "symbol": np.tile(sym, span), "date": np.repeat(dates.values, n),
            "open": O.ravel(), "high": H.ravel(), "low": L.ravel(), "close": C.ravel(),
            "volume": V.ravel(), "adj_factor": adj.ravel()}).dropna(subset=["close"])
        long["turnover"] = long["close"] * long["volume"]
        long.to_parquet(S.lake_dir / "bars_1d.parquet")
        dl = pd.DataFrame({"symbol": np.tile(sym, span), "date": np.repeat(dates.values, n),
                           "traded_qty": V.ravel(), "deliv_pct": D.ravel()}).dropna()
        dl["deliverable_qty"] = dl["traded_qty"] * dl["deliv_pct"]
        dl["known_time"] = dl["date"] + pd.Timedelta(hours=18)     # bhavcopy publishes after close
        dl.to_parquet(S.lake_dir / "delivery_daily.parquet")
        pd.DataFrame(ca_out).to_parquet(S.lake_dir / "corporate_actions.parquet")
        fd = pd.DataFrame(fund_rows, columns=["i", "period_end", "known_time", "filing_id", "item", "value"])
        fd.insert(0, "symbol", sym[fd.pop("i").values])
        fd["statement"] = np.where(fd["item"].isin(["cfo"]), "cashflow",
                                   np.where(fd["item"].isin(["revenue", "pat", "ebit", "interest"]), "pnl", "balance"))
        fd.to_parquet(S.lake_dir / "fundamentals_pit.parquet")
        sh = pd.DataFrame(shp_rows, columns=["i", "quarter", "known_time", *SHP_ITEMS])
        sh.insert(0, "symbol", sym[sh.pop("i").values])
        sh.to_parquet(S.lake_dir / "shareholding_pit.parquet")
        an = pd.DataFrame(ann_rows, columns=["i", "known_time", "category", "text", "filing_id"])
        an.insert(0, "symbol", sym[an.pop("i").values])
        an["url"] = "synthetic://filings/" + an["filing_id"]
        an["hash"] = [hashlib.sha1(f"{a}|{b}|{c}".encode()).hexdigest()[:16]
                      for a, b, c in zip(an.symbol, an.known_time, an.text)]
        an.sort_values("known_time").to_parquet(S.lake_dir / "announcements.parquet")
        i5 = {c: np.stack(v) for c, v in i5_rows.items()}
        T5 = len(i5_ts)
        b5 = pd.DataFrame({"symbol": np.tile(sym, T5), "ts_open": np.repeat(np.array(i5_ts, dtype="datetime64[ns]"), n),
                           **{c: i5[c].ravel() for c in i5}})
        b5.rename(columns={"o": "open", "h": "high", "l": "low", "c": "close", "v": "volume"}).dropna().to_parquet(
            S.lake_dir / "bars_5m.parquet")
        with open(S.lake_dir / "sim_state.pkl", "wb") as fh:
            pickle.dump(sim, fh)
    log("lake", f"lake ready · {len(long):,} daily bars · {len(fd):,} fundamental rows · {len(an):,} announcements · "
                f"{len(ca_out)} corporate actions · {len(b5):,} 5m bars", "OK")
    marker.write_text(S.data_version)


@dataclass
class Lake:
    dates: pd.DatetimeIndex
    symbols: np.ndarray
    meta: pd.DataFrame
    open: pd.DataFrame     # adjusted
    high: pd.DataFrame
    low: pd.DataFrame
    close: pd.DataFrame
    raw_close: pd.DataFrame
    volume: pd.DataFrame   # adjusted (shares, split-consistent)
    turnover: pd.DataFrame
    deliv: pd.DataFrame
    member: pd.DataFrame   # bool: PiT Nifty 500 member on date
    membership: pd.DataFrame
    fundamentals: pd.DataFrame
    shareholding: pd.DataFrame
    announcements: pd.DataFrame
    corporate_actions: pd.DataFrame
    bars_5m: pd.DataFrame


def load_lake() -> Lake:
    S = SETTINGS
    with Timer("lake", "loaded PiT lake into memory"):
        meta = pd.read_parquet(S.lake_dir / "universe_meta.parquet")
        bars = pd.read_parquet(S.lake_dir / "bars_1d.parquet")
        syms = meta["symbol"].values

        def wide(col: str) -> pd.DataFrame:
            return bars.pivot(index="date", columns="symbol", values=col).reindex(columns=syms)

        adj = wide("adj_factor")
        o, h, l, c, v = (wide(x) for x in ("open", "high", "low", "close", "volume"))
        dates = c.index
        deliv = pd.read_parquet(S.lake_dir / "delivery_daily.parquet").pivot(
            index="date", columns="symbol", values="deliv_pct").reindex(index=dates, columns=syms)
        um = pd.read_parquet(S.lake_dir / "universe_membership.parquet")
        member = membership_matrix(um, dates, syms)
        lake = Lake(dates=dates, symbols=syms, meta=meta, open=o * adj, high=h * adj, low=l * adj, close=c * adj,
                    raw_close=c, volume=v / adj, turnover=c * v, deliv=deliv, member=member, membership=um,
                    fundamentals=pd.read_parquet(S.lake_dir / "fundamentals_pit.parquet"),
                    shareholding=pd.read_parquet(S.lake_dir / "shareholding_pit.parquet"),
                    announcements=pd.read_parquet(S.lake_dir / "announcements.parquet"),
                    corporate_actions=pd.read_parquet(S.lake_dir / "corporate_actions.parquet"),
                    bars_5m=pd.read_parquet(S.lake_dir / "bars_5m.parquet"))
    return lake


def membership_matrix(um: pd.DataFrame, dates: pd.DatetimeIndex, syms: np.ndarray) -> pd.DataFrame:
    um = um.set_index("symbol").reindex(syms)
    d = dates.values[:, None]
    start = um["start_date"].values.astype("datetime64[ns]")[None, :]
    end = um["end_date"].values.astype("datetime64[ns]")
    end_ok = np.isnat(end)[None, :] | (d <= end[None, :])
    return pd.DataFrame((d >= start) & end_ok, index=dates, columns=syms)


def load_sim() -> MarketSim:
    with open(SETTINGS.lake_dir / "sim_state.pkl", "rb") as fh:
        return pickle.load(fh)
