#!/usr/bin/env bash
# Start the Trikaal API (builds the lake/bench/model on first run, ~4 min) and the dashboard.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
if [ ! -d "$ROOT/backend/.venv" ]; then
  python3 -m venv "$ROOT/backend/.venv"
  "$ROOT/backend/.venv/bin/pip" install -q -r "$ROOT/backend/requirements.txt"
fi
[ -d "$ROOT/web/node_modules" ] || (cd "$ROOT/web" && npm install)
trap 'kill 0' EXIT
(cd "$ROOT/backend" && .venv/bin/python -W ignore -m uvicorn trikaal.api.app:app --port 8000 --log-level warning) &
(cd "$ROOT/web" && npm run dev) &
echo "API → http://localhost:8000/docs   ·   Dashboard → http://localhost:3000"
wait
