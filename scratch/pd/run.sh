#!/bin/bash
cd "$(dirname "$0")/../.." && export RUNS=${RUNS:?} && mkdir -p "$RUNS"
[ -f "$RUNS/climb.mjs" ] || node scratch/pd/bundle.mjs "$RUNS/climb.mjs" || exit 1
xargs -P 2 -L 1 bash -c 'node "$RUNS/climb.mjs" "$0" "$1" "$2" "$RUNS/$0-$1" >> "$RUNS/$0-$1.log" 2>&1 || echo "failed $0 $1" >> "$RUNS/failed.txt"' < scratch/pd/jobs.txt
echo finished >> "$RUNS/finished.txt"
