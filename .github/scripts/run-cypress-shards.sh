#!/usr/bin/env bash
# Usage: SPLIT=<shards> SPLIT_FILE=<timings> run-cypress-shards.sh <first> <last> [cypress args]
# Runs cypress-split shards <first> to <last> of $SPLIT at once on this machine, from packages/app.
# Each shard writes its timing observation to /tmp/cypress-timings/shard-<n>.json.
set -uo pipefail

first=$1
last=$2
shift 2

# Cypress starts its own display per process and concurrent starts collide, so they share one.
if [[ -z "${DISPLAY:-}" ]]; then
  Xvfb :99 -screen 0 1280x1024x24 > /dev/null 2>&1 &
  export DISPLAY=:99
fi

pids=()
for shard in $(seq "$first" "$last"); do
  # Component dev servers each search for a free port from their base, so the bases stay apart.
  SPLIT_INDEX1=$shard SPLIT_SUMMARY=false \
    SPLIT_OUTPUT_FILE=/tmp/cypress-split-out-$shard.json \
    CYPRESS_TIMING_OUTPUT=/tmp/cypress-timings/shard-$shard.json \
    WEBPACK_DEV_SERVER_BASE_PORT=$((8100 + 20 * shard)) \
    bunx cypress run "$@" > "/tmp/cypress-shard-$shard.log" 2>&1 &
  pids+=($!)
done

failed=0
for shard in $(seq "$first" "$last"); do
  status=0
  wait "${pids[$((shard - first))]}" || status=$?
  echo "::group::Shard $shard of $SPLIT (exit $status)"
  cat "/tmp/cypress-shard-$shard.log"
  echo '::endgroup::'
  if ((status != 0)); then
    failed=1
    echo "::error::Cypress shard $shard of $SPLIT failed"
  fi
done
exit "$failed"
