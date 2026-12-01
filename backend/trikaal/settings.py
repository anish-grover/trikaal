"""Runtime settings. Everything is overridable with TRIKAAL_* environment variables."""
from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]


def _env(name: str, default: str) -> str:
    return os.environ.get(f"TRIKAAL_{name}", default)


@dataclass(frozen=True)
class Settings:
    root: Path = ROOT
    lake_dir: Path = Path(_env("LAKE_DIR", str(ROOT / "lake")))
    artifacts_dir: Path = Path(_env("ARTIFACTS_DIR", str(ROOT / "artifacts")))
    configs_dir: Path = ROOT / "configs"
    # Universe size: ~500 live members plus names that join / leave the index.
    n_symbols: int = int(_env("N_SYMBOLS", "540"))
    start_date: str = _env("START_DATE", "2014-01-01")
    end_date: str = _env("END_DATE", "2026-11-27")      # last close before "today"
    live_date: str = _env("LIVE_DATE", "2026-11-30")    # first simulated live session
    intraday_warmup_sessions: int = int(_env("WARMUP_SESSIONS", "40"))
    seed: int = int(_env("SEED", "11"))
    bar_seconds: float = float(_env("BAR_SECONDS", "2.0"))  # wall-clock seconds per 5m bar
    data_version: str = _env("DATA_VERSION", "snap-2026-11-27-synthetic")
    feature_version: str = "fs-0.1"
    model_version: str = "trikaal-lite-0.1.0"

    @property
    def costs(self) -> dict:
        return yaml.safe_load((self.configs_dir / "costs.yaml").read_text())

    @property
    def thresholds(self) -> dict:
        return yaml.safe_load((self.configs_dir / "thresholds.yaml").read_text())


SETTINGS = Settings()
SETTINGS.lake_dir.mkdir(parents=True, exist_ok=True)
SETTINGS.artifacts_dir.mkdir(parents=True, exist_ok=True)
