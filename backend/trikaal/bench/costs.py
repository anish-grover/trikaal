"""Indian transaction-cost model (TRD §8.3):
C = brokerage + STT + exchange + SEBI + stamp + GST + slippage."""
from __future__ import annotations

import numpy as np

from ..settings import SETTINGS


def delivery_side_cost(side: str, cfg: dict | None = None) -> float:
    """Statutory cost of one side of a delivery trade, as a fraction of notional."""
    c = (cfg or SETTINGS.costs)["delivery"]
    exch, sebi = c["exchange_txn"], c["sebi_fee"]
    gst = c["gst_rate"] * (exch + sebi)            # brokerage is zero for delivery here
    if side == "buy":
        return c["stt_buy"] + exch + sebi + c["stamp_buy"] + gst
    return c["stt_sell"] + exch + sebi + gst


def slippage(sigma_daily: np.ndarray, order_value: float, adv_value: np.ndarray, cfg: dict | None = None) -> np.ndarray:
    """Half spread + square-root impact: coef * sigma * sqrt(order / ADV)."""
    s = (cfg or SETTINGS.costs)["slippage"]
    adv = np.maximum(np.nan_to_num(adv_value, nan=1e9), 1e6)
    sig = np.nan_to_num(sigma_daily, nan=0.02)
    return s["half_spread_bps"] / 1e4 + s["impact_coef"] * sig * np.sqrt(order_value / adv)


def cost_breakdown() -> dict:
    c = SETTINGS.costs
    d = c["delivery"]
    return {
        "version": c["version"],
        "buy": {"stt": d["stt_buy"], "exchange": d["exchange_txn"], "sebi": d["sebi_fee"], "stamp": d["stamp_buy"],
                "gst": d["gst_rate"] * (d["exchange_txn"] + d["sebi_fee"]), "total": delivery_side_cost("buy")},
        "sell": {"stt": d["stt_sell"], "exchange": d["exchange_txn"], "sebi": d["sebi_fee"],
                 "gst": d["gst_rate"] * (d["exchange_txn"] + d["sebi_fee"]), "total": delivery_side_cost("sell")},
        "half_spread_bps": c["slippage"]["half_spread_bps"],
        "round_trip_statutory_bps": round((delivery_side_cost("buy") + delivery_side_cost("sell")) * 1e4, 2),
    }
