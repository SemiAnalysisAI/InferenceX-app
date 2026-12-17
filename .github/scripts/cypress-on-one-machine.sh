#!/usr/bin/env bash
# Usage: cypress-on-one-machine.sh <name> <split-file> [cypress args]
# Runs $PROCS Cypress processes at once, each taking its cypress-split share of the specs.
# $STAGGER seconds separate the launches (default 0).
set -uo pipefail

name=$1
split_file=$2
shift 2

cpu_ticks() { awk '/^cpu / {print $2 + $3 + $4 + $7 + $8 + $9}' /proc/stat; }
server_cpu() { ps -eo cputimes=,args= | awk '/next-server|next start/ && !/awk/ {s += $1} END {print s + 0}'; }

start=$SECONDS
ticks=$(cpu_ticks)
server=$(server_cpu)
pids=()
for i in $(seq "$PROCS"); do
  (
    began=$SECONDS
    SPLIT=$PROCS SPLIT_INDEX1=$i SPLIT_FILE=$split_file SPLIT_SUMMARY=false \
      SPLIT_OUTPUT_FILE=/tmp/split-$name-$i.json \
      bunx cypress run --browser chrome "$@" > "/tmp/cypress-$name-$i.log" 2>&1
    status=$?
    echo $((SECONDS - began)) > "/tmp/elapsed-$name-$i"
    exit $status
  ) &
  pids+=($!)
  sleep "${STAGGER:-0}"
done

failed=0
for i in $(seq "$PROCS"); do
  if ! wait "${pids[$((i - 1))]}"; then
    failed=1
    echo "::error::$name process $i of $PROCS failed"
    tail -80 "/tmp/cypress-$name-$i.log"
  fi
done

elapsed=$((SECONDS - start))
retries=$(cat /tmp/cypress-"$name"-*.log | grep -c '(Attempt [0-9] of [0-9])' || true)
{
  echo "$name with $PROCS processes took ${elapsed}s, $retries retried attempts"
  echo "  seconds per process $(cat /tmp/elapsed-"$name"-* | sort -n | tr '\n' ' ')"
  echo "  average busy cores $(awk -v a="$ticks" -v b="$(cpu_ticks)" -v t="$elapsed" 'BEGIN {printf "%.1f", (b - a) / 100 / t}')"
  echo "  app server CPU seconds $(awk -v a="$server" -v b="$(server_cpu)" 'BEGIN {print b - a}')"
} | tee -a "$GITHUB_STEP_SUMMARY"
exit "$failed"
