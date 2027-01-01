#!/bin/bash
# run.sh <jobs file> <runs folder>: as ../run.sh, on the proposed setup.
cd "$(dirname "$0")/../../.." && export RUNS="$2" && mkdir -p "$RUNS"
export BUILD=8a0030eea
npx esbuild scratch/ns/proposed/slide.ts --bundle --platform=node --format=esm --outfile="$RUNS/slide.mjs" --log-level=warning --alias:3d_engine=./vendor/3d_engine || exit 1
grep -v '^#' "$1" | xargs -P 2 -L 1 bash -c 'd="$RUNS/c$0_p$1_$2"; node "$RUNS/slide.mjs" "$0" "$1" "$2" "$3" "$d" proposed >> "$d.log" 2>&1 || echo "failed $0 $*" >> "$RUNS/failed.txt"'
echo finished >> "$RUNS/finished.txt"
