#!/usr/bin/env bash
# Run a heavy job (Chromium/Playwright, full builds, test:all, perf probes) with at most 2 heavy jobs at once on the 2-core box.
# usage: tools/heavy.sh <command...>      (waits up to ~30 min for a slot; exit 99 on timeout; the command's exit code otherwise)
for i in $(seq 1 600); do
  for n in 1 2; do
    exec 9>"/tmp/sc-heavy-$n.lock"
    if flock -n 9; then "$@"; exit $?; fi
  done
  sleep 3
done
echo "heavy.sh: timed out waiting for a free slot" >&2
exit 99
