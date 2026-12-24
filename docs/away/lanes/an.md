# Lane AN log

- 20:38 | armed: skill loaded, rules, orders and queue read, item 19 is next.
- 21:17 | 3D_engine #343 merged: big hits, drags, a second man in, the pile (18 clips). The first review failed it; fixed and passed.
- 21:20 | 3D_engine #345 open: drive, shed, pancake; mirrored clips built on load so the file stays under its 320 KB budget.
- 21:26 | item 19 game half up: watched on the real field with TK's branch merged locally. Wraps, drags and gang tackles line up.
- 22:27 | 3D_engine #345 merged (blocks). Clips were thinned to fit the 320 KB budget instead of being mirrored on load.
- 22:35 | #454 (item 19) reviewed, waiting only on its last CI run. Ready behind it, each on its own branch, reviewed and pushed: `an-blocks_drawn` (item 20), `an-after_whistle` (stretch), `an-no_sliding`, `an-double_teams`. They become PRs one at a time from main; none is stacked as a PR.
- 22:45 | `an-for_all_features` for lane IN: all of the above merged onto `in-all_features` with conflicts settled.

## For the guide

- TK or BC: 15 of 18 trucked men (4 seeded games) are running again in the sim within 0.3 s, so their fall is cut short on screen. Drawing cannot fix that honestly; the engine would have to keep them down for a second or so.
- My slip: an earlier version of the blocks work edited `src/motion.js` in 3D_engine, outside `kits/football` (rule 12). Nothing of it merged; it is parked on the 3D_engine branch `an-mirror_at_load`.

## Questions

- Q1: should Next's tackles also show in Watch in 3D and Film? · Recommendation: yes, once Next is the default. Default taken: no.
- Q2: may `an-mirror_at_load` land? It builds left/right mirrored clips on load and would free roughly 25 KB of the motion budget for more clips. · Recommendation: yes, reviewed by the guide. Default taken: no.
