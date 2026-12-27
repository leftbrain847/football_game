# The carrier chooses by expected points

J, 2026-12-26: "epa drives player and coach behavior", and on the hurdle rule: "NO I DONT WANT YOU SPAMMING HURDLES BECAUSE IT GREENLIGHTS A TEST I CREATED - THE TEST SHOULD GO GREEN BECAUSE EPA DEMANDS IT".

- **What it is** (engine `moves.ai.ev`, `sim/aiMoves.ts` `evChoice`, `sim/moveRules.ts`; shipped off, **on by default since 2026-12-27**: [switch-on](switch_on_3.md)). An engine-run carrier deciding on a closing tackler takes the option worth the most expected points among no move (0) and each kind (juke, spin, stiff-arm, truck, hurdle). A tie goes to the earlier option, no move first. Nothing is rolled for the choice, only for his timing. There is no bonus for any move, no target rate and nothing tuned toward a count.
- **A planned move ends one of three ways**, and a kind is worth their odds × what each was measured to be worth against no move:
  - **he beats the man**: the same odds a person's move gets (`moveChance`: both men's ratings and bodies, the angle) × `hit` × the share of the move his stamina covers now. Worth `gain`, or `gainOpen` when the nearest other defender ahead of him is 10 yards or more away (`openYds`): the last man beaten is worth about twice one with help behind him.
  - **he sends it and is held**: the rest of `sent`. Costs `held`.
  - **it is never sent** (the man, or somebody else, gets there first): worth nothing, as no move.
  - **Still recovering from his last move when the man arrives** (the cooldown): nothing can be sent, every kind is worth 0, he takes the hit. Measured: planning one there anyway is worth −0.003 to +0.021 points (± 0.013), nothing.
- **What the rules pay** (`rulePay`): for each house rule in order, the chance it fires at the whistle, weighed over the same three outcomes, × its points (`offensePoints` +, `defensePoints` −), less the same with no move. First match, as the series scores it. A move never sent earns no "a hurdle". A tackle is broken for sure when he beats the man; when he is sent and held, with chance `brokeHeld` (0.06, measured on the held branches); with no move sent, `brokeAnyway` (0.13, measured on the no-move branches).
- **What he can know when he decides.** The play keeps what has happened so far from its own events, tick by tick (`PlayState.soFar`, only with the switch on), read the way the series reads them at the whistle.
  - His to decide: `move` (the kind he gets off, or one already sent this play by anybody: a rule pays once a play) and `brokenTackle` (settled if any tackle has been broken this play, a plain miss and a glance included).
  - Settled: a scramble, a forward or backward pass, a catch and who made it and whether behind the line, a lateral thrown and caught; down, distance, field position, a designed run, who is carrying, yards already gained.
  - Still open: how the play ends (a touchdown, out of bounds, the final gain, a fumble, the tackler) and, where engine carriers may lateral, a lateral that hasn't happened.
  - **A rule that still could fire but hangs on an open condition stops the count**: he can't know whether it will take the play from the rules after it, so neither it nor any later rule pays him. A rule that can no longer fire is passed over.
- **The old chooser stays behind the switch**, to the bit (`attempt`, `lean`, the record shift, the old `moves.ai.value`). On, none of those are read, and his own record is not added (its EPA already holds what the rules paid).
- **Switching it on also retunes moves and tackles for people too, toward real-football ranges** (`moves.ai.ev.physics`, below). Off, nothing is touched: the pins hold.

## First finding: the chooser was right about physics that were wrong

With honest values and the old physics (80 forked league games), every kind was worth more than no move on average (juke +0.069, stiff-arm +0.063, truck +0.043, hurdle +0.036, spin +0.014 points, each ± 0.008), so a carrier moved whenever he had recovered: 115 moves and 77 broken tackles a game, 4.46 yards a carry, 49.8 points. The cause was the physics, the same for a person (every move goes through `startMove`): a held move cost a little speed and a short window of likelier tackles, and the spot never moved back, while a man with no move at all broke a tackle on 37% of these plays and a move sent beat its man about 40% of the time.

## The physics, calibrated against real football (J, 2026-12-26)

**Calibration targets** (real NFL, a game, both teams): broken or missed tackles 12 to 20; yards a carry 4.2 to 4.5; yards after the catch about 5 a reception; fumbles lost 1.0 to 1.4; points 43 to 46. A failed juke, spin or hurdle should cost what it costs in football: momentum and yards, and a real fumble risk on the showier ones.

**The values that own it** (`moves.ai.ev.physics`). With the switch on `resolveConfig` lays them **under** every other layer as the new defaults of the values named (`withEvPhysics`, `evScaled`): a value nobody changed becomes the new one; a value a league's physics dial, a difficulty level, the tutorial or a drill changed keeps its proportion to the old default, on the new one. So a league's "tackle force ×0.3" is ×0.3 of the new tackle chance, the tutorial's no fall forward stays none, and a drill's no glancing hits stays none (`test/league/move_ev_overrides.test.ts`).

| value | old | new | why |
| --- | --- | --- | --- |
| a move's odds on a neutral man (`base`): juke / spin / stiff-arm / truck / hurdle | 0.50 / 0.45 / 0.45 / 0.45 / 0.40 | 0.25 / 0.20 / 0.20 / 0.20 / 0.15 | each a quarter lower: a move sent beat its man about 40% of the time |
| momentum a move keeps (`speedKeep`) | 0.85 / 0.75 / 0.92 / 0.85 / 0.90 | 0.70 / 0.60 / 0.85 / 0.70 / 0.60 | he slows to make it; the hurdle and the spin most |
| held: tackles likelier (`failTackleFactor`) | 1.2 / 1.3 / 1.1 / 1.4 / 2.0 | 1.5 / 1.6 / 1.3 / 1.6 / 2.5 | |
| held: for how long (`exposedMs`) | 300 / 400 / 250 / 400 / 600 | 400 / 500 / 300 / 500 / 700 | |
| held: fumbles likelier (`fumbleFactor`) | 1.0 / 1.5 / 1.3 / 1.5 / 2.0 | 1.5 / 2.5 / 2.0 / 2.5 / 3.0 | the showier, the riskier |
| held and tackled: fall forward capped (`heldFallYds`, new) | no cap | 0 | wrapped up mid-move he goes down where he was caught |
| fall forward of any tackled carrier (`yac.tackle.fallForwardYds`) | −0.2 | 1.3 | a man taking the hit square drives through it; this is what keeps yards a carry up with fewer broken tackles |
| a tackle with no move: neutral chance / ceiling (`chancePerTick`, `maxChance`) | 0.95 / 0.97 | 0.97 / 0.99 | |
| a tackle from behind (`fromBehindFactor`) | 0.70 | 0.85 | |
| a tackle that only clips him (`next.bc.stumble.glance`, `glanceBehind`) | 0.16 / 0.14 | 0.03 / 0.03 | glances were a quarter of broken tackles |

Five rounds, each 16 forked games for the table and 12 to 20 played games for the stats; the rounds moved the values above and nothing in the chooser. Not touched: the base fumble chance, a beaten tackler's recovery, coverage and pursuit.

**Where it landed** (switch off against on, no rule; 24 league games, 32 teams, seed 7; broken tackles by cause and yards after the catch from 12 more):

| a game, both teams | target | off (today) | on, old physics | on, new physics |
| --- | --- | --- | --- | --- |
| broken tackles | 12 to 20 | 41.8 | 77.0 | 19.6 |
| of them: plain misses / glances / beaten by a move | | 18.1 / 12.8 / 14.6 | 19.8 / 11.5 / 49.8 | 12.6 / 2.2 / 5.8 |
| moves sent | | 24.7 | 114.7 | 15.5 |
| by kind (juke / spin / stiff-arm / truck / hurdle) | | 7.3 / 2.0 / 3.9 / 11.1 / 0.4 | 68.0 / 0 / 34.1 / 11.9 / 0.7 | 4.1 / 0 / 9.6 / 1.8 / 0 |
| yards a carry | 4.2 to 4.5 | 3.64 | 4.46 | 4.22 |
| yards after the catch, a reception | about 5 | 6.2 | not measured | 6.2 |
| snaps ending in a lost fumble | 1.0 to 1.4 | 1.0 | 1.0 | 0.9 |
| points | 43 to 46 | 37.0 | 49.8 | 42.8 |

- **Reached:** broken tackles and yards a carry. **Just short:** points (42.8; a 24-game mean moves by about ± 3) and fumbles lost (0.9). **Not moved:** yards after the catch, 6.2 on or off: these values don't own it (coverage and pursuit after the catch do), and it was left alone.
- **No move is now the best choice on about 90% of contacts.** The chooser moves on about one contact in ten, 73% of them with nobody within 10 yards behind the man (the last man to beat). It cannot see the score or the clock, so "protect the ball late with a lead" is not in it.
- **For a person:** the same new odds and costs. A move sent on a neutral man works about half as often as it did, a held one puts him down where he was caught, and the showy ones fumble more.

## The table under the new physics

Paired counterfactuals (`test/league/move_ev_measure.ts`; `LONG=1 REPORT=1 GAMES=40 npx vitest run test/league/move_ev_measure.test.ts` prints it): league games played with the switch on; at every decision the snap is forked on the same seed into no move and each kind forced, each branch played to the whistle and scored in EPA. 40 games, 7,636 decisions, 7,529 with the carrier recovered.

| kind | sent | beats the man | whole value, points | gain (help behind / open) | held costs |
| --- | --- | --- | --- | --- | --- |
| juke | 68% | 13.5% | −0.052 ± 0.010 | 0.22 / 0.63 | 0.16 |
| spin | 58% | 6.9% | −0.176 ± 0.011 | 0.22 / 0.94 | 0.39 |
| stiff-arm | 57% | 9.4% | −0.079 ± 0.009 | 0.30 / 0.74 | 0.25 |
| truck | 56% | 9.8% | −0.127 ± 0.010 | 0.18 / 0.73 | 0.34 |
| hurdle | 59% | 11.3% | −0.190 ± 0.012 | 0.23 / 0.81 | 0.47 |

- A move planned on an average contact now loses points; it pays where his odds are good and the field behind the man is open.
- **Checked on 40 fresh games** (another league seed, played with this table): predicted +0.005 points a decision, measured +0.005 ± 0.003; on the tenth of decisions where it moves, predicted +0.047, measured +0.048 ± 0.033; a second fit on those games gave the same table within 0.04 everywhere but the open-field gains (up to 0.14 apart), and a third, on the first 40 games played again with the shipped table (7,844 decisions), within 0.04 but for the truck's gain (0.27 against 0.18) and the open-field gains. By quarter of predicted value each kind's measured value rises with the prediction (stiff-arm −0.11, −0.10, −0.10, −0.02 against −0.13, −0.11, −0.08, −0.01).
- What explains a move's value, of the things tried on the first 80 games (his odds on the man, room behind the man, the angle, closing speed, time to contact, tacklers already met, distance to the goal, run or pass): his odds, room behind the man, and whether he has recovered from his last move. Those three are the model.

## The hurdle rule under the new physics (12 league games each, switch on)

Expected points over no move for one average back on one linebacker, head on, open field:

| jumping | he beats him | hurdle, no rule | best other | no rule | +1 a hurdle | +1 a hurdle and a broken tackle | +3 a hurdle and a broken tackle |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 20 | 9% | −0.16 | juke 0.02 | juke | hurdle 0.43 | juke (hurdle −0.05) | hurdle 0.19 |
| 40 | 13% | −0.11 | juke 0.02 | juke | hurdle 0.48 | hurdle 0.05 | hurdle 0.37 |
| 60 | 18% | −0.05 | juke 0.02 | juke | hurdle 0.54 | hurdle 0.15 | hurdle 0.55 |
| 80 | 22% | 0.00 | juke 0.02 | juke | hurdle 0.59 | hurdle 0.25 | hurdle 0.73 |
| 99 | 26% | 0.06 | juke 0.02 | hurdle | hurdle 0.65 | hurdle 0.34 | hurdle 0.90 |

With help behind the man and no rule, nobody moves at all (the best move is −0.04); with +1 for a hurdle and a broken tackle the poor jumpers take the hit there and the good ones hurdle.

| rule | hurdles a game | won | rule points a game | points a game | yards a carry | lost-fumble snaps | hurdles per 100 touches, by jumping third (low / middle / high) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| none | 0.0 | 0 | 0 | 42.8 | 4.22 | 0.9 | 0 / 0 / 0 |
| +1 a hurdle | 78.9 | 14.6 | 82.0 | 112.2 | 2.94 | 2.3 | 76 / 84 / 81 |
| +3 a hurdle | 78.7 | 14.3 | 245.0 | 275.8 | 3.14 | 2.3 | 78 / 83 / 81 |
| +6 a hurdle | 78.5 | 13.8 | 489.5 | 519.9 | 3.10 | 2.3 | 78 / 83 / 80 |
| +1 a hurdle and a broken tackle | 26.4 | 6.8 | 12.2 | 56.6 | 3.74 | 1.5 | 11 / 20 / 49 |
| +3 a hurdle and a broken tackle | 68.6 | 14.8 | 61.5 | 92.2 | 3.05 | 3.3 | 64 / 73 / 72 |
| +6 a hurdle and a broken tackle | 76.6 | 15.2 | 124.5 | 156.3 | 3.23 | 3.1 | 74 / 82 / 80 |

- **+1 for a hurdle that breaks a tackle is the rule where jumping decides who hurdles**: 11, 20 and 49 hurdles per 100 touches from the low third of jumpers to the high. The pay is his odds' share of a point, set against what a held hurdle costs him, so a poor jumper's best choice is to leave it. Nothing was tuned to get there.
- **A rule that pays for "a hurdle" pays for one sent**, beaten man or not (the condition is "the carrier made this move at least once"). He gets one off 59% of the time he plans it, so +1 is worth 0.59 points against a hurdle's cost of at most 0.2: every recovered carrier hurdles the first tackler, whatever his jumping, at +1 the same as at +6. The league pays for it in the open: a yard and more off every carry and twice the fumbles.
- At +3 for a hurdle that breaks a tackle most carriers hurdle (64 / 73 / 72), and at +6 the pay swamps the cost and everybody does.
- With no rule nobody hurdled in 24 games: only the very best jumpers find it worth anything, and only on the last man.

## Limits, said plainly

- Only points are valued. A rule whose outcome is a turnover, a penalty, a touchdown or a dead ball counts as 0 here (and still takes the play from later rules), so a rule that punishes a move with a turnover does not yet stop him.
- Rules that need the play's ending are not counted, and such a rule also hides the rules listed after it (he can't know whether it will take the play): "+6 for a hurdle on a touchdown" moves nobody yet.
- He decides only when a tackler closes, so he never hurdles in open field for the point; and he cannot see the score or the clock.
- `brokeHeld` and `brokeAnyway` are one number each, whoever the men are.
- `sent` is one number a kind; a move chained off another (Next gameplay) can be sent during the cooldown, which the recovered test ignores (measured worth with the first physics: nothing).
- The table belongs to these physics and this chooser: measure it again (the harness above) whenever a move's odds or costs change.
- Yards after the catch (6.2 against about 5) and points (42.8 against 43 to 46) are not at their targets.
- **The dive for a line (`aiReach`) is not in this choice.** It is a fixed chance near a line; valuing it needs its own forked measurement. Not done.

## Pins that move when it is switched on

Default flipped on over main at `d169a702`, 2026-12-27, then flipped back:

- `test/league/fingerprint.test.ts` (`LONG=1`): four of its five (every play in the book tick by tick, plays with a person at the controls, the full-length league games, `LONG`).
- `test/league/stepper.test.ts` (`LONG=1`): one of sixteen, "playGame is bit for bit what it was before the split (results and play logs)".
- `test/league/ai_moves.test.ts` (without `LONG`): four of the ten that ran, the ones that describe the old chooser (big backs truck, small backs juke, sides, the mirrored clips); its two `LONG` tests (the 10% scoring band, the old value table) describe the old chooser too.
- `engine/test/moves.test.ts` and `engine/test/carrierMoves.test.ts` pass with it on.
- Not run with it on: the rest of the suite. Because the physics change a person's moves as well, expect the game screen's move tests (`test/game/`: truck, juke and contact odds) and the realism bands to move too.

## The same blind spot elsewhere (checked in the code, 2026-12-27)

None of these reads the rules ahead of time; each sees a rule only afterwards, through the snap's EPA (`rulePoints`) landing in a record:

- The quarterback's target, throw-away, scramble and throw style (`policies/heuristicQb.ts`, `sim/qbTick.ts`): scored by openness and his record.
- The back's lane (`sim/run.ts`), an AI lateral (`rules/aiLateral.ts`: a fixed chance), the dive for a line (`sim/next/bc_reach.ts` `aiReach`: a fixed chance).
- Defenders: ball or man at the catch point (`sim/contest.ts`), the rush move, the tackle style (wrap, hit, dive), each by its own model and his record (credited the snap's EPA negated); none reads the rules.
- Play callers and the staffs' situational calls (`src/league/adapt/`): learned from snap EPA with rule points in it, so a rule reaches them after the fact, as intended in [Rules reach everyone](rules_reach_everyone.md). Fourth down by win probability (`adapt/wp.ts`) is fitted on margin and expected points from the league's film; it has no term for a rule's points on the coming play.
