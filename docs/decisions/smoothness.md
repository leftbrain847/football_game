# Smoothness

J, 2026-12-18: no stall before the snap or after the whistle. Lane PF of the 2026-12-23 away run: measure, then fix the worst first.

- **How it is measured:** `tools/smoothness/measure.mjs` plays real snaps headless with real taps (390x844, `--nodraw` so the software GPU's own time is out of it) and reports each stage's frame gaps and the page's own work per frame; `hitches.mjs` names the functions in each long task. The numbers are the machine's, for before and after. They are never a phone's.
- **Players' shadows** (`src/client/game/shadow_cost.ts`, `SHADOW_COST`): three keeps one shader choice per material, and bodies (skinned) and helmets (rigid) shared one depth material, so the shader was worked out again for nearly every shadow of every frame. Skinned meshes now cast through a depth material of their own with the same settings. The helmet's strap and face mask cast none of their own (a painted man's one mesh holds them at no extra draw): on and off differ by at most 2 of 255 on the toy boards and 7 on grass, in about 110 of 329,160 pixels.
- **The warm-up draw** (`Stage.drawOffscreen`, `warmTarget`) drew into an ordinary target, which gets shaders of its own (no tone mapping, linear color). Phones draw straight to the screen, so there a second set was linked that no frame used, and the screen's own still linked on their first frame: on phones its target now passes for the screen. Desktop draws through post effects into an ordinary target, so it keeps one.
- **Building the players** (`SPREAD_WARM` in src/game/warm.ts): one man's gear was one job of 40-170 ms, and 22 ran back to back: in the picker, before the snap, into the first live play, and again right after the whistle at a change of possession. Each is now three jobs (body, gear, helmet: `PlayerKit.warmBody`, `warm`, `warmPieces`), with drawn frames between them and none while the ball is live. The other two units start as soon as the players are in and use every pause (`early`), so a turnover has little left to build, and what is left goes faster (`turnoverRestFrames`). Men built once are skipped. Oklahoma Run, hardly ever between plays, doesn't wait for the whistle. The toy paint's shaders are linked ahead with the players' (`FieldPlay.precompile`).
- **A turnover in the first plays** (`buildAtLineUp`): 22 men nobody had built came on at once, 1.0-1.4 s in one frame. The line-up now builds two; the others wear the closest body of their own kind of build that is built, at their own height, until their own is, which is first in line (`PlayerKit.closestBuilt`, `FieldPlay.takeBorrowed`). About 0.3 s now.
- **Bounds** (`giveBounds`): three posed every vertex of every new body on the page to sort the draws, about 30 ms a line-up, for figures that are never culled. They are given instead.
- **A camera that goes close** (`SPREAD_WARM.levelRestFrames`): with a camera near the men (the new kicking screen's), a finer body for all 22 was built in one frame, 3.7 s headless. Men whose gear is sewn switch four a frame; of the rest, one is built every 6 frames, the biggest on screen first, and meanwhile each shows the finest level he has. New men line up at a level already sewn (`PlayerKit.ready`). The replay viewer builds on demand, as before.
- **A painted man is one draw** (`src/client/game/one_draw.ts`): under the toy looks his body, gear and helmet wear one plastic on one skeleton, so his gear mesh carries every triangle (the helmet's bound to the head bone) and the rest draw nothing. The merged shape is made in the spaced pre-build, not at the line-up. A test poses him and finds every triangle within a tenth of a millimetre of where his separate meshes put it. A man in uniform, a close face and loose cloth are drawn as before. It also ends the shader being worked out twice a man every frame for a paint worn by both skinned and rigid meshes.

  | Lined up, toy look | At the start | Shadow fix | One draw a man |
  | --- | --- | --- | --- |
  | Draw calls a frame | 234 | 197 | 77 |
  | Shader programs | 17 | 12 | 8 |
  | Page's own work a frame, median of two runs side by side | not run | 5.8 and 6.1 ms | 4.6 and 4.4 ms |
- **What is left:**
  - One building step is still 30-60 ms here for a far body and up to about 230 ms for a close one, inside 3d_engine (`gearLevel`, `applyBodyFat`). 3D_engine #348 halves the gear part. The first step also pays 100-250 ms once for tables, right after you pick a team. A worker would take it all off the page, but the one-page build carried none then (since 2026-12-30 it carries the league sim's, [season_speed](season_speed.md)).
  - **Held sideways**, the field's canvas is 456 px wide beside the play picker and 844 for the snap, so its drawing surface is rebuilt twice a play: 0.4-0.9 s headless, all of it in setting the canvas size. Software graphics surely make that worse than a phone does; nobody has timed a phone. The fix is to leave the canvas full width and shift the picture beside the picker (three's `setViewOffset`), which touches taps, the camera fit and the picker's layout.
- **Not done, J's call:** 3d_engine means close bodies to share a bake, but snaps each control on its own, so nearly every man is his own: 42 bodies in two teams' four units. Reading builds to the nearest 2 BMI points (at most about 7 lb off, height exact) makes it 16. It changes "each figure his own body" (bodies_on_the_field.md), so it waits.

## Measured (2026-12-23, headless, 8 plays, --nodraw --profile)

| | Before | After |
| --- | --- | --- |
| Draw calls a frame, lined up | 234 | 197 |
| Shader programs linked | 17 | 12 |
| Page's own work a frame, mean | 6.6 ms | 6.1 ms |
| Shadow pass, share of the run | 10.8 s | 7.6 s |

One run each, so the times are rough; the draw calls and programs are exact.

Building the players, two 8-play runs each. Other work was running on the machine, more of it during the first pair, so the gaps matter more than the averages:

| Frames that took over 100 ms | Shadow fix only | With the spread-out building |
| --- | --- | --- |
| In your picker | 4 and 6 | 4 and 5 |
| Lined up, before your snap | 3 and 7 | 0 and 0 |
| First live plays | 0 and 4 | 0 and 0 |
| After your whistle | 12 and 6 | 0 and 0 |
| In their picker | 5 and 0 | 1 and 0 |

Left: the picker of the first two plays (one-off tables, the first bodies, and the first line-up with the real players at about 170 ms).
