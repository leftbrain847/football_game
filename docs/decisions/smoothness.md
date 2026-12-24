# Smoothness

J, 2026-12-18: no stall before the snap or after the whistle. Lane PF of the 2026-12-23 away run: measure, then fix the worst first.

- **How it is measured:** `tools/smoothness/measure.mjs` plays real snaps headless with real taps (390x844, `--nodraw` so the software GPU's own time is out of it) and reports each stage's frame gaps and the page's own work per frame; `hitches.mjs` names the functions in each long task. The numbers are the machine's, for before and after. They are never a phone's.
- **Players' shadows** (`src/client/game/shadow_cost.ts`, `SHADOW_COST`): three keeps one shader choice per material, and bodies (skinned) and helmets (rigid) shared one depth material, so the shader was worked out again for nearly every shadow of every frame. Skinned meshes now cast through a depth material of their own with the same settings. The helmet's strap and face mask cast none: on and off differ by at most 2 of 255 on the toy boards and 7 on grass, in about 110 of 329,160 pixels.
- **The warm-up draw** (`Stage.drawOffscreen`, `warmTarget`) drew into an ordinary target, which gets shaders of its own (no tone mapping, linear color). Phones draw straight to the screen, so there a second set was linked that no frame used, and the screen's own still linked on their first frame: on phones its target now passes for the screen. Desktop draws through post effects into an ordinary target, so it keeps one.

## Measured (2026-12-23, headless, 8 plays, --nodraw --profile)

| | Before | After |
| --- | --- | --- |
| Draw calls a frame, lined up | 234 | 197 |
| Shader programs linked | 17 | 12 |
| Page's own work a frame, mean | 6.6 ms | 6.1 ms |
| Shadow pass, share of the run | 10.8 s | 7.6 s |

One run each, so the times are rough; the draw calls and programs are exact.
