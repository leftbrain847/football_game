# Tap to pass is the only throw (J, 2026-12-21)

J: tap to pass is the only throwing method. Flick and pull-back (slingshot) passing are off, with the Throw control choice, the Throw tuning panel and the throw stick. Their code stays. Replaces the "Flick or Slingshot stay as choices" line in `tap_throw.md`, and the throw stick, HIKE and Throw tuning parts of `flick_throw.md`.

- A stored Flick or Slingshot pick is not read: it plays as tap.
- The throw stick is not drawn, placeable or touchable; a saved spot for it is ignored. So the open field where it used to sit is tapped like any other.
- HIKE before the snap is in the middle of the d-pad only, on a run and a pass (`thumb_sides.md`, 2026-12-21). Space, and Enter on a focused HIKE, snap as before.
- Flicks that are runner moves (juke, spin, truck, hurdle) are not passing and are unchanged. Keyboard throwing by receiver letter is unchanged.
- Tap itself is unchanged: `test/game/tap_inputs_pinned.test.ts` records what it sends through the game screen.

## Bringing them back

`THROW_METHOD` in `src/game/throw_method.ts`: set `choose: true`. That alone restores the Settings and ⚙ "Throw control" row, the stored pick, the Throw tuning panel, the throw stick (HIKE stays on the d-pad). Then reword what was cut: the "Flick or slingshot instead" row in `help.ts`'s tap sheet, and in `tutorial.ts` the end of `words.hikeTap` and `words.hikeFlick` (line 238 on 2026-12-21: it says the throw stick is "where HIKE was"; HIKE is on the d-pad now). `test/game/tap_only.test.ts` holds the current setting and would be updated with J's OK.
