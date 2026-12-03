# engine

The football simulation: pure, deterministic TypeScript with no dependencies.
A renderer reads its state; it never reads the renderer.

**Forked from** [leftbrain847/RedZone](https://github.com/leftbrain847/RedZone) `games/disk-football/engine` at commit `b76e5ec` (2026-12-02). It's a copy, not an import: changes here don't flow back, and RedZone changes are ported by hand.

**Removed in the fork:** RedZone's arcade layer (the Reader run: points per yard, touchdown bonus, lateral doublings, lineup growth by touchdown, lessons, the reader config and its tuning batch), the downfield "gauntlet" rows of waiting defenders, and the waiting "escort" teammates. Everything else (the step loop, routes, coverage, the QB read, the catch contest, the carrier and laterals) is unchanged.

## 11 on 11

The defaults are real football: QB in the shotgun, five linemen, a back, a tight end and three receivers against a nickel package (`formation`), on a 100-yard field with 10-yard end zones, 53⅓ wide, with the ball spotted between the hashes (`sport.field`, `PlaySetup.spotX`).

- **Ratings** (`config/ratings.ts`): every player carries 0–100 ratings (speed, acceleration, agility, strength, pass block, run block, pass rush, block shedding, tackling, hands, route running, coverage, awareness, throw power, throw accuracy, ball security, elusiveness), neutral 50 when missing. Pass them per player id in `PlaySetup.ratings`. `RatingsConfig.effects` says how far each moves the sim; each field's doc says what it does.
- **Trenches** (`config/line.ts`, `sim/trenches.ts`): at the snap the line picks up the rushers (inside out, nearest lineman; a spare doubles). Engaged pairs are driven toward the passer at a speed set by the two sides' ratings plus a collapse that grows with time, and each rusher rolls (seeded) to shed his block. A free rusher who reaches the passer rolls for the sack. The pocket timer stays as a backstop.
- **Coverage**: linebackers and the secondary play RedZone's zone / man / hybrid coverage; linemen (and any blitzers, `defense.rush.blitzers`) rush. Man matches use `defense.man.rolePenalty` so corners take receivers and linebackers backs and tight ends.

## The run game

`{ type: 'setRun', runId, dir }` before the snap calls one of `run.plays` (inside zone, outside zone, power, counter, draw; `config/run.ts`), run to the right (`dir: 1`) or left (`-1`).

- **Mesh** (`sim/run.ts`): the QB and the back follow the play's paths; the handoff comes once it's time and they're close (a missed mesh: the QB keeps it). The back reads the play's lanes at the handoff.
- **Blocking** (`sim/trenches.ts`, run mode): zone blockers take the man in their play-side gap; gap plays down-block and pull the back-side guard (and tackle on counter). Blocks drive defenders along the block by run block against block shedding (plus strength); defenders roll to shed. The draw pass-sets.
- **Carrier**: the same `steer` dial as after a catch. With no input he follows the hole he read, then runs to daylight.
- **Defense**: the box attacks the ball (linebackers after `run.lbReadMs`); everyone pursues on an angle (`sim/pursuit.ts`).
- **Tackles** (`yac.tackle`): the chance per contact comes from tackling and strength against elusiveness and strength. Forward progress: the ball is spotted where he falls (strength against strength). Fumbles: `yac.fumbles` (on by default; ball security against the tackler's strength).

## Carrier moves

`{ type: 'move', move, dir }` while someone carries the ball (the back after the handoff, a receiver after the catch, a QB who kept it; `sim/moves.ts`, `config/moves.ts`): `juke` (`dir` −1 his left, +1 his right), `spin`, `stiffArm`, `hurdle`, `truck`, `burst`, `protect`, `slide`.

- **Timing:** a move that works on a tackler is aimed at the nearest threat (`threatOf`: the free defender who reaches the carrier first). Each has a window of time-to-contact where it works fully, fading to nothing over `slackMs` either side.
- **Success:** one seeded roll at the start: `base` + the carrier's rating weights − the tackler's (pursuit is `awareness`) + `headOn` × the angle + `perClosingYdsPerS` × closing speed, clamped, times timing and stamina. Beaten: the tackler is stunned for `beatMs` (the missed-tackle rule; a stiff-arm also shoves him). Held: tackles (and fumbles) on the carrier are likelier for a while.
- **Costs:** a cooldown, stamina (comes back over time; a tired move does less), and momentum (`speedKeep`). Burst is a speed boost, protect cuts the fumble chance (fumbles stay behind `yac.fumbles.enabled`), slide gives himself up where he goes down.
- Every move is a `move` event; the PlayLog records the inputs and events. Without move inputs nothing changes, so AI v AI play and the box score are untouched.

## Playbook, series, coordinators, renderer

- **Playbook** (`config/plays.ts`, `sim/playbook.ts`): `{ type: 'callPlay', playId }` before the snap calls one of 5 passes (slants, four verticals, mesh, smash, play-action boot) or 5 runs. Routes are named by where receivers line up (`X`, `Z`, `Y`, `H`, `RB`), runs by strong or weak side. On play action the back carries out the fake, the QB boots away, and linebackers bite for `plays.biteMs`.
- **Series** (`series/series.ts`): `startSeries`, `playSetupOf` (the next snap's setup), `applyPlay` (spot the ball where it died, between the hashes; first downs and goal to go; touchdowns score; interceptions, lost fumbles and fourth down short flip the field; touchbacks; safeties). The offense always attacks +y; a renderer flips team 1.
- **Special teams** (`series/specialTeams.ts`, `config/specialTeams.ts`): kicks are resolved from the down, distance and the kicker's `kickPower` / `kickAccuracy` (seeded), not played out on the field. `fourthDownCall` is the AI's fourth down (go by the `goChart` of distance against field position, a field goal when `kickChance` clears `fieldGoalMinChance`, else a punt; trailing late it goes for it). `punt` (gross distance, touchbacks, fair catches, returns, rare blocks), `fieldGoal` (make chance by distance; a miss gives the ball at the spot of the kick), `extraPoint`, `conversionCall` + `twoPointSetup` / `applyTwoPoint` (a snap from the 2), and `kickoff` (a touchback by default, or a seeded return). `applyPlay` is unchanged: after its touchdown, call the try and then `kickoff`. Each returns the new series and a `KickResult` (also in `SeriesState.lastKick`). The calls take an optional `{ secondsLeft }` for the clock.
- **Game clock** (`series/clock.ts`, `config/clock.ts`): `startClock`, then per snap `beforeSnap` (the play clock runs, and the game clock with it while it's running; a run-out quarter ends here: next quarter, halftime with timeouts back and the other team receiving, or the end of regulation and overtime) and `afterPlay` with `clockEventOfPlay` / `clockEventOfKick` (the play's time comes off; the clock stops on incompletions, scores, changes of possession, runs out of bounds late in a half, the two-minute warning; tries are untimed; overtime ends by `overtime.rule`). `callTimeout`, the AI's `aiSnapSeconds` (milk ahead late, hurry behind) and `aiWantsTimeout`, `callContext` for the fourth-down and conversion calls, and `scoreboard` for the HUD (period, `M:SS`, play clock, score, possession, down and distance, timeouts, final). Quarters default to 5 minutes for a phone session (`clock.quarterSeconds: 900` for full length). `tune/stats.ts: simMatch` plays a whole AI game on the clock. A play the carrier ends takes at least `clock.minPlaySeconds` (snap to whistle: the sim's runs are over in about 2 s), and the AI offense uses 38 s of the play clock when it's in no hurry.
- **Coordinators** (`series/callers.ts`): `callDefense` picks package (by the offense's wide receivers, base in short yardage), coverage and blitz by down and distance, seeded. Apply it with `resolveConfig(config, defenseLayer(call))`. `callOffense` picks a play for computer possessions.
- **Renderer** (`view/renderView.ts`): `renderView(state, config)` gives every player's position, velocity, facing and action (`stance`, `idle`, `run`, `block`, `engaged`, `throw`, `catch`, `carry`, `tackle`, `down`), the ball with its height (a pass arcs), the play type and the step's events (snap, handoff, throw, catch, tackle, sack, touchdown, interception, incomplete…). Ball heights and pose times are in `config.view`.

RedZone's small-sided game (QB + 4 v 4, no line) is still a config: see `SMALL_SIDED` in `test/helpers.ts`, which the inherited rule tests run on.

## Playing defense

The person can control one defender (`sim/human.ts`, `config/defender.ts`); the AI plays the other ten, and plays him too whenever the dial is let go (his coverage assignment is kept, only dropped while he's steered).

- `{ type: 'controlDefender', defenderId }` takes a defender (any time; `null` lets go). `defaultDefender` is the linebacker nearest the ball (`defender.defaultRoles`); `nearestDefenderToBall` is who a switch takes.
- `{ type: 'defSteer', x, y }` steers him (the offense's frame; 0,0 = let go). Steered into the backfield while the passer holds the ball, he joins the rush and blockers can pick him up.
- `{ type: 'defAction' }` is one context action; `defenderAction(state, config)` says which it would be: **play the ball** (a pass coming down within `playBall.rangeYds`: timed `idealMs` before it lands his reach and contest score are best and he picks it off more; before `windowMs` he jumped too soon), **dive** at the carrier or the passer (a tackle or sack roll by distance and ratings; a miss puts him on the ground), or a **rush move** while blocked (a roll to shed now, then a cooldown).
- Each emits an event (`jump` with its timing quality, `dive`, `rushMove`); the inputs are in the PlayLog like any other, so a play replays exactly.

## Tuning

AI v AI games should read like pro football. `npm run tune` (`vitest.tune.config.ts`, `engine/tune/`) plays seeded AI v AI games and prints the box score: completion %, yards an attempt and a completion, sack and interception rates, yards a carry and its spread, touchdowns and plays a drive; also a ratings sweep and how long the pocket holds. `PLAYS=4000` for more plays, `OVER='{"qb":{"riskAversion":0.8}}'` to try a config. `test/boxScore.test.ts` holds the same rates to bands on a fixed seed set in the normal `npm test`, and checks that ratings still move them.

What makes it realistic (each a config with its default documented):

- **Coverage** (`policies/coverageDefense.ts`): a defender reckons a receiver forward from what he saw a reaction delay ago (`reckon`), so a straight stem is tracked exactly and a cut is seen late; he runs with the receiver and closes on his spot (`defense.trackGainPerS`, cushion, `man.leverageYds`). Underneath zones wall off and pass receivers on (`zone.carryYds`); deep zones stay over the top and bail with a vertical (`zone.deepBailS`). Cover 3 (`cover3`) plays both corners and the middle safety deep. A defender breaking on the ball arrives under control (`ballBreak.arrive`). Underneath zones pattern-match (`defense.match`, `matchUnderneath`): the unit shares out the receivers coming into its areas (where each is headed, cheapest pairs first), walls the route behind it before a drag under it (`shallowPenaltyYds`), carries a crosser until a teammate is nearer and hands him off (`carryYds`, `handoffYds`), sinks with a vertical stem (`sinkS`), and slides with the passer's launch point on a boot (`launchShift`); a deep zone takes the man still running vertical over one breaking off under him (`deepVerticalS`). Defenders in coverage plant and drive on a reversal (`defense.plant`, `sim.plant`: brake along the line, then turn), and the QB's `breakMargin` knows it.
- **The catch** (`resolution`): the `contest` rule with the ground as a contestant (`groundScore`: drops and balls just out of reach) and a defender who wins it mostly knocking it away (`interceptChance`).
- **The QB** (`policies/heuristicQb.ts`, `sim/progression.ts`): he reads a progression, one receiver at a time: the play's `reads` (by slot), then any other route in the order it opens, backs last as the checkdown (`qb.reads.progression`). He stays on a read for `dwellMs` once it's open (`maxWaitMs` if it never opens) and throws on rhythm only when it's open: likely caught (`minCatch`), not likely picked (`maxIntercept`), worth it (`minValue`), or a shot worth taking (`shotValue`, `shotMinCatch`). Past his last read he takes a route still in its window or a checkdown, never a heave. A throw's value is expected points (catch, incompletion, interception) less `riskAversion` × its spread. He wants a window round the catch point (`qb.window`: more room the longer the ball hangs), judges a defender's break from the speed he's already carrying toward it (`readsBreakMomentum`, `windows.ts: breakMargin`) and by where he's running (`readsDefenderMotion`), and his ball scatters more the further it goes (`qb.accuracy`). He needs `releaseMs` to throw, during which he can be sacked.
- **Pressure** (`qb.pressure`, `sim/qbTick.ts`, `sim/trenches.ts`): a free rusher within `radiusYds` (one still blocked within `engagedRadiusYds`) is pressure; he feels it some of the time (`feelPerTick`, better with awareness). Under pressure he throws to anyone likely enough to catch it; with nobody, he tries to buy time in the pocket (`holdMs`, `tackleBoxYds`) before throwing it away, and throwing it away takes his throwing motion (`throwAwayWindup`), so he can be sacked. Blocks hold early and wear down (`line.shed`); a rusher who sheds comes off it running at the passer (`shed.burstYdsPerS`); one still blocked can reach round his man once the pocket caves in (`sack.engagedReachYds`, `engagedFactor`). Contain (`defense.contain`, `containShedPerS`): once the passer leaves the pocket the edge rusher on his side gets off his block to force him and the far edge chases; free rushers take an angle on a passer on the move.
- **After the catch and in the run game** (`sim/yac.ts`, `sim/run.ts`, `sim/trenches.ts`): a receiver gathers after the catch (`yac.carrier.speedFactor`), a back takes a handoff at speed (`runSpeedFactor`); tackles reach (`tackle.marginYds`), come before blocks, carry the runner on by his momentum (`tackle.momentumS`), and a tackler chasing from behind only gets an arm on him (`fromBehindFactor`); a blocked defender still gets an arm out (`tackle.blockedFactor`). Run blockers fire out (`run.engageMarginYds`) and sometimes lose at the snap (`run.penetration`, by ratings: tackles for a loss). Zone blocking gives each lineman to the blocker whose play-side gap he's in (`run.zoneByDefender`) and the blockers left over climb to the linebackers, play side first; gap schemes down-block and pull. A draw turns into run blocking at the handoff. The back keeps reading lanes, cutbacks included, until he's through the line (`run.recutMarginYds`), and the secondary plays pass until it reads run (`run.secondaryReadMs`), so a run that gets through the front can break.
- **The red zone** (`defense.compress`, `sim/defenseRoles.ts: depthScale`): with less than 30 yards from the LOS to the end line, every alignment depth and zone landmark past the line shrinks with the room left, so deep zones don't stand on the end line and leave the goal line open.
- **Play calling** (`series/callers.ts`): the offensive coordinator picks passes by distance and the play's `depth` (`offenseCaller.depthWeights`: quick game on short yardage, shots on long). The book has 8 passes (slants, four verticals, mesh, smash, play-action boot, stick, curl-flat, drive) and 5 runs.

Full games: `test/realism/harness.ts` plays whole clocked games with franchise-generated lineups (each side's package on every snap, kickers from the K and P slots) and tallies them per team per game; `test/realism/realism.test.ts` holds a small seeded batch to bands in `npm test`, and `GAMES=200 npm run tune -- test/realism` measures many. Over 200 games: about 22 points, 65 snaps and 10.4 drives a team, 4.5 yards a carry, 65% completions, 7.0 yards an attempt (6.15 net a dropback), 2.2 sacks, 0.7 interceptions, 6–7 broken tackles. `test/realism/plays.ts` runs single pass concepts (the book's and the adaptive league's leaders: dig-and-drag drop-backs, boots) against the default calls and every counter-call: `npm run tune -- test/realism/plays` (`SNAPS`, `PLAYS`, `COUNTERS=0`, `OVER`). A passer on the move misses wider (`qb.accuracy.onTheMove`), more so throwing back across his body.

Default box score (two 4000-play runs, neutral ratings): completion 64%, 7.6 yards an attempt, 11.9 a completion, sacks 6.2%, interceptions 2.2–2.7%, 13% of completions 20+; 4.3–4.4 yards a carry, 8–9% for a loss, 9.5% for 10+. Ratings move it: receivers who win (speed, burst, routes) against poor corners gain about 1.5 yards an attempt more than the reverse; a strong line against a weak front gives up about 1% sacks and runs for 5 a carry, the reverse 17% and 2.2. Still off: a dominated line loses too many runs for a loss (about 40%); drives are long and productive because there are no punts or field goals yet (fourth down always goes for it); runs of 20+ are rare (under 1%); the QB never scrambles.

## Rules

- `step(state, inputs, config) → state` on a fixed tick (`config.sim.tickMs`). Never mutates its input.
- Same seed + same inputs = the same play in every JavaScript engine: no `Math.sin/cos/atan2/exp/hypot/pow`, `**`, `Math.random` or clock in `src/` (use `src/math/det.ts`; `test/det.test.ts` enforces it).
- Every tunable lives in a typed config object under `src/config/` with a documented default (`DEFAULT_*`). No magic numbers in logic.
- Never imports from `src/` (the app), the client or `platform/`.

## Layout

| Path | What |
| --- | --- |
| `src/config/` | config types and defaults, one file per domain; `resolveConfig` layers sport and difficulty |
| `src/sim/` | `createPlay`, `step`, physics, ball flight, the catch contest, the carry after the catch |
| `src/policies/` | QB, defense and after-catch brains behind interfaces, picked by name |
| `src/routes/` | route, motion and QB-drop libraries (data) |
| `src/playcall/` | the automatic play-caller |
| `src/log/` | `PlayLog`: one serialisable record per tick (JSONL) |
| `test/` | vitest, run by the app's `npm test` |

Coordinates are yards: `x` across (0 = left sideline), `y` downfield (0 = the offense's own end line). The offense always attacks `+y`.
