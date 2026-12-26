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
- **Chosen by expected points** (`duAiValues`): for each way, the contest's own odds with his jump in it (everyone moved on to where he will be when it lands), times what each ending is worth to the defense against a catch (`ai.value`: pick 4, any incompletion 1.2, each second a beaten man lies there 0.6; estimates, not measured), less nothing else. He goes up only when a jump beats the ordinary play by `minEdge` (0.05). On fourth down an incompletion already hands the ball over, so a pick is worth only a breakup and nobody risks it. No score or clock: a snap doesn't know them.
- **Which ratings drive it** (all ordinary ratings in `ATTRIBUTE_KEYS`, so the usage regression sees them with nothing told): `hands` (a pick held: `playBall.perHands`; it is why good hands go for the pick and bad hands swat), `awareness` (how near the moment he goes up: `ai.timing`), and what the contest always read (his catch radius and contest rating, height through `highPoint`, speed through getting there).
- **On the film:** the snap's `jump` event (who, `how`, timing quality; rows replay to their checks) and a new decision `ballPlay` (play, pick, swat) in each player's record with the snap's EPA from the defense's side, as `catchPoint`, `rush` and `tackle` are. No learner reads `ballPlay` yet; the play log's tables did not change (no schema or pack bump).
- **Never the person's man:** the chooser skips `state.human`, pressed or not.
- **Seeded:** his timing is a side draw and the choice is the best value, so no play roll is spent choosing; a snap where nobody goes up is the snap it was. A league game with it on plays the same twice, stepped or straight.

## Measured (16 full-length league games, standard league, same seeds, off → on; `LONG=1 test/league/ai_defender_moves.test.ts`)

Points a game (both teams) 46.9 → 33.3; completions 64.8% → 54.3%; interceptions 1.44 → 2.56 a game; passes defended 13.2 → 17.0; forced fumbles 2.38 → 2.50; missed tackles 42.3 → 39.7; sacks 4.13 → 4.13; snaps 130 → 133. Jumps a game: 11.9 for the pick, 25.9 swats; the defense's EPA a try: play 0.34, pick 0.62, swat 0.39 (throws near a defender only, so all three are above zero). Wall time a game was not clean (a shared machine): 6.2 s → 4.2 s, of no meaning beyond "no slower".

**This is a large swing against the pass** (scoring down 29%). It is the person's jump given to every defender near every throw; the dials are `ai.value`, `ai.minEdge` and `ai.timing`, and J decides whether it goes on as is.

## Switch-on (its own re-pin PR)

One default: `DEFAULT_NEXT_DU.ai.enabled` → true (league games and the screen take it through `next.du`). Moves `games`, `long` and the stepper's `standard full length` (the fixtures that play the league's default config); the engine's own pins (`plays`, `inputs`) stand, `next.du` is off there. Computed in a scratch copy with the default flipped (2026-12-26, on f6b39e29): `games` c49145cd… → 63050d60…, `long` 4d38c238… → addf0cd8…, stepper `standard full length` result 3a129769c67be0c3:17146 → 78f40f5e6f6c8bd2:17045 and log d9a62b0def86d4d1:61436 → 4d5c6a3565ecdadc:58157; every other stepper result stood (their log hashes move with `PLAY_LOG.engineVersion`'s second half, as at every `games` re-pin). With the switch off all of these pass as pinned.

## Open for J

- Should engine-run rushers, hands, the hit and the strip run on the person's numbers too (one set), or stay as they are? Replacing `next.ol.rush`, `next.ol.hands` and `next.tk.hit` with `du`'s is a rebuild of three measured features, not a switch.
- An engine-run get-off (nobody has one today).
- A learner for `ballPlay` (the record is kept; nothing reads it).
- Measured values in place of the estimates in `ai.value` (as `moves.ai.value` was measured).
