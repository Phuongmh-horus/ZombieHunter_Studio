#!/usr/bin/env bash
# Zombie Hunter Studio (server mode). Needs Node.js 20+. First run installs packages and builds the page.
set -e
cd "$(dirname "$0")/template-project/studio"
[ -d node_modules ] || npm ci
[ -f dist/ZombieHunter.server.html ] || npm run build:server
PORT="${PORT:-5191}"
( sleep 1; command -v xdg-open >/dev/null && xdg-open "http://127.0.0.1:$PORT/" >/dev/null 2>&1 ) &
exec node tools/studio-server.mjs --port "$PORT"
