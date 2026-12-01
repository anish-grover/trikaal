"""One-command reproduction (PRD F14): `python -m trikaal.build [--force]`.

lake -> features -> PiT audit -> feature store -> NIFTY500-PiT Bench -> production model.
"""
from __future__ import annotations

import gc
import json
import sys
import time

from .logbus import log
from .settings import SETTINGS

STAGES = ["lake", "features", "audit", "store", "bench", "export", "ready"]
STATE = {"stage": "idle", "progress": 0.0, "started": None, "finished": None, "error": None}


def _stage(name: str) -> None:
    STATE["stage"] = name
    STATE["progress"] = STAGES.index(name) / (len(STAGES) - 1)
    log("build", f"── stage {STAGES.index(name) + 1}/{len(STAGES)}: {name}")


def artifacts_ready() -> bool:
    a = SETTINGS.artifacts_dir
    return (a / "bench.json").exists() and (a / "production.pkl").exists() and (a / "daily_scores.parquet").exists()


def build(force: bool = False) -> None:
    from .data.lake import build_lake, load_lake
    STATE.update(started=time.time(), error=None)
    try:
        if artifacts_ready() and not force:
            log("build", "artifacts present — skipping rebuild (use --force to rebuild)", "OK")
            STATE.update(stage="ready", progress=1.0, finished=time.time())
            return
        _stage("lake")
        build_lake(force=force)
        lake = load_lake()
        _stage("features")
        from .features.store import compute_features, save_store, to_long
        feats = compute_features(lake)
        _stage("audit")
        from .pit.audit import run_audit
        audit = run_audit(lake, feats)
        (SETTINGS.artifacts_dir / "leakage.json").write_text(json.dumps(audit, indent=1))
        _stage("store")
        store = to_long(lake, feats)
        del feats
        gc.collect()
        save_store(store)
        _stage("bench")
        from .bench.run import export_production, run_bench, save_bench
        res = run_bench(lake, store, audit)
        save_bench(res)
        _stage("export")
        export_production(lake, store)
        _stage("ready")
        STATE["finished"] = time.time()
        log("build", f"pipeline complete in {STATE['finished'] - STATE['started']:.0f} s", "OK")
    except Exception as e:  # surfaced on the boot screen
        STATE["error"] = repr(e)
        log("build", f"build failed: {e!r}", "ERROR")
        raise


if __name__ == "__main__":
    build(force="--force" in sys.argv)
