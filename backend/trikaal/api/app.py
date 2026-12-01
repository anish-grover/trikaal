"""FastAPI service (TRD §11): REST + WebSocket.

Boot: a background thread runs the reproducible build (if artifacts are missing), then the
live engine. Every log line and engine event is pushed to /v1/stream.
"""
from __future__ import annotations

import asyncio
import json
import math
import threading
import time
from contextlib import asynccontextmanager

import numpy as np
import pandas as pd
from fastapi import FastAPI, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from .. import build as build_mod
from ..agents.analyst import write_note
from ..bench.costs import cost_breakdown
from ..logbus import BUS, IST, log
from ..pit.asof import BAR_CLOSE, latest_view
from ..settings import SETTINGS

ENGINE = None
BOOT = {"phase": "starting", "t0": time.time(), "error": None}


def _boot() -> None:
    global ENGINE
    try:
        BOOT["phase"] = "build"
        log("api", "Trikaal API booting · reproducible pipeline: lake → features → PiT audit → bench → model")
        build_mod.build(force=False)
        BOOT["phase"] = "engine"
        from ..live.engine import LiveEngine
        ENGINE = LiveEngine()
        BOOT["phase"] = "live"
        ENGINE.run()
    except Exception as e:  # pragma: no cover - surfaced in UI
        BOOT["error"] = repr(e)
        BOOT["phase"] = "error"
        log("api", f"boot failed: {e!r}", "ERROR")
        raise


@asynccontextmanager
async def lifespan(app: FastAPI):
    th = threading.Thread(target=_boot, name="trikaal-boot", daemon=True)
    th.start()
    yield
    if ENGINE:
        ENGINE.stop_flag.set()


app = FastAPI(title="Trikaal API", version=SETTINGS.model_version, lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


def _engine():
    if ENGINE is None:
        raise HTTPException(503, detail={"phase": BOOT["phase"], "stage": build_mod.STATE["stage"]})
    return ENGINE


def _clean(o):
    if isinstance(o, dict):
        return {str(k): _clean(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)):
        return [_clean(v) for v in o]
    if isinstance(o, (np.floating, float)):
        return None if not math.isfinite(float(o)) else float(o)
    if isinstance(o, np.integer):
        return int(o)
    if isinstance(o, np.bool_):
        return bool(o)
    if isinstance(o, (pd.Timestamp,)):
        return o.isoformat()
    return o


# ---------------------------------------------------------------- status
@app.get("/v1/health")
def health():
    return {"ok": True, "phase": BOOT["phase"]}


@app.get("/v1/status")
def status():
    out = {"boot": {**BOOT, "uptime": round(time.time() - BOOT["t0"], 1)}, "build": build_mod.STATE,
           "stages": build_mod.STAGES}
    if ENGINE:
        out["live"] = ENGINE.status_dict()
    return _clean(out)


@app.get("/v1/logs")
def logs(n: int = 300, module: str | None = None):
    return BUS.recent(n, module)


# ---------------------------------------------------------------- universe / quality / screener
@app.get("/v1/universe")
def universe(date: str | None = None):
    e = _engine()
    um = e.lake.membership
    d = pd.Timestamp(date) if date else e.session_date
    m = (um["start_date"] <= d) & (um["end_date"].isna() | (um["end_date"] >= d))
    meta = e.lake.meta.set_index("symbol")
    rows = um[m].assign(name=lambda x: meta.loc[x["symbol"], "name"].values,
                        sector=lambda x: meta.loc[x["symbol"], "sector"].values)
    left = um[(um["end_date"].notna()) & (um["end_date"] < d)]
    return _clean({"date": f"{d:%Y-%m-%d}", "count": int(m.sum()), "removed_before": int(len(left)),
                   "members": rows[["symbol", "name", "sector", "start_date", "source_notice"]].astype(str).to_dict("records")})


@app.get("/v1/screener")
def screener():
    e = _engine()
    return _clean({"as_of": f"{e.ctx_date:%Y-%m-%d}", "checks": e.check_names, "rows": e.screener(),
                   "thresholds": SETTINGS.thresholds})


@app.get("/v1/quality/{symbol}")
def quality(symbol: str, asof: str | None = None):
    e = _engine()
    if symbol not in e.sym_pos:
        raise HTTPException(404, "not a current member")
    t = (pd.Timestamp(asof) + BAR_CLOSE) if asof else (e.ctx_date + BAR_CLOSE)
    return _clean(_quality_payload(e, symbol, t))


def _quality_payload(e, symbol: str, t: pd.Timestamp) -> dict:
    L = e.lake
    f = L.fundamentals[(L.fundamentals["symbol"] == symbol) & (L.fundamentals["known_time"] <= t)]
    hist = []
    if len(f):
        v = latest_view(f)
        for _, r in v.tail(12).iterrows():
            hist.append({"period_end": f"{r['period_end']:%Y-%m-%d}", "known_time": r["known_time"].isoformat(),
                         "filing_id": r["filing_id"], "revenue_cr": r["revenue"] / 1e7, "pat_cr": r["pat"] / 1e7,
                         "roe": r["pat"] / r["equity"], "de": r["debt"] / r["equity"],
                         "rev_growth": (r["revenue"] / r["revenue_prev4"] - 1) if r.get("revenue_prev4") else None})
    sh = L.shareholding[(L.shareholding["symbol"] == symbol) & (L.shareholding["known_time"] <= t)].tail(8)
    ann = L.announcements[(L.announcements["symbol"] == symbol) & (L.announcements["known_time"] <= t)].tail(8)
    i = e.sym_pos[symbol]
    row = e.screener()[i]
    return {"symbol": symbol, "asof": t.isoformat(), "snapshot": row, "checks": dict(zip(e.check_names, row["checks"])),
            "history": hist,
            "shareholding": [{"quarter": f"{r.quarter:%Y-%m-%d}", "known_time": r.known_time.isoformat(),
                              "promoter": r.promoter_pct, "pledge": r.pledge_pct, "fii": r.fii_pct, "dii": r.dii_pct,
                              "mf": r.mf_pct} for r in sh.itertuples()],
            "filings": [{"known_time": r.known_time.isoformat(), "category": r.category, "text": r.text,
                         "filing_id": r.filing_id, "url": r.url} for r in ann.iloc[::-1].itertuples()]}


# ---------------------------------------------------------------- signals / explain / journal
@app.get("/v1/signals")
def signals(tf: str | None = None, min_p: float = 0.0, kind: str | None = None, limit: int = 200,
            symbol: str | None = None):
    e = _engine()
    with e.lock:
        rows = list(e.signals)
    rows = [s for s in rows if (tf is None or s["tf"] == tf) and s["p_success"] >= min_p
            and (kind is None or s["kind"] == kind) and (symbol is None or s["symbol"] == symbol)]
    return _clean(rows[-limit:][::-1])


@app.get("/v1/explain/{signal_id:path}")
def explain(signal_id: str):
    e = _engine()
    sig = e.sig_index.get(signal_id)
    if sig is None:
        raise HTTPException(404, "unknown signal")
    x = e.sig_x[signal_id]
    i = e.sym_pos[sig["symbol"]]
    if sig["head"] == "meta_intraday":
        drivers = e.meta.attribution(x)
    else:
        feats = e.prod["meta_1d_features"]
        mdl = e.prod["meta_1d"]
        base = float(mdl.predict_proba(x[None, :])[0, 1])
        Xo = np.repeat(x[None, :], len(feats), axis=0)
        np.fill_diagonal(Xo, 0.0)
        po = mdl.predict_proba(Xo)[:, 1]
        drivers = sorted([{"feature": f, "key": f, "value": float(x[j]), "delta": base - float(po[j])}
                          for j, f in enumerate(feats)], key=lambda r: -abs(r["delta"]))
    # daily rank head drivers (occlusion on the GBDT part)
    zrow = e.daily_z.iloc[[i]]
    from ..features.daily import ALL_FEATURES
    occl = pd.concat([zrow] * (len(ALL_FEATURES) + 1), ignore_index=True)
    for j, f in enumerate(ALL_FEATURES):
        occl.loc[j + 1, f] = 0.0
    g = e.prod["ranker"].gbdt.predict(occl)
    rank_drivers = sorted([{"feature": f, "z": None if not np.isfinite(zrow[f].iloc[0]) else float(zrow[f].iloc[0]),
                            "delta": float(g[0] - g[j + 1])} for j, f in enumerate(ALL_FEATURES)],
                          key=lambda r: -abs(r["delta"]))[:10]
    t = pd.Timestamp(sig["ts"]).tz_localize(None)
    qp = _quality_payload(e, sig["symbol"], t)
    q = qp["snapshot"]
    note = write_note(sig, q, qp["filings"], drivers)
    return _clean({"signal": sig, "meta_drivers": drivers[:10], "rank_drivers": rank_drivers, "quality": q,
                   "checks": qp["checks"], "filings": qp["filings"][:5], "history": qp["history"][-6:],
                   "note": note, "regime": e.regime, "provenance": {
                       "pit_rule": "features join on known_time ≤ signal time; filings shown are the ones visible then",
                       "versions": sig["versions"]}})


@app.get("/v1/journal")
def journal(limit: int = 200):
    e = _engine()
    with e.lock:
        closed = list(e.journal)[-limit:][::-1]
        open_ = [{k: v for k, v in t.items() if k != "i"} for t in e.open_trades][-limit:]
    return _clean({"summary": e.journal_summary(), "closed": closed, "open": open_})


@app.get("/v1/candles/{symbol}")
def candles(symbol: str, tf: str = "15m", n: int = 240):
    e = _engine()
    if symbol not in e.sym_pos:
        raise HTTPException(404, "unknown symbol")
    if tf not in ("5m", "15m", "1h", "1d"):
        raise HTTPException(400, "tf must be 5m|15m|1h|1d")
    return _clean(e.candles(symbol, tf, n))


@app.get("/v1/regime")
def regime():
    e = _engine()
    return _clean({"regime": e.regime, "funnel": e.funnel, "heat": e.heat, "quotes": e.quotes, "symbols": list(e.syms),
                   "sectors": list(e.sectors), "names": list(e.names)})


@app.get("/v1/pipeline")
def pipeline():
    e = _engine()
    from ..live.engine import BUDGET_MS
    return _clean({"latency": e.latency(), "budget": BUDGET_MS, "meta_card": e.meta_card})


# ---------------------------------------------------------------- bench / leakage / costs
def _bench() -> dict:
    p = SETTINGS.artifacts_dir / "bench.json"
    if not p.exists():
        raise HTTPException(503, "bench not built yet")
    return json.loads(p.read_text())


@app.get("/v1/bench")
def bench_all():
    return _bench()


@app.get("/v1/bench/{task}/leaderboard")
def leaderboard(task: str):
    b = _bench()
    task = task.upper()
    if task not in ("T1", "T2", "T3", "T4"):
        raise HTTPException(404, "task must be T1..T4")
    return b[task]


@app.get("/v1/costs")
def costs():
    return cost_breakdown()


@app.get("/v1/leakage")
def leakage():
    p = SETTINGS.artifacts_dir / "leakage.json"
    return json.loads(p.read_text()) if p.exists() else {"status": "not run"}


_AUDIT_LOCK = threading.Lock()


@app.post("/v1/leakage/run")
def leakage_run():
    e = _engine()
    if not _AUDIT_LOCK.acquire(blocking=False):
        return {"started": False, "reason": "audit already running"}

    def job():
        try:
            from ..features.store import compute_features
            from ..pit.audit import run_audit
            log("leakage", "on-demand PiT audit requested from the dashboard")
            feats = compute_features(e.lake)
            res = run_audit(e.lake, feats, n_dates=3, per_date=120, seed=int(time.time()) % 10000)
            BUS.publish({"type": "audit", "data": res})
        finally:
            _AUDIT_LOCK.release()
    threading.Thread(target=job, daemon=True).start()
    return {"started": True}


class Control(BaseModel):
    action: str
    value: float | None = None


@app.post("/v1/live/control")
def control(c: Control):
    e = _engine()
    if c.action == "pause":
        e.paused = True
    elif c.action == "resume":
        e.paused = False
    elif c.action == "speed" and c.value:
        e.bar_seconds = float(min(max(c.value, 0.3), 10.0))
    else:
        raise HTTPException(400, "action: pause | resume | speed")
    log("api", f"live control: {c.action}" + (f" → {e.bar_seconds:.1f}s per 5m bar" if c.action == "speed" else ""))
    BUS.publish({"type": "status", "data": e.status_dict()})
    return e.status_dict()


# ---------------------------------------------------------------- websockets
async def _pump(ws: WebSocket, only: set[str] | None) -> None:
    loop = asyncio.get_running_loop()
    q: asyncio.Queue = asyncio.Queue(maxsize=2000)
    BUS.subscribe(loop, q)
    try:
        while True:
            ev = await q.get()
            if only and ev["type"] not in only:
                continue
            await ws.send_text(json.dumps(_clean(ev), default=str))
    finally:
        BUS.unsubscribe(loop, q)


@app.websocket("/v1/stream")
async def stream(ws: WebSocket):
    await ws.accept()
    snap = {"type": "snapshot", "data": {"logs": BUS.recent(250), "status": status()}}
    if ENGINE:
        e = ENGINE
        with e.lock:
            sigs = [s for s in e.signals if s["kind"] == "alert"][-40:]
        snap["data"].update(signals=sigs, regime=e.regime, quotes=e.quotes, funnel=e.funnel,
                            latency=e.latency(), journal=e.journal_summary(),
                            universe={"symbols": list(e.syms), "sectors": list(e.sectors), "names": list(e.names),
                                      "prev_close": [round(float(x), 2) for x in e.prev_close]})
    await ws.send_text(json.dumps(_clean(snap), default=str))
    try:
        await _pump(ws, None)
    except (WebSocketDisconnect, RuntimeError):
        pass


@app.websocket("/v1/signals/stream")
async def signal_stream(ws: WebSocket):
    await ws.accept()
    try:
        await _pump(ws, {"signal"})
    except (WebSocketDisconnect, RuntimeError):
        pass
