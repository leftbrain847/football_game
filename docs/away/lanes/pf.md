# Lane PF: smoothness

- 20:41 | ARMED: skill loaded, repo confirmed, rules, orders and queue read, wake-up set for 21:12.
- 20:45 | Baseline measured headless (8 plays). Worst: building players' gear stalls the page 60-230 ms a man in the picker, before the snap and after the whistle; shaders worked out again for nearly every mesh of every frame.
- 20:55 | First fix built: players' shadows and the warm-up draw (branch `pf-frame_cost`). No off switch: nothing you see changes. To undo, set `SHADOW_COST` to `{ ownSkinnedDepth: false, castless: [] }`.

## Questions

1. On the toy boards the players' cast shadows are almost invisible (28 of 329,160 pixels change by more than 8 of 255 without them; the soft blobs under them stay). They cost about a fifth of the page's work per frame. Turn them off on those boards? Recommendation: yes. Default taken: left on.

