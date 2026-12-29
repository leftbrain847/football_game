# House rules: the chain

One of three versions of the house rules screen built on 2026-12-28; J picks one (branch `hb-chain`, not merged).

- **J, 2026-12-28:** "we want x resulting in y = z but I still want and available"; "maybe instead of that lead to it should be that caused".
- **The rule is a stack of cards:** what happens, what it caused (or what else happens), what the rule does. A number is changed on its card. Between two cards sits one switch: "and" or "that caused".
- **"That caused" only where the engine can judge it.** Today: one of the carrier's moves that caused a broken tackle (`JUDGED_PAIRS` in `src/client/sandbox/chain.ts`, the engine's `moveBeat`). Elsewhere it is struck out, and a tap says why; two cards in the wrong order can be swapped. A new pair the engine learns to judge is one row there.
- **Nothing new is saved for a rule.** The cards are read from the engine's own rule and written back, so rules saved before open as they are, a "that caused" rule included.
- **Practice snaps: 100, 300, 500 or 1,000** (`practiceSnaps` in the sandbox settings, `practiceSize` in `src/league/sandbox`). One number for all the rules: how many snaps the teams practice (each of the two runs, every season, exactly that many) and how many "Play … snaps" plays on the screen. 1,000 is the standard and is saved as nothing: such a league practices as before (1,000 twice the first season, 500 twice after, more for a rule that seldom pays). House rules only: practice under changed physics keeps its own size ([physics practice](physics_practice.md)).

## What fewer snaps cost (measured 2026-12-28)
A rule paying 3 points for a hurdle, juke or truck that caused a broken tackle, practiced for the first time in 12 made-up 8-team leagues (2-minute quarters): how often practice found the trait it plainly rewards at running back (jumping, elusiveness, strength).

| Snaps | Hurdle | Juke | Truck | Together | Time a practice, on the build machine |
| --- | --- | --- | --- | --- | --- |
| 100 | 0 of 12 | 0 | 0 | 0 of 36 | 8 s |
| 300 | 0 | 1 | 4 | 5 | 22 s |
| 500 | 1 | 9 | 8 | 18 | 37 s |
| 1,000 (standard) | 4 | 12 | 12 | 28 | 72 s |

- The screen says these as "about N times in 10" (`PRACTICE_FOUND`). They are the first season only, one kind of rule and small leagues; rarer rules will be found less often. A 32-team league and a phone were not timed.
- Even the standard finds jumping under a hurdle rule in only 4 of 12 first seasons, so moving from 500 to 1,000 (`trait_practice.md`) helped but did not settle it. For lane PP to know.
- The other line on the screen (a rule that fires on 10% of plays can show 4% to 16% over 100 snaps) is worked out, not measured: 1.96 standard errors of a share, each snap taken as independent.
