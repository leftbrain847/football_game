# Smarter defense (Next gameplay, lane AD)

- **The defense learns what you call and leans on it** (J, 2026-12-23, "rivaling Madden in gameplay"; queue item 26). Behind `next.ad`, off by default. `engine/src/sim/next/ad_learn.ts` (logic), `engine/src/config/next/ad_learn.ts` (numbers), `src/game/next/ad_plan.ts` (the game's memory and the words at the line).
  - **What goes on film:** each snap you play (never a watched or simmed one, a rep, a try, a spike or a throwaway): distance band, run / short / medium / deep / play action by the play's routes (designs are rated the same way; a play with no rating goes by how far the ball flew), the play itself, and which side of your formation the ball went to (strong or weak, so a flip is not a new habit; `side_tendency.md`). It is this game's only: a new game, or leaving and coming back, starts blank.
  - **What it makes of it:** your share of each kind in spots like this one against what the engine's own coordinator would call there, held toward that by eight pseudo-snaps. Recent snaps count most (half at 14). Four of the same play in your last ten makes that play the thing to sit on.
  - **What it does:** (1) up to 65% of the time, as it gets surer, it swaps its coordinator's (or staff's) call for one drawn from the coordinator's odds tilted by what each call allows each kind of play (`holds`); the package stays. (2) It keys: a full lean moves a few of the snap's own numbers (`keys`), a part lean part of the way. (3) It shades up to 2 yards toward your side. A call with a rule of its own for a number (run blitz's backer read) keeps its rule.
  - **The words at the line** (“They’re sitting on the run”) show once a key is at least half a lean, so the answer is there to find.
- **Fair:** the code that decides takes the film, the down and distance, how you line up and the seed. It has no way to be handed the play; a test lines up every play of the book from one formation and gets one answer. "Usual" is read from the base book, never the snap's config, because a designed play's layer replaces the book with itself.
- **A league game logs the call that was played.** `SnapOverride.against` (src/league/match.ts) puts the call on the snap, so the row, the film and the replay all have it; absent, nothing changes. Known limit: a staff's own defense design is still added on top.
- **The answers:** sitting on the run brings a safety down and everyone up, so throws open behind them. Sitting on a throw breaks on the ball sooner with a light, late box, so the run opens.
- **Measured** (`ALL=1 SNAPS=900 FROM=90000 npm run tune -- test/realism/ad_learn`, situations not used while tuning): the engine's own QB throwing, neutral league lineups, no difficulty. The defense has seen 16 snaps of one habit (row); then you call the column. Change in yards a snap against a defense that hasn't learned (EPA in brackets). Standard error of each EPA 0.03 to 0.05, so read a change under about 0.1 as nothing.

  | seen | run | short | medium | deep | play action |
  | --- | --- | --- | --- | --- | --- |
  | run | **-1.1 (-0.13)** | +0.2 (0.00) | +1.8 (+0.18) | +2.5 (+0.26) | +1.6 (+0.10) |
  | short | +0.5 (+0.04) | **-1.7 (-0.16)** | -2.2 (-0.23) | -1.4 (-0.14) | -1.3 (-0.07) |
  | medium | +1.0 (+0.11) | -1.2 (-0.14) | **-1.6 (-0.21)** | -1.4 (-0.13) | +0.7 (+0.09) |
  | deep | +0.1 (+0.01) | -0.8 (-0.06) | -0.8 (-0.11) | **-0.8 (-0.07)** | -0.7 (-0.04) |
  | play action | -0.4 (-0.09) | -0.8 (-0.07) | -1.4 (-0.17) | +0.3 (+0.04) | **-1.5 (-0.18)** |

  Only slants, over and over: -3.3 a snap (-0.37), and a run then gains 1.2 more. Weak spots: the deep and play-action leans leave nothing measurable open, and the deep lean is small. The engine's QB is not a person, who will find other holes; TQ's scripted people are the next check.
