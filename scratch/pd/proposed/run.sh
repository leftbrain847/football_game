#!/bin/bash
# Plays the leagues in a jobs file ("coaches players seed seasons [flags]" a line), two at a time; safe to start again, it picks up.
# run.sh <jobs file> <runs folder>
cd "$(dirname "$0")/../../.." && export RUNS="$2" && mkdir -p "$RUNS"
export BUILD=$(git log -1 --format=%h --abbrev=9 8a0030ee)
npx esbuild scratch/pd/proposed/slide.ts --bundle --platform=node --format=esm --outfile="$RUNS/slide.mjs" --log-level=warning --alias:3d_engine=./vendor/3d_engine || exit 1
grep -v '^#' "$1" | xargs -P 2 -L 1 bash -c 'set -- "$0" "$@"; f="${*:5}"; d="$RUNS/c$1_p$2_${f// /_}_$3"; node "$RUNS/slide.mjs" "$1" "$2" "$3" "$4" "$d" ${@:5} >> "$d.log" 2>&1 || echo "failed $*" >> "$RUNS/failed.txt"'
echo finished >> "$RUNS/finished.txt"
