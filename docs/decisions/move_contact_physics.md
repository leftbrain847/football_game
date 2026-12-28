# A move at contact: one contest, not two (2026-12-27)

Why this was looked at: with carriers choosing by expected points (`moves.ai.ev`, [carrier_by_expected_points](carrier_by_expected_points.md)) an honest chooser moved at nearly every contact: 114 moves a game against 25, 77 broken tackles against 41, 12.5 points a game more. So a move was nearly free in the engine's physics. This file is the diagnosis, the one mechanism changed, and what is left.

- **What changed** (engine `moves.heldMan`, **ships off**, to be switched on in the same re-pin as `moves.ai.ev`): the man who held a move has him. While the carrier is exposed after a held move, the man it was made on goes with a juke's hop and, once the carrier is in his reach, his tackle holds: no second roll, no glancing hit, no hold to tear out of. Nobody else's tackle changes. No number was set: it is a yes or no.
- **Off, every game is bit for bit what it was.** It changes a person's moves too, and the old chooser's, so it has its own switch.
- **The chooser's table has a second copy measured under it** (`moves.ai.ev.heldMan`), read while it is on.

## The diagnosis, per contact

Forked league games (`test/league/move_ev_measure.ts`): at every point where an engine carrier decides on a closing tackler, the snap is replayed on the same seed with no move and with each kind forced. 40 games played with `moves.ai.ev` off (7,750 decisions with the carrier recovered) and 40 with it on (7,711): the same picture in both, the first shown.

**With no move**, the man he decided on makes the tackle on 40% of these snaps, and his try is missed, clipped off or broken on 14% (the rest: somebody else gets there, or the carrier is out of bounds or in). A tackle of some man is broken on 27% of them before the whistle.

**A move sent beats its man 35 to 42% of the time**: juke 42%, spin 35%, stiff-arm 40%, truck 41%, hurdle 39%.

**A move that is held changes almost nothing** (the same snaps with the move and without):

| held move | the man makes the tackle: with it / no move | his try is broken anyway: with it / no move | yards from there: with it / no move | lost fumbles | points: with it / no move |
| --- | --- | --- | --- | --- | --- |
| juke | 40% / 49% | 13% / 20% | 4.95 / 5.07 | 0.8% / 1.0% | 0.457 / 0.476 |
| spin | 60% / 52% | 13% / 22% | 3.55 / 4.82 | 1.5% / 0.9% | 0.269 / 0.444 |
| stiff-arm | 56% / 51% | 15% / 19% | 4.35 / 4.77 | 0.7% / 1.0% | 0.304 / 0.362 |
| truck | 59% / 51% | 13% / 20% | 4.14 / 4.98 | 1.0% / 0.9% | 0.260 / 0.366 |
| hurdle | 57% / 53% | 15% / 23% | 4.07 / 4.82 | 2.4% / 1.0% | 0.317 / 0.456 |

- **A held juke's man makes the tackle less often than if the carrier had done nothing** (40% against 49%), and the carrier still slips him 13% of the time. A held juke costs 0.02 points.
- **What a held move does in the code**: it takes some speed (`speedKeep`: juke 0.85, spin 0.75, stiff-arm 0.92, truck 0.85, hurdle 0.90) and marks the carrier exposed for the move's length plus 250 to 600 ms, with tackles 1.1 to 2 times likelier and fumbles 1 to 2 times likelier. A tackle's chance is already 0.95 a try, so "likelier" adds nothing; and the tackle that follows is the ordinary contest: it can still be a glancing hit, a hold he drags and tears out of, or a man run through. A juke's hop (1.75 yards across) also carries him out of the man's reach.
- **Where the 40% comes from** (`moveChance`): the move's base (0.40 to 0.50) + 0.1 × how square the man is − 0.01 × closing speed + the carrier's ratings − the tackler's tackling and awareness (and the two bodies, for the truck and the stiff-arm), then × how well it was timed. One roll when the move starts, and a beaten man is out of the play for 0.9 to 2.4 seconds from that moment. Measured, it barely moves with the things it could depend on:

| juke sent, beats its man | | |
| --- | --- | --- |
| the man square on / off his line | 45% | 38% |
| closing under 4 yd/s / 8 and over | 32% | 43% |
| contact under 150 ms away / 400 ms and more | 32% | 42% |
| help behind the man / open field | 43% | 35% |
| a light back / a heavy back | 39% | 40% |
| (truck) a light back / a heavy back | 32% | 54% |

## Against real football (from my own knowledge, no source cited)

- About one tackle try in ten is missed (10 to 12%); a team misses about 6 to 8 a game, 12 to 16 for both.
- A runner forces a missed or broken tackle about 0.15 to 0.20 times a touch on average, 0.30 to 0.35 for the best.
- **The engine with every switch off: 41 broken tackles a game over 96 touches, 0.43 a touch.** Two to three times real football before any chooser. (The 14% of single tries missed is close to real; a carrier meets more tries a touch, and the old chooser's moves add theirs.)
- With carriers choosing by expected points: 77 a game, 0.80 a touch.

## The mechanism that was wrong

**In football a move is how the runner contests the tackle: the juke, the spin or the lowered shoulder is his try at making this man miss. If the man is not fooled, he has a runner who has given up his line, squared up in front of him. In the engine the move was an extra contest in front of the ordinary one**: the move's roll already weighs both men, and when the man won it the tackle was then rolled again from scratch with every one of its own ways to fail, and a juke's hop took the carrier out of his reach besides. So a move could only add: its 40% on top of nearly all of the 14 to 20% he had anyway.

**The fix** (`moves.heldMan`): one contest. The man who held the move goes with the hop, and his tackle holds while the carrier is exposed. With it on (24 forked games):

| held move | the man makes the tackle: with it / no move | his try is broken anyway | yards from there: with it / no move | points: with it / no move |
| --- | --- | --- | --- | --- |
| juke | 54% / 45% | 2% / 18% | 4.33 / 5.64 | 0.359 / 0.528 |
| spin | 73% / 54% | 0.3% / 21% | 3.38 / 5.14 | 0.303 / 0.532 |
| stiff-arm | 64% / 50% | 1% / 19% | 4.33 / 5.34 | 0.349 / 0.470 |
| truck | 70% / 54% | 0.6% / 21% | 3.75 / 5.18 | 0.271 / 0.440 |

(The 1 to 2% left is a guess: the try that failed came after the exposed window had run out. Not traced.) A held juke now costs 0.17 points, not 0.02.

## The table under it (`moves.ai.ev.heldMan`)

Fitted as the other one (120 forked league games of one league, 27,213 decisions, 22,031 recovered, after two rounds to settle), checked on 120 games of another league played with it: predicted +0.039 points a decision, measured +0.045 ± 0.005; where it moves, +0.064 against +0.073 ± 0.008. A kind over all cells:

| kind | whole value over no move | a win is worth | held costs |
| --- | --- | --- | --- |
| juke | +0.001 ± 0.007 | 0.30 | 0.20 |
| spin | −0.023 ± 0.006 | 0.37 | 0.27 |
| stiff-arm | +0.011 ± 0.006 | 0.40 | 0.23 |
| truck | +0.001 ± 0.006 | 0.38 | 0.24 |
| hurdle | −0.016 ± 0.007 | 0.40 | 0.28 |

- **A move planned on an average contact is now worth nothing** (it was +0.00 to +0.06): it pays for the right man in the right spot. No move is the choice on 39% of decisions (21% before).
- One back on one man, head on (expected points over no move, computed from the engine): with help behind, a 185 lb back jukes a corner (+0.063) and a 215 lb back trucks him (+0.030, his juke +0.004); on a linebacker with help behind every move of a 215 lb back is within 0.03 of nothing; in the open field a 185 lb back hurdles or jukes and a 260 lb back trucks (+0.29 on a corner, +0.19 on a linebacker).
- With no rule, a back with jumping 80 or more hurdles a linebacker with help behind (+0.031; jumping 20: −0.049).

## What the league does (48 games, 32 teams, seed 7)

| a game, both teams | all off | `ai.ev` only (#541) | `heldMan` only | both |
| --- | --- | --- | --- | --- |
| points | 39.4 | 51.9 | 38.4 | 45.6 |
| yards a carry | 3.62 | 4.47 | 3.59 | 3.93 |
| yards a catch | 11.83 | 13.53 | 11.58 | 13.06 |
| broken tackles | 41.0 | 77.1 | 38.9 | 62.1 |
| a touch | 0.43 | 0.79 | 0.40 | 0.63 |
| snaps ending in a lost fumble | 1.1 | 1.3 | 1.1 | 1.3 |
| moves sent | 24.6 | 113.7 | 23.9 | 86.0 |
| juke / spin / stiff-arm / truck / hurdle | 6.6 / 2.3 / 3.8 / 11.5 / 0.4 | 61.5 / 0.3 / 39.7 / 9.3 / 2.9 | 6.6 / 2.0 / 3.8 / 11.3 / 0.3 | 29.6 / 0.2 / 24.7 / 25.9 / 5.6 |

Both on, by the carrier's weight (moves per 100 touches) and by jumping third:

| | yards a carry | broken tackles a touch | juke | stiff-arm | truck | hurdle |
| --- | --- | --- | --- | --- | --- | --- |
| light (under 205 lb) | 3.67 | 0.62 | 61 | 27 | 10 | 11.1 |
| middle | 4.05 | 0.59 | 24 | 19 | 29 | 2.6 |
| heavy (230 lb and up) | 3.21 | 0.80 | 5 | 42 | 45 | 7.5 |

Hurdles per 100 touches by jumping third (low / middle / high): 3.1 / 5.0 / 9.0 (all off: 0.1 / 0.6 / 0.5).

- **Bodies now pick the move clearly**: light backs juke (61 per 100 touches against 5 for heavy backs), heavy backs truck (45 against 10) and stiff-arm; the best jumpers hurdle three times as often as the worst.
- **It is about half of the way back**: 86 moves a game (114 with `ai.ev` alone, 25 with everything off), 62 broken tackles (77, 41), 45.6 points (51.9, 39.4).

### The hurdle rule (24 games each, both on)

| rule | hurdles a game | won | rule points a game | hurdles per 100 touches, by jumping third |
| --- | --- | --- | --- | --- |
| none (48 games) | 5.6 | 2.6 | 0 | 3.1 / 5.0 / 9.0 |
| +1 a hurdle | 76.5 | 30.9 | 79.0 | 78 / 78 / 80 |
| +1 a hurdle and a broken tackle | 73.1 | 30.8 | 35.6 | 73 / 71 / 77 |

- **A rule that pays for a hurdle still makes everybody hurdle, whatever his jumping.** That is what expected points say under these physics: a hurdle sent beats its man about 40% of the time for the worst third of jumpers as for the best (won 38% / 41% / 43% by third), so with the point in a hurdle is worth +0.18 (jumping 20, help behind) to +0.73 points over no move. Jumping does not decide it because jumping barely moves a hurdle's odds across the league's real range of jumpers (53 to 99).

## What is left, not done

- **A move still beats its man about 40% of the time**, and that barely depends on closing speed, space, the time he has or (but for the truck and the stiff-arm) his body. Real football's whole evasion, moves included, makes about one try in ten miss. This is the bigger half of what is left, and it is the moves' own odds (`moves.moves[kind].base` and its terms). It was not touched: there is no measure of it in hand but my memory of league figures, and setting it until 86 becomes 25 would be tuning to a count. It wants J's decision on a source for "how often does a juke work".
- **A beaten man is out of the play from the moment the move starts** (0.9 to 2.4 s), wherever he was. Not changed.
- **The spin** is still never ahead of the juke but in one cell (an agile back in the open field: +0.427 against +0.365).
- Broken tackles with everything off (0.43 a touch) are two to three times real football before any of this.

## Unedited tests with both switches on (scratch copy)

The thirteen files of [carrier_by_expected_points](carrier_by_expected_points.md): 9 files pass whole, 139 of 145 tests. Failing:

- `boxScore` bands: yards a pass attempt 8.57, band 6 to 8 (8.55 with `ai.ev` alone).
- `counterMatrix` dig drop-backs against the sink: dig-corner 0.380, must be under the lowest other call's 0.109.
- `counterMatrix` runs against the run blitz: −0.0341, must be under −0.0598.
- `next_rf_fits` "one safety fills…": its fixture finds no tick to test (not traced).
- `test/game/difficulty` "run: yards per carry fall as the Running game level rises": two neighbouring levels cross, 5.55 against 5.17. And "defending: their offense gains more as your level rises": 6.247 against 6.320. Both pass with either switch alone; not traced (a guess: neighbouring levels are close, and the test's own note says so).

`body`, `tuning`, `spotForwardProgress`, `next/bc_reach`, `next/bc_stumble`, `next/tkTrip`, `test/game/truck`, `carrier_moves` and `run_precision_engine` pass.
