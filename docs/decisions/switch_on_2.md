# Switch everything on, second pass (2026-12-27)

- **J, 2026-12-26:** "Yes merge 524 and switch everything on". Standing words before it: "Push everything on by default"; "All gameplay modes should take all features". The first pass was #530 (every attribute, the noise bar, in-game reads). Five more features merged after it switched off, each built to go on. Four of them go on here, in one golden re-pin ([goldens](goldens.md)); the fifth, the engine-run defenders' ball play, is held back for its own re-pin (why: below).

## What went on, and what did not

| Feature | Default flipped | Built in | Now |
| --- | --- | --- | --- |
| The end of a half (clock management) | `DEFAULT_LATE_CONFIG.enabled` (`src/league/adapt/late.ts`) | #535, [league_checks](league_checks.md) | on |
| Checks at the line | `DEFAULT_LINE_CHECK_CONFIG.enabled` (`src/league/adapt/line.ts`) | #535, [league_checks](league_checks.md) | on (why: below) |
| Weather and stamina in league games | `DEFAULT_CONDITIONS_CONFIG.enabled` (`src/league/config.ts`) | #529, [next_gameplay](next_gameplay.md) | on |
| One worth in every roster decision | `DEFAULT_USAGE_CONFIG.oneWorth.enabled` (`src/league/usage/config.ts`) | #528, [every_attribute_evaluated](every_attribute_evaluated.md) | on |
| Engine-run defenders play the ball by expected points | `DEFAULT_NEXT_DU.ai.enabled` (`engine/src/config/next/du.ts`) | #533, [ai_defender_moves](ai_defender_moves.md) | **off**: with it on, completions fall to 54.5% and interceptions rise to 4.2% of passes, outside real football (below). The strength of the jump is being calibrated separately; the defenders go on in their own re-pin after that |
| Kick returns as snaps, the onside kick | `DEFAULT_KICKING_CONFIG.enabled` | #529 | **off**: kick returns are unfinished |

## Checks at the line: why on

The question was whether the check is a fixed behaviour that costs teams points, or one staffs learn from film EPA.

- **It is learned, through the film it is valued by.** A staff checks only to a play its own film rates better against the calls that line up as the look does (`lookValues` / `playEdges`: `TeamStaff.defense`, the EPA of `<call>|<play>`, shrunk as the chooser shrinks it everywhere). The snap it checked to is filmed under the play it ran against the call it met (`tape.matchups`, `src/league/match.ts`), the same film the next check reads. So a check that loses lowers that play's value against that call, and it is checked to less; one that never rates better is never made (`minGainEpa` 0; `test/league/checks.test.ts`: a staff whose film says the look does not hurt its call stays in it).
- **What it does not have:** a learner on the stay-or-check choice itself. The film of it is kept (`check@<look>|stay`, `|check` in `Tape.decisions`) and nothing reads it. A cost that the play-against-call film cannot see (a play run after a check doing worse than the same play called first) would not be learned. Reading that film into how far a staff trusts a look is the open item in [league_checks](league_checks.md).
- **Measured on main at 48ddfd98** (`LONG=1 ROUNDS=4 npx vitest run test/league/checks.test.ts`, 16 adaptive full-length games one season in, in-game reads on, the other four switches off): 105 checks in 2,355 looks (4.5%); EPA a snap 0.181 on checked snaps against 0.174 on the rest. Like for like, each checked snap played both ways with the same seed, men and defense: **6.83 yards as checked against 5.40 as first called**, the ball lost on 1.9% both ways, a touchdown on 1.9% both ways. A snap's yards vary by about 8, so the gap of 1.4 yards is about 1.3 standard errors of the difference: not clear of chance, and no longer pointing the wrong way (before #530, with the reads off: 5.09 against 6.48 over 151 snaps).
- **As shipped, the four on** (same 16 games): 86 checks in 2,284 looks (3.8%); EPA a snap 0.330 on checked snaps against 0.135 on the rest. At a loaded box: 0.272 where it checked (48 snaps) against 0.309 where it stayed (306); at other looks 0.403 (38) against 0.112 (1,892). Not like for like (it checks when its film says the look hurts the call).

## Pins (old → new)

| Pin | Old | New | Results or log only |
| --- | --- | --- | --- |
| fingerprint `plays` | `d76b168ae3a843df052c71f8a034132d` | unchanged | |
| fingerprint `inputs` | `ac0c8abedc8576366fbbcb60b774be6e` | unchanged | |
| fingerprint `games` | `253f1b853864528aaf2621572f89eeea` | `7098cc9cfe9b4ff28bbbab43d39dd569` | results |
| fingerprint `long` | `b978859c0d6254040df91e558c5aa6a4` | `55d584d230e15b82ac3ba98cf78d1217` | results |
| `PLAY_LOG.engineVersion` | `d76b168a-253f1b85` | `d76b168a-7098cc9c` | the stamp (first 8 of `plays` and `games`) |
| stepper `standard full length` | `3a129769c67be0c3:17146`, log `4c4a20b4dbca0bb7:61436` | `6f7f8328e500f62c:16266`, log `7a65418e10b9bfd9:84542` | results and log |
| stepper `standard 1` | `c50359002b8abae1:8104`, log `37a9841a9465b772:32397` | result unchanged, log `329cff5aec738ed5:32397` | log only (the stamp) |
| stepper `standard 2` | `eeb8e5df6bbda234:11200`, log `0234d714e182aa27:37761` | result unchanged, log `63b6237462913097:37761` | log only (the stamp) |
| stepper `standard 3` | `cdc4a6e15d9864b5:10944`, log `acac5229e53e640b:37281` | result unchanged, log `9edc34a1df3f2f85:37281` | log only (the stamp) |
| stepper `standard overtime` | `2c6a53b3ba7210d0:10839`, log `016ac11f6e14218d:38797` | result unchanged, log `097de8dfd9c18414:38797` | log only (the stamp) |
| stepper `standard xfl + house rule` | `96d7d413a07aa0eb:10378`, log `66d5b9e5f3aa8158:38051` | result unchanged, log `383a8c257250835a:38051` | log only (the stamp) |
| stepper `adaptive 0` | `113950820645a354:13149`, log `22285995cec6ce0f:37844` | result unchanged, log `b540e19576cfe85a:37844` | log only (the stamp) |
| stepper `adaptive 1` | `63822180e4d6a5d6:14394`, log `bac68eeeeee04174:40255` | result unchanged, log `fa0903aecd83a078:40255` | log only (the stamp) |
| stepper `adaptive 2` | `cad71fac0e22ce90:13400`, log `9c9defeadba94f87:39402` | result unchanged, log `4011858a5a5b86e2:39402` | log only (the stamp) |
| stepper `adaptive 3` | `3dd1ab1ee8878231:11718`, log `21c1d6ec1beac5a4:34871` | result unchanged, log `8f52b454b98a6ecb:34871` | log only (the stamp) |
| stepper `adaptive injuries + rotation` | `f4eb0e7e684e9c17:21544`, log `502646b014dec19b:56107` | result unchanged, log `b88f58e8ff179e16:56107` | log only (the stamp) |

- The ten log-only moves are the stamp inside each log and nothing else: every byte count is the same. Those fixtures run the plain engine (no Next gameplay), where none of the four is read.
- `standard full length` is the one stepper fixture on the league's default config. Its log grew from 61,436 to 84,542 characters: every row now carries the weather's layer and the tired men's.
- No engine file changed: `engine/` is as on main.

**Ablation.** Main's own `test/league/fingerprint.test.ts` and `stepper.test.ts`, unedited, run over this branch with the four defaults set back to off through their config objects and `PLAY_LOG.engineVersion` set back to `d76b168a-253f1b85` (`LONG=1`): 21 of 21 pass on main's pins (`games` 253f1b85…, `long` b978859c…, every stepper result and log hash).

**Which switch moves what** (each on alone, the others off, the old stamp; the last row is the switch held back):

| Only this on | `games` | stepper `standard full length` | other stepper results |
| --- | --- | --- | --- |
| end of a half | `db46b4aa2624ee22a59799f68ddb39cd` | `5a3ac94a9ad650ed:15967` | none |
| checks at the line | `891f9a22cb3d007b5c121d18eeed215e` | unchanged (a standard league has no staff to look) | none |
| weather and stamina | `5c4f39d01f846ea2175ee4dfa6f26fcc` | `d34afd178b3f5a15:16047` | none |
| one worth | unchanged (it acts in the offseason); `long` → `9273b9709a16cb19cbc6954cdb565d4a` | unchanged | none |
| defenders' ball play (not switched on here) | `34d467e2aa4a37896db19a2d791417cf` | `2979f5d94c8c090e:17439` | none |

The end of a half's and the defenders' values are the ones their own PRs computed beforehand ([league_checks](league_checks.md), [ai_defender_moves](ai_defender_moves.md)).

## Measured, before and after

Full-length league games in the small test league, the same 16 seeds in every column, both teams together a game (`leagueJobs`, `test/league/ingame_measure.ts`). "Before" is the four stated off; "after" is as shipped. A game's points vary by about 14, so a difference of two 16-game means has a standard error of about 5 points.

| A game | standard before | standard after | adaptive before | adaptive after |
| --- | --- | --- | --- | --- |
| points | 39.1 | 38.5 | 61.1 | 59.6 |
| scrimmage snaps | 130.6 | 128.3 | 148.3 | 149.9 |
| completions | 64.2% | 62.6% | 63.9% | 60.0% |
| passes intercepted | 2.37% (1.50) | 1.96% (1.25) | 2.24% (2.25) | 2.49% (2.50) |
| sacks | 4.75 | 5.06 | 6.50 | 6.88 |
| fumbles lost | 1.13 | 1.25 | 1.31 | 1.13 |
| fourth downs gone for | 26.4% | 18.2% | 20.2% | 20.9% |
| fourth downs punted | 50.5% | 59.6% | 55.1% | 52.7% |
| fourth downs kicked for three | 23.1% | 22.1% | 24.7% | 26.4% |
| field goals before fourth down (16 games) | 0 | 6 | 0 | 1 |
| punts by a team behind in the last minute (16 games) | 1 | 0 | 1 | 0 |
| run share with a lead in the last 4:00 | 44% | 68% | 12% | 49% |
| run share behind or level in the last 2:00 | 48% | 21% | 23% | 13% |
| points in the last 2:00 of the first half | 4.5 | 5.4 | 8.5 | 7.7 |
| points in the last 2:00 of the game | 4.3 | 2.7 | 6.0 | 4.4 |
| checks at the line | none | none (no staffs) | none | 86 in 2,284 looks |
| games with weather (not a clear sky) | none | 8 of 16 (rain 4, heat 2, snow 1, wind 1) | none | 8 of 16 (wind 4, heat 3, rain 1) |

**With the four on, the football stays inside real football** (60 to 66% completed, 2 to 2.5% intercepted): scoring moves by 0.6 points a game in the standard league and 1.5 in the adaptive one, both well inside chance; completions fall 1.6 and 3.9 points, with weather in half the games.

- **Weather** on its own takes about 3 points of completion percentage and 2 to 5 points a game over a slate where half the games have some (only weather on: standard 36.9 points, 60.9% completed, 1.52% intercepted; adaptive 55.9, 61.0%, 2.32%).
- **The end of a half** does what it says: field goals before fourth down, no punt when behind in the last minute, the ball run with a lead and thrown when behind (only it on: standard 41.2 points, 67.1%, 2.67%; adaptive 53.7, 61.9%, 2.83%).

## Why the defenders' ball play is not in this re-pin

Measured on the same 16 games before the decision, with all five on: standard 32.5 points a game (down 17%), **54.5% completed, 4.22% of passes intercepted**; adaptive 53.1 points (down 13%), 53.1%, 3.76%. Only the defenders on: standard 32.6 points, 55.1%, 3.37%; adaptive 50.3, 53.8%, 3.52%. That is outside real football, in a league whose offenses do not answer it (callers and passers do not yet avoid covered throws; the `ballPlay` record has no learner). So `DEFAULT_NEXT_DU.ai.enabled` stays off here; what a jump earns (`next.du.jump`, one set of numbers for a person and an engine-run man, never a table for the AI: [ai_defender_moves](ai_defender_moves.md)) is being calibrated separately, and the defenders go on in their own re-pin after that.

For that re-pin, two tests fail with the defenders on as they are today (measured 2026-12-27; neither was edited, and both pass here):

1. `test/league/lab.test.ts`, "with every forward pass incomplete, receivers and corners are worth next to nothing": asserts that receivers' worth with no passing is under a quarter of their worth under standard rules. With the defenders on the lab's standard values move: WR 0.314 → 0.215 EPA a snap, QB 0.474 → 0.408, DL 0.691 → 0.528, CB 0.212 → 0.289, S 0.067 → -0.006. With no passing WR is 0.07 either way; a quarter of the standard value goes from 0.0785 to 0.0538, so 0.07 no longer clears it.
2. `test/league/player_learning.test.ts`, "a defender whose man play pays plays the man more": asks for more than 50 catch-point calls in 12 games before it compares shares; with the defenders on there are 49 (225 with them off), because the jump settles most contested throws before the catch-point call.

## Sim time

- **A 32-team week** (16 full-length games, one core, three runs each, the fastest): standard 26.9 s before, 29.6 s after (+10%); adaptive with fresh staffs 29.5 s before, 34.6 s after (+17%) (no check is made there, a fresh staff has no film to value a look with).
- **Adaptive games with a season of film** (the small league's 16 games above, with the check at the line in them): 3,265 ms a game before, 4,008 ms after (+23%), timed while other suites ran on the machine: rough (the standard league's 16 in the same run: 2,032 and 1,987 ms). The check's own cost was measured at 13 to 32% of an adaptive game in [league_checks](league_checks.md).

## Seasons and logs from before

- **A snapshot plays again under its own settings** (`configOfSnapshot`, `src/league/store/season_log.ts`). `snapshotOf` now writes every league switch out (`ingame`, `lineCheck`, `late`, `conditions`, `kicking`) and how the engine default the league config does not carry stood (`SeasonSnapshot.engineDefaults.duAi`, the defenders' ball play: off today, written so its own switch-on finds every snapshot saying so). A snapshot that does not state one was taken when absent meant off: it is played again with that one off (the defenders', where it differs from the day's default, through an engine override, unless its own overrides say). Test: `test/league/store.test.ts` (a snapshot stripped to what one from before held regenerates the season played with the league's switches stated off, byte for byte; each of the three in-season switches alone moves that season).
- **A row replays only under its own stamp** (`PLAY_LOG.engineVersion`, `replayPlay`, `checkEngine`): rows and snapshots written before this re-pin carry `d76b168a-253f1b85` and are refused, as at every re-pin. A game row lists `lineCheck`, `late` and `sky` only when the game played them (absent: off).
- **One worth is in the snapshot too** (follow-up, 2026-12-27): `LeagueSimConfig.oneWorth` (the switch and its draft cap; absent: `DEFAULT_USAGE_CONFIG.oneWorth`; read through `usageConfigOf`, `src/league/world.ts`, by the offseason's usage model and the weekly depth step). `snapshotOf` always writes it; `configOfSnapshot` reads a snapshot that does not state it as off, except one that carries `engineDefaults` (written only between the switch-on and this field), which had it on as shipped then. The field off is the league with the default itself off, byte for byte (`test/league/store.test.ts`).
- **Playing on from an older snapshot** (a new file from a season with no stored start, `snapshotAt` in `src/client/plays/rewind.ts`) sims the seasons between under `configOfSnapshot` and writes the snapshot it reaches with those settings; before the follow-up it used the snapshot's config as it lay, so unstated switches fell to today's defaults (`test/client/plays_store.test.ts`).
- **Not covered:** the other usage switches (the height bins, the body measures, the bars) are not in a league config (`DEFAULT_USAGE_CONFIG` is read directly), so seasons simmed on from a snapshot taken before #530 and forced past the stamp check would run their offseasons with those on. An old row forced past the stamp check (`allowOtherEngine`, which only the reels' "does it still replay exactly" test uses) plays under today's engine and is dropped if it no longer matches.

## Tests that stated their config

Tests written when these switches were off now say so, with no assertion changed: `checksGame` (conditions off), `readsGame` (check and end of half off), `attributes_off.ts` (one worth off), and single tests in `epa`, `peek`, `ingame_adjust`, `sim_kicking`, `draft_worth`, `ki_league_kick`, `ao_league`. Two that first stated a config measure shipped games again (follow-up, same day, no assertion changed): `tackle_gap` measures three shipped games where it measured one (one shipped game has 2 broken tackles or trucks, under the count the test asks for before it measures them), and `relineup`'s live-step test takes any kick first and opens its live step on the next snap. Four tests that pin a default itself now pin it on (`checks`, `sim_conditions`, `draft_worth`, `store`). No test is left failing.

- **`test/game/next/ao_league.test.ts`, "checks to a pass from the same formation…"** (failed once in CI on the first push; the local runs had not covered all of `test/game` with the four on). It counts the screen's Smarter-offense checks over six fixture games and asks for more than 8; there were 7. Only `standard full length` moved (the other five run the plain engine): 12 checks with the conditions off, 5 with them on, and the same 5 with the end of a half or the league's check at the line also off, so neither of those takes the screen's checks (a standard league has no staff to check at all). Every run of theirs into a loaded box is still checked or put to the draw as before (5 of 5 under the sky; 12 of 18 without); what changed is how many runs their caller calls in that game, 5 of 54 snaps against 18 of 57. On the same snap the weather does not move the call: the 57 snaps of the dry game called again under the fixture's sky (heat) give the same 57 plays, and the 54 snaps of the game under the sky called again with nobody tired give the same 54. So it is another game with fewer runs in it, not the conditions changing what the caller or the check does; the test states the conditions off, assertions untouched. One game is no measure of whether weather games hold fewer runs by Smarter offense in general: not measured.
