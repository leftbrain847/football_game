# Lane TS: the tests run faster (night of 2026-12-28)

- 22:44 PT | armed: skill loaded, repo confirmed, orders read, branch prefix `ts-`
- 22:52 PT | item 1: timings read per file from two green CI runs
- 23:23 PT | two builders done: seven files play each identical game once (this PR)
- 23:29 PT | items 2 and 3: the four files fit their old limits; the limits go back in a PR of their own, held for J

- 23:36 PT | #562 (repeats removed) and #563 (limits back, held for J) open; an independent review passed both and corrected my times, taken from too few runs

- 00:22 PT | #562 merged: seven files play each identical game once
- 00:43 PT | #569 merged: five more (`remake_edited`, `edits_keep_past`, `runner`, `pile_no_slide`, `sim_conditions`); ten others read, nothing honest to remove
- 00:53 PT | #567 green, held for J: test files shared out by how long they take. Slowest runner 13.0 minutes on its own run; 11.7 to 17.6 on tonight's 11 others (middle one 14.1). As a share of the run's test time 16% against 17 to 22%. One run, so not proof
- 00:55 PT | queue done up to the gates: #563 (limits back) and #567, both green and independently reviewed. Idle wake-ups

## The 20 slowest test files (item 1)

CI seconds on `main` at 6855d862 and on the live page PR (#553), 12 runners. The same code differs by up to 70% between two runners. "Cause" is from reading or profiling the file; the ones marked * were judged from their test names only.

| # | File | Seconds | Runner | What the time goes on |
| --- | --- | --- | --- | --- |
| 1 | league/trait_draft | 319, 540 | 5 | two leagues, up to 10 seasons each |
| 2 | league/new_plays_found_b | 416, 386 | 10 | one league, up to 10 seasons; a standard one, 2 |
| 3 | game/difficulty | 393, 298 | 2 | 1,200 snaps a level over four seed sets |
| 4 | league/player_learning | 381, 389 | 12 | 166 full games; 48 were repeats |
| 5 | league/trait_practice * | 269, 379 | 9 | three house rules practiced at full size |
| 6 | league/new_plays_found_a | 340, 324 | 10 | one league, up to 10 seasons |
| 7 | game/league_game_late | 279, 228 | 2 | league games stepped side by side; 24 were repeats |
| 8 | franchise/league_run | 279, 197 | 4 | practice games and rule practice at each start of a year; some starts were repeats |
| 9 | league/run_pass_split | 273, 191 | 4 | two leagues, 3 seasons each |
| 10 | league/adapt | 256, 252 | 12 | leagues of 3 to 6 seasons; the repeats are the proof |
| 11 | league/checks | 216, 169 | 3 | league games; 31 were repeats |
| 12 | client/plays_store | 149, 202 | 9 | small seasons; 3 were repeats |
| 13 | league/longrun * | 152, 162 | 11 | a long run, whole and resumed |
| 14 | engine boxScore | 99, 160 | 5 | 19,000 snaps |
| 15 | client/remake_edited * | 116, 146 | 6 | small seasons made again |
| 16 | league/store | 138, 107 | 7 | small seasons; 2 were repeats |
| 17 | engine counterMatrix * | 114, 79 | 4 | every call against every call |
| 18 | league/gauntlet_draft | 101, 109 | 11 | four seasons; the repeats are the proof |
| 19 | league/runner * | 99, 102 | 10 | seasons, straight and in workers |
| 20 | league/ingame | 58, 99 | 5 | league games; 5 were repeats |

Nearly all of it is the engine playing snaps the tests really measure. So the tests can only save what they repeat; the rest is lane SP's work on the engine.

## The four files with raised limits (item 2)

No repeated work found in them. They ran out of time when the whole suite shared one runner; split over 12 (#552) they fit. Slowest of the last 11 green runs, against the old limit: box score 54 s of 60 (two games under one clock; #563 gives each its own), clock presets 40 of 60, realism 24 of 60, scramble drill 6 of 30.

## For the guide

- If SP makes the engine faster, every file above gains by about the same share. The tests themselves have little left to give: `trait_draft` alone (two leagues, five seasons) sets the floor at 5 to 13 minutes, depending on the runner.
- Many pushes at once queue the checks for 20 to 40 minutes, longer than the checks take. Fewer, fuller pushes help every lane.

## Questions

1. **#563, put back the four time limits #551 raised?** Recommendation: yes. All four fit; `clock_presets` is the tightest (40 s of 60 on the slowest of 11 runs). The box score test is now two tests with a minute each, because #551 had it play two games. Default taken: held.
2. **#567, share the test files out by how long they take?** Recommendation: yes, for about 15% off the slowest runner, and it keeps two of the longest files off one runner. Default taken: held.
