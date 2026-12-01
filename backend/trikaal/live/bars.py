"""Candle builder + multi-timeframe bar buffers with O(1)-style incremental rule features.

One code path (TRD P2): the same `TFBuffer.step_features` runs while replaying the warm-up
history (to train the intraday meta-label model) and on every live bar close.
"""
from __future__ import annotations

import numpy as np

from ..data.synthetic import BARS_PER_SESSION

PAIRS = [(5, 20), (50, 200)]
SMA_NS = (5, 20, 50, 200)

# NSE session groups: 15m = 3 x 5m; 1h = 09:15-10:15, ..., 14:15-15:15, 15:15-15:30
GROUPS = {
    "5m": [[i] for i in range(BARS_PER_SESSION)],
    "15m": [list(range(i, i + 3)) for i in range(0, BARS_PER_SESSION, 3)],
    "1h": [list(range(i, min(i + 12, BARS_PER_SESSION))) for i in range(0, BARS_PER_SESSION, 12)],
}
LAST_SLOT = {tf: {g[-1]: j for j, g in enumerate(gs)} for tf, gs in GROUPS.items()}
TF_MINUTES = {"5m": 5, "15m": 15, "1h": 60, "1d": 375}
TF_CODE = {"5m": 0, "15m": 1, "1h": 2, "1d": 3}


class CandleBuilder:
    """Per-symbol tick accumulators. Ticks arrive as (k, n) price / volume arrays."""

    def __init__(self, n: int) -> None:
        self.n = n
        self.reset()

    def reset(self) -> None:
        self.o = np.full(self.n, np.nan)
        self.h = np.full(self.n, -np.inf)
        self.l = np.full(self.n, np.inf)
        self.c = np.full(self.n, np.nan)
        self.v = np.zeros(self.n)
        self.ticks = 0

    def on_ticks(self, px: np.ndarray, vol: np.ndarray) -> None:
        first = np.isnan(self.o)
        self.o = np.where(first, px[0], self.o)
        self.h = np.maximum(self.h, px.max(0))
        self.l = np.minimum(self.l, px.min(0))
        self.c = px[-1]
        self.v = self.v + vol.sum(0)
        self.ticks += px.size

    def close_bar(self) -> tuple[np.ndarray, ...]:
        bar = (self.o.copy(), self.h.copy(), self.l.copy(), self.c.copy(), self.v.copy())
        self.reset()
        return bar


def aggregate(O, H, L, C, V, tf: str) -> tuple[np.ndarray, ...]:
    """5m arrays (sessions*75, n) -> tf arrays, session-aligned."""
    T, n = O.shape
    S = T // BARS_PER_SESSION
    shp = (S, BARS_PER_SESSION, n)
    o, h, l, c, v = (x[: S * BARS_PER_SESSION].reshape(shp) for x in (O, H, L, C, V))
    out = [[], [], [], [], []]
    for g in GROUPS[tf]:
        out[0].append(o[:, g[0]]); out[1].append(h[:, g].max(1)); out[2].append(l[:, g].min(1))
        out[3].append(c[:, g[-1]]); out[4].append(v[:, g].sum(1))
    return tuple(np.stack(x, axis=1).reshape(-1, n) for x in out)


class TFBuffer:
    def __init__(self, tf: str, O, H, L, C, V, ts: list, per_session: int, cap_extra: int = 4000) -> None:
        self.tf, self.P = tf, per_session
        T, self.n = O.shape
        cap = T + cap_extra
        self.O, self.H, self.L, self.C, self.V = (np.full((cap, self.n), np.nan) for _ in range(5))
        for dst, src in zip((self.O, self.H, self.L, self.C, self.V), (O, H, L, C, V)):
            dst[:T] = src
        self.ts = list(ts)
        self.t = T
        self.since = {p: np.full(self.n, 60.0) for p in PAIRS}
        self.prev_sma = None
        self.last: dict = {}

    def _grow(self) -> None:
        for name in ("O", "H", "L", "C", "V"):
            a = getattr(self, name)
            setattr(self, name, np.vstack([a, np.full_like(a, np.nan)]))

    def append(self, o, h, l, c, v, ts) -> None:
        if self.t >= self.O.shape[0]:
            self._grow()
        i = self.t
        self.O[i], self.H[i], self.L[i], self.C[i], self.V[i] = o, h, l, c, v
        self.ts.append(ts)
        self.t += 1

    def sma_at(self, t: int) -> dict[int, np.ndarray]:
        return {k: self.C[t - k + 1:t + 1].mean(0) if t - k + 1 >= 0 else np.full(self.n, np.nan) for k in SMA_NS}

    def atr_at(self, t: int, k: int = 14) -> np.ndarray:
        lo = max(1, t - k + 1)
        h, l, pc = self.H[lo:t + 1], self.L[lo:t + 1], self.C[lo - 1:t]
        tr = np.maximum(h - l, np.maximum(np.abs(h - pc), np.abs(l - pc)))
        return tr.mean(0)

    def rvol_at(self, t: int, sessions: int = 20) -> np.ndarray:
        idx = [t - self.P * d for d in range(1, sessions + 1) if t - self.P * d >= 0]
        if len(idx) < 3:
            return np.full(self.n, np.nan)
        return self.V[t] / np.maximum(self.V[idx].mean(0), 1e-9)

    def step_features(self, t: int | None = None) -> dict[str, np.ndarray]:
        """Features + crosses for bar t (default: newest). Updates cross state."""
        t = self.t - 1 if t is None else t
        s = self.sma_at(t)
        prev = self.prev_sma if self.prev_sma is not None else self.sma_at(t - 1)
        out = {"t": t, "close": self.C[t], "atr": self.atr_at(t), "rvol": self.rvol_at(t)}
        for f, sl in PAIRS:
            ok = ~np.isnan(prev[f]) & ~np.isnan(prev[sl]) & ~np.isnan(s[f]) & ~np.isnan(s[sl])
            bull = ok & (prev[f] <= prev[sl]) & (s[f] > s[sl])
            bear = ok & (prev[f] >= prev[sl]) & (s[f] < s[sl])
            out[f"since_{f}_{sl}"] = self.since[(f, sl)].copy()        # bars since the *previous* cross
            self.since[(f, sl)] = np.where(bull | bear, 0.0, np.minimum(self.since[(f, sl)] + 1, 60))
            out[f"bull_{f}_{sl}"], out[f"bear_{f}_{sl}"] = bull, bear
            out[f"gap_{f}_{sl}"] = (s[f] - s[sl]) / out["atr"]
            out[f"state_{f}_{sl}"] = np.sign(s[f] - s[sl])
        out["sma"] = s
        self.prev_sma = s
        self.last = out
        return out
