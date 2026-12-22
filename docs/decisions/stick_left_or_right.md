# Stick left or right

**Since 2026-12-21 the default is `stickLeft`, under key `.controls-side.v2` (`thumb_sides.md`).**

- **Stick left or right** (J, 2026-12-07: "L and R stick / d pad to flip. All game modes."): `ControlsSide` (`stickRight`, the default, or `stickLeft`; `src/game/two_thumbs.ts`) mirrors the stick and the flick pad across the screen either way up (`controlSpots(w, h, layout, side)`), and the thumbs follow it: `thumbSides(landscape, side)` (the two-thumbs card and the Controls sheet's drawing), `sideWords` swaps right and left in the controls words (the carry hint, the card's line, `POCKET_HELP` via `controlsHelp`'s `side`). The pocket stick, the sling ring and the demo thumb already read `dialCentre`. Settings and the gear sheet (`src/client/controls_side.ts`, localStorage `football-game.controls-side.v1`, applies at once); every mode goes through `runGame`. Test: `test/game/flip_and_beat.test.ts`.
