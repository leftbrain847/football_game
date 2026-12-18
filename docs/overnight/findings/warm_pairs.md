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
