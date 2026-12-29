# AI defender moves

J (2026-12-26): every feature works "in played, watched and simmed"; a rule or a rating that drives EPA "should be found and drafted for/ schemed for". Asked: do engine-run defenders make the choices a person controlling a defender ("Your defender", `next.du`) can make?

## What was found (read from the code, 2026-12-26)

Engine-run defenders already made most of these choices, in every mode, through their own code and their own numbers, and most of them learn from EPA a play (player learning, `DECISIONS`):

| A person's move (`next.du`) | What an engine-run defender did already | Same numbers as the person's? |
| --- | --- | --- |
| swim, rip, bull, spin, timed off the blocker's hands (`du.rush`) | a first move (power, speed, bull: decision `rush`, `line.rushMoves`) and, with `next.ol.rush`, counters, stunts and late blitzes | no: other moves, other odds |
| get-off with the snap (`du.getOff`) | nothing | - |
| hands up at the passer (`du.hands`) | stalled rushers raise them and bat throws (`next.ol.hands`) | no |
| the hit (`du.hit`: a launch, timing, a miss leaves him down) | tackle style wrap, hit or dive once in reach (decision `tackle`, `yac.tackleStyle`, `next.tk.hit`: holds less, more fumbles, a whiff leaves him out longer) | no (what a landed big hit does is shared: `tackled(…, 'hit')`) |
| strip sack (a big hit on the passer, `du.hit.strip`) | the ball can come out of a grasped passer (`next.tk.sack`) | no |
| pick or swat a ball in the air (`du.jump`) | ball or man at the catch point (decision `catchPoint`); the ordinary contest | **nothing like it: built here** |

So the defense's side was not fixed: three of its choices are learned by each player. What was missing was the pick-or-swat choice, and "one physics for person and AI" does not hold for the rush, hands, hit and strip (two sets of numbers each).

## Built (ships off)

- **Engine-run defenders go up for the ball** (`next.du.ai`, `engine/src/sim/next/du_ai.ts`): a free defender within the person's own range of where a pass comes down chooses once a throw: play it as always, go for the pick, or swat it. The jump is the person's: one function (`jumpBoost`) gives the edge to both, the timing rule is `defender.playBall`'s, and a man who went up and was beaten is on the ground as long as a person's (`du.jump.*.beatenStunMs`: 1.1 s after a pick try, 0.3 s after a swat), so the catch runs on.
- **Chosen by expected points, the game's own** (`duAiValues`, `duAiStakes`; J, 2026-12-27: "EPA drives player and coach behavior", and yes, defenders intercept and swat): for each way, the contest's own odds with his jump in it (everyone moved on to where he will be when it lands), times what each ending is worth: the offense's expected points after it, from the table the passer values his own throw with (`qb.epa`, the table the league's EPA is shrunk toward). A catch: down where it lands (a first down, the next down, a touchdown in the end zone). An incompletion: the next down at the same spot, or the ball over on downs. A pick: the defense's ball where it lands (a touchback's spot in its end zone). He takes the best; level, he plays it as always. So on fourth down a pick is worth less than a breakup (the ball anyway, further from their goal) and nobody risks it. Nothing is tuned: no values of its own, no margin.
- **What a beaten jumper costs** (`ai.beatenEpa`: pick 0.83, swat 0.09 expected points a catch since 2026-12-29, [measured there](defender_completions.md); the evidence in this paragraph is the first measure's: 1.12, 0.08, then 1.13, 0.17, re-measured under [the jump physics](defender_jump_physics.md); first 1.12, 0.08) is measured, the one number here that is: league snaps replayed from the log, each catch over a man who went up played to the whistle with him on the ground and again with him on his feet, scored on the same table (`beatenCost` in `test/league/ai_defender_moves.test.ts`, `LONG=1`). 112 full-length games (`GAMES=48` and `GAMES=64 SEED=5000`): 55 catches over pick tries gave up 61.8 points and 600 yards, 136 over swats 10.9 points and 69 yards. The two batches alone: 1.37 and 0.97 for the pick, 0.12 and 0.05 for the swat, so the pick's number is good to about a quarter of a point. Not charged on a catch in the end zone (nothing comes after it).
- **A try is a try** (`Situation.tryPoints`, set by the engine's `tryMark` in `twoPointSetup`, the log's replay and the game screen's `nextPlay`, only with the switch on so that off every setup is what it was): a catch in the end zone is worth the try's points, anything else nothing, so a pick earns no more than a breakup. A real fourth and goal is its own case: there a pick is the ball at the series' touchback spot (`sport.series.touchbackYardsToGoal`), an incompletion the ball at the line. No sport here scores a defense's return of a try, so a pick on one is worth 0.
- **His timing is every engine-run player's** (`moves.ai.timing`, the carrier's own: a normal error of 220 ms that shrinks with `awareness`), about the person's ideal moment. Too late and he never gets up; too soon and he knows it, and plays it as always. No timing numbers of its own. (The first build drew ±200 ms flat, about half that spread: defenders timed it better than carriers time a juke, and scoring fell 29%.)
- **The league's fitted EP model does not reach a snap** (not for the passer either: `qb.epa` is the engine's table). Under house rules that move scoring, the passer and the defender both weigh by the standard table until it does. Open below.
- **Which ratings drive it** (all ordinary ratings in `ATTRIBUTE_KEYS`, so the usage regression sees them with nothing told): `hands` (a pick held: `playBall.perHands`; it is why good hands go for the pick and bad hands swat), `awareness` (how near the moment he goes up: `moves.ai.timing`), and what the contest always read (his catch radius and contest rating, height through `highPoint`, speed through getting there).
- **On the film:** the snap's `jump` event (who, `how`, timing quality; rows replay to their checks) and a new decision `ballPlay` (play, pick, swat) in each player's record with the snap's EPA from the defense's side, as `catchPoint`, `rush` and `tackle` are. No learner reads `ballPlay` yet; the play log's tables did not change (no schema or pack bump).
- **Never the person's man:** the chooser skips `state.human`, pressed or not.
- **Seeded:** his timing is a side draw and the choice is the best value, so no play roll is spent choosing; a snap where nobody goes up is the snap it was. A league game with it on plays the same twice, stepped or straight.

**Superseded where the numbers differ by [Defender jump physics](defender_jump_physics.md)** (the cause of the drop below, the physics that fix it, new measurements and pins).

## Measured (16 full-length league games, standard league, same seeds, over main at dd762ae3; `LONG=1 test/league/ai_defender_moves.test.ts`)

| A game (both teams) | off | on | real football |
| --- | --- | --- | --- |
| points | 46.9 | 37.3 | |
| completions | 64.8% | 58.7% | 60 to 66% |
| passes intercepted | 2.3% (1.44) | 2.7% (1.69) | 2 to 2.5% |
| passes defended (a defender within 2 yd of an incompletion, picks, bats) | 20.9% (13.2) | 23.2% (14.7) | 10 to 12% by the NFL's stricter count |
| forced fumbles | 2.38 | 2.69 | |
| missed tackles | 42.3 | 42.2 | |
| sacks | 4.13 | 4.38 | |
| snaps | 130 | 133 | |

Jumps a game: 6.9 for the pick, 25.5 swats. The defense's EPA a call (league EPA, throws near a defender only): play 0.65, pick 1.31, swat 0.56.

**Is the drop right football?** Partly. Off, the league already sits inside the real ranges, because the ordinary contest was tuned to them with nobody jumping; a jump is extra on top of it, for whoever makes one. The same is true for a person: with the nearest man on 358 throws (your_defender.md), left alone 49% are caught and 7% picked, a timed swat 27% and none, a timed pick 33% and 27%. So the jump is strong for everyone, by design. With the game's own EP and the carrier's timing error, engine-run defenders land just outside the real ranges (completions 2 points under, picks a little over) and scoring is down 21% in a league whose offenses do not answer. **Since answered** ([Defender jump physics](defender_jump_physics.md), 2026-12-27): the jump was too strong for everyone and was moved, for the person too (his un-pressed man now gives up 53% of those catches, was 34%, on the same 358 throws; a timed swat 22%, was 6%); on the new physics the league sits inside the ranges and an adaptive league holds 64 to 66% completions over four seasons. If it does not, the place to move is `next.du.jump` (what a jump earns, for the person too), never a table for the AI.

## Switch-on (its own re-pin PR)

One default: `DEFAULT_NEXT_DU.ai.enabled` → true (league games and the screen take it through `next.du`). Moves `games`, `long` and the stepper's `standard full length` (the fixtures that play the league's default config); the engine's own pins (`plays`, `inputs`) stand, `next.du` is off there. Computed in a scratch copy with the default flipped (2026-12-27, over main at dd762ae3, `LONG=1`): `games` 253f1b85… → 34d467e2…, `long` b978859c… → 47035d25…, stepper `standard full length` result 3a129769c67be0c3:17146 → 2979f5d94c8c090e:17439 and log 4c4a20b4dbca0bb7:61436 → 9c5623fc7616a0a2:59140; every other stepper result stood (their log hashes move with `PLAY_LOG.engineVersion`'s second half, as at every `games` re-pin). With the switch off all of these pass as pinned. Those tests have wall-clock limits (120 s each in `fingerprint.test.ts`, 90 s in the stepper's): on a machine at load 35 four of them time out with every hash right (reproduced with 24 busy loops beside them; 8 of 8 runs at load 4 to 17 pass), which is what one failed run during this build was.

## Open for J

- Should engine-run rushers, hands, the hit and the strip run on the person's numbers too (one set), or stay as they are? Replacing `next.ol.rush`, `next.ol.hands` and `next.tk.hit` with `du`'s is a rebuild of three measured features, not a switch.
- An engine-run get-off (nobody has one today).
- A learner for `ballPlay` (the record is kept; nothing reads it).
- The league's fitted EP model into the snap (`qb.epa` from `EpModel`), so house rules move what the passer and the defender weigh.
