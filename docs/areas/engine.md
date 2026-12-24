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
- Wraps, drags, gang tackles (`next.tk`, `sim/next/tk_grip.ts`): the tackle roll in `yacTick` is unchanged; when it lands, `gripOrDown` either brings him down as before or sets `CarryState.grip`. Held: `gripSpeed` in `speedScale`, holders coast (`isHolding` in `moveDisks`) and are placed on him by `gripTick` (first thing in `yacTick`); any free defender who reaches him joins and ends it. Down always goes through `tackled` (spot = furthest he got while held). A person fights out with truck, stiff-arm, spin or protect only (`gripAllows`, `gripMoveFactor` in `moves.ts`).
- For the drawing (AN): event `wrap` { tacklerId, carrierId, holders } when each man gets on him, `tackle.helperIds` for who helped; `renderView` shows holders as `engaged`. Tests: `engine/test/next/tkGrip.test.ts`. A hit, a dive and an arm out of a block still end it at once.
- Wrap or big hit (`next.tk.hit`, `sim/next/tk_hit.ts`): `hitPower` 0–1 (closing speed, weight, strength) leans his style call (`hitLeanedOdds`) and sets the fumble chance (`jarFactor`); off line it holds less (`hitChanceFactor`) and a whiff keeps him out longer. For DU's hit stick: `bigHit(state, carrier, tackler, config, power, tackled)` is what a landed one does. For AN and AU: `tackle.hit` and `brokenTackle.whiff` carry the power. Tests: `engine/test/next/tkHit.test.ts`.

### BC
- Stumbles (item 3, `sim/next/bc_stumble.ts`, numbers `next.bc.stumble`): a free tackler's miss, a truck or stiff-arm, or a tackle that only glances off (`glances`, asked in `yacTick` of a tackle that would hold) sets `PlayState.stumble`. `balance` 0-1 drains, his ratings and the stick along `lean` bring it back; 1 = `stumble` event `recover`, 0 = he goes down where he falls and the man who tripped him gets the `tackle`. Holding the way of the lean is best, hard hits lean wider (`leanPerSeverity`). All draws are side draws (`mix`): a snap where nothing glances or stumbles is identical to off. No move but `protect` meanwhile. TK: call `startStumble(state, defenderId, severity, config)`; the tick runs whenever `state.stumble` is set, BC's switch or not. Tests: `engine/test/next/bc_stumble.test.ts`.
- Chains and pace (item 4, `sim/next/bc_chain.ts`, numbers `next.bc.chain` and `.pace`, state `PlayState.bc`): a different contact move may follow one that wasn't held once its hop or shove is done (`canChain` in `canMove`; pressed early `holdMove` keeps it as `bc.next`, `rhythmTick` sends it); more stamina, less speed lost, at most `maxLinks`. The same move again: odds × `repeatFactor` and more speed lost (`repeatSlow`) each time (`chainSpec`, `chainOdds`; a shorter hop made timed jukes better, not worse), engine-run carriers too. A `pace` jog of 150-700 ms let go is a hesitation (`hesitate` event): the nearest free man in front may freeze, less the faster he runs. Tests: `engine/test/next/bc_chain.test.ts`.
- Reach and skinny (stretch, `sim/next/bc_reach.ts`, numbers `next.bc.reach` and `.skinny`, state `PlayState.reach`): within `rangeYds` of the goal line or the sticks a hurdle press (or a truck press with nobody square in front) dives. The ball is `reachArm` ahead of him for the plane, the spot and the fumble; no sideline until he lands; down where he lands (`reachTick`). Engine-run backs dive too (sticks from 3rd down). `protect` makes him smaller in `separate` and eases `trafficFactor`. Tests: `engine/test/next/bc_reach.test.ts`.

### QB
- Ball placement (`sim/next/qb_placement.ts`, numbers `next.qb.placement`; docs/decisions/ball_placement.md): `placeBall` in `launch` sets the aim and `ball.place` (lead / backShoulder / side / sitting; high / chest / low); `placementEdge` in the contest, `toBall` in `moveDisks`, `throughCatch` before `startYac`, the catch height in `renderView`. No rolls. Gotcha: the receiver works to `place.spot`, never to `ball.to`, or the passer's miss is erased. Test: `engine/test/next/qb_placement.test.ts`.
- Accuracy from the body (`sim/next/qb_body.ts`, numbers `next.qb.body`): `throwBody` gives a throw its platform (`set`, `moving`, `run`, `across`, `backFoot`, `hit`), a miss factor and a lean (run: the way he runs; across: short; back foot: long; hit: short). A step up is free, charging the line costs like a run, and his own drop only widens it (a back foot needs `qb.move.y < 0`). It replaces `movingErrorFactor` in `scatter` and in `heuristicQb` while on; `qb.pressure.errorFactor` still applies on top. No new roll. `qb.setSinceMs` (when his feet got set) and the `throw` event's `platform` exist only while on.
- Tuned to today's box score over 160 games. AI passers almost never throw across the body, so that part is tested on a person's throws only. Every passer is right-handed.
- Pump fake (`sim/next/qb_pump.ts`, numbers `next.qb.pump`; input `pumpFake`, a person's only): up to `men` zone men whose break it is may bite (seeded, by awareness, less each pump of the down), each on the clock and range he takes a real throw with (`throwBreak` in `coverageDefense.ts`), and goes to the spot for `biteMs` (`qb_pump_bite.ts`), even once the real ball is up; men in man coverage don't. A throw inside `armMs` is wild. The engine's own QB never fakes. `pumpFake` is the last code in `INPUT_TYPES` (src/league/playlog.ts): append after it, never before.
- The engine's own passer moves (`sim/next/qb_feet.ts`, numbers `next.qb.feet`): `fitDrop` at the snap (short, medium or deep by `PassPlayDef.depth`), then `pocketFeet` in `qbTick` steers him off the rush through `qb.move`, as a person's stick would, and sets his feet after. No rolls. With `next.ol` on the step up belongs to `climbPocket`: this only slides (`climbPocket` zeroes any move up or back each tick), and leaves an upward `qb.move` alone. Boots and rollouts keep their own path. A person's passer keeps the book's drop. Test: `engine/test/next/qbFeet.test.ts`.
- Tests: `engine/test/next/qbPump.test.ts`, `engine/test/next/qbBody.test.ts`. Next: ball placement (item 6, branch `qb2-ball_placement`).

### CT
- Catch types (`next.ct`, `sim/next/ct_catch.ts`): `catchPlan` (the person's `catchCall` input for this throw, else `autoCatchCall`) is read once in `arriveBall`: `catchEdge` goes into the contest as `Flight.catchEdge` (one man's edge, plus the ball's own score), `gather` slows him after it through `yac.armSlow`. No rolls of its own. Event `catchCall` when the ball comes down. Tests: `engine/test/next/ct_catch.test.ts`.

### RU
- Second level (`next.ru`; `config/next/ru.ts`, `sim/next/ru_second_level.ts`): on a run, `ruStart` re-reads who has whom without crossing (`match`; two leaders on a gap run leave the end man for the first puller), linemen left over double a neighbour's man and one climbs (`combo`, `LineState.ru.combos`, `comboTick`), blocks past the line lead their man (`climb`), pullers take whoever is at the hole (`lead`), receivers block from the snap (`stalk`, `Stone.block.slow`). No roll is spent; passes are untouched. Hooks: `runLine`, `lineCommands`, `trenchTick`, `moveDisks`, `yacTick`. Test: `engine/test/next_ru_second_level.test.ts`.
- Lanes that develop (`next.ru.lanes`, `sim/next/ru_lanes.ts`): each down lineman holds or chases (`LineState.ru.fights`, one side draw at the snap, chasing less often the more aware he is; none for a person's own lineman) and the block turns him that way (`laneBlock` moves `Engagement.drive`), so the hole, the cutback or the bounce opens. The engine's back reads the grass (`laneRead`) and the lane he picked is kept as `CarryState.lane.read` (the `runLane` record uses it, since his aim may sit beside its spot). A scripted thumb that cuts back when the man at the hole chases beats one that always hits the hole by 1.1 to 1.8 yards a carry on three seed sets. Test: `engine/test/next_ru_lanes.test.ts`.
- Linebackers' own flow belongs to RF: nothing here moves a free defender.
- Wide runs (`next.ru.wide`): sweep and toss to the side with a man to spare are blocked pin and pull; he goes round the edge (`RuLine.wide` = the hole's x) and leads. The other side is blocked as before. Test: `engine/test/next_ru_wide.test.ts`.
- Next: nobody pulls away from the tight end; screens are PB's.

### OL
- Pocket with a shape (`next.ol.pocket`, `sim/next/ol_pocket.ts`; hooks in `sim/trenches.ts`): the widest rusher a side is an edge (`isEdge`), his blocker kick-slides, mirrors and rides him round an arc to a corner behind the passer; the inside is a firm wall; the line slides to its rushers (`slideProtection`). Passer stepped up past the edge: he is ridden by. Drifted past 7.6 yd: he gets off far more. The engine's passer climbs by himself (`climbPocket`, through `qb.move`) and feels an edge from 4.1 yd, not 4.5.
- Gotcha: the engine passer's sacks swing hard on `edge.feelYds` (4.5: 0.9 a game, 4.1: 2.2, 3.8: 4.2; 60 games each; now 4.15: 2.5 with every feature on). The rush clock (a passer who never throws) does not move with it.
- No rolls added. The edges are fixed at the snap (`LineState.edges`): a man you send late yourself doesn't change who is one. The rush's plan may, at the snap only: an end who crashes in a stunt isn't one, and the line slides and picks its edges without a late blitzer. Test: `engine/test/next_ol_pocket.test.ts`.
- Rush with a plan (`next.ol.rush`, `sim/next/ol_rush.ts`, numbers in `config/next/ol_rush.ts`): `rushTick` calls it on the snap's tick (`LineState.plan`) and runs before `trenchTick`. Each rusher's first move by the matchup, then a counter, then a stalemate (`rushPhase`); an end and tackle may swap lanes (`stunt`); a called linebacker may come late (`delayedBlitz`). Side draws only.
- Chips (`next.ol.chip`, `sim/next/ol_chip.ts`; called in `snap`, run in `trenchTick`): a back, else a tight end, past the first two reads bumps an edge whose matchup is 0.12 or better on his way out (`LineState.chips`, then `chipped`; event `chip`). No rolls. Never on a play fake. His route's clock starts when he is done. Test: `engine/test/next_ol_chip.test.ts`.
- Blitz pickup (`next.ol.pickup`, `sim/next/ol_pickup.ts`; run in `trenchTick`): a defender off the snap's count who heads at the passer (`LineState.coming`) is taken by a spare lineman (free, or second on a double team), else a back who can get there in time. Against a four-man rush, straight in, a steered linebacker is blocked 97% and sacks 4% (16% before); bent wide of the tackle, still 11%. With five coming at the snap there is no spare lineman: a back takes a slot man (70% blocked) but stays the outlet against a linebacker he can't reach, who gets home 18%. Pull out and the blocker lets you go (`graceMs`). Six called at the snap: the slide leaves one man free (`nobodyHas`); the back counts him before the snap and takes him instead of chipping or running his route, and the engine's passer feels a man nobody has from the full 4.5 yd. He joins `rushers` once blocked. No false alarms in 800 plain snaps. Test: `engine/test/next_ol_pickup.test.ts`.

### CV
- Zones that match (`next.cv.match`, `sim/next/cv_match.ts`, off by default): on a called pass, until a catch or a scramble, `coverageDefense` asks `planZones` once a tick and `zoneCommand` steers each zone man who isn't breaking on the ball. The break on the ball, runs and after the catch are the old code. Deep zones take one deep man each (deep crossers too, the old hole); a vertical they can't take is run with underneath, and a free deep zone gets over the top of him; the rest is shared out at least total cost; a man with nobody slides up to `squeezeYds` toward the nearest threat. Who has whom is `state.defense.cv`, absent while off. Poach safeties keep their own rules; a man a person steers gets no receiver.
- Eyes and breaks (`next.cv.eyes`, `sim/next/cv_eyes.ts`; `eyes.enabled` false = matching only): zone men see where the passer looks after their own reaction time and lean that way, all the way at `stareMs`. The engine's passer looks at his current read, then his target; a person's points his shoulders by moving in the pocket (`qb.move`), standing still tells them nothing. A person's shoulders bring the far side over and set the near side to jump; at a stared-at receiver only the nearest man jumps. A lean holds until a man has seen the throw (his own clock from `launchMs`, by awareness, x `jumpFactor` or `fooledFactor`, settled at the throw in `cv.late`; a jumper goes `jumpLeadMs` early). While it's on a person's throw is broken on from the release, not the button (250 ms fairer, as the engine's always was).
- Eyes measured with scripted people (3 zone calls; nearest defender at the catch, completions). Throws spread over the four receivers, drift to 2.0 s, set, throw at 2.4 s (840 snaps a row): matching only 0.9 to 1.0 yds whatever he does; eyes, still 1.2 yds and 33%, drifting toward it 1.1 and 27%, drifting away 1.7 and 35%. Every throw to the wide man on the right (1,100 a row): still 1.1 and 34%, toward 1.0 and 33%, away 1.2 and 37%. So looking off pays by a little to a lot, by route; a stare costs a little. Standing still is about 0.3 yd looser than matching only (the release clock). Against the engine's passer eyes are level with matching only (5.0 to 5.1 yards).
- Man defenders and poaching safeties still react from a person's button press, zone men from the release.
- A vertical run with underneath is let go `carryToYds` past the underneath zones' depth, so late checkdowns aren't left alone (two deep, fresh seeds: 5.7 to about 4.8 yards, 20+ gains 13% to 10%).
- The passer leaves the pocket (`next.cv.plaster`): the underneath spots slide with him, and once he is `pocketYds` across each man stays on the receiver he has, however far, until he is back within `backInYds`, and the nearest free man closes on where they saw him when he comes at the line (not off a back nobody has). Measured on the book's boot from midfield (250 seeds a call, eyes on): 5.8 to 4.5 yards over six zone calls; quarters 4.9 to 2.7, trap 7.0 to 4.8, sink 7.9 to 6.5, tampa 4.3 to 3.1, two deep and cover 3 about level. That is the slide and the plaster: the engine's boot never comes within `attackYds`, so the free man's charge is covered by tests only. A coach's `cover` man plasters and charges like any zone man.
- Gotcha for everyone: the default engine's own slide, `defense.match.launchShift`, never does anything (`coverageDefense` calls `launchShiftOf` with receivers only, so it never finds the passer). Left alone: fixing it moves goldens.
- It also plays the leftover safeties behind man, hybrid and cover1 (yards level there: 6.0 to 6.2).
- Matching only, measured (8 book passes x 7 zone calls, 5,600 snaps each way, seeds not used for tuning): yards a pass play 6.9 to 5.2, two deep 8.2 to 5.1, sink 5.1 to 5.8 (the one call it doesn't help), completions 65% both, picks 2.5% to 3.3% of throws.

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
- Rush the passer yourself (`next.du`, `sim/next/du_rush.ts`; docs/decisions/your_defender.md): `defMove` input (swim, rip, bull, spin, `dir` = the field's side). The blocker's hands, lean and anchor live on `human.rush` (only with the feature on), moved on by `duRushTick` after `trenchTick`; a press spends one roll. `duRushCue` is what the screen draws. `defAction` while blocked is a plain rip toward the ball. Tests: `engine/test/duRush.test.ts`.
- Playing the ball and the hit (`sim/next/du_ball.ts`): `defMove` pick, swat, hands, hit; `human.jump.how` and `human.du` hold them (feature on only). Hooks: `contestBoost`, `humanCommand`, `launch` (`duBat`, after `battedBy`), `step` (`duFeetTick`, `duHitTick` before `yacTick`, `duCatchTick`), `moveDisks` (`duTurn`). A `defSteer` shorter than `strafe.below` strafes. A big hit calls `tackled(…, 'hit')`: TK owns what that does. Tests: `engine/test/duBall.test.ts`.
- Beating the snap: `defMove` getOff (`canGetOff`, `duGetOff` in `du_rush.ts`; `human.du.getOff` 0–1), no roll: a burst off the ball and `getOff.edge` on his moves for `edgeMs`.
- Strip sack (`stripped` in `du_ball.ts`): ends as `fumbleLost` with reason `sack`, the passer as `targetId`; recovered by his side, it is the plain sack with a `fumble` event before it. BL's live ball doesn't see it yet.
- Next: a wrap you hold (needs TK's grip).
- Gotcha: `sim/next/du_rush.ts` reads `trenches.ts`; `human.ts` reads both. Never import `human.ts` from `sim/next/`.

### PB
- Option plays (`config/next/pb.ts`, `sim/next/pb_option.ts`, off by default): a read option and two RPOs. The call is a pass with `call.option` (the run it may become); `PlayState.option` holds the key, his seeded choice (crash or sit, a side draw) and the stage. The ride lasts `option.rideMs`; hands off gives it (the call turns into the run, `handoffTick` does the exchange), a `qbMove` pulls it (read option: the QB runs; RPO: protection forms and he can still throw), a throw goes at once. No new input types, so logs and replays are unchanged. During the ride the key is out of `line.rushers` and every assignment (a pulled RPO builds a new line, and he may rush in it). No pitch counts for `option.noPitchMs` after a pull. An RPO's key who sat covers the target until the throw; a keep freezes the corners and safeties (`freezeMs`, `freezeBreakYds`). Numbers were tuned at Pro on TQ's harness: the right read must beat the wrong one both ways.
- Receiver carries (`sim/next/pb_wide.ts`): jet sweep, end-around, reverse. A run call with `wideId`; `PlayState.wide` holds the man and the way he goes; `wideTick` replaces `handoffTick` and gives it when he is `wide.meshYds` away, not at a set time (a reverse has two exchanges, so two `handoff` events; until the second the back runs the design, the stick and pitches wait). One defender sets the edge (`wide.force`). No receiver in the slot: the back runs it.
- Screens (`sim/next/pb_screen.ts`): back, bubble, tunnel, tight end. The target runs his own path; at `releaseMs` the named linemen leave their men (`Stone.split`, so they block downfield after the catch) and everyone takes the defender nearest the catch. A route set on the target at the line makes it a plain pass.
- Shot plays (`sim/next/pb_shot.ts`): play action whose safeties may bite (seeded by awareness at the snap, `PlayState.shot.biters`), so the deep ball is the read, not a guess.
- `bookOf(config)` is the book with the added plays, `runDefOf(config, id)` any run by id: use them instead of `plays.entries.find` / `run.plays.find` for a called play. AI callers still read `plays.entries` only, so no AI calls these yet.
- Gotcha: `sim/next/pb_option.ts` is imported by `state.ts` (types only), `trenches.ts` and `playbook.ts`; it takes `snapRun`, `startLine` and `scrambleNow` as arguments so nothing loops. Tests: `engine/test/next/pb_option.test.ts`.

### PS
- Calls at the line (`sim/next/ps_line.ts`, numbers `config/next/ps.ts`): the `lineCall` input (`slide`, `keepIn`, `mike`, `shift`, `corners`, `showBlitz`, `hardCount`) lives in `PlayState.atLine`, absent until the first call; every hook gives the engine's own answer without it, so a snap with no call plays as off (tested over the whole book). The one exception: against a person's passer (`qb.policy` 'player') blitzing linebackers may walk up (`tell`).
- `hardCount` (config `count`): its `id` is which count of the snap it is, so the screen's own copy of an input and the step's never count twice. A man who jumps is really over the line (`jumping` lifts the pre-snap line for him), so lane WX's flags see offside at the snap with no link between the two.
- A defender's job (`job`, `sim/next/ps_jobs.ts`): he comes, drops or takes a flat. Kept on the man (`Stone.job`), read with the coach's jobs through `jobsNow`, so the config never changes. The rest fill the coverage in as they do for `defense.duties`, but a blitzer given a job keeps his place in the count (nobody extra comes, nobody comes for him). Measured against cover 1 and cover 3 (nickel, nine plays, 120 snaps each): no single job is better against both the run and the pass; sending four men gives up 10 to 14 yards a pass.
- `canLineCall` is what the screen asks. Press hands (`press`) stand down while `next.mn` is on. Measured (nickel, neutral men, five rushers, passer holding it): pressure inside 3 s 38% with no call, 26% with the right Mike, 62% with a wrong one (four rushers and a Mike named anyway: 28% to 37%); six rushers reach him at about 1.9 s, 3.3 s with a back kept in. Pressing lines the corners up on their receivers in zone calls too. It is a gamble (six passes, small samples): fewer yards on verticals and drive, more on slants, more sacks and picks, and big plays when it is beaten (smash against cover 3: 5.0 to 13.7 yards).

### AD
- Nothing merged yet.

### AO
- Smarter offense (`next.ao`, off by default; docs/decisions/next_offense.md): `sim/next/ao_caller.ts` (exported through `series/callers.ts`) picks the AI offense's play from the usual caller's odds, tilted by the coverages shown on finished snaps (`edge`: a measured play x coverage table), its own results, set-ups, an opening script, shots, a two-minute drill and a late lead. `aoCall(view, plays, config.next.ao, config.defenseCaller)`; the view has no field for the call to come. The layer changes no snap, only which play is called. Test: `engine/test/next/ao_caller.test.ts`.
- New engine plays need an `edge` row (else the average row for their kind and depth is used).

### KI
- Kicks struck by hand (`sim/next/ki_kick.ts`, numbers in `config/next/ki.ts`): `next.ki.press` (power, aim) moves `punt`, `fieldGoal` and `extraPoint` through `struckPunt` / `struckChance`, on the engine's own rolls in the same order. The even press (`evenPower`, `evenAimYds` off) is exactly today's kick; no press, or off, changes nothing. Test: `engine/test/next/ki_kick.test.ts`. The even press's size is a guess at a thumb, not measured.

### WX
- Stamina (`sim/next/wx_stamina.ts`, `config/next/wx_stamina.ts`): the snap's `next.wx.stamina.tired` takes speed, accel, turn (`diskParams`) and block power (`engagementDiff`) from tired men; empty or off = unchanged.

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
- Team pursuit (`next.pu`, `sim/next/pu_pursuit.ts`, off by default; docs/decisions/team_pursuit.md). Hook: `moveDisks` calls `pursuitPlan` after the policy and writes its commands over the line's, so they win and skip `breakdownCommand` (the force and the last man call it themselves). `chasersOf` says who is free: change it there when a new state (a wrap, a loose ball) should keep a man out. Jobs live in `DefenseMemory.pursuit` (absent when off), only so they don't flicker. Test: `engine/test/next/pu_pursuit.test.ts`.

### RF
- Run fits that hold (`next.rf`; `config/next/rf.ts`, `sim/next/rf_fits.ts`): on a run `rfStart` puts `LineState.rf` on the line: gaps are the spaces between blockers and move with them (`gapX`), one down lineman each, nobody crossing (`gapsInOrder`). Every `sort.everyMs` `rfSort` gives the open gaps, most urgent first (`threatS`), to the linebackers and the filling safety, left to right (everyone bumps over when the ball goes wide). They see the ball late (`keyOf`, `reactionDelayOf` × `read.lagFactor`), before the handoff they read the back or, if aware, the pullers. `rfCommand` moves them; corners force; one deep safety stays over the top (`settle`, one tick after the snap: coverage jobs are frozen then); a blocked man sheds sooner with the ball at him. No roll is spent; passes untouched. Once the ball is past the line the usual pursuit takes over. Hooks: `runLine`, `lineCommands`, `trenchTick`, `moveDisks`. Test: `engine/test/next_rf_fits.test.ts`.
- With `next.ru` also in: `rfStart` takes the line `ruStart` returns, `rfSort` runs after `comboTick`.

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
