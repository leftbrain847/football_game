# engine

Read this before working in this area; update it in every PR that changes the area's code (CI checks). Keep it short: this is the handoff to the next session, not a log. History goes in `docs/decisions/`.

## Owns
- `engine/`

## Contract with other areas
Depends on: nothing (keep it that way). Used by: client_shell, franchise, game_screen, league.
Files other areas import (changing these can break them; typecheck and tests catch it in CI):
- `engine/src` (used by client_shell, franchise, game_screen, league)
- `engine/src/config/moves` (used by client_shell, league)
- `engine/src/math/det` (used by franchise, league)
- `engine/src/config/plays` (used by league)
- `engine/src/rules/aiLateral` (used by league)
- `engine/src/series/series` (used by league)
- `engine/src/sim/collide` (used by game_screen)
- `engine/src/sim/moves` (used by game_screen)

## Current state
- Drill rows (`config/drill.ts`, `sim/drill.ts`, off by default; docs/decisions/oklahoma_run.md): a seeded pool of waiting tacklers (`Stone.dormant`: stance, no tackles, no threat) in rows downfield; they wake near the carrier and play as defenders after the catch; far-behind men and extra chasers are recycled into rows ahead (same ids). Hooks: `createPlay` → `startDrill`; `step` runs `drillTick` before `yacTick`; `moveDisks` stops dormant men; `threatOf` and the yac tackle loop skip them. Test: `engine/test/drill.test.ts`.
- Pure, deterministic, golden-fingerprinted (`test/league/fingerprint.test.ts`); see `engine/README.md` for what it plays.
- Flip (`formation.mirror`, default false; docs/decisions/flip_play.md): the offense lined up from the mirrored ball and reflected back; `slotsOf` keeps X/Z with the men (`PlayState.mirror`), `pathFor` reflects as-drawn paths (boots, slides, drawn routes) and a mirrored route for a man over the ball; `expandPlay` names boots in the drawn frame. Unflipped snaps are untouched (no `mirror` key on the state). Test: `engine/test/mirror.test.ts`.

- A person's ball speed (docs/decisions/throw_speed_input.md): `throw`/`throwAt` take `speedYdsPerS`, held to the arm (`qb.inputSpeed`: top `armTopSpeed` = `ballSpeed` × arm × `topFactor` 1.35, floor `minYdsPerS` 12), then `qb.pocket.throwSpeed` on the move; it sets flight time (arc), the lead, the wind and the range (`speedRangeYds`, (speed/top)^`rangePower` 2 of 75 yd × arm: a soft ball lands short, re-timed). Absent, non-finite or ≤0 = the engine's own (fingerprints unchanged). Test: `engine/test/throwSpeed.test.ts`.

- Defense shade (`defense.shade` { `yds` 0, `maxYds` 3 }; docs/decisions/side_tendency.md, Q7a): every defender's alignment slides `yds` across the field (+x = the offense's right in the field's frame, not flipped by `formation.mirror`), held to ±`maxYds`, nobody pushed past `defenseSidelineMarginYds` (`shaded` in `sim/formation.ts`, package and generic defenders). 0 = the same spots untouched (goldens hold). Only alignments move, not zone landmarks. Test: `engine/test/shade.test.ts`. Shade moves alignments and homes, not zone landmarks: the line and linebackers stay shifted, deep safeties and corners drift partway back within about a second as they play their landmarks (measured: a safety 17.3 to 18.1 against 17.4 unshaded). A corner over a receiver is shifted off him by the full shade, by design. Known limit: near a sideline the shift can compress spacing (the margin clamp). The league's use is next (league area).

- Any man may carry a designed run (`run.carrierRoles` default `['RB']`; Q9 part 3a-i; docs/decisions/designer_all_eleven_duties.md): `setRun`/`callPlay` take `carrierId`, kept on `PlayCall` run. `designedCarrierOf` (`sim/run.ts`) = the named man if on offense with a role in `carrierRoles`, else the first RB (so no id, a bad id or a role not allowed = today's path bit for bit). He runs the run's `backPath` translated to start where he stands at the snap (his spot, or where `setMotion` left him: `shiftOf` in `sim/run.ts`, J 2026-12-13); `snapRun`, `handoffTick`, `directSnap` and the trenches' lead-back exclusion use it; he is not a run blocker (`namedCarrierOf` in `sim/trenches.ts`). A named QB keeps it (no handoff event). Receivers already block on runs (everyone but QB and carrier has `path: null`). Lead backs stay RB-only (other RBs lead when a non-back carries). `canReceiveHandoff(play, role)` (`sim/run.ts`, exported; the league's designer calls it) says whether a named man of that role gets it: true for direct snaps, QB, RB; false for WR/TE on a mesh play (agrees with `handoffTick`). Test: `engine/test/carrierRoles.test.ts`.

- Pre-snap checks (`sim/presnap.ts`, exported): `canSetRoute(state, diskId, routeId|null, config)` and `canSetMotion(state, diskId, motionId|null, config)` return `{ ok: true }` or `{ ok: false, reason }` (`PresnapRefusal`: unknown_disk, not_a_receiver, unknown_route, route_not_in_tree, unknown_motion). `applyPresnapInputs` calls them, so one source of truth; behaviour unchanged. For the league's line-change check. Test: `engine/test/presnap.test.ts`.

- Defender spots and jobs (Q9 part 3a-ii, off by default; docs/decisions/designer_all_eleven_duties.md): `formation.defenseSpots` (by id order d0.., x from the ball, y past the line; replaces the package's and the shade's spot; kept on the field and on his side: `designedDefense` in `sim/formation.ts`) and `defense.duties` (`guard {targetId}` / `cover {area}` / `watch {targetId?}`; areas in `defense.areas`; `dutiesOf` in `sim/duties.ts`, consumed by `assignCoverage`: a dutied man leaves the shell, a guarded receiver is his alone, bad duties are dropped). `pressure` (no fields) puts any man in `rushersOf` (`sim/trenches.ts`); a linebacker with guard/cover/watch is skipped as the blitzer (the next LB goes); a lineman (front role) with a valid guard/cover/watch drops out of the rush and plays it (J, 2026-12-13; before that he kept rushing); with `pressure` or no duty he rushes as before. On a pass snap the pocket math just sees fewer rushers (none: `passLine` is null, no pocket, no sack); on a run he is still in `runFront` (the run's box), so a duty only changes his pass-down job. Gotcha: `rushersOf` asks `dutiesOf` which duties are valid, so a bad coverage duty (on a lineman or a LB) is ignored and he plays his usual job; only the raw `pressure` kind is read directly. `sim/duties` is exported from the engine barrel (`dutiesOf`, `CoverageDuty`, `watchTargetOf`) so the league's defense-design check can ask the engine which jobs it would play. Tests: `engine/test/defenseDuties.test.ts`, `engine/test/dutiesOf.test.ts` (each `dutiesOf` branch, the `cover` landmark math, `rushersOf` with duties).

- Pass breakup (A3): an `incomplete` event from an arrival (`endPlay` reason `arrival`, the ball's resting point) carries `defenderId` = the nearest defense disk within `resolution.breakupReachYds` (2 yd) of the ball, else the key is absent. Pure geometry, no RNG; throwaways and pocket expiries never name one. Test: `engine/test/breakupDefender.test.ts`.
- A beaten move is a broken tackle too (`startMove` in `sim/moves.ts`): a `beat` on a defender also emits a `brokenTackle` for him in the same tick (once per defender per tick, no RNG). The injury roll reads it as a 'missed' contact (`src/league/injury.ts`), so game results change through injuries (J approved 2026-12-17). Test: `engine/test/brokenTackleOnBeat.test.ts`. Goldens re-pinned in this PR (plays, inputs, games, long, stepper, your_staff_watch Sim drive).
- Spot = real forward progress (`yac.tackle.forwardProgressOnly`, default true since its re-pin; docs/decisions/spot_forward_progress.md, J 2026-12-18): `tackled` spots at contact y + max(0, fall after the tackle style), so a driven-back or hit-short carrier is spotted at the contact y; forward falls and x (between the hashes via the series) unchanged; no RNG; false replays the old spot. Test: `engine/test/spotForwardProgress.test.ts`. Goldens re-pinned (plays, inputs, games, long, engineVersion, all 11 stepper pairs; your_staff_watch unmoved).

## Next gameplay lanes
Slots and switches: docs/decisions/next_gameplay.md. Each lane edits only its own block.

### TK
- Nothing merged yet.

### BC
- Stumbles (item 3, `sim/next/bc_stumble.ts`, numbers `next.bc.stumble`): a free tackler's miss, a truck or stiff-arm, or a tackle that only glances off (`glances`, asked in `yacTick` of a tackle that would hold) sets `PlayState.stumble`. `balance` 0-1 drains, his ratings and the stick along `lean` bring it back; 1 = `stumble` event `recover`, 0 = he goes down where he falls and the man who tripped him gets the `tackle`. Holding the way of the lean is best, hard hits lean wider (`leanPerSeverity`). All draws are side draws (`mix`): a snap where nothing glances or stumbles is identical to off. No move but `protect` meanwhile. TK: call `startStumble(state, defenderId, severity, config)`; the tick runs whenever `state.stumble` is set, BC's switch or not. Tests: `engine/test/next/bc_stumble.test.ts`.
- Chains and pace (item 4, `sim/next/bc_chain.ts`, numbers `next.bc.chain` and `.pace`, state `PlayState.bc`): a different contact move may follow one that wasn't held once its hop or shove is done (`canChain` in `canMove`; pressed early `holdMove` keeps it as `bc.next`, `rhythmTick` sends it); more stamina, less speed lost, at most `maxLinks`. The same move again: odds × `repeatFactor` and more speed lost (`repeatSlow`) each time (`chainSpec`, `chainOdds`; a shorter hop made timed jukes better, not worse), engine-run carriers too. A `pace` jog of 150-700 ms let go is a hesitation (`hesitate` event): the nearest free man in front may freeze, less the faster he runs. Tests: `engine/test/next/bc_chain.test.ts`.

### QB
- Nothing merged yet.

### CT
- Nothing merged yet.

### RU
- Nothing merged yet.

### OL
- Pocket with a shape (`next.ol.pocket`, `sim/next/ol_pocket.ts`; hooks in `sim/trenches.ts`): the widest rusher a side is an edge (`isEdge`), his blocker kick-slides, mirrors and rides him round an arc to a corner behind the passer; the inside is a firm wall; the line slides to its rushers (`slideProtection`). Passer stepped up past the edge: he is ridden by. Drifted past 7.6 yd: he gets off far more. The engine's passer climbs by himself (`climbPocket`, through `qb.move`) and feels an edge from 4.1 yd, not 4.5.
- Gotcha: the engine passer's sacks swing hard on `edge.feelYds` (4.5: 0.9 a game, 4.1: 2.2, 3.8: 4.2; 60 games each; now 4). The rush clock (a passer who never throws) does not move with it.
- No rolls added. The edges are fixed at the snap (`LineState.edges`): a stunt, or a man you send late yourself, doesn't change who is one. Test: `engine/test/next_ol_pocket.test.ts`.
- Chips (`next.ol.chip`, `sim/next/ol_chip.ts`; called in `snap`, run in `trenchTick`): a back, else a tight end, past the first two reads bumps an edge whose matchup is 0.12 or better on his way out (`LineState.chips`, then `chipped`; event `chip`). No rolls. Never on a play fake. His route's clock starts when he is done. Test: `engine/test/next_ol_chip.test.ts`.
- Blitz pickup (`next.ol.pickup`, `sim/next/ol_pickup.ts`; run in `trenchTick`): a defender off the snap's count who heads at the passer (`LineState.coming`) is taken by a spare lineman (free, or second on a double team), else a back who can get there in time. Against a four-man rush, straight in, a steered linebacker is blocked 97% and sacks 4% (16% before); bent wide of the tackle, still 11%. With five coming at the snap there is no spare lineman: a back takes a slot man (70% blocked) but stays the outlet against a linebacker he can't reach, who gets home 18%. Pull out and the blocker lets you go (`graceMs`). He joins `rushers` once blocked. No false alarms in 800 plain snaps. Test: `engine/test/next_ol_pickup.test.ts`.

### CV
- Zones that match (`next.cv.match`, `sim/next/cv_match.ts`, off by default): on a called pass, until a catch or a scramble, `coverageDefense` asks `planZones` once a tick and `zoneCommand` steers each zone man who isn't breaking on the ball. The break on the ball, runs and after the catch are the old code. Deep zones take one deep man each (deep crossers too, the old hole); a vertical they can't take is run with underneath, and a free deep zone gets over the top of him; the rest is shared out at least total cost; a man with nobody slides up to `squeezeYds` toward the nearest threat. Who has whom is `state.defense.cv`, absent while off. Poach safeties keep their own rules; a man a person steers gets no receiver.
- It also plays the leftover safeties behind man, hybrid and cover1 (yards level there: 6.0 to 6.2).
- Measured (8 book passes x 7 zone calls, 5,600 snaps each way, seeds not used for tuning): yards a pass play 6.9 to 5.2, two deep 8.2 to 5.1, sink 5.1 to 5.8 (the one call it doesn't help), completions 65% both, picks 2.5% to 3.3% of throws.

### MN
- Press and trail (`next.mn.press`, item 15; `config/next/mn_press.ts`, `sim/next/mn_press.ts`): man calls only. `createPlay` walks a corner or safety over a split receiver up to the line if he presses, head up (`press.call` `auto`/`press`/`off`; a side draw, slots less often). `pressTick` (step, before `releaseTick`) settles one fight per receiver (coverage, strength, route running, agility and size), whoever put the defender there (so a coach's spot or PS's press works; a person steering him holds it off): `press` event with `jammed`/`draw`/`beaten`. The receiver's cost lives in his own path (`holdUntilMs`, `jam`), so projections include it. A presser then takes leverage (inside; outside a slot in Cover 1) and trails on the hip: `manSpot`, the hook in `coverageDefense`'s man branch. Anyone playing off covers as before.
- Press measured (engine QB, neutral, off then on, 8 pass plays x 600 seeds): man 73.8% / 6.05 yds, 73.1% / 5.92; Cover 1 69.9% / 6.12, 67.3% / 6.01, with 20+ yd gains 4.5% then 5.8%. Seed ranges of 150 move these by half a yard: use 600. Runs change only where someone presses: Cover 1 outside zone 7.7 to 9.0 yds, sweep 10.3 to 11.3 (300 seeds). Near the goal line defenders already stand within a jam's reach, `press.call: 'off'` or not.
- Sharper breaks (`next.mn.breaks`, item 16; `mn_breaks.ts`): `sharpRoute` marks a route at the snap (`path.sellYds`): a lean away from the first break on stems of 7+ yds by men split 6+ yds, and turn, drive and speed kept out of a break by route running. All in the path, so projections hold. A tight end doesn't lean: it made a Cover 2 half swap men and smash went from 11 to 23 yds a snap.
- Receivers who adjust (`next.mn.adjust`, item 16; `mn_adjust.ts`): `adjustRoutesTick` (step, before the QB decides) gives a man a new path at a decision, then leaves it alone; nothing once the ball is leaving. The scramble drill (the passer out of the tackle box, or late under pressure), sitting down in a zone's hole, bending away from a man. The defense answers the drill (`adjust.plaster`, hooks in `coverageDefense`): zone defenders take the nearest free man, and go to a ball thrown in it from up to 15 yds. Without that, rolling out and tapping a seam gained 34 yds a snap against Cover 2 (now about 9, 5 with it off). State: `scrambleDrill`, `path.adjust`. The engine's QB seldom starts the drill; a person rolling out does.
- Rubs (`next.mn.rubs`; `mn_rubs.ts`): a man defender whose way to his man is crossed by another receiver loses about half a step going round, or trades men (seldom; never one with a duty). Nobody on offense seeks contact, so there is nothing to flag. State: `mnRubs`.
- Recovery (`next.mn.recover`; `mn_recover.ts`): 1.4 s after the snap a man defender chasing a receiver who runs straight on, 1.5+ yds behind, makes up ground (`moveDisks`); on a ball thrown at that man he stays on him (`ridesHisMan`) instead of going to where it lands, but only from behind: level or in front he plays the ball. Why: `ballBreak.arrive` makes a defender slow and wait at the landing spot while his man runs through. Scripted throws in man (lane off, then on; 120 snaps): late slant to the slot 22.6 to 14.4 yds a snap, twelve throws on average 12.1 to 10.3. Zone defenders still wait at the spot.
- Parts have their own `enabled`; each part's test switches the others off, `mn_together.test.ts` plays them at once.
- Wide receivers are off a portrait phone's screen before the snap, so only a press on a slot shows there; `press` events are there for a callout or a clip.

### DU
- Nothing merged yet.

### PB
- Nothing merged yet.

### PS
- Nothing merged yet.

### AD
- Nothing merged yet.

### AO
- Nothing merged yet.

### KI
- Kicks struck by hand (`sim/next/ki_kick.ts`, numbers in `config/next/ki.ts`): `next.ki.press` (power, aim) moves `punt`, `fieldGoal` and `extraPoint` through `struckPunt` / `struckChance`, on the engine's own rolls in the same order. The even press (`evenPower`, `evenAimYds` off) is today's kick (in a crosswind, once aimed off for the drift); no press, or off, changes nothing. Test: `engine/test/next/ki_kick.test.ts`. The even press's size is a guess at a thumb, not measured.

### WX
- Nothing merged yet.

### AN
- Nothing merged yet.

### MO
- Nothing merged yet.

### AU
- Nothing merged yet.

### PF
- Nothing merged yet.

### PT
- Nothing merged yet.

### BL
- Nothing merged yet.

### PU
- Nothing merged yet.

### RF
- Nothing merged yet.

### MQ
- Nothing merged yet.

### ST
- Nothing merged yet.

### BZ
- Nothing merged yet.

### FX
- Nothing merged yet.

### RD
- Nothing merged yet.

### TR
- Nothing merged yet.

### PL
- Nothing merged yet.

### PD
- Nothing merged yet.

## Next
(What the next session should pick up, in order.)
- Q9 part 3a-ii: carrier choice by the AI/league (nothing names a carrier yet). On mesh plays a WR/TE on the line never meets the QB (the QB path is unchanged), so the QB keeps it; only a direct snap (`directPower`; `iso` meshes with a back, so a WR/TE can't carry it) puts the ball in a non-back's hands. A useful WR/TE carry needs a play shape (reverse, end-around, pitch) or a QB path to the carrier.
- (game_screen, not engine) Wire the flick to `speedYdsPerS`: send its mph × 1760/3600 on the throw (finite: Infinity is played as no speed); its `topMph` should be the engine's top (`armTopSpeed` in mph), and its reach/label can follow `speedRangeYds`.
- `presnapSpots(config, setup)` (createPlay.ts) gives the tick-0 spots and the ball's spot without building a play; `createPlay` is unchanged (Film Room alignment reads it).

## Gotchas
- Drill rows' giving-up rules (`beatenGiveUp`, `wholeDefense`, `recycleBehindYds`) are off by default; `Stone.beaten` only ever exists with them on.
- Throw speed: a person's `speedYdsPerS` replaces `ballSpeed` × arm × the style's `speedFactor` (the style still sets miss and catch); `ticksTo` keeps the old product untouched when absent, so keep that expression's order if you touch it (bit for bit). With a person's speed the range is `speedRangeYds` (finite even at Earth's gravity, where the engine's own throws have no cap). The engine's own wind timing uses bare `qb.ballSpeed`; a person's uses his speed (documented difference).
- Known asymmetry under `formation.mirror`: the run-blitz safety always rolls to the offense's right (`packageSpots`, `cx + runBlitz.boxOffsetYds`), so on a flipped play he rolls to the weak side. Possible follow-up: roll to the strong side (changes the fingerprint; ask J). Line ids are reflected on a flipped snap (o6 is the right end); personnel is filled by spot, not id.
- A new left/right rule in the engine must say what it does under `formation.mirror` (as-drawn sides are reflected by `pathFor`; field-side rules like the strong side already follow the men).
