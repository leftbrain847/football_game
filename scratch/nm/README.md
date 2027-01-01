# Lane NM's scripts (branch only, never for main)

What was found is in `docs/away/lanes/NM.md`. Nothing here changes the game.

**Play a league.** From the top of a checkout of the commit to measure, with this folder copied to `scratch/nm`:

    node scratch/nm/bundle.mjs /tmp/nm.mjs
    node /tmp/nm.mjs <arm> <seed> <seasons> <folder>

About two minutes a season, two at a time on two cores. It saves after every season: the same command picks up a stopped run.
Arms are at the top of `climb.ts`: `control`, `new`, `mix_a`, `mix_b` and the one-change arms of item 1.

**Old against new in one league:** `mix_a` and `mix_b` with the same seed are the same league with the sides swapped; always play both.
Five seasons each. Then `node scratch/nm/mix_table.mjs <folder holding the runs>` (run folders named `mix_a-<seed>`).
NM plays seeds 2027, 11, 12 and 13. Another lane: take 14, 15, 16 and 17, on the same commit as NM's (it is named in the notes).

**One more season of an aged league:** `FROM=<folder with world.json.gz> node /tmp/nm.mjs control <seed> 11 <folder>`. Ten-season leagues: `worlds/`.

**Tables:** `table.mjs` (whole leagues), `mix_table.mjs` (half and half), `plays_table.py` (plays tried one snap at a time, from `why.ts` and `answers.ts`).
