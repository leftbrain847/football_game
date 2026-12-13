# Designer: all eleven, offense and defense, any placement and duty

J approved (Q9, 2026-12-12): "All-11 play designer, offense and defense: any placement and duty the league's rules allow."

## Where it starts
Offense already places all eleven (`play_designer.md`, `designer_all_eleven_live_legality.md`): the five others, the QB and the five linemen can be dragged anywhere, linemen report and run routes, numbers are set, and legality is the league's formation rules plus the engine's limits. What was missing is one model of *duties*: each man's job was spread over `men[i].route`, `line[i].route`, `run.carrier`, `pass.action` and `pass.reads`, and nothing said which jobs a man may take under the league's rules, or why not. Defense has no designer: the engine lines a defense up from a package (`formation.defensePackages`, `defenseAlignment`) and plays a call (shell, techniques, blitzers), not per-man spots and jobs.

## The plan (3 PRs, each shippable alone)
1. **Offense: one model for all eleven (this PR).** `src/league/adapt/eleven.ts` (pure): `elevenOf` (the QB, five linemen, five others as seats: body, spot, number, reported, eligibility under the league's rules, duty), `Duty` (`throw` with the QB's action, `handoff`, `carry`, `route`, `read`: in the QB's reads with no route of his own, `block`), `placeSeat` (anyone anywhere, by key), `withDuty`, `dutyChoices` (each duty a man could take, allowed or not, with why: a choice is allowed when the play can hold it and it adds no broken rule) and `seatViolations`. Nothing new is stored: seats and duties read and write the design's own fields, so every saved design loads, compiles and plays exactly as before (no engine change, no fingerprint moved). Tests: `test/league/eleven.test.ts`.
2. **Offense designer UI on the model (done, Q9 part 2).** The designer's man, lineman and QB panels become one seat panel driven by `elevenOf`/`dutyChoices`: every duty chip shows allowed or not, a disabled one says why (tap to light up who it's about). Visual PR, screenshots at 390x844.
3. **Defense designs and their use by staffs.** A `DefenseDesign` (eleven defenders: body DL/LB/CB/S, spot, duty: rush (gap or contain), man on a named receiver, a zone (deep third/half/quarter, hook, curl-flat, flat), spy, blitz) with its own legality (the league's defensive formation rules as data, standard: on his side of the ball, at most eleven; plus house rules) and a compile into the engine. This needs an engine knob (per-defender spots and assignments, off by default so the golden fingerprint holds); likely split into 3a (engine knob + pure model + legality) and 3b (UI, giving a defense to a staff, staffs calling and copying it like `giveDesign` for offense).

## Choices made here
- Duties are a view, not a new save format (no save version bump, old designs untouched).
- On a run nobody but the carrier has a duty other than block (the engine blocks with everyone and runs no routes on a run); a route on a run is offered as "not allowed" with that reason rather than hidden.
- Only a back (RB body) may carry today: the engine hands off to the first back. Superseded as a rule by J 2026-12-13 (below): anyone may carry; the engine change is part 3's work.
- The QB's duty follows the play's kind (throw on a pass, hand off on a run); changing the kind is a play-level choice.
- Making the carrier block is refused (someone else has to get the ball first), not silently reassigned.
- A man in the QB's reads with no route is his own duty, `read` (the engine keeps him in, the QB may look at him, the rules count him as going out), so a seat never says block while the rules treat him as a receiver.
- A duty choice compares broken rules by rule and the men named, not by wording.
- Tunables (`ELEVEN_CONFIG`): the probe route used to ask "may he go out?" and the two plain-words reasons.

## Part 2 (done): the designer's one panel per man
- Tap any of the eleven, the QB included: one panel right under the field (`seatPanel`, data from `src/client/designer/seat.ts`): heading (who, number, spot, eligible or not), Job chips from `dutyChoices` (Throw / Hand off / Carry the ball / Run a route / Stay in as a read / Block), then his route chips, his place in the reads, position, number, report eligible, back to his usual spot, and the broken rules that name him. It replaces the old separate man and lineman panels; nothing they did is gone.
- A duty he may not take is a disabled chip (dashed, dimmed) and its reason is written under the chips, "Run a route: <why>". No tap on it (the plan's "tap to light up who" is left: `dutyChoices` returns words, not the men).
- Route chips show only while a route is allowed or his: an ineligible man can no longer be given a library route in one tap and fixed after; report him (or move him) and the chips appear. On a run a WR can't be handed the ball any more (Carry is disabled: only a back carries, as the engine does); change his Position to RB first.
- "Block" now also takes him out of the QB's reads (as `withDuty` does); "Stay in as a read" is the old Block + Add to the reads.
- The QB's drop and depth stay with the play's chips, not in his panel (they are play-level and were there before).
- A tap picks the man whose mark's centre is nearest, within his tap circle (`seatAt`), not the one drawn on top: before, the back's tap circle in the gun swallowed taps on the QB, and the bunched linemen's circles overlapped.
- Drawing a route ends when another man is picked, and never starts or continues for a man who may not have a route (`canDrawRoute`, the route chips' gate), so a stroke can't give an unreported guard a route.
- An ineligible man can no longer be put in the reads as a blocker (Stay in as a read is disabled for him, with why); the reads chip shows only for a man who runs a route or is already a read.
- Nothing stored changes: the panel writes through `withDuty` and the same fields as before, so old designs load and play the same.

## Part 3 plan (J, 2026-12-13)
- **Anyone may carry** unless the league's rules forbid it; never flagged illegal otherwise (WR/TE carries need the engine change).
- **Receivers block on run plays**: no decoy routes on a run.
- **Defenders get spots and jobs** that coaches can change. Keep them sport-neutral where a generic concept works, so other sports aren't locked into football's model (`multi_sport.md`).
- **Pre-snap motion** is part of Q9.

### Part 3a-i: who carries (J, 2026-12-13; PR for Q9 part 3a-i)
- **Anyone may carry** unless the league's rules forbid it. The engine knob is `run.carrierRoles` (default `['RB']`, so off): a run call (`setRun` / `callPlay`) may name a `carrierId`; a named man whose role is in `carrierRoles` carries, anything else (no id, unknown id, a defender, a role not allowed) falls back to the first RB, bit for bit as before.
- **Path (J, 2026-12-13):** a non-back carrier runs the run play's back path translated to start where he is at the snap: his designer-placed spot, or where pre-snap motion (`setMotion`) left him (the shift from the back's spot to his, taken from his disk at the snap, not his formation slot). Same shape as the back's, so the same hole and lanes. The QB's mesh path is unchanged: a WR/TE standing on the line never meets the QB, so on a mesh play the QB keeps it as on any missed mesh; a direct snap (`directPower`, `iso`) gives the named man the ball outright. A named QB keeps it with no handoff event. A play shape that actually hands to a wide man (reverse, end-around, pitch) is later (orchestrator's note, not J's).
- Lead backs stay RB-only (the first RB is no longer excluded when someone else carries, so he leads). Receivers already block on designed runs; a test pins it.

### Part 3a-ii: defender spots and jobs (J, 2026-12-13)
- **Defenders' spots and jobs are coach-editable, sport-neutral, off by default.** `formation.defenseSpots` (`({x,y}|null)[]` by defender id order, x from the ball in the field frame, y past the line; `null`/absent = the package's own spot; kept on his side of the ball and on the field) and `defense.duties` (defender id to a duty).
- **Duty kinds are generic:** `guard {targetId}` (one man), `cover {area}` (a space; football's area ids live in `defense.areas`, a football layer), `watch {targetId?}` (a spy; the passer when unnamed), `pressure` (rush: any man joins `rushersOf`). A dutied man leaves the call's shell and the others fill around him; a guarded receiver is his alone. Unknown ids or areas degrade to the call's own assignment.
- **Limit:** a `pressure` man rushes and takes no coverage duty; a coverage-duty linebacker is not picked as the blitzer.
- **Linemen can drop (J, 2026-12-13, issue #241; reverses the first limit, which kept a lineman rushing):** a lineman with a valid `guard` / `cover` / `watch` leaves the rush and plays it, like a linebacker; `pressure` or no duty, he rushes as before. Duties are off by default, so no snap without duties changes.

### Part 3a-iii PR 2: the league's carriers (J, 2026-12-13)
- **One league rule, `carriers`** (formation rules, data): RB only / RB+QB / any, default any. A design's carrier may be any of the five; a WR/TE the engine can't hand to (`canReceiveHandoff` false: a mesh run, `iso` included) is shown disabled "this run shape can't hand to him" (`engine.carrier`), never quietly a QB keep.
- **Program:** an RB carrier is swapped to the front as before; a non-back is named by `RunGene.carrierSpot` (no swap), the layer adds `run.carrierRoles`, and the call carries `carrierId` (`o<spot+1>`). Defaults emit nothing, so old output and fingerprints are unchanged.

### Part 3a-iii PR 3: motion in designs (J, 2026-12-13)
- **Motion is always allowed and can be drawn into a play design** (library first: jet, shiftIn, shiftOut, orbit). A design's man carries `motion` (an engine motion id); the program carries `formation.motions`; the snap sends `setMotion` at tick 0 after the call, so it is logged (a simmed row replays from the logged program) and replays bit for bit. The league's `motion` rule (one man, a back, never toward the line; `motion: 0` forbids it) judges the design, plus the engine's `canSetMotion`. Designs without motion emit nothing new. Audibles and AI designs that send motion come later (A7).

### Part 3a-iii PR 4: the defense design model (J, 2026-12-13)
- **Defenders can be placed anywhere and given any job the league's rules allow.** `DefenseDesign` (`src/league/adapt/defense_design.ts`): eleven seats (the engine's `d0`..`d10`), each a spot (or none: the package's) and the engine's own `Duty`; sport-neutral. Legality reuses the league's rules that speak of a defense (`maxMen`, `offside`, the same machinery as the offense) and adds no rule; engine reasons come from the engine (`dutiesOf`, field, spacing). Off by default: only a team with `GameStaff.defenseDesign` (nothing sets it until the book, PR 5) gets the layer, so no fingerprint moves. Not yet: the shareable book and staffs choosing a design (PR 5), the designer UI (3b), AI selection.

### Part 3a-iii PR 5: the defense book and staffs (J, 2026-12-13: "defense designs are shareable; once on film any team can pick one up, as offense does")
- **Same flow as offense, reused.** A design given to a team goes in that staff's `defenseBook` and the league's `defenses` lore (ids `def.<n>`, never reused). It is "on film" once the season's league snaps of it reach the offense's copy proof; then staffs that lack it, and for which it is legal under next season's rules, copy it on their `copycat` draw (up to `copy.max`). No EPA score or roster fit yet: choosing and learning from defense film is a later PR.
- **A staff's pick is plain:** the first entry naming the called package, else the first with no package, else none (no layer). A design handed straight to the game (`GameStaff.defenseDesign`) still wins. Everything is optional in the save, so a league without designs is byte for byte as before.
