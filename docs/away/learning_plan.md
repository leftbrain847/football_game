# League learning: build plan

For: `leftbrain847/football_game` (Breaking Football). Written December 31, 2026.
Checked against `main` at `3954327785897722bc3391de9ce21e1fa1b0d59b`. Line numbers are from that commit; find code by name if `main` has moved.

**Status: J approved building it on December 31, 2026 (17:17 ET), as an away run, switched off beside today's system. Read docs/decisions/new_learning.md first: where it and this plan differ, it wins.**

Background: an earlier plan came first. Two audits checked it, and a third pass settled their disagreements in the code. Where this file and that doc differ, this file is the later one.

## Goal

One way of learning for coaches, with a slider each for coaches and players, built from honest evidence, that adapts to personnel, rules, physics and bodies. Scoring should not run away as seasons pass.

## Before starting

1. Read `CLAUDE.md`, `docs/areas/league.md`, `docs/decisions/adaptation_speed.md`, `docs/decisions/goldens.md`, `docs/decisions/adjusted_overall.md` and `docs/decisions/they_adjust.md`.
2. Confirm `main`'s newest commit and recheck any cited line before relying on it.
3. Follow the repo's rules: small PRs with one purpose, risk tier and 60-second check, merge on green CI, independent review for high risk, area notes updated.
4. Never merge branch `personnel_read`. It is a prototype. Its scripts and results are in `scratch/learning/`.

## Decisions

J approved every recommendation but one on December 31, and settled that one as two sliders, one for coaches and one for players: `docs/decisions/new_learning.md`. Where a phase below says "needs decision", it has it.

### Already decided by J (do not reopen without asking)

- Own film is the default, but test it against League film before locking it in.
- Two sliders, coaches and players, both 1.0 by default.
- #801 (defenses that evolve) stays off until the matrix can test its defenses.
- He approved the extra log-test changes in principle. This run stores the new fields so that none is needed; any that turns out to be needed is held for him by number.
- Personnel is a learned input with changing outcomes, never a fixed response.
- On a new league, the opening playbook and standard defenses count as seen.
- A mid-season change runs repricing, trial, body tests, matrix and film fade before the next game. Inventing waits for summer.
- No staff may read the commissioner's measurement of attribute worth (`src/league/adjusted/`).

## What was measured

Reruns from a scratch folder on `3954327`. Treat small gaps as luck.

| Check | Result |
|---|---|
| Swing of one snap | 0.97 expected points |
| Real spread between matchups | 0.26 |
| Share of a matchup's result that is real | 7% at 1 try, 43% at 10, 69% at 30, 88% at 100 |
| Same play practiced twice, one run clears the other by the 0.1 bar | 35% of the time |
| Play a defense has never seen, against one it half knows | +0.085 a run snap, +0.047 a pass snap |
| What-if throw cut in at release | Ball leaves exactly 250 ms late; value 0.005 against 0.203 |
| What-if throw cut in at the decision | No loss seen (0.255 against 0.108; part of that gap may be luck) |
| Logged throw target against the true aim | About 2.0 yards apart, 1.2 of it sideways |

The matchup test used 15 standard plays, 33 calls, one situation (1st and 10, own 35) and one package (nickel).

Prototype results, one 12-team run each, points a game for both teams:

| League | Season 1 | Season 10 | Value a snap, seasons 1 and 10 |
|---|---|---|---|
| A today | 42 | 87 | 0.13, 0.19 |
| A, defenses see personnel | 39 | 69 | 0.08, 0.15 |
| B today | 42 | 62 | 0.06, 0.09 |
| B, defenses see personnel | 45 | 66 | 0.05, 0.14 |

## Phase 0: find out why scoring climbs

No game code changes. Do this first because it decides how much of the rest is needed.

Run the same leagues for 10 seasons, several seeds each, with one thing changed at a time:

1. Today's settings (control).
2. Play recognition off (`FamiliarityConfig.enabled: false`, `src/league/adapt/staff.ts`).
3. Offense adaptation speed Off.
4. Invention off, copying on.

Report points a game, points a drive, yards a snap, the share of snaps from invented plays and the top play's share. Do not judge by expected points alone: they are refit every summer (`refitEp`, `learn.ts:512`), so a scoring boom partly hides.

**Done when:** J has a one-screen table showing which change slows the climb, with the spread between seeds.

## Phase 1: small fixes

Each is its own PR and acts only with `LearningConfig.system: 'new'`. Classic is never changed, so no pinned result moves.

**1a. Honest practice** (`src/league/adapt/learn.ts`, `practiceTotal` and the invent loop at `577-611`)
- Problem: 32 snaps against a 0.1 bar mostly rewards luck. The winning score is then stored as film (`610`). Practice calls come from the engine's default caller using the base formation (`402`), not from what the league calls or the idea's own personnel.
- Change: practice against calls the league's staffs make for that personnel. Use the same seeds for the idea and the yardstick. After an idea clears the bar, confirm it on fresh snaps. Store only the confirming score as film.
- Test: a play measured against itself passes no more than about 5% of the time. An idea with a planted advantage still passes.

**1b. Defenses see personnel** (`src/league/adapt/staff.ts:244, 313-317`)
- Problem: the package choice counts wide receivers only, so one-back and two-back sets can look the same.
- Change: key the learned decision by backs, tight ends and receivers. It stays learned, never a fixed answer.
- Test: two sets with equal receivers and different backs keep separate film.
- Note: in the prototype this cut two-back passes to 0-2% but did not stop the climb.

**1c. Fade last year's tendencies** (`mixInSeason`, `learn.ts:362`)
- Problem: last season's play counts stay at full weight all year.
- Change: fade them as this season's snaps arrive.
- Test: 100 snaps of a new play against 1,000 old ones moves the expectation well past 9%. Speed Off still changes nothing.

**1d. Borrow from similar plays** (`staff.ts:341-345`)
- Problem: a thin matchup falls back to that call's average against every play.
- Change: fall back first to the same kind of play from the same personnel. Reuse `src/league/adapt/play_kinds.ts`.
- Test: a play with no film is valued like its kind, not like the average play.

**1e. Bugs and leftovers**
- **Player-shape edits reset learning.** Any saved shape writes `body.maxUnits: 5` over the standard 3, because standard limits already pass 3 (`src/league/sandbox/index.ts:94-98`). That makes repricing due and fades film to 15%, even for +5 lb or a speed change. Write it only when the shape reaches past the standard limits. Check that existing leagues with a saved shape still load and play.
- **Rules lab values never expire** (`src/league/usage/model.ts:145-146, 185-191`). Stop reading them after season 1, or when the league's rules no longer match the lab's `rulesKey`.
- **Ball-carrier weight is valued twice** in the draft and free agency: through `leaguePrefs` (`src/league/world.ts:329-333`) and through one worth. Keep one worth. This comes from reading the code; measure the effect first.
- **Remove only the old league learning step** in `src/league/adapt/defense_learn.ts`. Keep `defense_ideas.ts` and `landing.ts`: the on-screen defense (`src/game/next/ad_ideas.ts`) and #801 import them. `match.ts` also imports from `defense_learn.ts`, so move what it still needs.

**1f. Film split by rules**
- Problem: after a mid-season change, that season's earlier snaps still count in full. Only expected points are split (`match.ts:978`).
- Change: keep film by `epRulesKey` and fade the part played under older rules.
- Test: change a rule mid-season and confirm the old-rule snaps lose weight. Speed Off follows decision 7.

## Phase 2: judge the small fixes fairly

- Put old and new staffs in the same league, half each, then swap which teams get which.
- Compare wins and points for and against. Do not let the new system grade itself.
- Write the winning margin down before running. Use several seeds. The repo measured a team's scoring straying by about 3.5 points a game by season 3 with nothing changed (`docs/decisions/look_ahead.md`), so one league proves little.
- Also run whole leagues with every fix on, to see whether scoring settles.

**Done when:** each fix has a keep or drop recommendation for J.
**Stop here if scoring settles.** Ask J whether the matrix is still worth building.

## Phase 3: log fields

Needs decision 2.

| Field | Do |
|---|---|
| `aim_across` | Add. Store the true aim from the QB's decision, not the `throw` event's target, which is where the ball lands after scatter (`engine/src/sim/throwBall.ts`). -1 is a real value, so use a separate "none" marker. |
| `offense_play_odds` | Add. Chance of the first call, after the in-game read and clock weighting, before a check at the line. Checks are already logged (`DimGame.checks`). |
| `defense_group_odds` | Add. |
| `defense_call_odds` | Add. If the two are later picked together, define this as "given this group", so multiplying still gives the joint chance. |
| `defense_design_id` | Add. |
| `call_source` | Add: staff, person, clock, line check, design. |
| `personnel_group` | Do not add. Work it out from the logged formation. |
| `rules_id` | Do not add. Work it out with `epRulesKey(game.engine[0], game.engineVersion)`. |

- Store odds as whole numbers out of 10,000. A decimal takes 9 bytes.
- Old stored seasons read "not recorded", never 0. A season re-simmed under the same engine will carry the new fields.

**Go with B.** It is written only with the new system on, so no pin and no test moves:
- **A. New columns.** Moves the log to version 8. Changes the version checks in `packages.test.ts`, `alignment.test.ts`, `tracking.test.ts:65` and `warehouse_moves.test.ts:47`, and all 12 log hashes in `stepper.test.ts`. The code also fixes the version at `playlog.ts:49, 607, 612`.
- **B. A list on the game row**, as `DimGame.checks` does. Could stay at version 7 and should move fewer hashes. Not tested.

**Done when:** old seasons open, replays match exactly, added size is reported, and the re-pin is its own PR under `docs/decisions/goldens.md`.

## Phase 4: matrix and pattern finder

Needs Phase 2's result and J's go-ahead.

1. **What-if throws:** branch at the QB's decision, not the release. At release he winds up a second time (`engine/src/sim/qbTick.ts:64-68`). Confirm a repeated throw scores the same on average.
2. **Start from what exists:** `test/realism/matrix.tune.ts` already plays every play against every call, at 120 snaps a cell by default.
3. **Do not play a flat grid.** Pool similar plays, estimate, then spend 30-100 fresh tries on what stands out. Flag with one set of snaps and score with another.
4. **Hold fixed and record:** how well the offense runs the play, how well the defense knows it, and the lineups. Use baseline lineups first; one matrix per team costs about 32 times as much.
5. **Use a random forest only if** it beats simple pooling on matchups it has not seen. No new dependencies.
6. **Feed the chooser, don't replace it.** Use the matrix result as the starting value that film is pulled toward (`shrink`, `choose.ts`; `scoreOf`, `staff.ts:189`). Speed settings then keep working.
7. **Allow invention.** A staff may test its own new ideas as well as plays and defenses it has run or faced.

Tables:

| Table | Fields |
|---|---|
| `matchup` | `season`, `rules_id`, `baseline`, `play_id`, `defense_group`, `coverage`, `blitzers`, `defense_design_id`, `situation`, `mastery`, `familiarity`, `lineup_id`, `stage` (flag or confirm), `tries`, `epa_sum`, `epa_sq_sum` |
| `what_if` | `season`, `game_id`, `snap`, `tick`, `receiver_id`, `change`, `tries`, `epa_real`, `epa_sum`, `epa_sq_sum` |
| `finding` | `season`, `team_id` or league, `conditions`, `gap_flagged`, `gap_confirmed`, `error`, `tries`, `things_tested`, `status`, `answer_id` |
| `staff_seen` | `team_id`, `play_id` or `defense_id`, `ran_or_faced`, `first_season`, `last_season`, `snaps` |

`rules_id` here is `epRulesKey`, which includes the engine version, so `engine_version` and `ep_model_id` are not needed.

**Cost guide:** 5,700 matchups at 30 tries is about 23 minutes on one cloud core at 8 ms a snap, for one situation. That count came from a 12-team league. Time it on J's phone before it goes into a season.

**Done when:** on a saved league that already has two-back passes, it flags them without being told. A new league cannot test this, because every opening play uses one formation (`program.ts`, `BASE_FORMATION`).

## Phase 5: who sees what

Needs decisions 4, 5 and 6.

1. **Film per team.** Weekly film is merged for the league (`season.ts:302`). Before that merge, also add each game's film to the two teams that played. That gives both sides of their games. "Own plays" also needs to know who had the ball.
2. **Recognition gets its own count and scale.** `familiarity` divides by the number of teams (`staff.ts:427`). Under Own film, a play faced 30 times would read as about 2% known.
3. **Setting `learning_view`,** saved beside adaptation speed. A missing value means League film, so existing leagues play as before. Record it by season, and pass it into games the way speed is, because games strip most sandbox settings (`gameFranchise`, `season.ts`).
4. **Keep whole:** snaps J plays himself still teach the defense that faced them (`they_adjust.md`).
5. **Test Own film against League film** in 32-team leagues. A staff sees 1/16 of the film there, against 1/6 in the 12-team, 10-game test league.

**Done when:** a League film league matches today's exactly, and J has the comparison he asked for before the default is locked.

## Phase 6: league start and rule changes

Needs decisions 3 and 7.

Run once before a new league's draft, and again at each rule, physics or body change:

| Step | Who gets it |
|---|---|
| 1. Reprice each down and yard line | Every staff |
| 2. Full-game trial, old rules against new | Every staff that is learning |
| 3. Tests of what the change did to bodies and attributes | Every staff that is learning, scaled by its trust |
| 4. Replay the matrix | Only matchups each staff may see |
| 5. Look for holes, invent and test answers | Each staff's own |
| 6. Fade old film | Every staff that is learning (decision 7) |

- Reuse `ep_bootstrap.ts`, `trait_practice.ts`, `physics_change.ts` and `rule_trial.ts`.
- Step 3 must stay "what the change did". General body worth is the guarded measurement, even from a new folder. `adjusted_guard.test.ts` only checks imports, so it will not catch this. If the design needs general worth, stop and ask J.
- Body changes arrive through the draft over years, so each summer uses the bodies the league has then.
- Physics practice alone takes 170-215 seconds on one cloud core (`docs/decisions/physics_practice.md`). Show progress, and time the total on a phone.

**Done when:** it finds an advantage we planted, and predicts a change's effect before the season is played.

## Phase 7: switch over

1. Run the new system silently beside today's and keep totals, not a row for every snap.
2. Judge it as in Phase 2: mixed leagues, wins and points, margin stated first.
3. Switch one area at a time, defenses first. Remove an old part only after its replacement wins.
4. Then test #801's defenses with the matrix and ask J whether to turn them on.

## Leave alone

Win probability for fourth downs, tries and the clock. Aging, injuries, contracts and growth. The game-screen learners (`ad_plan.ts`, `ad_ideas.ts`, `ao_calls.ts`), unless J adds them.

## Still unknown

- Why scoring climbs. New plays being unfamiliar and only offenses inventing are guesses until Phase 0.
- Phone speed for any of this.
- How Own film plays in a 32-team league.
- Whether #801's measured results repeat.
