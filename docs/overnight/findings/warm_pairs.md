# Warm-up by team pair (J, 2026-12-18 18:20; investigation only, branch uat_debug_overlay)

Method: UAT build of main 35459fc with debug-only timing (src/client/game/debug_perf.ts `__perf`, vendor/3d_engine/figures.js
`__gearPhases`), headless Chrome on SwiftShader, 390x844, quick game, each pair on a fresh page, left at play 0 until no
gear was built for 12 s. Phone numbers = this machine x 0.31 (J's phone: ABQ-LOU cold 17-18 s; here 56.9 s of gear CPU).

## (a) What warm-up builds

| Pair (fresh page) | First play (warmKit) | Roster (warmRoster) | Gear builds | CPU here | Phone est. |
| --- | --- | --- | --- | --- | --- |
| ABQ-LOU | 21 bodies, 19.0 s | 53 bodies, 37.9 s | 74 | 56.9 s | 17.6 s (J measured 17-18) |
| ALB-RIC | 20 bodies, 14.6 s | 53 bodies, 34.5 s | 73 | 49.1 s | 15.2 s |
| DEN-SEA | 20 bodies, 12.8 s | 60 bodies, 38.3 s | 80 | 51.1 s | 15.8 s |
| ABQ-LOU played 2nd on the same page (after ALB-RIC) | | | 42 | 28.8 s | 8.9 s |

- One build = one body's gear (`gearFor`), every body distinct; one outfit shape for both teams; 1 `prewarmLevels` (280-344 ms here).
- ABQ-LOU is not ~3x the work of other pairs on a fresh page: about 1.1-1.2x (one more first-play body, median build 709 ms vs 617-640).
- Why J saw 17-18 s vs 5-10 s: bodies repeat across the league (ABQ-LOU shares 32-38 of its ~74 bodies with each control pair)
  and the gear cache lives for the page. A page's first game pays the full cost; later games reuse about half. The ABQ-LOU
  runs were likely first on a fresh page and the others later (a guess until J reopens the page and tries a control pair first).
- Big bodies: no effect. Median build is 651-668 ms in every weight band from <200 lb to 320+ lb.
- Inside one build (share of gear CPU): garment shells 36% (body) + 11% (lod1), `coverBody` 22% + 9%, `bodyFor` 5%, loft 4%,
  merge 3%. Largest single step: `coverBody` on the full mesh, median 143 ms, max 280 here (~45 / ~85 ms on the phone).
  Its work is a per-vertex loop (14.5k vertices x each opaque garment's field) with no cross-vertex dependency; shells are the same.

## (b) Slice the warm-up to 4-8 ms a frame

A whole body can't be split today (one `runSlice` job = one `gearFor`; warmRoster's 282 ms frame on J's phone was one body).
Cutting between steps alone still leaves ~45-85 ms steps. Reaching 4-8 ms needs `gearFor` in 3D_engine as a resumable stepper
that pauses inside the vertex loops of `coverBody` and `garmentShell` every few thousand vertices.
- Worst frame from warm-up: render + 6-8 ms (no visible hitch).
- Settle (6 ms of a 16.7 ms frame, ~36%): ABQ-LOU fresh page ~49 s, controls ~42-44 s, a second game ~25 s.
- First play: its 20-22 players stay stand-ins until their gear is done: ~16 s (ABQ-LOU), ~11-12 s (controls) on a fresh page.
- A player needed before his gear is done is still built at once (~200-470 ms on the phone) unless he also shows as a stand-in.

## (c) One load card covering all warm-up before kickoff

The card runs builds back to back (no frames drawn), so its length is the gear CPU plus load and shader link (~1-2 s):
- ABQ-LOU fresh page ~19 s; other pairs ~16-17 s; later games on the same page ~6-10 s.
- After kickoff: no warm-up at all, nothing stalls.

## Recommendation

(b). It keeps every frame smooth from the first second, while (c) can't come near the 4 s budget on a fresh page for any pair (16-19 s).
Its cost: a 3D_engine change (resumable `gearFor`) and stand-ins on the first play for ~11-16 s on a fresh page. If stand-ins at
kickoff are not acceptable, add a short card for the first play's players only (~4-6 s fresh, ~2-3 s on later games) and slice the rest.
Not pursued (out of scope here): keeping sewn gear across page loads, trimming the roster warm list (53 of 74 builds are the pool and depths 2-3).

## Follow-up (J, 2026-12-18 19:14): "a snap mid-lag plays smoothly; lag resumes after the whistle"

ABQ-LOU, fresh page, SwiftShader, Watch on every snap; phone = here x 0.31.
1. Roster warm-up holds while a snap is live, by design (`DEFAULT_ROSTER_WARM.holdPhases = ['live']`). Across 4 runs (8-20 snaps), no gear finished
   during a snap except 2 builds that ran within 0.7 s of the whistle (the phase flips mid-frame). The players on the field are full gear:
   the first play's 21 bodies are built before the swap (`warmKit`, 13.5-14.7 s here, ~4.3 s phone; stand-ins only before that), and every
   live snap after the swap draws cached gear. So a snap is smooth because warm-up stops, and lag resumes when it restarts after the whistle.
2. What warm-up builds that a live play doesn't use (today, 20 plays): roster warm 53 bodies (33.5 s here, ~10.4 s phone); 19 came on
   (mostly the other unit at a change of possession), 34 never did (21.5 s here, ~6.7 s phone: depth rows 2-3, packages, the pool).
   Every body builds 3 detail levels; lod1+lod2 are 27% of gear time (which level each player draws depends on camera distance; not measured).
   Both teams' gear is needed (both are on the field). Other per-line-up cost: `prewarmLevels` ~300 ms here (~95 ms phone) per line-up on
   35459fc; #373 (merged since) removes it on most line-ups.
3. Settle and worst main-thread task (phone estimates):

| Mode | Roster gear built | Settle | Worst task after the swap | Other cost |
| --- | --- | --- | --- | --- |
| Today | 53 (10.4 s) | 17-18 s (J) | ~300 ms, about 53 times between snaps | 34 bodies never used in 20 plays |
| Lean: only on-field players, built at line-up (#debug-lean) | 17 at once at the 1st change of possession | ~4.5 s, then a freeze | ~3 s, one line-up (9.6 s here) | none |
| Next unit's starters only (#debug-next) | 19 (3.5 s); 18 came on | ~9 s | ~210 ms, about 19 times | a later sub builds at his line-up (~200 ms) |
| Slicing (estimate, needs 3D_engine) | as chosen | ~49 s today's list, ~21 s next-unit list | render + 6-8 ms | 3D_engine stepper |

Recommendation: warm only the next unit's starters (a config change in src/game: `units ['next'], depths 1, pool false`; no 3D_engine
change), on top of #373. It halves the settle (about 9 s vs 17-18), cuts the hitches between snaps from about 53 to about 19, and keeps the
change of possession free. If the remaining ~200 ms hitches still show, slicing the gear builder is the next step.

## Lean + lazy detail (J, 2026-12-18 19:56): #debug-lean-lod

ABQ-LOU, fresh page, 20 snaps, Watch; phone = here x 0.31. UAT-only patch to vendor/3d_engine/figures.js (`gearLevel`, `fitFor`, lazy
`attachLevel` and helmet pieces per level in `makeFigure`; never merged). On this camera every player draws the far level (lod2), which
is ~5x cheaper than a whole body (31-65 ms here vs ~660).
1. Lean + lazy detail, no pre-build: first play 21 bodies at lod2, 1.7-1.8 s here (~0.55 s phone; today 13.7 s, ~4.3 s). First change of
   possession: 14-16 bodies built at one line-up, 450-635 ms of gear here (~140-200 ms phone), more with helmets built for every level.
2. Pre-build the incoming unit (now + special, starters) at its far level during the change-of-possession break, one body per frame:
   20 bodies in the break, worst frame 106 ms here (~33 ms phone); the turnover line-up then built nothing. Detail levels are not switched
   mid-snap (a new level waits for the whistle).
   Left after kickoff: a line-up that brings on a man outside the pre-built list (2 and 4 such bodies in 20 plays) builds him then: worst
   line-up 312 ms here (~95 ms phone). `prewarmLevels` ~100 ms here (~30 ms phone) a line-up on 35459fc; #373 removes it on most.
   Before kickoff: 2 men near the camera build the mid level at the swap (157-181 ms here, ~50 ms phone each).
Settle (real players on, everything on the field built): gear ~0.5 s phone plus the non-gear start-up, 2-6 s on J's runs → about 3-6 s.
Caveats: the triangle budget sees only built levels, so it could pick a finer level than today (not seen); a close camera (replay, zoom)
needs mid/near levels (~40 / ~150 ms phone a man), built after the whistle.
