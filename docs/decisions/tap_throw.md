# Tap to throw (J, 2026-12-13, #241)

The default pass control in every mode. While the QB holds the ball on a live pass, a tap on open field throws.

- A quick tap (finger-up, no added wait) is a touch pass. A press held past `holdMs` (config, 300 ms) is a bullet, thrown the moment the hold passes it, without waiting for the lift. No lob and no double tap.
- A tap within `dotRadiusPx` of a receiver's leading dot (the catch point, never his body) throws to that dot's spot; anywhere else it throws to the tapped ground spot. A miss is allowed.
- **Throwing it away** (2026-12-30, `throwaway` in docs/hidden_parts.json, whose recommendation this is; J's list, asked for first on 2026-12-30): a quick tap 2 yards or more behind the quarterback, or 3 yards or more past a sideline, sends the same `throwAway` the X key does. Not on a receiver or his dot, not within 20 px of a control, and never from a finger held there (a resting thumb). Numbers: `DEFAULT_TAP_THROW.away`. Before this a phone had no way to do it, and took the sack. Any other tap behind him still throws nothing.
- Sent as the existing `throwAt {x, y, style}` input, so a played snap logs and replays as before.
- Touches on the sticks and the buttons are ignored. (A tap or a hold on the camera dial throws, since 2026-12-22: camera.md.)
- Stored under a new key (`football-game.throw-control.v2`) so an old saved Flick or Slingshot does not keep the old default; both stay as Settings choices.
- Code: `src/game/tap_throw.ts` (gesture and target rules, pure), `src/client/game/ground_at.ts` (screen to ground), the pointer handlers in `src/client/game/screen.ts`.
