"""Intraday meta-label head: P(target before stop | a rule trigger fired), TRD §6.1(b).

Trained by replaying the warm-up 5m history through the *live* TFBuffer code path, labelled
with triple barriers per timeframe, and calibrated on the most recent sessions.
"""
from __future__ import annotations

import numpy as np
from sklearn.ensemble import HistGradientBoostingClassifier

from ..bench.metrics import auc, brier, precision_at_coverage
from ..calib.conformal import AdaptiveBand

META_COLS = ["tf", "pair", "rvol", "deliv_z", "quality_pct", "gap", "atr_pct", "sess_ret", "mkt_sess_ret", "slot",
             "since_prev", "close_sma200d", "roc20d"]
META_LABELS = {
    "tf": "Timeframe", "pair": "SMA pair", "rvol": "Time-of-day RVOL", "deliv_z": "Delivery % z-score",
    "quality_pct": "Sector quality pct", "gap": "SMA gap / ATR", "atr_pct": "ATR % of price",
    "sess_ret": "Session return", "mkt_sess_ret": "Market session return", "slot": "Time of day",
    "since_prev": "Bars since previous cross", "close_sma200d": "Close vs 200-DMA", "roc20d": "20-day return",
}


class MetaHead:
    def __init__(self) -> None:
        self.model = None
        self.band: AdaptiveBand | None = None
        self.card: dict = {}
        self.medians: np.ndarray | None = None

    def fit(self, X: np.ndarray, y: np.ndarray, session: np.ndarray, cal_from: int) -> dict:
        tr, ca = session < cal_from, session >= cal_from
        self.model = HistGradientBoostingClassifier(max_iter=250, learning_rate=0.05, max_leaf_nodes=15,
                                                    min_samples_leaf=80, l2_regularization=1.0, random_state=0)
        self.model.fit(X[tr], y[tr])
        p = self.model.predict_proba(X[ca])[:, 1]
        self.band = AdaptiveBand(p, y[ca])
        self.medians = np.nanmedian(X[tr], axis=0)
        base = float(y[tr].mean())
        self.card = {"n_train": int(tr.sum()), "n_cal": int(ca.sum()), "base_rate": base,
                     "cal_hit_rate": float(y[ca].mean()), "auc": auc(p, y[ca]), "brier": brier(p, y[ca]),
                     "precision_at_30": precision_at_coverage(p, y[ca], 0.3),
                     "lift_pp": (precision_at_coverage(p, y[ca], 0.3) - float(y[ca].mean())) * 100}
        return self.card

    def predict(self, X: np.ndarray) -> np.ndarray:
        return self.model.predict_proba(X)[:, 1]

    def attribution(self, x: np.ndarray) -> list[dict]:
        """Occlusion attribution: Δp when each input is replaced by its training median."""
        base = float(self.predict(x[None, :])[0])
        Xo = np.repeat(x[None, :], len(META_COLS), axis=0)
        for j in range(len(META_COLS)):
            Xo[j, j] = self.medians[j]
        po = self.predict(Xo)
        out = [{"feature": META_LABELS[c], "key": c, "value": None if np.isnan(x[j]) else float(x[j]),
                "delta": float(base - po[j])} for j, c in enumerate(META_COLS)]
        return sorted(out, key=lambda r: -abs(r["delta"]))
