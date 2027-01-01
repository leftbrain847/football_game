#!/bin/bash
# Lane PB's half of NM's item 2: two leagues at a time; safe to start again, each picks up where it stopped.
exec 9>$RUNS/lock; flock -n 9 || exit 0
xargs -P 2 -L 1 bash -c 'node $RUNS/nm.mjs $0 $1 5 $RUNS/$0-$1 >> $RUNS/$0-$1.log 2>&1 || echo "failed $0 $1" >> $RUNS/failed.txt' < scratch/pb/jobs.txt
echo finished > $RUNS/finished.txt
