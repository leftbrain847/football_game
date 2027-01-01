#!/bin/bash
# Two at a time, picks up where it stopped. RUNS: where worlds go. BUILD: a checkout of bfdfd717.
H="$(cd "$(dirname "$0")" && pwd)"; export RUNS; mkdir -p "$RUNS"
if [ ! -f "$RUNS/climb.mjs" ]; then
  mkdir -p "$BUILD/scratch/pd" && cp "$H/../climb.ts" "$BUILD/scratch/pd/" && cd "$BUILD" && [ "$(git rev-parse --short=8 HEAD)" = bfdfd717 ] &&
  node_modules/.bin/esbuild scratch/pd/climb.ts --bundle --platform=node --format=esm --outfile="$RUNS/climb.mjs" --log-level=warning --alias:3d_engine=./vendor/3d_engine || exit 1
fi
xargs -P 2 -L 1 bash -c 'node "$RUNS/climb.mjs" "$0" "$1" "$2" "$RUNS/$0-$1" >> "$RUNS/$0-$1.log" 2>&1 || echo "failed $0 $1" >> "$RUNS/failed.txt"' < "$H/jobs.txt"
echo finished >> "$RUNS/finished.txt"
