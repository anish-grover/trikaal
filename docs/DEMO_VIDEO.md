# Trikaal demo video: storyboard (draft)

Target: 2½–3 minutes, 1920×1080, screen capture of the live app, with a voice-over.
Record at 2× speed in the top bar (1 s per 5-minute bar) so a full session takes ~75 s.

| # | Time | Screen | What happens on screen | Voice-over (key line) |
|---|---|---|---|---|
| 1 | 0:00–0:20 | Dashboard | Index, breadth and A/D tick; alerts table fills as candles close | "Five hundred stocks, four timeframes, one screen." |
| 2 | 0:20–0:45 | Watchlist → stock page | Click a green symbol; price flashes; 1D chart shows a golden cross; Performance and Fundamentals below | "What to buy: fundamentals known at that moment. When to buy: crosses on closed candles." |
| 3 | 0:45–1:15 | Signals → drawer | Click an alert; drawer shows probability with band, levels, summary citing the filing, drivers | "Every number is computed; every filing cited was public before the signal." |
| 4 | 1:15–1:35 | Screener | Toggle "Pass + uptrend", sort by rank | "The brief's seven checks, point-in-time." |
| 5 | 1:35–2:05 | Research | Criteria table with Pass/Fail, leaderboard, cost-adjusted portfolios | "We wrote down what winning means before looking. When we don't win, it says Fail." |
| 6 | 2:05–2:25 | Research → Run audit again → System | Logs stream the audit; result returns to Passed | "A thousand random points in time rebuilt from truncated data: zero mismatches." |
| 7 | 2:25–2:45 | Journal | Calibration table, hit rate with interval, closed trades | "Every alert is graded automatically." |
| 8 | 2:45–2:55 | Theme toggle | Switch to dark | — |

## Before recording
- Close other localhost apps (a stale service worker on `localhost:3000` once served old CSS).
- Start fresh: `./dev.sh`, wait for "engine ready", then open `http://localhost:3000` in a new tab.
- Hide the browser chrome (full-screen) and the Next.js dev badge (use `npm run build && npm start` for the take).
- Keep the "SIMULATED" badge visible. The video must not imply real-market results.

## Possible additions for the video build
- A `?demo=1` autopilot that tours the pages on a timer and opens a why-card by itself.
- A "replay a stress day" button (a 2020-style crash session) to show the regime flip.
- Captions burned in from the voice-over lines above.
