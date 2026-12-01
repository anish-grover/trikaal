"""Triple-barrier labels (López de Prado), TRD §6.2.

y_meta = 1[ tau_up < min(tau_dn, t + H) ], barriers P0 (1 ± k ATR14 / P0), entry at the
next bar's open. If both barriers are touched inside the same bar we count the stop
first (conservative). Works on any bar size: daily wide frames or 5m arrays.
"""
from __future__ import annotations

import numpy as np


def triple_barrier(O: np.ndarray, H: np.ndarray, L: np.ndarray, rows: np.ndarray, cols: np.ndarray,
                   atr_pct: np.ndarray, horizon: int, k: float) -> dict[str, np.ndarray]:
    T = O.shape[0]
    n = len(rows)
    entry_row = np.minimum(rows + 1, T - 1)
    P0 = O[entry_row, cols]
    up = P0 * (1 + k * atr_pct)
    dn = P0 * (1 - k * atr_pct)
    label = np.zeros(n, dtype=np.int8)
    exit_off = np.full(n, horizon, dtype=np.int16)
    exit_px = np.full(n, np.nan)
    done = np.zeros(n, dtype=bool)
    for j in range(1, horizon + 1):
        r = np.minimum(rows + j, T - 1)
        lo, hi = L[r, cols], H[r, cols]
        hit_dn = ~done & (lo <= dn)
        hit_up = ~done & ~hit_dn & (hi >= up)
        label[hit_up] = 1
        exit_off[hit_dn | hit_up] = j
        exit_px[hit_dn] = dn[hit_dn]
        exit_px[hit_up] = up[hit_up]
        done |= hit_dn | hit_up
    last = np.minimum(rows + horizon, T - 1)
    exit_px[~done] = O[np.minimum(last + 1, T - 1), cols][~done] if T > 1 else np.nan
    valid = (rows + horizon + 1 < T) & np.isfinite(P0) & np.isfinite(atr_pct) & (atr_pct > 0)
    return {"label": label, "exit_off": exit_off, "valid": valid, "entry": P0, "stop": dn, "target": up,
            "ret": exit_px / P0 - 1}
