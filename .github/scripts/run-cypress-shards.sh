#!/usr/bin/env bash
# Usage: SPLIT=<shards> SPLIT_FILE=<timings> run-cypress-shards.sh <first> <last> [cypress args]
# Runs cypress-split shards <first> to <last> of $SPLIT at once on this machine, from packages/app.
# Each shard writes its timing observation to /tmp/cypress-timings/shard-<n>.json.
# To rerun one shard by hand: SPLIT=16 SPLIT_INDEX1=<n> SPLIT_FILE=timings.json bunx cypress run
set -uo pipefail

first=$1
last=$2
shift 2

# Cypress starts its own display per process and concurrent starts collide, so they share one.
if [[ -z "${DISPLAY:-}" ]]; then
  Xvfb :99 -screen 0 1280x1024x24 > /dev/null 2>&1 &
  export DISPLAY=:99
  timeout 10 bash -c 'until [[ -S /tmp/.X11-unix/X99 ]]; do sleep 0.1; done' || exit 1
fi

pids=()
for shard in $(seq "$first" "$last"); do
  # Component dev servers each search for a free port from their base, so the bases stay apart.
  # Each run empties its downloads and screenshots folders when it starts, so each has its own.
  SPLIT_INDEX1=$shard SPLIT_SUMMARY=false \
    CYPRESS_DOWNLOADS_FOLDER=cypress/downloads/shard-$shard \
    CYPRESS_SCREENSHOTS_FOLDER=cypress/screenshots/shard-$shard \
    SPLIT_OUTPUT_FILE=/tmp/cypress-split-out-$shard.json \
    CYPRESS_TIMING_OUTPUT=/tmp/cypress-timings/shard-$shard.json \
    WEBPACK_DEV_SERVER_BASE_PORT=$((8100 + 20 * shard)) \
    bunx cypress run "$@" > "/tmp/cypress-shard-$shard.log" 2>&1 &
  pids+=($!)
done

failed=()
for shard in $(seq "$first" "$last"); do
  if wait "${pids[$((shard - first))]}"; then
    echo "::group::Shard $shard of $SPLIT passed"
    cat "/tmp/cypress-shard-$shard.log"
    echo '::endgroup::'
  else
    failed+=("$shard")
  fi
done

# Failed shards print last and unfolded, so the failure is the end of the step's log.
for shard in "${failed[@]}"; do
  echo "::error::Cypress shard $shard of $SPLIT failed"
  cat "/tmp/cypress-shard-$shard.log"
done
if ((${#failed[@]} > 0)); then
  echo "Failed shards: ${failed[*]}" >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
  exit 1
fi
