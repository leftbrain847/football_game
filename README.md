# Football Game

Built on [app_builder](https://github.com/leftbrain847/app_builder).

- **Friends:** behind your Cloudflare login at `/<id>/` on your apps hostname (see `platform/platform.config.json`).
- **Google Play:** only if `targets.play.enabled` is true in `app.config.json`. Tag `vX.Y.Z` to build and upload to the internal track.

## Run

```sh
npm ci
npm run dev      # local dev server: the menu, the game (Play), the team editor and the league
npm test         # the rules' tests
npm run tune     # AI v AI box score over many plays (slow; not part of npm test)
```

| Command | Does |
| --- | --- |
| `npm run dev` | local dev server (no login, no host) |
| `npm test` | the rules' tests |
| `npm run tune` | the engine's tuning batch: AI v AI box score, ratings sweep, rush clock (`PLAYS=4000`, `OVER='{json}'` to try a config) |
| `npm run worker:dev` | the full Worker locally (uses no Cloudflare quota) |
| `npm run build:play` | the offline Play bundle, checked for network code |
| `npm run build:demo` | the sprint demo: the whole app (three.js and 3d_engine bundled) in one page, `dist/demo/page.html` |

Deploys happen in CI on every push to `main`, followed by a smoke test that rolls the deploy back if the app isn't behind the login wall.

## Play

**Play** → pick your team → pick the opponent. You have the ball first; when the AI has it you call the defense and play a defender. Each side gets four possessions.

- **Call a play:** Pass or Run, five each (keys 1–5, Tab switches).
- **Before the snap:** tap a receiver to change his route (Shift + A S D F G, then 1–9). **Hike** (Space).
- **Throw (phone):** pull back anywhere like a slingshot; the shadow snaps onto a receiver's catch dot. Let go settled for a touch ball, mid-flick for a bullet; behind the QB throws it away. Dots glow when the spot is open. **PC:** A S D F G throws to that receiver (hold for a bullet), X throws it away, or drag with the mouse.
- **Carry (after the catch, or the handoff on a run):** the dial at the bottom steers (arrows on a PC); tap to pitch it to the nearest teammate not ahead of you (A–G on a PC).
- **Moves with the ball** (anywhere off the dial; `src/game/moves.ts`, played by `engine/src/sim/moves.ts`): flick left / right = juke (Q / E); a quick circle = spin (R); flick up = stiff-arm, or truck a tackler square in front (W / T); a long swipe up = hurdle (Space); press and hold = burst (Shift); flick down = protect the ball (Z); a long swipe down = slide (C). A warm ring lights the tackler once a move would land: too early or too late does little. Each move has a cooldown and costs stamina and speed.
- **Their ball (defense):** pick a call from eight cards (1-8): Cover 2, Cover 3, Quarters, Cover 1, 2-Man, Fire zone, Zero blitz, Run stuff; the coverage is drawn on their formation. Tap a defender to play him (Tab cycles; the default is the linebacker nearest the ball). After the snap the dial steers him (arrows); let go and the AI plays his assignment. The big button (Space) does what the moment calls for: **Play ball** when a pass comes down near you (time it just before it arrives for the pick), **Dive** / **Sack** at the ball carrier, **Swim** when you're blocked. Tap the field (Q) to switch to the defender nearest the ball. **Sim ▸▸** (S) sims the rest of their drive.

The 3D (field, stadium, broadcast camera) is leftbrain847/3D_engine, vendored in `vendor/3d_engine` (`VERSION.json` says which commit; a test checks the copy). Players are stand-ins behind `PlayerKit` (`src/client/game/players.ts`) until the engine's football gear lands.

## Budget

Every app shares one free Cloudflare pool per day (resets 00:00 UTC). This app's rough cost:

- **Solo:** about 2 requests per ranked play, plus a few per run.
- **Turn-based:** 1 request to join, plus 1 request per 20 moves. The room sleeps between moves and costs nothing while idle.
