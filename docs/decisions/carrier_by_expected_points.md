# The carrier chooses by expected points

J, 2026-12-26: "epa drives player and coach behavior", and on the hurdle rule: "NO I DONT WANT YOU SPAMMING HURDLES BECAUSE IT GREENLIGHTS A TEST I CREATED - THE TEST SHOULD GO GREEN BECAUSE EPA DEMANDS IT".

- **What it is** (engine `moves.ai.ev`, `sim/aiMoves.ts` `evChoice`, `sim/moveRules.ts`; **ships off** until its re-pin). An engine-run carrier deciding on a closing tackler takes the option worth the most expected points among no move (0) and each kind (juke, spin, stiff-arm, truck, hurdle). A tie goes to the earlier option, no move first. No roll is spent on the choice, only on his timing.
- **The switch changes the choice and nothing else** (2026-12-27, below): no move's odds, no tackle, no spot. A person's moves, a league's physics dials, a difficulty level, the tutorial and the drills play exactly as with it off.
- **A planned move ends one of three ways**, and a kind is worth their odds × what each was measured to be worth against no move:
  - **he beats the man**: the same odds a person's move gets (`moveChance`: both men's ratings and bodies, the angle) × the cell's `hit` × the share of the move his stamina covers now. Worth the cell's `gain`.
  - **he sends it and is held**: the rest of the cell's `sent`. Costs `held`.
  - **it is never sent** (the man, or somebody else, gets there first): worth nothing, as no move.
  - **Still recovering from his last move when the man arrives** (the cooldown): nothing can be sent, every kind is worth 0, he takes the hit.
- **The cell: who is carrying and where.** What a win and a held move are worth is measured apart for twelve cells a kind (`moves.ai.ev.value[kind]`, `evCellOf`): the carrier's weight class (light under 205 lb, heavy 230 lb and up, middle between: `weightCutsLb`), open field behind the man or help (the nearest other defender ahead of him 10 yards or more away: `openYds`), the man square on or off his line (`squareOn`). So a truck by a heavy back differs from a light back's in what it is worth as well as in its odds.
- **What the rules pay** (`rulePay`): for each house rule in order, the chance it fires at the whistle, weighed over the same three outcomes, × its points (`offensePoints` +, `defensePoints` −), less the same with no move. First match, as the series scores it. A move never sent earns no "a hurdle". A tackle is broken for sure when he beats the man; when he is sent and held, with chance `brokeHeld` (0.23, measured on the held branches); with no move sent, `brokeAnyway` (0.38, measured on the no-move branches).
- **What he can know when he decides.** The play keeps what has happened so far from its own events, tick by tick (`PlayState.soFar`, only with the switch on), read the way the series reads them at the whistle.
  - His to decide: `move` (the kind he gets off, or one already sent this play by anybody: a rule pays once a play) and `brokenTackle` (settled if any tackle has been broken this play, a plain miss and a glance included).
  - Settled: a scramble, a forward or backward pass, a catch and who made it and whether behind the line, a lateral thrown and caught; down, distance, field position, a designed run, who is carrying, yards already gained.
  - Still open: how the play ends (a touchdown, out of bounds, the final gain, a fumble, the tackler) and, where engine carriers may lateral, a lateral that hasn't happened.
  - **A rule that still could fire but hangs on an open condition stops the count**: he can't know whether it will take the play from the rules after it, so neither it nor any later rule pays him. A rule that can no longer fire is passed over.
- **The old chooser stays behind the switch**, to the bit (`attempt`, `lean`, the record shift, the old `moves.ai.value`). On, none of those are read, and his own record is not added (its EPA already holds what the rules paid).

## 2026-12-27: the physics layer is gone, and why

The first version (#536) came with a physics layer that switched on with the chooser (`moves.ai.ev.physics`). Switched on, bodies stopped mattering (a 260 lb back gained 0.08 yards a carry more than a 185 lb one; 1.85 before), and three moves vanished. What each of its values was, checked against how it was set:

| value in the layer | old → new | how it was set | verdict |
| --- | --- | --- | --- |
| fall forward of any tackled carrier (`yac.tackle.fallForwardYds`) | −0.2 → 1.3 | raised until yards a carry came back to 4.2 after broken tackles were cut | a compensator for a count. With the cap (`maxFallYds` 1.75) left alone, every carrier going upfield at 3 yd/s sat at the cap whatever he weighed. Removed. |
| a tackle that only clips him (`next.bc.stumble.glance`, `glanceBehind`) | 0.16 / 0.14 → 0.03 / 0.03 | cut until broken tackles a game fell into 12 to 20 | tuned to a count, not measured. Removed. |
| a tackle with no move (`chancePerTick`, `maxChance`, `fromBehindFactor`) | 0.95 / 0.97 / 0.70 → 0.97 / 0.99 / 0.85 | the same | the same. Removed. |
| a move's odds on a neutral man (`base`), every kind | −0.25 flat | cut until moves a game fell | tuned to a count; a flat cut floors the men whose odds were low (a small back's truck at 0.03). Removed. |
| what a move costs (`speedKeep`, `failTackleFactor`, `exposedMs`, `fumbleFactor`) | each made costlier | raised until "no move" was the best choice on most contacts | tuned to a count. Removed. |
| held and tackled: no fall forward (`heldFallYds` 0) | new | a rule, not a count; but it took a held man's mass and strength out of his spot | removed with the rest: a failed move's cost is a decision for its own change (below). |

- **None of the layer was justified by a measure of football inside the engine.** Each value was moved until a per-game count sat in a real-football range. Together they hid the body: with it on, 185 lb backs broke 0.03 tackles a carry (0.29 before) and 260 lb backs 0.08 (0.53) (the switch-on pass's measure, docs/decisions/switch_on_3.md on its branch).
- **So the layer is removed whole**, with `withEvPhysics` and the read in `sim/yac.ts`. Nothing is replaced, so nothing can be scaled wrong: a stated override (a glancing tackle at 1, a value set equal to the shipped default, a league's ×0.3 dial) is what plays (`test/league/move_ev_overrides.test.ts`). The difficulty layer cannot be counted twice either: it reads and writes the same numbers with the switch on or off (the same test).
- `evScaled` (config/game.ts) is still what the defenders' jump physics use (`withJumpPhysics`, #539). It now lets a stated 0 or 1 through. It still cannot tell a value stated equal to the old default from one nobody set: that is open for the jump physics.

## The table (shipped physics, 120 league games)

Paired counterfactuals (`test/league/move_ev_measure.ts`; `LONG=1 REPORT=1 GAMES=120 npx vitest run test/league/move_ev_measure.test.ts` prints it): league games played with the switch on; at every decision the snap is forked on the same seed into no move and each kind forced, each branch played to the whistle and scored in EPA. 120 games, 29,645 decisions, 23,201 with the carrier recovered. The games were played with a table fitted the same way on 48 games (the state a carrier is in depends on what he chose before).

A kind over all cells:

| kind | sent | whole value over no move, points | a win is worth | held costs |
| --- | --- | --- | --- | --- |
| juke | 81% | +0.059 ± 0.007 | 0.32 | 0.08 |
| spin | 56% | +0.003 ± 0.007 | 0.39 | 0.20 |
| stiff-arm | 57% | +0.062 ± 0.007 | 0.48 | 0.14 |
| truck | 57% | +0.032 ± 0.007 | 0.40 | 0.18 |
| hurdle | 57% | +0.024 ± 0.007 | 0.40 | 0.18 |

By cell: a win's worth / what being held costs, and (the cell's whole measured value). Thin cells lean on the kind's own row (`SHRINK` in the harness: a cell's own wins count against 20 of the row's).

| carrier, field behind the man, the man | decisions | juke | spin | stiff-arm | truck | hurdle |
| --- | --- | --- | --- | --- | --- | --- |
| light, help, off line | 2,400 | 0.29 / 0.09 (+0.030) | 0.51 / 0.25 (+0.009) | 0.49 / 0.20 (+0.034) | 0.47 / 0.20 (+0.005) | 0.51 / 0.21 (+0.024) |
| light, help, square | 2,810 | 0.27 / 0.07 (+0.062) | 0.30 / 0.22 (-0.017) | 0.50 / 0.19 (+0.019) | 0.41 / 0.21 (+0.000) | 0.34 / 0.18 (+0.045) |
| light, open, off line | 900 | 0.58 / 0.18 (+0.079) | 0.82 / 0.29 (+0.071) | 0.81 / 0.25 (+0.155) | 0.81 / 0.31 (+0.044) | 0.86 / 0.29 (+0.033) |
| light, open, square | 351 | 0.77 / 0.02 (+0.286) | 0.92 / 0.28 (+0.124) | 0.72 / 0.16 (+0.115) | 0.87 / 0.20 (+0.140) | 0.69 / 0.25 (+0.093) |
| middle, help, off line | 4,678 | 0.23 / 0.08 (+0.021) | 0.33 / 0.20 (-0.011) | 0.52 / 0.14 (+0.056) | 0.37 / 0.19 (+0.009) | 0.37 / 0.18 (-0.000) |
| middle, help, square | 7,012 | 0.30 / 0.07 (+0.071) | 0.25 / 0.17 (-0.008) | 0.34 / 0.11 (+0.028) | 0.28 / 0.16 (+0.009) | 0.30 / 0.17 (+0.021) |
| middle, open, off line | 977 | 0.54 / 0.11 (+0.102) | 0.78 / 0.28 (+0.057) | 0.81 / 0.13 (+0.251) | 0.78 / 0.21 (+0.148) | 0.75 / 0.21 (+0.067) |
| middle, open, square | 353 | 0.61 / 0.00 (+0.215) | 0.64 / 0.29 (+0.013) | 0.68 / 0.20 (+0.097) | 0.75 / 0.21 (+0.223) | 0.63 / 0.27 (+0.080) |
| heavy, help, off line | 1,747 | 0.17 / 0.11 (-0.010) | 0.20 / 0.18 (-0.034) | 0.29 / 0.13 (+0.053) | 0.22 / 0.14 (+0.032) | 0.29 / 0.19 (-0.033) |
| heavy, help, square | 1,050 | 0.24 / 0.01 (+0.074) | 0.15 / 0.11 (-0.012) | 0.23 / 0.06 (+0.036) | 0.19 / 0.10 (+0.038) | 0.20 / 0.09 (+0.026) |
| heavy, open, off line | 734 | 0.47 / 0.13 (+0.100) | 0.62 / 0.19 (+0.091) | 0.62 / 0.03 (+0.288) | 0.58 / 0.15 (+0.201) | 0.56 / 0.11 (+0.082) |
| heavy, open, square | 189 | 0.49 / -0.06 (+0.251) | 0.61 / 0.03 (+0.233) | 0.65 / 0.01 (+0.273) | 0.63 / -0.03 (+0.380) | 0.47 / -0.06 (+0.250) |

- **A body changes what a move is worth, not only its odds.** A win with help behind is worth less to a heavy back than to a light one in every kind (truck 0.19 to 0.22 against 0.41 to 0.47): with no move he was going to fall forward or break the tackle anyway (a tackle is broken on 38% of no-move branches). A held move costs a heavy back less.
- **Open field is worth two to three times help behind**, for everybody.
- **Checked on 120 fresh games** (another league seed, played with this table): predicted +0.073 points a decision, measured +0.078 ± 0.005; on the decisions where it moves, predicted +0.093, measured +0.099 ± 0.007. A second fit on those games gave the same rows a kind within 0.05 (the stiff-arm's `sent` 0.64 against 0.57).

What it chooses, one back on one man, head on (expected points over no move; computed from the engine):

| back | on a corner, help behind | on a corner, open field | on a linebacker, help behind | on a linebacker, open field |
| --- | --- | --- | --- | --- |
| 185 lb | juke 0.070 (truck 0.049) | juke 0.280 (truck 0.169) | juke 0.070 (truck −0.015) | juke 0.280 (truck 0.042) |
| 215 lb | juke 0.078 (truck 0.058) | **truck 0.284** (juke 0.217) | juke 0.078 (truck 0.011) | juke 0.217 (truck 0.141) |
| 235 lb | juke 0.077 (truck 0.056) | **truck 0.315** | juke 0.077 (truck 0.022) | **truck 0.234** (juke 0.214) |
| 260 lb | juke 0.077 (truck 0.073) | **truck 0.358** | juke 0.077 (truck 0.040) | **truck 0.277** |

- **With help behind, the juke is still worth more than the truck for a 235 lb back** (0.077 against 0.056 on a corner). That is what was measured: a held juke costs 0.01 to 0.11 points in the heavy cells with help behind and is sent more often (81% against 57%). Not adjusted.
- **A hurdle is worth something for a jumper now**: on a linebacker with help behind −0.002 at jumping 20, +0.070 at 99; in the open field +0.028 and +0.214 (the juke there is +0.217).
- **The spin is the juke's lesser twin in the engine's physics**: lower odds on a neutral man (0.45 against 0.50), the same ratings, less speed kept, a longer cooldown, more stamina. No carrier and no spot has it ahead, measured (a back with 99 agility and elusiveness: spin 0.469, juke 0.487 in the open field). If spins should be seen, the spin needs something it does better; the chooser will find it.

## What the league does with it on (48 games, 32 teams, seed 7; shipped physics both columns)

| a game, both teams | off | on |
| --- | --- | --- |
| points | 39.4 | 51.9 |
| yards a carry | 3.62 | 4.47 |
| yards a catch | 11.83 | 13.53 |
| broken tackles | 41.0 | 77.1 |
| snaps ending in a lost fumble | 1.1 | 1.3 |
| moves sent | 24.6 | 113.7 |
| juke / spin / stiff-arm / truck / hurdle | 6.6 / 2.3 / 3.8 / 11.5 / 0.4 | 61.5 / 0.3 / 39.7 / 9.3 / 2.9 |

By the carrier's weight (moves per 100 touches):

| | yards a carry, off → on | broken tackles a touch, off → on | juke | stiff-arm | truck | hurdle |
| --- | --- | --- | --- | --- | --- | --- |
| light (under 205 lb) | 3.35 → 4.19 | 0.33 → 0.75 | 14 → 67 | 1 → 34 | 2 → 3 | 0.5 → 10.2 |
| middle | 3.71 → 4.57 | 0.39 → 0.76 | 5 → 72 | 4 → 39 | 11 → 8 | 0.5 → 0.4 |
| heavy (230 lb and up) | 3.28 → 4.21 | 0.71 → 0.96 | 3 → 27 | 8 → 56 | 29 → 27 | 0 → 0 |

- **Bodies decide which move**: heavy backs truck and stiff-arm, light backs juke and hurdle.
- **Everybody moves at nearly every contact he has recovered for** (114 moves a game against 25), and the league scores 12.5 points a game more. That is what the shipped physics pay: a move sent beats its man about 40% of the time, a win is worth 0.3 to 0.5 points, and being held costs 0.1 to 0.2, so planning one is worth +0.08 points a decision over taking the hit. The old chooser tried one on about a fifth of contacts and left that on the field.
- **Whether a failed move should cost more is a physics question with its own measure** (what a held juke costs in real football, in yards or points), not a number to move until 114 becomes 25. Not done here; the count is reported, not tuned.

## The hurdle rule (12 league games each, switch on)

| rule | hurdles a game | won | rule points a game | points a game | hurdles per 100 touches, by jumping third (low / middle / high) |
| --- | --- | --- | --- | --- | --- |
| none (48 games) | 2.9 | 1.5 | 0 | 51.9 | 0.6 / 2.7 / 5.5 |
| +1 a hurdle | 76.3 | 30.8 | 79.8 | 120.9 | 75 / 80 / 79 |
| +1 a hurdle and a broken tackle | 75.6 | 30.9 | 40.8 | 79.3 | 74 / 79 / 82 |
| +3 a hurdle and a broken tackle | 75.7 | 30.3 | 118.8 | 155.5 | 76 / 81 / 79 |

- **With no rule, jumping decides who hurdles** (0.6 / 2.7 / 5.5 per 100 touches by jumping third; light backs 10 per 100).
- **Any of these rules makes everybody hurdle.** A hurdle beats its man about 40% of the time and a held one costs under 0.2 points, so even a point for one that breaks a tackle is worth far more than it costs, for a poor jumper too. (Under the removed physics +1 for a hurdle and a broken tackle split the jumpers 11 / 20 / 49; that split came from the costs that were tuned.)

## Limits, said plainly

- Only points are valued. A rule whose outcome is a turnover, a penalty, a touchdown or a dead ball counts as 0 here (and still takes the play from later rules), so a rule that punishes a move with a turnover does not yet stop him.
- Rules that need the play's ending are not counted, and such a rule also hides the rules listed after it (he can't know whether it will take the play): "+6 for a hurdle on a touchdown" moves nobody yet.
- He decides only when a tackler closes, so he never hurdles in open field for the point; and he cannot see the score or the clock.
- The cells are weight class, open field and angle. Skill enters through his odds only: what a win is worth is not yet measured apart by, say, speed or the tackler's position. The thinnest cell (heavy, open field, square on) has 189 decisions.
- `brokeHeld` and `brokeAnyway` are one number each, whoever the men are.
- A move chained off another (Next gameplay) can be sent during the cooldown, which the recovered test ignores.
- The table belongs to these physics and this chooser: measure it again (the harness above) whenever a move's odds or costs change.
- **The dive for a line (`aiReach`) is not in this choice.** It is a fixed chance near a line; valuing it needs its own forked measurement. Not done.

## With the switch on, unedited tests (scratch copy, 2026-12-27)

Thirteen files of football behaviour run with the default flipped on and nothing else changed: `engine/test/body`, `boxScore`, `next_rf_fits`, `next/bc_reach`, `next/bc_stumble`, `next/tkTrip`, `counterMatrix`, `spotForwardProgress`, `tuning`; `test/game/truck`, `carrier_moves`, `run_precision_engine`, `difficulty`. Ten pass whole (141 of 145 tests). Four tests fail:

- `boxScore` "stays in its bands": yards a pass attempt 8.55, band 6 to 8. Receivers move at contact after the catch.
- `counterMatrix` "the dig-and-drag drop-backs have their answer in the sink": dig-corner against the sink 0.398 points, must be under the lowest other call's 0.223.
- `counterMatrix` "runs … lose against the run blitz": runs against the run blitz 0.0900, must be under 0.0885 (the lowest other call).
- `next_rf_fits` "one safety fills and one stays over the top": its search for a tick with the back short of the post's depth after the read finds none (a guess at why: the back is past that depth sooner; not traced).

All four come from carriers gaining more after contact, not from bodies. They are bands and matrices set on the old chooser's league: the re-pin's to re-measure, with J's OK.

## Pins that move when it is switched on

- `test/league/fingerprint.test.ts` and `test/league/stepper.test.ts` (`LONG=1`) pin every game: they move (not re-run on this version; four of five and one of sixteen on the first).
- `test/league/ai_moves.test.ts` describes the old chooser (big backs truck, small backs juke by its leans): to be rewritten for this one at the re-pin.

## The same blind spot elsewhere (checked in the code, 2026-12-27)

None of these reads the rules ahead of time; each sees a rule only afterwards, through the snap's EPA (`rulePoints`) landing in a record:

- The quarterback's target, throw-away, scramble and throw style (`policies/heuristicQb.ts`, `sim/qbTick.ts`): scored by openness and his record.
- The back's lane (`sim/run.ts`), an AI lateral (`rules/aiLateral.ts`: a fixed chance), the dive for a line (`sim/next/bc_reach.ts` `aiReach`: a fixed chance).
- Defenders: ball or man at the catch point (`sim/contest.ts`), the rush move, the tackle style (wrap, hit, dive), each by its own model and his record (credited the snap's EPA negated); none reads the rules.
- Play callers and the staffs' situational calls (`src/league/adapt/`): learned from snap EPA with rule points in it, so a rule reaches them after the fact, as intended in [Rules reach everyone](rules_reach_everyone.md). Fourth down by win probability (`adapt/wp.ts`) is fitted on margin and expected points from the league's film; it has no term for a rule's points on the coming play.
