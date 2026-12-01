"""Template analyst (v0) for the why-card.

P3: deterministic numbers, words only from templates. Every figure below is copied from
the signal record, the PiT quality snapshot or a filing visible at the signal's timestamp.
The LangGraph / vLLM agent team (TRD §7) replaces the wording in Phase 3; it will receive
exactly these inputs and must cite the same filing ids.
"""
from __future__ import annotations


def _pct(x, nd=1):
    return "n/a" if x is None else f"{x * 100:.{nd}f}%"


def red_flags(q: dict, filings: list[dict], regime: str | None) -> list[str]:
    flags = []
    if q.get("pledge") is not None and q["pledge"] > 0.10:
        flags.append(f"Promoter pledge {_pct(q['pledge'])} is above the 10% preset.")
    if q.get("de") is not None and q["de"] > 1.0:
        flags.append(f"Debt/equity {q['de']:.2f} exceeds 1.0.")
    if q.get("pe") is not None and q["pe"] > 60:
        flags.append(f"Valuation stretched: P/E {q['pe']:.0f}.")
    if q.get("cfo_pat") is not None and q["cfo_pat"] < 0.7:
        flags.append(f"Cash conversion weak: CFO/PAT {q['cfo_pat']:.2f}.")
    for f in filings:
        if f["category"] in ("Auditor Resignation", "Restatement"):
            flags.append(f"{f['category']} on {f['known_time'][:10]} [{f['filing_id']}].")
    if regime == "RISK-OFF":
        flags.append("Market regime is risk-off: breadth and trend are weak.")
    return flags


def write_note(sig: dict, q: dict, filings: list[dict], drivers: list[dict]) -> dict:
    tf = sig["tf"]
    pair = sig["pair"].replace("x", "/")
    vol = (f"volume {sig['rvol']:.1f}× its {tf} time-of-day average" if tf != "1d"
           else f"volume {sig['rvol']:.1f}× its 20-day average")
    dz = sig.get("deliv_z")
    deliv = "" if dz is None else (f", with delivery % {dz:+.1f}σ vs its 20-day norm" if abs(dz) >= 0.5 else "")
    res = next((f for f in filings if f["category"] == "Financial Results"), None)
    cite = f" [{res['filing_id']}, public {res['known_time'][:16].replace('T', ' ')}]" if res else ""
    s1 = (f"{sig['name']} ({sig['sector']}) printed a {tf} SMA {pair} bullish cross at ₹{sig['price']:,.2f} on {vol}{deliv}.")
    s2 = (f"Fundamentals known at the signal time{cite}: ROE {_pct(q.get('roe'))}, ROCE {_pct(q.get('roce'))}, "
          + (f"D/E {q['de']:.2f}, " if q.get("de") is not None else "")
          + f"promoter pledge {_pct(q.get('pledge'))}; quality sits at the {round((q.get('quality_pct') or 0) * 100)}th "
            f"percentile of its sector ({sig['checks_passed']}/7 preset checks).")
    top = ", ".join(d["feature"] for d in drivers[:3])
    s3 = (f"The meta-label head gives P(target before stop) = {sig['p_success']:.2f} "
          f"(band {sig['p_band'][0]:.2f}–{sig['p_band'][1]:.2f}), driven mostly by {top}; the daily ranker places it at "
          f"the {round(sig['score'] * 100)}th percentile of the Nifty 500.")
    return {"sentences": [s1, s2, s3], "flags": red_flags(q, filings, sig.get("regime")),
            "author": "template-analyst v0 (deterministic)", "llm": False,
            "citations": [f["filing_id"] for f in filings[:4]]}
