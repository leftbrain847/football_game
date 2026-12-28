# A move at contact: what it physically is (2026-12-27, 28)

Why this was looked at: with carriers choosing by expected points (`moves.ai.ev`, [carrier_by_expected_points](carrier_by_expected_points.md)) an honest chooser moved at nearly every contact: 114 moves a game against 25, 77 broken tackles against 41, 12.5 points a game more. So a move was nearly free in the engine's physics. This file is the diagnosis, the mechanisms changed, the one calibration, and what is left.

- **What changed** (engine `moves.contact`, **ships off**, to be switched on in the same re-pin as `moves.ai.ev`). Four things football has and the engine did not, and one number:
  1. **One contest.** The man who held a move has the carrier: no second tackle roll for him to lose.
  2. **A move takes time.** A juke is worth the share of its hop he has made when the man arrives.
  3. **Speed counts for the man it belongs to.** In a collision the carrier's speed at the man is for him and the tackler's against him; a man got around at full speed could not change direction.
  4. **A man is beaten when it happens, and comes back by his own legs.** Not from the moment the move starts, for a fixed time.
  5. **One calibration** (`moves.contact.baseShift`, −0.34 on every kind's base), set in a one-on-one drill against real-football figures.
- **Off, every game is bit for bit what it was** (the LONG pins, 21 of 21). It changes a person's moves too, and the old chooser's, so it has its own switch.
- **The chooser's table has a second copy measured under it** (`moves.ai.ev.contact`), read while it is on.
- **Where it lands (48 league games, both switches on):** 35.2 points a game (everything off 39.4), 29.7 moves (24.6), 35.4 broken tackles (41.0). With `moves.ai.ev` alone it was 51.9, 113.7 and 77.1.

## The diagnosis, per contact (switch off)

Forked league games (`test/league/move_ev_measure.ts`): at every point where an engine carrier decides on a closing tackler, the snap is replayed on the same seed with no move and with each kind forced. 40 games played with `moves.ai.ev` off (7,750 decisions with the carrier recovered) and 40 with it on (7,711): the same picture in both, the first shown.

**With no move**, the man he decided on makes the tackle on 40% of these snaps, and his try is missed, clipped off or broken on 14% (the rest: somebody else gets there, or the carrier is out of bounds or in). So of the tries that man gets, **26% fail** (14 of 54). A tackle of some man is broken on 27% of the snaps before the whistle.

**A move sent beats its man 35 to 42% of the time**: juke 42%, spin 35%, stiff-arm 40%, truck 41%, hurdle 39%.

**A move that is held changes almost nothing** (the same snaps with the move and without):

| held move | the man makes the tackle: with it / no move | his try is broken anyway: with it / no move | yards from there: with it / no move | points: with it / no move |
| --- | --- | --- | --- | --- |
| juke | 40% / 49% | 13% / 20% | 4.95 / 5.07 | 0.457 / 0.476 |
| spin | 60% / 52% | 13% / 22% | 3.55 / 4.82 | 0.269 / 0.444 |
| stiff-arm | 56% / 51% | 15% / 19% | 4.35 / 4.77 | 0.304 / 0.362 |
| truck | 59% / 51% | 13% / 20% | 4.14 / 4.98 | 0.260 / 0.366 |
| hurdle | 57% / 53% | 15% / 23% | 4.07 / 4.82 | 0.317 / 0.456 |

**Where the 40% comes from** (`moveChance`): the move's base (0.40 to 0.50) + 0.1 × how square the man is − 0.01 × closing speed + the carrier's ratings − the tackler's tackling and awareness (and the two bodies, for the truck and the stiff-arm), then × how well it was timed. One roll when the move starts, and a beaten man is out of the play for 0.9 to 2.4 seconds from that moment. Measured, it barely moved with the things it should depend on, and some went the wrong way:

| a move sent, beats its man | juke | spin | stiff-arm | truck | hurdle |
| --- | --- | --- | --- | --- | --- |
| contact under 100 ms away when he decides | 28% | 40% | 45% | 45% | 26% |
| 200 to 350 ms | 43% | 38% | 44% | 48% | 50% |
| the man behind him (running him down) | 34% | 35% | 55% | 47% | 23% |
| the man square in front | 46% | 36% | 34% | 41% | 47% |
| closing at under 4 yd/s | 32% | 34% | 50% | 44% | 20% |
| closing at 11 yd/s and over | 42% | 36% | 41% | 47% | 49% |

A juke pressed with the man a tenth of a second away still beat him 28% of the time; a back ran over a man who was chasing him from behind 47% of the time.

## Against real football

The anchors (seasons and definitions differ between them, so they are a mark to stand near, not a pin):

- Backs force a missed tackle about once in 6.6 carries on average, 0.15 a carry; the best once in 2.9, 0.34 (PFF, "Running Back Breakdown: Forcing Missed Tackles", pff.com/news/running-back-breakdown-forcing-missed-tackles). The 2021 leader 0.310 an attempt, good backs about 0.20 (PFF, pff.com/news/nfl-most-elusive-running-backs-2021-season).
- A team misses about 11.9 to 13% of its tackle tries (nfl.com's 2024 tackling-metrics ranking; an si.com piece on the Giants), about 7.2 a team a game (an si.com piece on the Packers), 14 a game for both.
- **The engine with every switch off: 41 broken tackles a game over 96 touches, 0.43 a touch; 26% of a tackler's tries fail before any move.** Two to three times real football before any chooser.

## The mechanisms

Each is "in football this happens, in the engine it did not".

**1. One contest.** In football a move is how the runner contests the tackle: the juke, the spin or the lowered shoulder is his try at making this man miss. If the man is not fooled, he has a runner who has given up his line, squared up in front of him. In the engine the move was an extra contest in front of the ordinary one: the move's roll already weighs both men, and when the man won it the tackle was then rolled again from scratch with every one of its own ways to fail (a miss, a glancing hit, a hold torn out of, a man run through), and a juke's hop took the carrier out of his reach besides. On: the man who held the move goes with the hop, and his tackle holds while the carrier is exposed.

**2. A move takes time.** In football a juke started with the man already on you has gone nowhere when he arrives. In the engine a juke is a 1.75-yard hop that takes a quarter of a second (50 ms planted, 200 ms across), and its odds did not know it: the only cost of a late one was the window's fade (half odds at contact). On: the juke's chance is times the share of the hop made when the man arrives (`hopShare`: the hop's own shape, no new number). The moves made at the hit (spin, stiff-arm, truck) and the hurdle keep their windows. The carrier's estimate counts it too (`planShare`): a man first seen a tenth of a second away leaves no juke.

**3. Speed counts for the man it belongs to.** In football a collision is won by what each man brings into it, and a tackler flying in cannot change direction while one who has broken down can. In the engine the carrier's speed helped his truck and stiff-arm whichever way he was running (so a man run down from behind was run over), and the tackler's own speed was nowhere but a slight penalty on "closing speed", which counts the carrier's own speed against him. On: each man's speed is the share of his top speed he carries at the other (`into`), weighed by the one number the engine already had for speed in a collision (`body.moves.momentum`, 0.1). For the truck and the stiff-arm the carrier's is for him and the tackler's against him. For the juke, the spin and the hurdle the tackler's is for the carrier. `perClosingYdsPerS` is not read: the time a fast closer leaves is the hop's share.

**4. Beaten when it happens, back by his own legs.** In football a man run past at full speed is out of the play for a second; one who had broken down and was sidestepped turns and is back. In the engine a beaten man was out from the moment the move started, for the move's own fixed time (0.9 to 2.4 s) whoever he was. On: his time out starts when the two meet (or when the move ends, if they never do); until then he is only kept off the carrier. A man knocked down or shoved off (truck, stiff-arm) is out for the move's `beatMs` from the hit, which is what that number describes. A man got around is out for as long as his own acceleration takes to kill the speed he went by at (his speed ÷ his `accel`: a linebacker at 8 yd/s, 1.1 s; at 3 yd/s, 0.4 s), and never less than any missed tackle (`yac.tackle.missStunMs`, 350 ms). No new number.

What the same forks show with the switch on, as shipped (120 league games):

| a move sent, beats its man (points against no move, every decision) | juke | spin | stiff-arm | truck | hurdle |
| --- | --- | --- | --- | --- | --- |
| all 22,515 decisions | 21% (−0.032) | 19% (−0.060) | 6% (−0.059) | 13% (−0.060) | 17% (−0.054) |
| contact under 100 ms away | 1% (−0.073) | 16% (−0.033) | 7% | 13% | 10% |
| 200 to 350 ms | 25% (+0.001) | 22% | 6% | 16% | 21% |
| the man behind him | 11% | 12% | 9% | 7% | 5% |
| the man square in front | 26% | 22% | 6% | 17% | 23% |
| closing at under 4 yd/s | 9% | 11% | 8% | 8% | 5% |
| closing at 11 yd/s and over | 25% (+0.011) | 23% | 6% | 17% | 24% |
| light back (under 205 lb) / heavy (230 and over) | 20% / 17% | 19% / 17% | 5% / 9% | 7% / 19% | 16% / 13% |

With no move the man makes the tackle on 39% of these snaps and his try fails on 14% (27% of his tries). A held move now costs what it should: after a held juke the man makes the tackle 59% of the time against 49% with no move, his tackle is broken anyway 1.2% of the time (it was 13%), and the snap is worth 0.271 points against 0.408.

## The drill, and the one calibration

`test/league/move_drill_measure.ts`: one carrier, one tackler, nobody else, under the league's engine settings. The tackler stands 6 to 10 yards off, up to 75° off the carrier's heading (spread as the league's own decisions are: 30 in a hundred square on, 30 near it, 23 off his line, 17 from the side; the 13 in a hundred made on a man running him down from behind are left out, because a man set behind a back at speed mostly never reaches him), running to cut him off at 5 to 95% of his speed (in the league's decisions a tackler carries 0.12 of his top speed at the carrier at the low tenth, 0.47 in the middle, 0.92 at the high tenth). The carrier is made to use one kind, timed and sided as the league's carriers do it, or none. Scored as the sources count: **did the first man to reach him miss** (a try where the two never met is left out). The men are read off a generated league (seed 4242): the average of its 64 starting backs (212 lb, agility 83, elusiveness 78, strength 62, jumping 83) against each position's average starter, mixed as the league's decisions are (linebacker 44%, corner 25%, lineman 17%, safety 14%). 400 tries a position; a figure is good to about ±0.015.

| the average back on the average tackler: first try missed (got away) | no move | juke | spin | stiff-arm | truck | hurdle |
| --- | --- | --- | --- | --- | --- | --- |
| switch off | 0.44 (0.31) | 0.81 (0.70) | 0.69 (0.59) | 0.62 (0.53) | 0.53 (0.45) | 0.68 (0.56) |
| on, the four mechanisms, no calibration | 0.44 (0.31) | 0.66 (0.60) | 0.69 (0.64) | 0.29 (0.27) | 0.31 (0.30) | 0.57 (0.53) |
| on, as shipped (`baseShift` −0.34) | 0.44 (0.31) | 0.43 (0.38) | 0.39 (0.36) | 0.10 (0.09) | 0.10 (0.09) | 0.32 (0.29) |

**The anchor could not be the sourced 0.15 itself, and why.** The instruction was to set the base so the average back on the average tackler sits at the sourced rate. In this drill the average tackler misses the average back **44% of the time with no move at all** (linebacker 35%, corner 67%, lineman 27%, safety 54%): the engine's tackle contest is itself three times the sourced figure in the open field (and 26% in league games, twice it). A move set to beat its man 15% of the time, when doing nothing gets by him 44% of the time, would be a move that makes the runner easier to tackle than running at the man; the shift it takes is past −0.7 (at −0.7: juke 0.17, spin 0.08, hurdle 0.08, at the moves' floors), and no carrier choosing by points would ever make one. So the sourced figures are applied as the sources relate them: **an average back forces about as many missed tackles (0.15 a carry) as tacklers miss anyway (12 to 13% of tries), and the best forces about 0.2 a carry more than the average**. The calibration: the average back, with the kind that serves him best, makes the average tackler miss as often as that tackler misses with no move. When the tackle contest itself is brought to the sourced rate, the same rule lands the moves on the sourced numbers; that is not done here (see "what is left").

**One number, on every kind, and what that does to the collisions.** −0.34 puts the juke (the average back's best kind) at 0.43 against 0.44. It is added to all five bases. The truck and the stiff-arm were already under the mark in the drill before it (0.29 to 0.31) and end at 0.10, a floor: in this drill a collision now makes the average tackler miss far less often than running at him does. Shifting only the juke, the spin and the hurdle was built and measured and is not shipped: the drill then looks right (truck 0.31, stiff-arm 0.29) but the league does not. In league games a truck sent then beats its man 41% of the time and a stiff-arm 29%, where that man's try fails 27% of the time with no move, the chooser trucks or stiff-arms on 76 of 96 touches (82.5 moves a game: truck 48.0, stiff-arm 28.0, juke 6.2), and broken tackles go to 51.8 a game and points to 43.9, both further from real football than everything off. So the drill understates collisions (its carrier always runs at 7.5 yd/s into a man who has a cut-off angle; in league play much of the trucking is on corners and on men who have nearly stopped), and the league's own forks say the collisions needed to come down too. One shift on all five is the plain reading of "one calibration" and leaves the league sane; **its known cost is that the truck and the stiff-arm are now weaker than football has them** (league forks: truck beats 13% when sent, stiff-arm 6%; 19% for a heavy back's truck). Putting them right needs a collision measure of their own, which is in "what is left".

**The drill's own make-up moves the number.** With the tackler only ever in front (within 2.5 yards of the carrier's line) no move gets by him 0.33 of the time and the same rule gives a shift of about −0.53 (measured before the tackler's speed was set to the league's). The league's spread of angles was used because it is the league's.

**The spread is kept** (same drill, as shipped; first try missed):

| | juke | spin | stiff-arm | truck | hurdle |
| --- | --- | --- | --- | --- | --- |
| 185 lb / 212 lb / 240 lb, the average back's ratings | 0.43 / 0.43 / 0.44 | 0.39 / 0.39 / 0.40 | 0.08 / 0.10 / 0.11 | 0.08 / 0.10 / 0.13 | 0.33 / 0.32 / 0.32 |
| the rating that carries it at 50 / 70 / 85 / 99 | 0.20 / 0.37 / 0.46 / 0.55 | 0.13 / 0.29 / 0.43 / 0.52 | 0.08 / 0.11 / 0.15 / 0.20 | 0.09 / 0.11 / 0.15 / 0.21 | 0.17 / 0.26 / 0.34 / 0.39 |
| the league's best back at it / the 10th of 64 / the median / the worst | 0.61 / 0.52 / 0.43 / 0.32 | 0.57 / 0.47 / 0.37 / 0.22 | 0.18 / 0.10 / 0.10 / 0.10 | not run (see below) | not run |

(Ratings: agility and elusiveness together for the juke and the spin, strength for the stiff-arm and the truck, jumping for the hurdle.) **The best back's juke makes the first man miss 0.61 of the time against the average back's 0.43: 0.18 more, where the sources put the best 0.16 to 0.19 a carry above the average.** In ratio it is 1.4 times, where the sources say 2.1 to 2.3 times: the engine's floor (the tackle contest) is too high for the ratio to come out, and the rating weights were not widened to force it. The juke, the spin and the hurdle keep their spread. **The truck and the stiff-arm do not: at the floor, weight and strength move them by 0.05 to 0.12 where they moved them by 0.19 to 0.27 before the shift** (best back's stiff-arm 0.18 against a median of 0.10, and the 10th and the worst both at the floor). That is flattening, which the instruction said not to do, and it is the same cost as above. The best-back rows for the truck and the hurdle were cut off when the run was stopped for time.

## The spin

In football a spin is for a man who has squared up and committed, with contact made or about to be: the runner turns off the hit, back against the man's momentum. It is the move for when there is no time or room left for a cut.

- **What the engine gives it**: it is made at the hit (window 0 to 350 ms, where the juke's is 150 to 500), and with this switch on a juke needs its quarter second and a spin does not, and a man coming fast is easier to spin off (mechanism 3). In the forks, with contact under a tenth of a second away, a juke beats its man 1% of the time and a spin 16% (points against no move: −0.073 and −0.033), so the spin is now the better of the two when the man is seen late. It is still worth less than no move in every cell measured, so engine carriers spin about once a game (1.1). That is what the measure says, not a number set for it.
- **What the engine has and its carriers ignore**: a carrier wrapped by one man can still spin, truck or stiff-arm at a quarter of the odds (`next.tk.grip.moves`). A person can; an engine-run carrier decides on a man once, before contact, and never fights a hold with a move. Not built here: it is a second decision with its own measure.

## The table under it (`moves.ai.ev.contact`)

Twelve cells a kind, measured as the first table was (see [carrier_by_expected_points](carrier_by_expected_points.md)) with the switch on: two rounds to settle, then 120 games of league seed 4242 (23,295 decisions, 22,515 recovered). Checked on 120 games of another league (seed 2027) that the fit never saw: choosing by the table was predicted to be worth +0.0041 points a decision and measured **+0.0002 ± 0.0030**; on the 21% of decisions where it moves, predicted +0.020 and measured +0.001 ± 0.014. So under this switch the chooser's moves are, measured, worth nothing either way: it moves where the table says a move about breaks even, and it does. No move is the choice on 79% of decisions.

## What the league does (48 games, 32 teams, seed 7)

| | points | yards a carry | broken tackles | moves | juke | spin | stiff-arm | truck | hurdle |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| everything off | 39.4 | 3.62 | 41.0 | 24.6 | 6.6 | 2.3 | 3.8 | 11.5 | 0.4 |
| `moves.ai.ev` only | 51.9 | 4.47 | 77.1 | 113.7 | 61.5 | 0.3 | 39.7 | 9.3 | 2.9 |
| `moves.contact` only | 35.0 | 3.41 | 30.4 | 4.5 | 1.5 | 0.6 | 0.4 | 1.8 | 0.1 |
| both | 35.2 | 3.55 | 35.4 | 29.7 | 19.3 | 1.1 | 0.6 | 8.5 | 0.1 |

Per game, both teams. 35.4 broken tackles a game is 0.37 a touch, against real football's 14 a game: the moves are no longer what drives it (contact only, with 4.5 moves a game, still has 30.4).

By weight, both on, per 100 touches: light backs (under 205 lb) juke 5.1, spin 2.3, truck 0.6 (3.30 yards a carry, 0.29 broken tackles a touch); middle juke 29.3, truck 9.9 (3.67, 0.36); heavy (230 and over) juke 11.5, truck 18.1 (2.52, 0.51). Hurdles by jumping third, per 100 touches: 0.1 / 0.1 / 0.3.

Contact only, the old chooser makes 4.5 moves a game where it made 24.6: its rule is "move when the odds are over a mark", and the odds are now under its mark nearly always. That chooser was not retuned.

### The hurdle rule (24 games each, both on)

| a hurdle is worth a point when | hurdles a game | by jumping third, per 100 touches (won) | points from the rule | points a game |
| --- | --- | --- | --- | --- |
| it is tried | 77.0 | 76.9 (16%) / 81.4 (17%) / 81.7 (23%) | 79.8 | 112.8 |
| it beats its man | 63.8 | 55.9 (16%) / 70.5 (19%) / 73.6 (24%) | 17.8 | 52.1 |

With no rule, 0.1 a game. The carriers hurdle because the points say to, more the better they jump.

## What a person playing will feel (with the switch on)

- **Timing matters more, and a late juke fails.** A juke pressed with the man already on him has made none of its hop and beats nobody; pressed a quarter second earlier it is worth what it was, less the calibration.
- **Every move beats its man less often.** In the person-control test (ratings near neutral, cue followed): a truck beats its man 8% of the time (the test wants over 20%), a stick spin 18% (wants over 20%), a big back trucking a corner 56% (wants 65%). The truck is the one that will feel wrong: [truck](truck.md) says a neutral back beats a neutral safety about half the time, and with this on he does not.
- **A move that fails gets him tackled.** The man who was not fooled has him; there is no second chance to slip that man.
- **A man beaten at speed stays beaten longer; one who had slowed down is back sooner.**

## What is left, not done

- **The tackle contest itself.** With no move a tackler's try fails 27% of the time in league games (44% in the open-field drill) against 12 to 13% in football, and that is now nearly all of the 35 broken tackles a game. Corners miss 67% in the drill. Until this is brought down, moves cannot sit at the sourced 0.15 and be worth making. This is the next piece, and it is engine-wide (it moves every score).
- **The truck and the stiff-arm** are under where football has them and nearly flat across bodies (above). They need their own measure: a collision drill with the league's own speeds and matchups, not the cut-off drill here. A guess, not measured: a shift of about −0.15 for them would put a truck near the no-move rate in league play.
- **The old chooser** nearly stops moving with this on alone. It is replaced by `moves.ai.ev` in the same switch-on, so it was left.
- **A carrier in a hold never fights it with a move** (the spin section).
- **A second move chained onto a first** drops the first man's pending time out (he is released at once). Rare; not measured.

## Unedited tests with both switches on (scratch copy)

13 files, 145 tests: 138 pass, 7 fail, none edited.

- `engine/test/boxScore.test.ts`: runs for a loss 16.75% (band: at most 16). Every other band is in (yards a carry 4.83, yards an attempt 7.20).
- `engine/test/next_rf_fits.test.ts`, two: "linebackers never cross" (3 where it wants over 6) and "one safety fills" (the snap it looks for is not found). Both read a fixed seed's snaps, which play out differently.
- `test/game/carrier_moves.test.ts`, three: gesture truck beats 7.8% (wants over 20%); juke 29 beats (wants over 30); stick spin 18.3% (wants over 20%).
- `test/game/truck.test.ts`: a big back trucking a corner wins 56% (wants 65%).
- `test/game/difficulty.test.ts` passes on this head. On an earlier head of this branch two of its cases failed, and the trace is: over 6 seeds of 300 snaps, neighbouring easy levels differ by 1.3 to 1.6 times the spread between seeds (run steps −2.04, −1.13, −0.58, −0.67 points with spreads 0.80, 0.48, 0.42, 0.30; one seed of six crosses), so a crossing on one seed is the sample, reshuffled by any change in how carriers play. Measured spread; that it is sampling and not a mechanism is an inference.

The four person-control failures are the calibration, said plainly: these tests hold a person's moves at the old odds, and with this on the odds are lower. They are for the owner to re-set or not when the switch goes on; none was touched.
