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
- **Tackles** (`yac.tackle`): the chance per contact comes from tackling and strength against elusiveness and strength. Forward progress: the ball is spotted where he falls (strength against strength). Fumbles: `yac.fumbles.enabled`, off by default.

## Carrier moves

`{ type: 'move', move, dir }` while someone carries the ball (the back after the handoff, a receiver after the catch, a QB who kept it; `sim/moves.ts`, `config/moves.ts`): `juke` (`dir` −1 his left, +1 his right), `spin`, `stiffArm`, `hurdle`, `truck`, `burst`, `protect`, `slide`.

- **Timing:** a move that works on a tackler is aimed at the nearest threat (`threatOf`: the free defender who reaches the carrier first). Each has a window of time-to-contact where it works fully, fading to nothing over `slackMs` either side.
- **Success:** one seeded roll at the start: `base` + the carrier's rating weights − the tackler's (pursuit is `awareness`) + `headOn` × the angle + `perClosingYdsPerS` × closing speed, clamped, times timing and stamina. Beaten: the tackler is stunned for `beatMs` (the missed-tackle rule; a stiff-arm also shoves him). Held: tackles (and fumbles) on the carrier are likelier for a while.
- **Costs:** a cooldown, stamina (comes back over time; a tired move does less), and momentum (`speedKeep`). Burst is a speed boost, protect cuts the fumble chance (fumbles stay behind `yac.fumbles.enabled`), slide gives himself up where he goes down.
- Every move is a `move` event; the PlayLog records the inputs and events. Without move inputs nothing changes, so AI v AI play and the box score are untouched.

## Playbook, series, coordinators, renderer

- **Playbook** (`config/plays.ts`, `sim/playbook.ts`): `{ type: 'callPlay', playId }` before the snap calls one of 5 passes (slants, four verticals, mesh, smash, play-action boot) or 5 runs. Routes are named by where receivers line up (`X`, `Z`, `Y`, `H`, `RB`), runs by strong or weak side. On play action the back carries out the fake, the QB boots away, and linebackers bite for `plays.biteMs`.
- **Series** (`series/series.ts`): `startSeries`, `playSetupOf` (the next snap's setup), `applyPlay` (spot the ball where it died, between the hashes; first downs and goal to go; touchdowns score; interceptions, lost fumbles and fourth down short flip the field; touchbacks; safeties). The offense always attacks +y; a renderer flips team 1.
- **Coordinators** (`series/callers.ts`): `callDefense` picks package (by the offense's wide receivers, base in short yardage), coverage and blitz by down and distance, seeded. Apply it with `resolveConfig(config, defenseLayer(call))`. `callOffense` picks a play for computer possessions.
- **Renderer** (`view/renderView.ts`): `renderView(state, config)` gives every player's position, velocity, facing and action (`stance`, `idle`, `run`, `block`, `engaged`, `throw`, `catch`, `carry`, `tackle`, `down`), the ball with its height (a pass arcs), the play type and the step's events (snap, handoff, throw, catch, tackle, sack, touchdown, interception, incomplete…). Ball heights and pose times are in `config.view`.

RedZone's small-sided game (QB + 4 v 4, no line) is still a config: see `SMALL_SIDED` in `test/helpers.ts`, which the inherited rule tests run on.

## Tuning

AI v AI games should read like pro football. `npm run tune` (`vitest.tune.config.ts`, `engine/tune/`) plays seeded AI v AI games and prints the box score: completion %, yards an attempt and a completion, sack and interception rates, yards a carry and its spread, touchdowns and plays a drive; also a ratings sweep and how long the pocket holds. `PLAYS=4000` for more plays, `OVER='{"qb":{"riskAversion":0.8}}'` to try a config. `test/boxScore.test.ts` holds the same rates to bands on a fixed seed set in the normal `npm test`, and checks that ratings still move them.

What makes it realistic (each a config with its default documented):

- **Coverage** (`policies/coverageDefense.ts`): a defender reckons a receiver forward from what he saw a reaction delay ago (`reckon`), so a straight stem is tracked exactly and a cut is seen late; he runs with the receiver and closes on his spot (`defense.trackGainPerS`, cushion, `man.leverageYds`). Underneath zones wall off and pass receivers on (`zone.carryYds`); deep zones stay over the top and bail with a vertical (`zone.deepBailS`). Cover 3 (`cover3`) plays both corners and the middle safety deep. A defender breaking on the ball arrives under control (`ballBreak.arrive`).
- **The catch** (`resolution`): the `contest` rule with the ground as a contestant (`groundScore`: drops and balls just out of reach) and a defender who wins it mostly knocking it away (`interceptChance`).
- **The QB** (`policies/heuristicQb.ts`): throws on rhythm to his reads (`qb.reads`: a route is a read from just before its break until he's moved on), values a throw as expected points (catch, incompletion, interception) less `riskAversion` × its spread, and needs `releaseMs` to throw, during which he can be sacked. He judges a defender's reach from a standstill (`windows.ts`: acceleration counts) and by where the defender is running (`readsDefenderMotion`).
- **After the catch and in the run game** (`sim/yac.ts`, `sim/run.ts`, `sim/trenches.ts`): carrying the ball costs speed (`yac.carrier.speedFactor`), so pursuit can run a carrier down; tackles reach (`tackle.marginYds`), come before blocks, and carry the runner on by his momentum (`tackle.momentumS`); a blocked defender still gets an arm out (`tackle.blockedFactor`). Run blockers fire out (`run.engageMarginYds`), zone blockers left over climb to the nearest linebacker, a draw turns into run blocking at the handoff, and the back keeps reading lanes until he's through the line (`run.recutMarginYds`).

Default box score (4000 plays): completion 57%, 10.1 yards an attempt, 17.6 a completion, sacks 1.4%, interceptions 4.3%, 3.2 yards a carry (11% for a loss, 1.2% for 10+), 0.52 touchdowns and 5.7 plays a drive. Still off: too many deep completions and pass touchdowns, too few sacks and interceptions-to-breakups, no explosive runs, and drives are long and productive because there are no punts or field goals yet (fourth down always goes for it).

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
