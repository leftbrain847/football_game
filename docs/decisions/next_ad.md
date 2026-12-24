# Smarter defense (Next gameplay, lane AD)

- **The defense learns what you call and leans on it** (J, 2026-12-23, "rivaling Madden in gameplay"; queue item 26). Behind `next.ad`, off by default. `engine/src/sim/next/ad_learn.ts` (logic), `engine/src/config/next/ad_learn.ts` (numbers), `src/game/next/ad_plan.ts` (the game's memory and the words at the line).
  - **What goes on film:** each snap you play (never a watched or simmed one, a rep, a try, a spike or a throwaway): distance band, run / short / medium / deep / play action by the play's routes (designs are rated the same way; a play with no rating goes by how far the ball flew), the play itself, and which side of your formation the ball went to (strong or weak, so a flip is not a new habit; `side_tendency.md`). It is this game's only: a new game, or leaving and coming back, starts blank.
  - **What it makes of it:** your share of each kind in spots like this one against what the engine's own coordinator would call there, held toward that by eight pseudo-snaps. Recent snaps count most (half at 14). Four of the same play in your last ten makes that play the thing to sit on.
  - **What it does:** (1) up to 65% of the time, as it gets surer, it swaps its coordinator's (or staff's) call for one drawn from the coordinator's odds tilted by what each call allows each kind of play (`holds`); the package stays. (2) It keys: a full lean moves a few of the snap's own numbers (`keys`), a part lean part of the way. (3) It shades up to 2 yards toward your side. A call with a rule of its own for a number (run blitz's backer read) keeps its rule.
  - **The words at the line** (“They’re sitting on the run”) show once a key is at least half a lean, so the answer is there to find.
- **Fair:** the code that decides takes the film, the down and distance, how you line up and the seed. It has no way to be handed the play; a test lines up every play of the book from one formation and gets one answer. "Usual" is read from the base book, never the snap's config, because a designed play's layer replaces the book with itself.
- **A league game logs the call that was played.** `SnapOverride.against` (src/league/match.ts) puts the call on the snap, so the row, the film and the replay all have it; absent, nothing changes. Known limit: a staff's own defense design is still added on top.
- **The answers:** sitting on the run brings the safeties down and everyone up and shallow, so go deep. In a two-deep call the safeties come down only as far as the line where the engine stops counting them deep (`deepRoomYds`): past it nobody is back at all. Sitting on a throw breaks on the ball sooner with a light, late box, so run.
- **Measured** (`ALL=1 SNAPS=900 FROM=90000 npm run tune -- test/realism/ad_learn`, situations not used while tuning): the engine's own QB throwing, neutral league lineups, no difficulty. The defense has seen 16 snaps of one habit (row); then you call the column. Change in yards a snap against a defense that hasn't learned (EPA in brackets). Standard error of each EPA 0.03 to 0.06, so read a change under about 0.1 as nothing. The run row is two sets of 800 (`FROM=90000` and `400000`), measured again after a review found an early version left nobody deep.

  | seen | run | short | medium | deep | play action |
  | --- | --- | --- | --- | --- | --- |
  | run | **-0.7 (-0.11)** | -0.2 (-0.02) | -0.2 (-0.05) | +1.2 (+0.14) | +0.2 (-0.01) |
  | short | +0.5 (+0.04) | **-1.7 (-0.16)** | -2.2 (-0.23) | -1.4 (-0.14) | -1.3 (-0.07) |
  | medium | +1.0 (+0.11) | -1.2 (-0.14) | **-1.6 (-0.21)** | -1.4 (-0.13) | +0.7 (+0.09) |
  | deep | +0.1 (+0.01) | -0.8 (-0.06) | -0.8 (-0.11) | **-0.8 (-0.07)** | -0.7 (-0.04) |
  | play action | -0.4 (-0.09) | -0.8 (-0.07) | -1.4 (-0.17) | +0.3 (+0.04) | **-1.5 (-0.18)** |

  Only slants, over and over: -3.3 a snap (-0.37), and a run then gains 1.2 more. Weak spots: the deep and play-action leans leave nothing measurable open, and the deep lean is small. The engine's QB is not a person, who will find other holes; TQ's scripted people are the next check.
- **It shows one thing and plays another** (`next.ad.look`, `engine/src/sim/next/ad_look.ts`). On roughly a quarter of its zone snaps at medium distance and four in ten at long (more when it expects a pass, rarely in short yardage; never inside the 10, on a run blitz, a man call or a staff's own design): both backers stand in the A gaps and then drop (mug); an end drops and a backer rushes, the same number coming (simulated pressure); two safeties deep before a three-deep call, or one deep before a two-deep call. Nobody is sped up or moved: a man starts where he is shown and has to run to his job, which is the price.
  - **Man calls are never hidden:** the look holds the alignment until the snap, and a man defender has to follow motion. On a disguised snap the zones don't slide with motion either, before or after the snap (one engine switch does both).
  - **Measured** (`LOOK=1`, a look on every zone snap that allows one, 1,000 snaps a cell, as above): run -0.9 yards a snap (-0.10), short +0.6 (+0.09), medium +0.2, deep -0.2, play action -0.2. The mug alone: run -0.9 (-0.11), short +0.3 (+0.05), medium +0.5 (+0.04). So it is a wrinkle, not a free win: throw short when the backers walk up.
- **It sends a man with your favourite** (`next.ad.men`, `engine/src/sim/next/ad_men.ts`). It counts who you throw to by spot (outside, slot, tight end, back). Past about a third of your throws, on up to 65% of zone snaps the man across from him goes with him everywhere, if the call has that man underneath (a deep man stays deep). The line says so. No disguise on the same snap.
  - **Measured** (`SNAPS=500 npm run tune -- test/realism/ad_men`): a scripted passer who throws to one spot 2.2 seconds in whatever he sees, the same snaps with and without the man. Yards a throw to him: slot 11.3 to 9.1, tight end 8.3 to 6.6, back 4.9 to 1.1; the outside receivers hardly move (8.4 to 7.7, 7.0 to 6.7). Throwing to whoever is open instead: 8.4 to 8.7 (slot), 8.4 to 6.9 (tight end), 8.4 to 9.6 (back). So the answer is somebody else, and it isn't free against the tight end.
  - **Tried and dropped:** a safety over him and a backer under him (it opened everyone else by 2 yards and barely held him), and a spy on a passer who runs (the test's passer never gained, so there was nothing to measure).
- **A game against one habit** (`GAMES=25 npm run tune -- test/realism/ad_game`, 25 games of 30 snaps, the balance lane's scripted people at the default difficulty, everything in `next.ad` on). Yards a snap with the switch off and on, and the EPA change on the same snaps (standard error 0.06 to 0.22):

  | every snap | snaps 1 to 10 | 11 to 20 | 21 to 30 |
  | --- | --- | --- | --- |
  | inside zone | 12.1 to 6.2 (-0.68) | 10.8 to 2.9 (-0.87) | 12.2 to 2.5 (-1.11) |
  | power | 6.8 to 4.4 (-0.28) | 6.7 to 2.3 (-0.46) | 5.8 to 2.2 (-0.36) |
  | play-action boot, to the slot | 7.8 to 5.4 (-0.31) | 6.1 to 0.7 (-0.60) | 7.3 to -1.8 (-1.04) |
  | mesh, to the slot | 8.7 to 4.5 (-0.54) | 11.7 to 4.4 (-0.87) | 12.0 to 5.3 (-0.70) |
  | slants, to the slot | 7.9 to 5.0 (-0.31) | 8.3 to 7.0 (-0.09) | 9.9 to 6.9 (-0.18) |
  | stick, to the tight end | 5.9 to 3.0 (-0.38) | 5.8 to 4.4 (-0.21) | 6.5 to 5.6 (-0.05) |
  | four verticals, to the slot | 10.9 to 10.7 (-0.03) | 8.4 to 8.1 (-0.07) | 14.0 to 9.5 (-0.38) |
  | five plays mixed | 12.7 to 13.1 (-0.03) | 12.0 to 14.0 (+0.28) | 13.6 to 12.9 (-0.05) |

  One play over and over dies; mixing them does not. Stick to the tight end and four verticals are still the weakest answers.
  With twelve other Next features on as well (`in-all_features`, 22:35 ET, 20 games), snaps 21 to 30: inside zone 6.1 to 3.6 (-0.24), slants 9.3 to 6.6 (-0.39), mesh 9.2 to 8.2 (-0.12), five plays mixed 10.8 to 12.3 (+0.06).
