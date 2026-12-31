#!/bin/bash
# Plays the leagues in jobs.txt ("arm seed seasons" a line), two at a time; safe to start again, it picks up. RUNS: where the worlds go.
cd "$(dirname "$0")/../.." && RUNS=${RUNS:-runs_nm} && mkdir -p "$RUNS"
npx esbuild scratch/nm/climb.ts --bundle --platform=node --format=esm --outfile="$RUNS/climb.mjs" --log-level=warning --alias:3d_engine=./vendor/3d_engine || exit 1
grep -v '^#' scratch/nm/jobs.txt | xargs -P 2 -L 1 bash -c 'node "$RUNS/climb.mjs" "$0" "$1" "$2" "$RUNS/$0-$1" >> "$RUNS/$0-$1.log" 2>&1 || echo "failed $0 $1" >> "$RUNS/failed.txt"'
echo finished >> "$RUNS/finished.txt"
