#!/bin/bash
# Every playing of the tighter test not yet in $RUNS/aged.jsonl, P at a time: RUNS=... P=2 SEEDS="11 12 13 2027" bash aged_jobs.sh
touch "$RUNS/aged.jsonl"; export RUNS
for d in 1 2 3; do for s in $SEEDS; do for m in as_is no_book starting; do grep -q "\"mode\":\"$m\",\"seed\":$s,\"draw\":$d," "$RUNS/aged.jsonl" || echo "$s $m $d"; done; done; done |
xargs -r -P ${P:-1} -L 1 bash -c 'node "$RUNS/aged.mjs" "$RUNS/new_evolve-$0" "$0" "$1" "$2" "$RUNS/aged.jsonl" >> "$RUNS/aged.log" 2>&1 || echo "failed $0 $1 $2" >> "$RUNS/failed.txt"'
