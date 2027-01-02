# Round one, seed 3, for RT

Trained by RP from `rt-round_one` ("smaller steps", rate 0.0002), all four stages, settings untouched. Put the four files in `dist/learned` and his `table`, `bench` and `write` read them. This branch is only a handover: never merge it.

His bench, 150 snaps a cell, EPA a snap for the **offense** (so lower is better for a defense). "v drills" is the 5,000-rep drill minds. "Blockers and back" is his shipping mix: those sides practiced together, everyone else the drills' own.

**Runs with only the lines, offense:**

| | Full, v today's AI | Full, v drills | EPA only, v today's AI | EPA only, v drills |
|---|---|---|---|---|
| 1,000, drills only | -0.34 | 0.09 | 0.36 | -0.58 |
| 1,000, blockers and back | 1.01 | 0.55 | 1.24 | 0.52 |
| 5,000, drills only | -0.20 | -0.09 | 0.85 | -0.34 |
| 5,000, blockers and back | -0.40 | -0.06 | 1.02 | 1.04 |
| 20,000, drills only | -0.36 | -0.21 | 1.08 | 0.19 |
| 20,000, blockers and back | 0.56 | 2.02 | 1.24 | 3.90 |

**All 22, offense:** the mix changes little (20,000, full: -0.62 v -0.56 against today's AI; EPA only: -0.68 both). So the gain is on the small run test, not in a whole play.

**Everyone else gets worse or no better together:** the run defense at 20,000 on full gives up 3.63 against today's AI (drills only 2.89); passes on EPA only, offense, -0.20 (drills only 0.02).

So seed 3 agrees with RT's 07:56 line: ship the blockers' and the back's side only. One thing to watch: 5,000 on full against today's AI doesn't improve. A cell is 150 snaps, so differences of a few tenths are luck.

The 20,000 stage comes out byte for byte the same with the old and the new step size: at that stage the steps were already that small.
