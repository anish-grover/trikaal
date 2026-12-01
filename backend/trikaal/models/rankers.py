"""Cross-sectional rankers: rule baselines, classical ML baselines and Trikaal-Net-lite.

Trikaal-Net-lite is the MVP stand-in for Trikaal-Net (TRD §6). It keeps the parts that run
on one CPU today — all PiT feature blocks, MASTER-style cross-sectional normalisation, a
market-state gate approximated by regime-interaction inputs, a rank-target GBDT and an MLP,
rank-averaged into one score. The Kronos encoder, frozen TSFM features, inter-stock
attention and text block are Phase-2 work and are listed as "planned" on the leaderboard.
"""
from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.linear_model import Ridge
from sklearn.neural_network import MLPRegressor

from ..features.daily import BLOCKS

GATED = ["roc5", "mom_12_1", "quality_pct", "deliv_z", "rvol", "gap_5_20_atr", "roe", "std20", "rel_sec20"]
GATE_STATE = ["mkt_trend", "mkt_vix", "mkt_breadth200"]


def add_gate_features(df: pd.DataFrame) -> pd.DataFrame:
    """x̃ = x ⊙ g(m_t): interactions of key inputs with the market state (bull/bear, VIX, breadth)."""
    out = {}
    trend = np.sign(df["mkt_trend"].fillna(0).to_numpy())
    vix = df["mkt_vix"].fillna(0.15).to_numpy()
    vz = (vix - 0.15) / 0.06
    br = (df["mkt_breadth200"].fillna(0.5).to_numpy() - 0.5) * 4
    for f in GATED:
        x = df[f].to_numpy()
        out[f"g_trend_{f}"] = x * trend
        out[f"g_vix_{f}"] = x * vz
        out[f"g_breadth_{f}"] = x * br
    return pd.DataFrame(out, index=df.index, dtype=np.float32)


def _gbdt(seed: int) -> HistGradientBoostingRegressor:
    return HistGradientBoostingRegressor(max_iter=160, learning_rate=0.05, max_leaf_nodes=31, min_samples_leaf=400,
                                         l2_regularization=1.0, max_features=0.8, random_state=seed)


def _mlp(seed: int) -> MLPRegressor:
    return MLPRegressor(hidden_layer_sizes=(64, 32), alpha=1e-3, batch_size=2048, learning_rate_init=1e-3,
                        max_iter=14, early_stopping=True, n_iter_no_change=3, random_state=seed)


def _rank(x: np.ndarray, dates: np.ndarray) -> np.ndarray:
    return pd.Series(x).groupby(dates).rank(pct=True).to_numpy() - 0.5


@dataclass
class Ranker:
    name: str
    family: str
    features: list[str] = field(default_factory=list)
    needs_fit: bool = True
    description: str = ""

    def fit(self, df: pd.DataFrame, seed: int = 0) -> "Ranker":
        return self

    def predict(self, df: pd.DataFrame) -> np.ndarray:
        raise NotImplementedError


class RuleScore(Ranker):
    """The brief, as specified: trend state + fresh crosses, optionally volume and quality filters."""

    def __init__(self, name: str, use_volume: bool, use_quality: bool, description: str):
        super().__init__(name, "Rules", [], False, description)
        self.use_volume, self.use_quality = use_volume, use_quality

    def predict(self, df: pd.DataFrame) -> np.ndarray:
        s = (df["raw_state_5_20"].fillna(0) + df["raw_state_50_200"].fillna(0)
             + 2 * (df["raw_since_5_20"].fillna(60) < 5) * (df["raw_state_5_20"].fillna(0) > 0))
        s = s.to_numpy(dtype=float)
        if self.use_volume:
            s = s + 1.0 * (df["raw_rvol"].fillna(1).to_numpy() >= 1.5) + 0.5 * (df["raw_deliv_z"].fillna(0).to_numpy() > 0)
        if self.use_quality:
            s = s + 2.0 * (df["raw_quality_pct"].fillna(0).to_numpy() >= 0.6)
        return s + 1e-6 * df["raw_mom_12_1"].fillna(0).to_numpy()  # tie-break


class Factor(Ranker):
    def __init__(self, name: str, col: str, sign: float, description: str):
        super().__init__(name, "Classical factors", [col], False, description)
        self.col, self.sign = col, sign

    def predict(self, df: pd.DataFrame) -> np.ndarray:
        return self.sign * df[self.col].fillna(0).to_numpy(dtype=float)


class SkRanker(Ranker):
    def __init__(self, name: str, family: str, features: list[str], kind: str, description: str, gate: bool = False):
        super().__init__(name, family, features, True, description)
        self.kind, self.gate = kind, gate

    def _X(self, df: pd.DataFrame) -> np.ndarray:
        X = df[self.features]
        if self.gate:
            X = pd.concat([X, add_gate_features(df)], axis=1)
        X = X.to_numpy(dtype=np.float32)
        return X if self.kind == "gbdt" else np.nan_to_num(X, nan=0.0)

    def fit(self, df: pd.DataFrame, seed: int = 0) -> "SkRanker":
        d = df.dropna(subset=["y_rank"])
        self.model = {"gbdt": lambda: _gbdt(seed), "mlp": lambda: _mlp(seed),
                      "ridge": lambda: Ridge(alpha=50.0)}[self.kind]()
        self.model.fit(self._X(d), d["y_rank"].to_numpy())
        return self

    def predict(self, df: pd.DataFrame) -> np.ndarray:
        return self.model.predict(self._X(df))


class TrikaalLite(Ranker):
    def __init__(self, features: list[str] | None = None, name: str = "Trikaal-Net-lite"):
        feats = features or [f for b in ("rules", "volume", "delivery", "fundamentals", "alpha158", "market")
                             for f in BLOCKS[b]]
        super().__init__(name, "Trikaal", feats, True,
                         "All PiT blocks + market-gated inputs; rank-target GBDT ⊕ MLP, rank-averaged")
        self.gbdt = SkRanker("gbdt", "", feats, "gbdt", "", gate=True)
        self.mlp = SkRanker("mlp", "", feats, "mlp", "", gate=True)
        self.w = 0.65

    def fit(self, df: pd.DataFrame, seed: int = 0) -> "TrikaalLite":
        self.gbdt.fit(df, seed)
        self.mlp.fit(df, seed)
        return self

    def predict(self, df: pd.DataFrame) -> np.ndarray:
        d = df["date"].to_numpy()
        return self.w * _rank(self.gbdt.predict(df), d) + (1 - self.w) * _rank(self.mlp.predict(df), d)

    def predict_parts(self, df: pd.DataFrame) -> dict[str, np.ndarray]:
        return {"gbdt": self.gbdt.predict(df), "mlp": self.mlp.predict(df)}


def model_zoo() -> list[Ranker]:
    A = BLOCKS["alpha158"]
    return [
        RuleScore("Rule: SMA crosses (brief)", False, False, "5/20 + 50/200 trend state, fresh 5/20 bull cross"),
        RuleScore("Rule + volume", True, False, "… + RVOL ≥ 1.5 and delivery z > 0"),
        RuleScore("Rule + volume + quality", True, True, "… + sector-relative quality ≥ 60th pct (the full brief)"),
        Factor("Momentum 12-1", "mom_12_1", 1.0, "Classic 12-month minus 1-month momentum"),
        Factor("Short-term reversal", "roc5", -1.0, "Negative 5-day return"),
        Factor("Quality score", "quality_pct", 1.0, "Sector-relative quality percentile alone"),
        SkRanker("Ridge-Alpha158", "Tree / classical ML", A, "ridge", "Linear model on Alpha158-style factors"),
        SkRanker("GBDT-Alpha158 (LightGBM-style)", "Tree / classical ML", A, "gbdt",
                 "Histogram GBDT on Alpha158-style factors (Qlib's strongest classical baseline)"),
        SkRanker("MLP-Alpha158", "Deep", A, "mlp", "2-layer MLP on Alpha158-style factors"),
        TrikaalLite(),
    ]


PLANNED = [
    ("MASTER (official code)", "Deep sequence / cross-stock", "Phase 1 · needs PyTorch + GPU"),
    ("GRU / LSTM / Transformer (Qlib zoo)", "Deep sequence / cross-stock", "Phase 1"),
    ("Kronos-small zero-shot / fine-tuned", "Foundation models", "Phase 1 · MIT weights"),
    ("Chronos-2 quantile features", "Foundation models", "Phase 1 · Apache-2.0"),
    ("Toto 2.0-313M", "Foundation models", "Phase 1 · Apache-2.0"),
    ("TimesFM-2.5", "Foundation models", "Phase 1 · Apache-2.0"),
    ("TimesFM-3 (research only)", "Foundation models", "Non-commercial weights — never in production"),
    ("TradingAgents / persona agents (T4)", "LLM agents", "Phase 3 · post-cutoff evaluation only"),
]
