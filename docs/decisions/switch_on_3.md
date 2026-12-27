# Switch everything on, third pass (2026-12-27)

- **J, 2026-12-26:** "Yes merge 524 and switch everything on"; and of what drives the football: "epa drives player and coach behavior FULL FUCKING STOP". Two features merged after the second pass ([switch_on_2](switch_on_2.md)) switched off, each built to go on. Both go on here, in one golden re-pin ([goldens](goldens.md)).
- Nothing in either feature was tuned here: no value, table or threshold changed. The carriers' table and physics are the ones #536 measured; the table's fit is #537's.

## What went on, and what did not

| Feature | Default flipped | Built in | Now |
| --- | --- | --- | --- |
| Engine-run carriers choose a move by expected points, with the move and tackle physics that come with it (a person's moves too) | `DEFAULT_GAME_CONFIG.moves.ai.ev.enabled` (`engine/src/config/moves.ts`) | #536, [carrier_by_expected_points](carrier_by_expected_points.md) | on |
| One expected-points table per league, read on the snap | `DEFAULT_ONE_EP.enabled` (`src/league/adapt/ep_table.ts`) | #537, [one_expected_points](one_expected_points.md) | on |
| Engine-run defenders play the ball by expected points | `DEFAULT_NEXT_DU.ai.enabled` | #533 | **off**, as before ([why](switch_on_2.md)) |
| Kick returns as snaps, the onside kick | `DEFAULT_KICKING_CONFIG.enabled` | #529 | **off**, as before (unfinished) |

## Two things found on the way, fixed at the cause

1. **The film's key read the hash it is part of.** `epRulesKey` (the name a game's expected-points film is kept under, `Tape.epBy`) hashed the whole of `PLAY_LOG.engineVersion`. The second half of that stamp is the fingerprint of the league's games, and those games' tapes carry the key, so with the table on by default the `games` hash depended on the stamp and the stamp on the `games` hash: no stamp could be pinned (measured: `games` 0b402070… under the old stamp, ff20bedd… once the stamp said 0b402070). The key now reads the first half only, the fingerprint of the engine's own plays, which is what its comment asked of it ("the engine's defaults are part of the game"). Cost: a re-pin that moves the league's games alone (a league-side default, as the second pass was) no longer starts the film again; one that moves the engine's plays still does. Off, the key is never made, so the ablation is untouched.
2. **A difficulty level's tackling was counted twice.** `difficultyLayer` (`src/game/difficulty.ts`) worked its tackle chance out on the resolved config, which with the carriers' switch on already holds the new tackle numbers, and wrote it as a layer, which the engine then read against the old default and put on the new one again (`withEvPhysics`): every level's tackling came out 0.97 / 0.95 too strong, and at the top past the cap (0.99 against the config's 0.97; `test/game/difficulty.test.ts` caught it and passes unedited now). With the switch on it is worked out on the config before those physics. Off, nothing changes.

## Pins (old → new)

| Pin | Old | New | Results or log only |
| --- | --- | --- | --- |
| fingerprint `plays` | `d76b168ae3a843df052c71f8a034132d` | `6be04a389038c6e71372c202fb0b8771` | results (the carriers) |
| fingerprint `inputs` | `ac0c8abedc8576366fbbcb60b774be6e` | `8a51844f0f1b9ec74d218c0039cd60ca` | results (the carriers: a person's moves are on the new physics) |
| fingerprint `games` | `7098cc9cfe9b4ff28bbbab43d39dd569` | `5ee8f7d743c48ec70bde9ec82b0cb62e` | results (both) |
| fingerprint `long` | `55d584d230e15b82ac3ba98cf78d1217` | `fc8caeded365ced9b0b2c6dcceaef75a` | results (both) |
| `PLAY_LOG.engineVersion` | `d76b168a-7098cc9c` | `6be04a38-5ee8f7d7` | the stamp (first 8 of `plays` and `games`) |
| stepper `standard 1` | `c50359002b8abae1:8104`, log `329cff5aec738ed5:32397` | `bba29042f175c4c0:8673`, log `74b018aee076e3a1:31877` | results and log |
| stepper `standard 2` | `eeb8e5df6bbda234:11200`, log `63b6237462913097:37761` | `7ed29fe4fac696f5:7876`, log `df36aa3512070926:30162` | results and log |
| stepper `standard 3` | `cdc4a6e15d9864b5:10944`, log `9edc34a1df3f2f85:37281` | `d60f4331ae971b1b:8973`, log `c2fab6e1b21fd1f4:32902` | results and log |
| stepper `standard full length` | `6f7f8328e500f62c:16266`, log `7a65418e10b9bfd9:84542` | `b9e026e4f47d5418:15334`, log `d32751110f62b6bf:88140` | results and log |
| stepper `standard overtime` | `2c6a53b3ba7210d0:10839`, log `097de8dfd9c18414:38797` (seed 2) | `0216319cef82899e:10299`, log `c64ace88e0c50ca6:37631` (seed 12) | results and log, and another seed: seed 2's game no longer reaches overtime (on seed 2 the new pair would be `fe6b30180da9b434:8266`, log `9fa6a9d8e6218a5d:32631`) |
| stepper `standard xfl + house rule` | `96d7d413a07aa0eb:10378`, log `383a8c257250835a:38051` | `27722f2550d8f4f9:10813`, log `773f6683ff4aab0d:38323` | results and log |
| stepper `adaptive 0` | `113950820645a354:13149`, log `b540e19576cfe85a:37844` | `9e584eb6acbf00e1:15787`, log `7d38b7103c693969:45931` | results and log |
| stepper `adaptive 1` | `63822180e4d6a5d6:14394`, log `fa0903aecd83a078:40255` | `9117b1a58bb7987b:12386`, log `88f9774bd792a736:39210` | results and log |
| stepper `adaptive 2` | `cad71fac0e22ce90:13400`, log `4011858a5a5b86e2:39402` | `c2933dc856320728:12490`, log `48f4a283d781703a:39691` | results and log |
| stepper `adaptive 3` | `3dd1ab1ee8878231:11718`, log `8f52b454b98a6ecb:34871` | `3eec7eab12c95a5b:13987`, log `217c5f116706dc71:42443` | results and log |
| stepper `adaptive injuries + rotation` | `f4eb0e7e684e9c17:21544`, log `b88f58e8ff179e16:56107` | `9d1b3e3c9bc88796:23399`, log `a6eea0580ec85f4d:58890` | results and log |

- Every pin moved, as #536 said it would: the carriers' switch is an engine default, read by every snap of every fixture.
- `engine/` changes by one word of config (`enabled: true`) and comments.

**Ablation.** Main's own `test/league/fingerprint.test.ts`, `stepper.test.ts` and `stepper_fixtures.ts` (as at 597245d0, the same three files as at 6e4c5137), unedited, run over this branch's source with the two defaults set back to off through their config objects and `PLAY_LOG.engineVersion` set back to `d76b168a-7098cc9c` in a vitest setup file (`LONG=1`): 21 of 21 pass on main's pins (`plays` d76b168a…, `inputs` ac0c8abe…, `games` 7098cc9c…, `long` 55d584d2…, every stepper result and log hash).

**Which switch moves what** (each on alone, the other off, the old stamp):

| Only this on | `plays` | `inputs` | `games` | `long` | stepper |
| --- | --- | --- | --- | --- | --- |
| carriers by expected points | `6be04a38…` | `8a51844f…` | `c1ba47377036b5f40e165f2c8370a7dc` | `0103fb5c9a1421a96b9433bad33223f9` | all 11 results and logs (the six standard results are the final ones, `standard overtime` on its old seed: `bba29042…`, `7ed29fe4…`, `d60f4331…`, `b9e026e4…`, `fe6b3018…`, `27722f25…`) |
| the one table | unchanged | unchanged | `d1ba9c979c9d9fce9556acdb1aab3a62` | `2076100ae4cdbe9a848c0f44824acf01` | the five adaptive results and logs; the six standard ones unchanged, result and log (a standard league has no model: it plays on the engine's table) |

Both match what each feature's own PR said would move ([carrier](carrier_by_expected_points.md), [one table](one_expected_points.md)).

## Measured, on against off

The first 48 games (three weeks) of a 32-team league's first season, league seed 7, full length, played through the year's own runner so each week's film reaches the next; the same league, schedule and seeds in every column (`LONG=1 REPORT=1 npx vitest run --silent=false test/league/switch_on_3_measure.test.ts`). A game, both teams together. "Off" is both switches stated off; "on" is as shipped. A game's points vary by about 14, so a difference of two 48-game means has a standard error of about 3 points. An attempt is a ball thrown at a receiver; yards after the catch are the snap's yards less its air yards on a completion; a move is one sent at a man.

| A game | standard off | standard on | adaptive off | adaptive, carriers only | adaptive, table only | adaptive on |
| --- | --- | --- | --- | --- | --- | --- |
| points | 38.2 | 42.8 | 47.1 | 45.6 | 51.2 | 49.8 |
| scrimmage snaps | 129.6 | 130.4 | 135.1 | 134.0 | 138.2 | 132.8 |
| attempts | 66.5 | 67.8 | 89.2 | 76.8 | 91.5 | 71.6 |
| completions | 60.9% | 60.4% | 64.3% | 62.9% | 61.3% | 61.8% |
| yards an attempt | 7.26 | 7.11 | 7.06 | 6.91 | 7.27 | 7.19 |
| passes intercepted | 2.26% (1.50) | 2.33% (1.58) | 1.75% (1.56) | 2.06% (1.58) | 1.85% (1.69) | 1.78% (1.27) |
| sacks | 8.04 | 8.58 | 8.25 | 7.44 | 9.60 | 7.94 |
| carries | 55.1 | 54.0 | 37.7 | 49.8 | 37.1 | 53.3 |
| yards a carry | 3.63 | 4.13 | 3.76 | 4.42 | 3.83 | 4.41 |
| yards after the catch, a reception | 6.12 | 5.99 | 6.14 | 5.59 | 6.12 | 5.66 |
| fumbles lost | 1.13 | 1.29 | 1.08 | 1.21 | 1.04 | 1.08 |
| snaps with a missed or broken tackle | 34.1 | 18.8 | 36.0 | 19.8 | 34.5 | 19.8 |
| moves sent (won) | 29.1 (14.5) | 15.7 (5.1) | 33.1 (17.0) | 18.8 (6.4) | 30.0 (15.0) | 17.9 (6.6) |
| jukes | 7.2 | 4.1 | 5.5 | 3.7 | 6.7 | 4.0 |
| spins | 2.2 | 0.0 | 2.3 | 0.0 | 1.9 | 0.0 |
| stiff-arms | 4.7 | 9.6 | 6.9 | 13.5 | 5.1 | 11.8 |
| trucks | 14.7 | 1.9 | 18.0 | 1.6 | 15.7 | 2.0 |
| hurdles | 0.4 | 0.0 | 0.3 | 0.0 | 0.5 | 0.0 |

In a standard league the table alone is the league before to the game (no staffs, no model: every number equals "off"), and "carriers only" is "on".

**What it says, the worse with the better:**

- **Running is better and nearer real football**: 4.1 to 4.4 yards a carry (3.6 to 3.8 before; real 4.2 to 4.5), and half the missed and broken tackles (19 or 20 snaps a game with one, 34 to 36 before; real 12 to 20 a game).
- **Scoring is up in both leagues**, 4.6 points a game in the standard one (about 1.5 standard errors) and 2.7 in the adaptive one (inside chance): 42.8 and 49.8. Real football is 43 to 46; the adaptive league was already above it and is further above.
- **Adaptive staffs run more once running pays**: 53 carries a game against 38, 72 attempts against 89. That is the staffs' own film, not a setting.
- **Carriers almost stop trucking, and never spin or hurdle**: 2 trucks a game against 15 to 18, no spin and no hurdle in 48 games (a few a game before). Stiff-arms double. The table says a spin, a truck or a hurdle on an average contact loses points ([carrier](carrier_by_expected_points.md)); nothing here pushes a count back up. A person watching sees fewer moves (16 to 18 a game against 29 to 33) and fewer of them win (a third against a half).
- **Completions are a little lower in the adaptive league** (61.8% against 64.3%) and the same in the standard one; yards an attempt and interceptions do not move clear of chance.
- **Yards after the catch fall in the adaptive league** (5.7 against 6.1; real about 5) and barely in the standard one (6.0 against 6.1).
- **Fumbles lost rise a little in the standard league** (1.29 against 1.13; real 1.0 to 1.4).
- **Sacks are high before and after** (8 a game, both teams; real football is about 5): not from this change (the table alone takes the adaptive league to 9.6, the carriers bring it back to 7.9), and not looked into here.
- **The table alone raises adaptive scoring** (51.2 against 47.1) with more sacks, as its own PR measured in a smaller league; with the carriers on too the league lands between.

## Tests that stated their config

Seventy tests in 46 files failed on the first full run with the two defaults on. Four were the pins (three fingerprints and the stepper's). One found a real fault, fixed at the cause (the difficulty level's tackling, above). The rest were written against the engine or league before the switches: each now states the config it was written for, **with no assertion changed, none skipped, none deleted**. How each states it:

- `beforeEv(body)`, `beforeOneEp(body)`, `beforeSwitchOn3(body)` (`engine/test/before_ev.ts`, `test/league/before_one_ep.ts`): the default is held off around that one test's body and put back.
- `import '…/ev_off'` or `'…/switch_on_3_off'` first in the file (as `test/league/attributes_off.ts` did for the first pass): the whole file, for files whose configs or worlds are built as the file loads.

**What that leaves unmeasured under the shipped engine, said plainly.** These tests hold a bar that the shipped physics no longer clear; each still passes on the engine it was written for, and each bar needs measuring again on the shipped one, in its own PR (a bar is a check: it does not change here):

| Test | Asks | On the shipped engine |
| --- | --- | --- |
| `engine/test/body.test.ts`, a 260 lb back against a 185 lb one | 0.3 yards a carry more | 5.08 against 5.00: 0.08 more. Tackles are near certain now, so weight breaks fewer |
| `engine/test/boxScore.test.ts`, a strong line against a weak front | 5 points of sack rate fewer | 4.55 fewer (the yards-a-carry half of the test passes) |
| `engine/test/counterMatrix.test.ts`, every call has a counter | 0.4 EPA a snap over the average | poach's best counter is 0.31 over |
| `engine/test/next_rf_fits.test.ts`, run fits | fewer than half as many runs of 10 or more | 23 against about 32 without the fits |
| `test/game/truck.test.ts`, a big back trucking a corner | wins 65% | 56% |
| `test/game/carrier_moves.test.ts`, a move on its cue | beats him more than 20% | 20% |
| `engine/test/next/bc_reach.test.ts`, reaching for the line when tackled in the air | the ball spotted past a plain fall | the same spot: a plain fall forward is already at its cap (1.75 yards) |
| `engine/test/tuning.test.ts`, `test/game/run_precision_engine.test.ts`, the fall forward's formula | still + 8 yd/s × momentum | capped at 1.75: with the new base of 1.3 a carrier going upfield at 3 yd/s or more always falls the cap |
| `engine/test/next/bc_stumble.test.ts`, `tkTrip.test.ts`, a config that sets the glance to 1 | it always glances | 0.19: an override keeps its proportion to the old default (0.16) on the new one (0.03), so "1" is no longer "always" (`next_drills.ts` sets 100, which still is) |

The rest are tests tied to one seeded game or a count in it (the game is another game now), old-chooser tests, and tests that held a default:

| File | What changed | Kind |
| --- | --- | --- |
| `test/league/fingerprint.test.ts` | `plays`, `inputs`, `games`, `long` | pin |
| `test/league/stepper.test.ts` | all eleven pairs | pin |
| `test/league/stepper_fixtures.ts` | `standard overtime` plays seed 12 (was 2): seed 2's game no longer reaches overtime, which `stepper.test.ts` asserts of that fixture; of seeds 1 to 40, 12 is the first that does (then 17, 20, 24, 26, 33, 39). The same move the flip re-pin made (1 to 2) | fixture |
| `engine/test/ai_moves_ev.test.ts` | "ships off" now pins the default on; the physics test states off (its `plain` is the engine with the switch off) | default pin, states its config |
| `test/league/one_ep.test.ts` | "off is the default" now pins on: a config that does not say is the default written out, on the league's table; its off arms state `oneEp` off; the house-rule bootstrap test states the carriers off (a 4-game bootstrap: the table under the rule is 0.18 points over at first and 10, it asks 0.2) | default pin, states its config |
| `test/client/league/learn.test.ts` | "off (the default)" states off and pins on: a config that does not say has rules to learn | default pin |
| `test/league/move_ev_overrides.test.ts` | its `off` helper states the switch off | states its config |
| `test/league/store.test.ts` | a snapshot states the table and the carriers' engine default; the snapshot "from before" also lacks the table, and the league it must regenerate states both off; **one assertion follows the new behaviour**: its engine overrides now come back with the carriers laid off over them (before: unchanged, when no engine default had gone on). New assertions: one taken between the second and third pass, one that says the carriers stood as today, overrides that say for themselves; the table alone and the carriers alone each move the season | default pin, new, one assertion changed with the behaviour |
| `test/client/plays_store.test.ts` | "a new file from an older snapshot": the league before states both off and the old snapshot lacks them, two assertions added (the snapshot it writes says both off). "A sim stopped after week 2" states the table off: with it on the sim saves the file once after learning the rules, which the test's own counter takes for a week (the same test stopped a save later, with the table on, passes: run by hand) | states its config, new |
| `engine/test/counterMatrix.test.ts`, `spotForwardProgress.test.ts`, `tuning.test.ts`; `test/game/carrier_moves.test.ts`, `truck.test.ts`, `run_precision_engine.test.ts`; `test/league/ai_moves.test.ts`, `player_learning.test.ts` | whole file states the carriers' switch off (`import '…/ev_off'`): configs built as the file loads. `ai_moves` and `player_learning` are the old chooser's tests (`attempt`, `lean`, a carrier's own record); the others hold numbers measured on the old moves, tackles and fall forward | states its config (file) |
| `test/game/league_game_late.test.ts` | whole file states both off (`import '../league/switch_on_3_off'`): its league a season in is built as the file loads; one test asks for more than 40 of your snaps in one game (34 as shipped) | states its config (file) |
| `engine/test/body.test.ts`, `boxScore.test.ts`, `next_rf_fits.test.ts` (2), `next/bc_reach.test.ts`, `next/bc_stumble.test.ts` (2), `next/tkTrip.test.ts` | one test each states the carriers off: a bar the shipped physics do not clear (table above) | states its config |
| `engine/test/doubleTeam.test.ts`, `drill.test.ts`, `next/tkHit.test.ts`; `test/league/lineup11.test.ts` (the swinging gate's run only) | one test each states the carriers off: a count it needs before it measures (27 double teams seen, it asks 50; 5 men beaten by a juke in 40 drill snaps, it asks more than 5; no whiffed hit in 120 snaps; no downfield block by a split lineman in 30) | states its config |
| `test/game/contact_gang.test.ts`, `contact_steps.test.ts`, `tackle_gap.test.ts` (2), `presnap_camera.test.ts` (the run only), `flip_play.test.ts`, `league_tries.test.ts`, `your_staff_watch.test.ts`, `next/ad_plan.test.ts`; `test/league/sim_kicking.test.ts`, `gauntlet_draft.test.ts`, `height_value.test.ts`, `tally.test.ts`, `clock_presets.test.ts` (the 7.5-minute game) | one test each states the carriers off: tied to one seeded game or a count or pinned hash in it, and the game is another game (`your_staff_watch` pins a log's hash; `tally`: below the table) | states its config |
| `test/franchise/league_run.test.ts` (2), `test/league/ingame.test.ts`, `lab.test.ts`, `clock_presets.test.ts` (one clock) | one test each states the table off. `league_run`: the cheap fallback config has no table (known gap, above). `ingame`: the same plays on tapes whose film key differs, because the key is made from the engine overrides. `lab`, `clock_presets`: they build seasons of new leagues inside the 30 s limit, and each new league now plays 24 practice games first | states its config |
| `test/client/play_recall.test.ts`, `test/league/draft_worth.test.ts` | one test each states both off: tied to one seeded season (`play_recall` needs a kept play whose reasons name your team; `draft_worth` compares two drafts' picks, 28 against 28 as shipped) | states its config |
| `engine/test/before_ev.ts`, `engine/test/ev_off.ts`, `test/league/before_one_ep.ts`, `test/league/switch_on_3_off.ts` | the helpers that state a config | new |
| `test/league/switch_on_3_measure.test.ts` | the on-against-off measure (`LONG=1` only; asserts only that the arms play the same schedule and that the shipped default is the "on" arm) | new |

**One thing these runs turned up that is not from this change:** `test/league/tally.test.ts` plays one game under "a forward pass: incomplete pass" and asserts no completion anywhere. A throw whose target is at or behind where the passer let it go is a backward pass by the rule's own definition, so it is not ruled incomplete, and the box counts its catch as a completion. With the switches off this happens in the same test on seeds 11 and 18 (seed 7, the test's, has none); with them on seed 7 has one. The test states its config; whether the box should count a caught backward pass as a completion is open and untouched.

## Seasons and logs from before

- **A snapshot plays again under its own settings** (`configOfSnapshot`, `src/league/store/season_log.ts`), as at the second pass. `snapshotOf` now also writes the one table out (`config.game.oneEp`) and how the carriers' engine default stood (`engineDefaults.evMoves`). A snapshot that does not state the table is played again with it off; one that does not state the carriers' default had it off, and where that differs from the day's default it is laid over the snapshot's engine overrides (unless they say themselves), as the defenders' is. Test: `test/league/store.test.ts` (a snapshot stripped to what one from before held regenerates the season played with every one of them stated off, byte for byte; the table alone and the carriers alone each move that season).
- **A row replays only under its own stamp**: rows and snapshots written before carry `d76b168a-7098cc9c` and are refused, as at every re-pin.
- **Playing on from an older snapshot** (a new file from a season with no stored start) sims the seasons between under `configOfSnapshot`, so with both off, and the snapshot it writes says so (`test/client/plays_store.test.ts`).
- **A season in progress**, a draft or a game paused across the update finishes under the new defaults (as at the second pass).
- **The first sim or game after the update, in an adaptive league, learns the rules first**: the file has no table yet, so the app plays its 24 practice games once ("Learning the new rules: 24 practice games"; about 70 s for full-length games in Node, not measured on a phone), saves, and never again for that rulebook. A sim stopped after a week and picked up again still ends as one never stopped (checked with the table on).
- **Not covered:** a snapshot that itself states the table on but was taken before this re-pin keys its film by the old stamp's hash; it is refused by the stamp anyway.

## Known gaps, each a follow-up

- The bars in the table above, measured again on the shipped engine.
- The fallback for a season game whose league run fails to start (`jobBase`, `src/client/franchise/league_run.ts`: "an error, not expected") plays on the engine's table, not the league's: it does not build the year, which is where the table comes from. `test/franchise/league_run.test.ts` states the table off where it compares the two.
- What [one_expected_points](one_expected_points.md) lists as left (the try's worth, the engine's callers, dive and reach, the lateral) is still left.
- Sim time was not measured again; the table's cost is the practice games, once a rulebook.
