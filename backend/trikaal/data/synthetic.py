"""Synthetic NSE-like market for the MVP.

Real NSE data needs a broker account and licence checks (PRD §14), so the MVP runs on a
seeded synthetic market that has the *shape* of the Nifty 500:

* ~500 index members across Indian sectors, with joiners, leavers and delistings
  (so survivorship bias is real and testable),
* regime-switching market factor (incl. a 2020-style crash), sector factors,
* raw prices with splits / bonuses and backward adjustment factors,
* NSE-style delivery %, a U-shaped intraday volume profile,
* quarterly fundamentals and shareholding stamped with a `known_time` 25-58 days
  after period end, plus occasional restatements,
* corporate announcements (results, order wins, pledge changes, auditor exits).

Weak, PiT-observable alpha is planted (quality, 12-1 momentum, 5-day reversal and
delivery "flow"), sized so a good cross-sectional model reaches a daily RankIC of a
few hundredths, which is what real markets look like (TRD §2.2: CSI300 RankIC ~0.08).

Company names and tickers are invented. Nothing here is real market data.
"""
from __future__ import annotations

import numpy as np
import pandas as pd

BARS_PER_SESSION = 75          # 09:15 -> 15:30 in 5-minute bars
SUBTICKS = 4                   # ticks per 5m bar fed to the candle builder

SECTORS = [
    # name, weight, financial?, base margin, base delivery %
    ("Banks", 0.08, True, 0.18, 52),
    ("NBFC & Insurance", 0.08, True, 0.16, 48),
    ("IT Services", 0.08, False, 0.19, 55),
    ("FMCG", 0.07, False, 0.13, 58),
    ("Auto & Ancillaries", 0.08, False, 0.08, 46),
    ("Pharma & Healthcare", 0.09, False, 0.14, 50),
    ("Energy & Power", 0.07, False, 0.10, 44),
    ("Metals & Mining", 0.06, False, 0.09, 38),
    ("Capital Goods", 0.09, False, 0.09, 45),
    ("Cement & Materials", 0.05, False, 0.11, 47),
    ("Chemicals", 0.08, False, 0.12, 49),
    ("Consumer Durables", 0.06, False, 0.08, 47),
    ("Realty & Infra", 0.05, False, 0.12, 36),
    ("Telecom & Media", 0.03, False, 0.07, 41),
    ("Textiles & Retail", 0.03, False, 0.06, 40),
]

_ROOTS = [
    "Aravik", "Bhoomi", "Chandrel", "Dhruvan", "Ekanta", "Gaurik", "Himavat", "Indrav", "Jyotika",
    "Kaveri", "Lakshan", "Mahavir", "Nandika", "Ojasvi", "Prithvan", "Rudrak", "Sahyadri", "Tapovan",
    "Udayan", "Vasudha", "Yamunot", "Zorawar", "Amrapal", "Bhairav", "Chitrak", "Devika", "Gomati",
    "Hamsik", "Ishvak", "Janak", "Kesari", "Lohit", "Madhuk", "Narmad", "Pavan", "Raghav", "Saket",
    "Tirth", "Urjit", "Vikram", "Agastya", "Brahmi", "Chirag", "Dakshin", "Garud", "Hiranya", "Ilavart",
    "Kamakh", "Kinnar", "Mandak", "Nilgir", "Panchal", "Ratnag", "Shivali", "Tungab", "Vindhya",
    "Satpur", "Kosala", "Avanti", "Magadh", "Kalinga", "Vatsa", "Matsya", "Surasen", "Anupam",
]
_SUFFIX = {
    "Banks": ["Bank", "Sahakari Bank", "Finance Bank"],
    "NBFC & Insurance": ["Capital", "Finserv", "Housing Fin", "Life", "Credit"],
    "IT Services": ["Infotech", "Systems", "Digital", "Softlabs", "Data"],
    "FMCG": ["Foods", "Consumer", "Agro", "Beverages", "Naturals"],
    "Auto & Ancillaries": ["Motors", "Auto Comp", "Forgings", "Tyres", "Mobility"],
    "Pharma & Healthcare": ["Pharma", "Lifesciences", "Labs", "Hospitals", "Biotech"],
    "Energy & Power": ["Power", "Energy", "Renewables", "Gas", "Petro"],
    "Metals & Mining": ["Steel", "Alloys", "Minerals", "Metals", "Mining"],
    "Capital Goods": ["Engineering", "Electricals", "Industries", "Heavy", "Machines"],
    "Cement & Materials": ["Cement", "Building Prod", "Pipes", "Glass"],
    "Chemicals": ["Chemicals", "Specialty", "Fluoro", "Agrochem", "Polymers"],
    "Consumer Durables": ["Appliances", "Electronics", "Home", "Lighting"],
    "Realty & Infra": ["Realty", "Infra", "Estates", "Constructions"],
    "Telecom & Media": ["Telecom", "Media", "Broadcast", "Networks"],
    "Textiles & Retail": ["Textiles", "Retail", "Fashion", "Fabrics"],
}


def session_slots() -> list[str]:
    t0 = pd.Timestamp("2000-01-01 09:15")
    return [(t0 + pd.Timedelta(minutes=5 * i)).strftime("%H:%M") for i in range(BARS_PER_SESSION)]


def _u_shape() -> np.ndarray:
    """Intraday volatility / volume profile: high at open and close (NSE-like)."""
    x = np.linspace(0, 1, BARS_PER_SESSION)
    prof = 1.0 + 1.6 * np.exp(-x / 0.08) + 0.9 * np.exp(-(1 - x) / 0.10)
    return prof / prof.mean()


class MarketSim:
    """Vectorised factor-model market. Steps one day (daily history) or one 5m bar (live)."""

    def __init__(self, n: int, start: str, seed: int) -> None:
        self.n = n
        self.rng = np.random.default_rng(seed)
        self.start = pd.Timestamp(start)
        self._build_universe()
        self._init_state()

    # ------------------------------------------------------------------ universe
    def _build_universe(self) -> None:
        rng, n = self.rng, self.n
        w = np.array([s[1] for s in SECTORS])
        sector_idx = rng.choice(len(SECTORS), size=n, p=w / w.sum())
        names, tickers, used = [], [], set()
        for i in range(n):
            sec = SECTORS[sector_idx[i]][0]
            for _ in range(1000):
                root = _ROOTS[rng.integers(len(_ROOTS))]
                suf = _SUFFIX[sec][rng.integers(len(_SUFFIX[sec]))]
                tick = (root[:6] + suf.replace(" ", "")[:4]).upper()
                if tick not in used:
                    break
            used.add(tick)
            names.append(f"{root} {suf}")
            tickers.append(tick)
        self.symbols = np.array(tickers)
        self.names = np.array(names)
        self.sector_idx = sector_idx
        self.sector_names = np.array([SECTORS[i][0] for i in sector_idx])
        self.is_fin = np.array([SECTORS[i][2] for i in sector_idx])
        # Business groups (for the cross-stock graph prior): ~60 groups.
        self.group = rng.integers(0, 60, size=n)

    def _init_state(self) -> None:
        rng, n = self.rng, self.n
        self.beta = np.clip(rng.normal(1.0, 0.25, n), 0.4, 1.8)
        self.sigma = rng.uniform(0.010, 0.021, n)                 # idio daily vol
        self.price = np.exp(rng.normal(np.log(600), 1.0, n))      # raw price
        self.adj = np.ones(n)                                     # cumulative split factor so far
        self.base_logvol = rng.normal(np.log(8e5), 0.9, n) - 0.35 * (np.log(self.price) - np.log(600))
        self.q = rng.normal(0, 1, n)                              # latent quality
        self.u = rng.normal(0, 0.5, n)                            # latent delivery / flow
        self.ret_buf = np.zeros((260, n))                         # last 260 log returns
        self.regime = 0                                           # 0 bull, 1 bear
        self.sector_mom = np.zeros(len(SECTORS))
        self.deliv_base = np.array([SECTORS[i][4] for i in self.sector_idx], dtype=float)
        self.rev_growth = rng.normal(0.11, 0.05, n)
        self.base_margin = np.array([SECTORS[i][3] for i in self.sector_idx]) * rng.uniform(0.7, 1.3, n)
        self.shares = np.exp(rng.normal(np.log(2e8), 0.8, n))
        self.promoter = np.clip(rng.normal(0.52, 0.14, n), 0.0, 0.75)
        self.fii = np.clip(rng.normal(0.18, 0.08, n), 0.01, 0.5)
        self.dii = np.clip(rng.normal(0.14, 0.06, n), 0.01, 0.4)
        self.revenue = np.exp(rng.normal(np.log(8e9), 1.1, n))    # TTM revenue (INR)
        self.t = 0
        self.decay = np.zeros(n)                                  # extra negative drift for index leavers
        self.shock_left = np.zeros(n, dtype=int)
        self.shock_drift = np.zeros(n)
        self.shock_volmult = np.ones(n)

    # ------------------------------------------------------------------ alpha
    def alpha_daily(self) -> np.ndarray:
        """Planted, PiT-observable expected idio return for the *next* day."""
        r = self.ret_buf
        mom = r[-252:-21].sum(0)
        mom_z = (mom - mom.mean()) / (mom.std() + 1e-9)
        r5 = r[-5:].sum(0)
        return (0.00022 * self.q + 0.00016 * mom_z - 0.0045 * r5 + 0.00030 * self.u
                - self.decay)

    def _market_draw(self, date: pd.Timestamp) -> tuple[float, float]:
        rng = self.rng
        crash = pd.Timestamp("2020-02-20") <= date <= pd.Timestamp("2020-03-24")
        rebound = pd.Timestamp("2020-03-25") <= date <= pd.Timestamp("2020-06-30")
        if crash:
            self.regime = 1
            return float(rng.normal(-0.009, 0.032)), 0.032
        if rebound:
            self.regime = 0
            return float(rng.normal(0.0025, 0.018)), 0.018
        stay = 0.995 if self.regime == 0 else 0.975
        if rng.random() > stay:
            self.regime = 1 - self.regime
        mu, vol = (0.00048, 0.0082) if self.regime == 0 else (-0.0010, 0.016)
        return float(rng.normal(mu, vol)), vol

    def _update_latents_daily(self) -> None:
        rng, n = self.rng, self.n
        self.q = 0.998 * self.q + 0.063 * rng.normal(0, 1, n)
        self.u = 0.80 * self.u + 0.30 * rng.normal(0, 1, n)
        self.sector_mom = 0.97 * self.sector_mom + rng.normal(0, 0.00012, len(SECTORS))

    def _record_return(self, lr: np.ndarray) -> None:
        self.ret_buf = np.roll(self.ret_buf, -1, axis=0)
        self.ret_buf[-1] = lr

    def _deliv_pct(self) -> np.ndarray:
        return np.clip(self.deliv_base + 6.0 * self.u + self.rng.normal(0, 4, self.n), 8, 95) / 100

    # ------------------------------------------------------------------ daily step
    def step_day(self, date: pd.Timestamp) -> dict:
        rng, n = self.rng, self.n
        alpha = self.alpha_daily()
        m, mvol = self._market_draw(date)
        sec = rng.normal(0, 0.0055, len(SECTORS)) + self.sector_mom
        e = rng.normal(0, 1, n) * self.sigma * (1.0 + 0.6 * (mvol > 0.012))
        lr = self.beta * m + sec[self.sector_idx] + alpha + e
        prev = self.price.copy()
        close = prev * np.exp(lr)
        gap = 0.3 * lr + rng.normal(0, 0.25, n) * self.sigma
        open_ = prev * np.exp(gap)
        wick = np.abs(rng.normal(0, 0.45, (2, n))) * self.sigma
        high = np.maximum(open_, close) * np.exp(wick[0])
        low = np.minimum(open_, close) * np.exp(-wick[1])
        surprise = np.abs(e) / self.sigma
        vol = np.exp(self.base_logvol + 0.35 * surprise + 0.45 * np.maximum(self.u, 0) + rng.normal(0, 0.25, n))
        self.price = close
        self._record_return(lr)
        self._update_latents_daily()
        deliv = self._deliv_pct()
        self.t += 1
        return {"open": open_, "high": high, "low": low, "close": close, "volume": vol,
                "deliv_pct": deliv, "logret": lr, "q": self.q.copy(), "u": self.u.copy(),
                "mkt": m}

    # ------------------------------------------------------------------ intraday
    def start_session(self, date: pd.Timestamp) -> None:
        rng, n = self.rng, self.n
        self._sess_alpha = self.alpha_daily()
        self._sess_m, self._sess_mvol = self._market_draw(date)
        self._sess_sec = rng.normal(0, 0.0055, len(SECTORS)) + self.sector_mom
        self._sess_prev_close = self.price.copy()
        gap = 0.3 * (self.beta * self._sess_m + self._sess_alpha) + rng.normal(0, 0.25, n) * self.sigma
        self._px = self.price * np.exp(gap)
        self._sess_open = self._px.copy()
        self._sess_high = self._px.copy()
        self._sess_low = self._px.copy()
        self._sess_vol = np.zeros(n)
        self._bar = 0
        self._prof = _u_shape()
        self._mkt_path = 0.0

    def next_bar(self) -> dict:
        """Advance one 5m bar. Returns sub-bar ticks (SUBTICKS x n) for price and volume."""
        rng, n, b = self.rng, self.n, self._bar
        s = np.sqrt(self._prof[b] / BARS_PER_SESSION)
        mb = self._sess_m / BARS_PER_SESSION + rng.normal(0, self._sess_mvol * s * 0.7)
        secb = self._sess_sec / BARS_PER_SESSION + rng.normal(0, 0.0055 * s * 0.6, len(SECTORS))
        # flow shocks: news / block interest -> persistent drift + volume burst
        new = (self.shock_left == 0) & (rng.random(n) < 0.006)
        if new.any():
            k = int(new.sum())
            p_up = 0.5 + 0.22 * np.tanh(self.q[new]) + 0.15 * np.tanh(self.u[new])
            sign = np.where(rng.random(k) < p_up, 1.0, -1.0)
            self.shock_left[new] = rng.integers(6, 20, k)
            self.shock_drift[new] = sign * rng.uniform(0.45, 0.9, k) * self.sigma[new] * s
            self.shock_volmult[new] = rng.uniform(2.2, 4.5, k)
        active = self.shock_left > 0
        drift = np.where(active, self.shock_drift, 0.0)
        idio = rng.normal(0, 1, n) * self.sigma * s * (1.0 + 0.6 * (self._sess_mvol > 0.012))
        r = self.beta * mb + secb[self.sector_idx] + self._sess_alpha / BARS_PER_SESSION + drift + idio
        # sub-bar tick path (Brownian bridge ending at r)
        inc = rng.normal(0, 1, (SUBTICKS, n)) * self.sigma * s * 0.35
        inc = inc - inc.mean(0) + r / SUBTICKS
        path = self._px * np.exp(np.cumsum(inc, axis=0))
        vmult = np.where(active, self.shock_volmult, 1.0)
        bar_vol = (np.exp(self.base_logvol + 0.45 * np.maximum(self.u, 0) + rng.normal(0, 0.35, n))
                   / BARS_PER_SESSION * self._prof[b] * vmult * (1 + 0.3 * np.abs(idio) / (self.sigma * s)))
        tick_vol = rng.dirichlet(np.ones(SUBTICKS), n).T * bar_vol
        self.shock_left = np.maximum(self.shock_left - 1, 0)
        self._px = path[-1]
        self._sess_high = np.maximum(self._sess_high, path.max(0))
        self._sess_low = np.minimum(self._sess_low, path.min(0))
        self._sess_vol += bar_vol
        self._mkt_path += mb
        self._bar += 1
        return {"bar": b, "ticks_px": path, "ticks_vol": tick_vol, "shock": active.copy(),
                "mkt_ret": mb}

    @property
    def session_done(self) -> bool:
        return self._bar >= BARS_PER_SESSION

    def end_session(self) -> dict:
        lr = np.log(self._px / self._sess_prev_close)
        self.price = self._px.copy()
        self._record_return(lr)
        self._update_latents_daily()
        self.t += 1
        return {"open": self._sess_open, "high": self._sess_high, "low": self._sess_low,
                "close": self.price.copy(), "volume": self._sess_vol.copy(),
                "deliv_pct": self._deliv_pct(), "logret": lr, "q": self.q.copy(), "u": self.u.copy(),
                "mkt": self._mkt_path}

    # ------------------------------------------------------------------ fundamentals
    def fundamentals_snapshot(self) -> dict:
        """TTM fundamentals implied by the current latent quality (called at quarter end)."""
        rng, n, q = self.rng, self.n, self.q
        self.revenue *= np.exp((self.rev_growth + 0.04 * q) / 4 + rng.normal(0, 0.03, n))
        margin = np.clip(self.base_margin + 0.03 * q + rng.normal(0, 0.01, n), -0.1, 0.45)
        pat = self.revenue * margin
        # tie share count to price so the implied P/E is realistic (lognormal around 22, quality premium)
        pe_t = np.exp(rng.normal(np.log(22) + 0.15 * q, 0.3, n))
        self.shares = np.maximum(np.abs(pat), 1e7) * pe_t / np.maximum(self.price, 1.0)
        roe_t = np.clip(0.14 + 0.05 * q + rng.normal(0, 0.015, n), -0.2, 0.45)
        equity = np.maximum(np.abs(pat) / np.maximum(np.abs(roe_t), 0.02), 1e8)
        de = np.where(self.is_fin, rng.uniform(5, 9, n), np.clip(0.55 - 0.28 * q + rng.normal(0, 0.15, n), 0, 3))
        debt = equity * de
        interest = debt * np.where(self.is_fin, 0.065, 0.09)
        ebit = pat / 0.75 + interest
        cfo = pat * np.clip(0.95 + 0.18 * q + rng.normal(0, 0.15, n), -0.5, 2.0)
        other_liab = equity * rng.uniform(0.2, 0.6, n)
        total_assets = equity + debt + other_liab
        self.promoter = np.clip(self.promoter + rng.normal(0, 0.006, n), 0, 0.75)
        pledge = np.clip(0.04 - 0.035 * q + rng.normal(0, 0.03, n), 0, 0.6)
        self.fii = np.clip(self.fii + 0.004 * q + rng.normal(0, 0.008, n), 0.0, 0.6)
        self.dii = np.clip(self.dii + rng.normal(0, 0.006, n), 0.0, 0.5)
        mf = np.clip(self.dii * rng.uniform(0.4, 0.8, n), 0, 0.4)
        return {"revenue": self.revenue.copy(), "pat": pat, "ebit": ebit, "interest": interest,
                "cfo": cfo, "equity": equity, "debt": debt, "total_assets": total_assets,
                "total_liabilities": debt + other_liab, "shares": self.shares.copy(),
                "promoter_pct": self.promoter.copy(), "pledge_pct": pledge, "fii_pct": self.fii.copy(),
                "dii_pct": self.dii.copy(), "mf_pct": mf}
