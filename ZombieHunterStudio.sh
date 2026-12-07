#!/usr/bin/env bash
# Open the live Studio. Standalone HTML is built separately with npm run build.
set -e
cd "$(dirname "$0")/studio"
[ -d node_modules ] || npm ci
PORT="${PORT:-5159}"
url="http://127.0.0.1:$PORT"
if curl -fsS --max-time 1 "$url/api/info" 2>/dev/null | grep -q '"studio":"zombie-hunter"'; then
  if command -v xdg-open >/dev/null; then xdg-open "$url/" >/dev/null 2>&1 || true; fi
  exit 0
fi
(
  for ((i=0; i<50; i++)); do
    if curl -fsS --max-time 1 "$url/api/info" 2>/dev/null | grep -q '"studio":"zombie-hunter"'; then
      if command -v xdg-open >/dev/null; then xdg-open "$url/" >/dev/null 2>&1 || true; fi
      break
    fi
    sleep 0.2
  done
) &
exec node tools/studio-server.mjs --port "$PORT"
