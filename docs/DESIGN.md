# Trikaal design language

The UI follows the conventions of Indian retail trading products people already trust,
so that it reads as a market tool and not as a demo. References were reviewed on
1 Dec 2026 from public pages only; no assets or brand elements are copied.

## References and what we took from each

| Product | Page reviewed | Patterns adopted |
|---|---|---|
| Zerodha Kite | zerodha.com/products/kite (product screenshots) | Left watchlist column with index strip on top; symbols coloured by direction; `% change ▲ price` columns; sparse dashboard of large numbers with small labels; nav as plain text tabs at the top |
| Groww | groww.in/stocks/&lt;company&gt;, groww.in/markets/top-gainers | Stock page anatomy: name, price, change, chart with range tabs, then "Performance" low–high range bars, then a two-column label/value "Fundamentals" grid; segmented filter chips; movers list with price over change |
| Screener.in | screener.in/company/&lt;company&gt; | Dense financial tables: zebra rows, right-aligned tabular numbers, bold totals, quarter columns, "published" row |
| TradingView (via lightweight-charts) | — | Candles + volume histogram, crosshair labels, minimal grid |

## Principles

1. **Neutral canvas, one accent.** White / near-white surfaces, 1 px hairline borders, no shadows except overlays. A single blue accent (`--accent`) for links, active tabs and the primary button. Brand saffron appears only in the logo.
2. **Colour means direction.** Green and red are reserved for price and P&L direction, and Pass/Fail. Nothing decorative uses them.
3. **Numbers first.** Tabular figures everywhere (`.num`), right-aligned in tables, Indian digit grouping (`en-IN`), ₹ prefix, explicit `+` on gains.
4. **Density over decoration.** 13 px base type, 40 px table/watchlist rows, labels in secondary grey above values. No gradients, glows, glassmorphism or particle effects.
5. **Motion only where it carries information.** Price tick flash (green/red background fade), new-row highlight, tab underline slide, drawer slide-in, skeleton loaders. Nothing loops for decoration.
6. **Explanations live in a side drawer**, like an order window, not a modal over the page.
7. **Honesty is part of the UI.** "SIMULATED" is always visible in the watchlist header; research results show Fail as plainly as Pass.

## Tokens (`web/app/globals.css`)

| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg` | `#ffffff` | `#111317` | cards, bars |
| `--bg-subtle` | `#f7f8fa` | `#16191e` | page background, table headers, zebra |
| `--border` | `#e6e8eb` | `#262b32` | all dividers |
| `--text` / `--text-2` / `--text-3` | `#1b1f24` / `#5c6675` / `#8b94a1` | `#e4e7eb` / `#a0a9b6` / `#6c7582` | primary, labels, hints |
| `--up` / `--down` | `#0a8f52` / `#d9363e` | `#2bb673` / `#ef5b5b` | direction only |
| `--accent` | `#2457c5` | `#5b8def` | links, active state, primary button |

Typeface: Inter (UI, figures with `tnum`), JetBrains Mono (logs and ids only).

## Layout

```
┌ watchlist 330px ─┬ top bar: nav · search ⌘K · replay speed · session clock · theme ┐
│ logo  SIMULATED  ├─────────────────────────────────────────────────────────────────┤
│ SIM 500  VIX*    │ page content, max-width 1360px                                  │
│ search           │                                                                 │
│ Alerts|Quality|All│                                                                │
│ SYMBOL  +0.4% ▲ px│                                                                │
└──────────────────┴─────────────────────────────────────────────────────────────────┘
 status bar: connection · data version · latest backend log line · bar latency p95
```

## Components

`components/ui`: `Card`, `Tabs`, `Segmented`, `Badge`, `FlashNum`, `Change`, `RangeBar`,
`ProbBar` (probability with its confidence band), `Sparkline`, `KV`, `Stat`, `Th`/`Td`, `Skeleton`.
`components/market`: `PriceChart`, `LinesChart` (lightweight-charts, theme-aware), `SignalsTable`.
`components/layout`: `AppShell`, `Watchlist`, `TopBar`, `StatusBar`, `SignalDrawer`, `CommandPalette`, `BootGate`.
