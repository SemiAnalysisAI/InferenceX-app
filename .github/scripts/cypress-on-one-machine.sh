#!/usr/bin/env bash
# Usage: cypress-on-one-machine.sh <name> <split-file> [cypress args]
# Runs $PROCS Cypress processes at once, each taking its cypress-split share of the specs.
set -uo pipefail

name=$1
split_file=$2
shift 2

start=$SECONDS
pids=()
for i in $(seq "$PROCS"); do
  SPLIT=$PROCS SPLIT_INDEX1=$i SPLIT_FILE=$split_file SPLIT_SUMMARY=false \
    SPLIT_OUTPUT_FILE=/tmp/split-$name-$i.json \
    bunx cypress run --browser chrome "$@" > "/tmp/cypress-$name-$i.log" 2>&1 &
  pids+=($!)
done

failed=0
for i in $(seq "$PROCS"); do
  if ! wait "${pids[$((i - 1))]}"; then
    failed=1
    echo "::error::$name process $i of $PROCS failed"
    tail -80 "/tmp/cypress-$name-$i.log"
  fi
done

retries=$(cat /tmp/cypress-"$name"-*.log | grep -c '(Attempt [0-9] of [0-9])' || true)
echo "$name with $PROCS processes took $((SECONDS - start))s, $retries retried attempts, load $(cut -d' ' -f1-3 /proc/loadavg)" |
  tee -a "$GITHUB_STEP_SUMMARY"
exit "$failed"
