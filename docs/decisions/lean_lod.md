# Lean-lod: lean warm-up with lazy detail levels (default)

J, 2026-12-19 01:30: "Lean-lod as default: 3D_engine #115 is merged (0.47.0). Sync vendor/3d_engine per VERSION.json
and ship the game side as one PR (on-field bodies only, built at line-up at the drawn level, change-of-possession
pre-build, overlay behind #debug only)." Earlier (2026-12-18 20:53): "All knobs in one config object." J's phone UAT of
#debug-lean-lod: loads great, pre-snap and post-whistle lag gone, no load card needed. Investigation:
docs/overnight/findings/warm_pairs.md on branch uat_debug_overlay (never merged).

Replaces the game-day roster warm-up (screen_ux_pass.md, 2026-12-12), which sewed every body both teams could bring
on (53-60 bodies, all three detail levels each; 34 of 53 never used in 20 plays).

- **Config:** `LEAN_WARM` in src/game/warm.ts holds every knob (`lazyLevels`, `holdLevelPhases`, `fallbackDetail`,
  `incoming`, `incomingSliceMs`, `incomingDetail`); the screen reads it as `GameScreenConfig.lean`.
- **Before kickoff:** only the first play's men on the field are warmed (`FieldPlay.warmJobs`), each at the detail he
  will be drawn at (`lineUpDetail`), with 3d_engine 0.47.0's per-level gear (`gearLevel`, `fitFor`); figures are
  `makeFigure({ lazyLevels: true })`, so a figure builds only its level.
- **At line-up:** a man is built at his detail at the last line-up, else what the camera draws him at, else `far`.
- **Other levels:** built the first time the field picks them, never while a snap is live (`set(d, { build: false })`
  keeps his level until the whistle). The replay viewer builds on demand (it holds nowhere).
- **Change of possession:** the incoming units (new offense, other defense, both special teams; starters only, no pool)
  are pre-built during the break at the detail most men are drawn at, from the frame loop, one new body a frame at most
  (`incomingSliceMs` 4: already-built bodies run on in the same frame), none while live.
- **Overlay:** `#debug` or `?debug=1` only (src/client/game/debug_perf.ts); no cost when off.
- **Known limits:** an unbuilt level's triangle cost is its bare body until built (the budget can pick it; it is built
  then, never mid-snap); helmet pieces of a new body and level are built at his line-up (the pre-build sews gear and
  the head fit only); a short break can end before the pre-build does, and the line-up then builds the rest.

## Measured (2026-12-19)

Headless Chrome on SwiftShader, 390x844, the demo build, ABQ vs LOU quick game on a fresh page, Watch ▸ every snap for 20
snaps; random game seed per run. Phone estimate = here x 0.31 (warm_pairs.md).

| | main 629375f | lean-lod (run 3, after the slice fix) |
| --- | --- | --- |
| First play's gear (warm slices) | 16.4 s (~5.1 s phone) | 1.85 s (~0.57 s); runs 1-2: 3.0, 2.0 s |
| Roster warm-up | 41.1 s in 54 slices, worst 1049 ms (~325 ms) | none |
| Kit swap | 473 ms (~147 ms) | 224 ms (~69 ms) |
| Worst line-up after kickoff | 283 ms (~88 ms) | 202 ms (~63 ms) |
| Change-of-possession pre-build | none | 27 slices, 1.67 s total, worst 162 ms (~50 ms) |
| Worst main-thread task after kickoff | 633 ms (~196 ms), a line-up | 404 ms (~125 ms), a line-up during a pre-build |

Run 2 (one body a frame, before the slice fix) had a 626 ms line-up: the break ended before the pre-build, whose
frames were mostly spent on bodies already built. SwiftShader draws every frame over 50 ms, so the overlay's settle
reading is not meaningful here; on a phone it is.
