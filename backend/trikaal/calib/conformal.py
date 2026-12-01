"""Confidence band on the meta-label probability, kept near nominal coverage by adaptive
conformal inference (TRD §6.4):  alpha_{t+1} = alpha_t + gamma (alpha - err_t).

Band: Wilson interval of the realised hit rate among the `m` calibration events whose
predicted p is nearest to the new p, at level 1 - alpha_t. err_t = 1 when the realised
hit rate of recent resolved events with a similar p falls outside the band issued for them.
When alpha_t saturates, an additive margin tracked by online quantile updates widens the band
so long-run coverage still converges to 1 - alpha.
"""
from __future__ import annotations

from collections import deque

import numpy as np
from scipy import stats


class AdaptiveBand:
    def __init__(self, p_cal: np.ndarray, y_cal: np.ndarray, alpha: float = 0.1, gamma: float = 0.02, m: int = 150):
        o = np.argsort(p_cal)
        self.p = np.asarray(p_cal, float)[o]
        self.y = np.asarray(y_cal, float)[o]
        self.cy = np.concatenate([[0.0], np.cumsum(self.y)])
        self.alpha, self.alpha_t, self.gamma = alpha, alpha, gamma
        self.m = min(m, len(self.p))
        self.resolved: deque = deque(maxlen=1500)
        self.errs: deque = deque(maxlen=500)
        self.slack = 0.0     # additive margin learned online: q_{t+1} = q_t + eta (err_t - alpha)
        self.eta = 0.01

    def band(self, p: float) -> tuple[float, float]:
        i = int(np.searchsorted(self.p, p))
        lo_i = max(0, min(i - self.m // 2, len(self.p) - self.m))
        hi_i = lo_i + self.m
        k = self.cy[hi_i] - self.cy[lo_i]
        n = self.m
        phat = k / n
        z = stats.norm.ppf(1 - self.alpha_t / 2)
        den = 1 + z * z / n
        c = (phat + z * z / (2 * n)) / den
        h = z * np.sqrt(phat * (1 - phat) / n + z * z / (4 * n * n)) / den
        return float(max(0.0, c - h - self.slack)), float(min(1.0, c + h + self.slack))

    def observe(self, p: float, band: tuple[float, float], y: int) -> bool | None:
        """Record a resolved event; update alpha_t when enough similar events exist."""
        self.resolved.append((p, y))
        sim = [yy for pp, yy in self.resolved if abs(pp - p) < 0.05]
        if len(sim) < 40:
            return None
        rate = float(np.mean(sim[-150:]))
        covered = band[0] <= rate <= band[1]
        err = 0.0 if covered else 1.0
        self.errs.append(err)
        self.alpha_t = float(np.clip(self.alpha_t + self.gamma * (self.alpha - err), 0.002, 0.5))
        self.slack = float(max(0.0, self.slack + self.eta * (err - self.alpha)))
        return covered

    @property
    def coverage(self) -> float:
        return float(1 - np.mean(self.errs)) if self.errs else float("nan")
