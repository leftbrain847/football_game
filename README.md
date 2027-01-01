# Breaking Football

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
| `npm run build` (any build) | also runs the licence gate and writes `THIRD_PARTY_NOTICES.txt` (see Licences) |
| `npm run build:demo` | the sprint demo: the whole app (three.js and 3d_engine bundled) in one page, `dist/demo/page.html` |
| `npm run sims:build` | bundles the long-run sim scripts (`sims/`) into `dist/sims/` for Node |

### Long league runs

Does the adaptive league keep answering its best idea over a century? `sims/league.ts` plays one league single-threaded (about 165 s a season for 32 teams), writing a record and a checkpoint after every season; `sims/report.ts` judges the records (src/league/longrun: concept families, dominance streaks, innovation per decade).

```sh
npm run sims:build
node dist/sims/league.js --seed 2027 --seasons 30 --mode adaptive --out runs/adaptive-2027   # or --mode control
node dist/sims/league.js --seasons 100 --resume runs/adaptive-2027 --out runs/adaptive-2027  # extend or resume
node dist/sims/report.js runs/adaptive-2027 runs/control-2027 --out report.md
```

`--preset small` plays the 8-team test league; `--budget-minutes N` stops cleanly before a time limit. The records keep every program's shape, so the report can be recomputed with new family cut points or thresholds without re-simulating.

**On GitHub's runners** (`.github/workflows/sims.yml`, started by hand only): Actions → **sims** → Run workflow. Pick `job` (`league`), the `seeds` (one adaptive league each, its own runner), total `seasons`, and `control` for a non-adaptive league on the first seed. Each league uploads its records and checkpoint (artifact `league-<mode>-<seed>`, kept 5 days). A report job then posts the report in the run's summary and uploads it as `report`. A league stops cleanly after about 5.5 hours (roughly 70–120 full seasons; a guess from local timings). To continue it, or extend it to more seasons, run again with `resume_run_id` set to the earlier run's id (the number in its URL) within those 5 days. Runs are free only while the repo is public: on a private repo every job is skipped.

Deploys happen in CI on every push to `main`, followed by a smoke test that rolls the deploy back if the app isn't behind the login wall.

## Play

**Play** → pick your team → pick the opponent. You have the ball first; when the AI has it you call the defense and play a defender. Each side gets four possessions.

- **Call a play:** Pass or Run, five each (keys 1–5, Tab switches).
- **Before the snap:** tap a receiver to change his route (Shift + A S D F G, then 1–9). **Hike** (Space).
- **Throw (phone):** pull back anywhere like a slingshot; the shadow snaps onto a receiver's catch dot. Let go settled for a touch ball, mid-flick for a bullet; behind the QB throws it away. Dots glow when the spot is open. **PC:** A S D F G throws to that receiver (hold for a bullet), X throws it away, or drag with the mouse.
- **Carry (after the catch, or the handoff on a run):** the dial at the bottom steers (arrows on a PC); PITCH shows in the middle of the d-pad while a teammate can take it: tap it for the nearest, twice for the next (A–G on a PC).
- **Moves with the ball** (anywhere off the dial; `src/game/moves.ts`, played by `engine/src/sim/moves.ts`): flick left / right = juke (Q / E); a quick circle = spin (R); flick up = stiff-arm, or truck a tackler square in front (W / T); a long swipe up = hurdle (Space); press and hold = burst (Shift); flick down = protect the ball (Z); a long swipe down = slide (C). A warm ring lights the tackler once a move would land: too early or too late does little. Each move has a cooldown and costs stamina and speed.
- **Their ball (defense):** pick a call from eight cards (1-8): Cover 2, Cover 3, Quarters, Cover 1, 2-Man, Fire zone, Zero blitz, Run stuff; the coverage is drawn on their formation. Tap a defender to play him (Tab cycles; the default is the linebacker nearest the ball). After the snap the dial steers him (arrows); let go and the AI plays his assignment. The big button (Space) does what the moment calls for: **Play ball** when a pass comes down near you (time it just before it arrives for the pick), **Dive** / **Sack** at the ball carrier, **Swim** when you're blocked. Tap the field (Q) to switch to the defender nearest the ball. **Sim ▸▸** (S) sims the rest of their drive.

**Franchise · depth chart** (title menu) is the tweaking hub for a league team: pick a package (Base, 2-min, Short, Goal; Base 4-3, Nickel, Dime, Goal D; FG, Punt, KR, PR) and tap a spot to see every player ranked by his fit there, with the reason and the rating change before you commit. You can move anyone anywhere, drag one spot onto another to swap, lock, auto-fill, undo/redo and compare two players. Games against that team use the chart you set.

The 3D (field, stadium, broadcast camera) is leftbrain847/3D_engine, vendored in `vendor/3d_engine` (`VERSION.json` says which commit; a test checks the copy). Players are stand-ins behind `PlayerKit` (`src/client/game/players.ts`) until the engine's football gear lands.

## Licences

Every build (`build`, `build:play`, `build:demo`) runs a licence gate on what the bundle really contains: `licences/notices.mjs` reads Rollup's module graph, finds the npm package behind each bundled module, and checks its `license` field and its LICENSE/COPYING text against the allowlist in `licences/policy.json` (MIT, BSD-2-Clause, BSD-3-Clause, ISC, Apache-2.0, 0BSD, CC0-1.0, Unlicense). A package with any other licence, no licence, no licence file, a text that doesn't match its declared id, or (for MIT/BSD/ISC) no copyright line fails the build with the reason. Passing builds get `THIRD_PARTY_NOTICES.txt` (full licence texts, copyright lines, NOTICE files) next to `index.html`, and the same text is built into the app: title screen → **Licences**, also inside the single-file demo page. The file is generated, never committed. `vendor/3d_engine` and `platform/` are the owner's own repos and are listed as first-party, not third-party.

**Adding a dependency** (ask J first): `npm install --save-exact <pkg>`, then `npm run build`. If the gate fails, pick another package; changing the allowlist is J's call, since the game ships commercially. `npm test` covers the gate.

**Not covered yet (TODO):** the Android app (`.aab`) built in CI adds Capacitor and the Android template's AndroidX libraries, which are native code outside the web bundle. They need their own notices step (for example Google's OSS licences screen, or adding them to the notices) before a Play release.

## Budget

Every app shares one free Cloudflare pool per day (resets 00:00 UTC). This app's rough cost:

- **Solo:** about 2 requests per ranked play, plus a few per run.
- **Turn-based:** 1 request to join, plus 1 request per 20 moves. The room sleeps between moves and costs nothing while idle.
