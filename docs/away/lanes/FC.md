# Lane FC: faster checks (night of 2026-12-29)

- 23:01 PT | armed: skill loaded, repo confirmed, orders read, branch prefix `fc-`
- 23:30 PT | #609 open, **held for J**: every test spent about a quarter of its time looking up names between files, not playing football. On GitHub: 19% less test time, slowest runner 8.6 to 10.4 minutes in place of 10.8 to 12.6. Independent review: pass, notes fixed
- 00:12 PT | #625 open, **held for J**: `league_run`, the test that ran out of time four times, 93 s to between 28 and 36 s on one machine (not yet timed together with #609). Its league, season and games are the same to the last digit. Independent review: pass; it caught that a check I added could not fail, fixed
- 00:40 PT | #638: practice of a house rule skips snaps the rule can't touch: up to half as long, same answers. Merges on green (changes no test)
- 00:48 PT | #625 also: six files that play only standard games no longer build the simmed league, 100 to 15 s for the six. Second review: pass
- 00:48 PT | #638 and this log wait in GitHub's queue: 75 runs were queued at 00:48, and runs that finished around 00:30 had waited 15 to 25 minutes for a runner
- 01:10 PT | looked for the same kind of waste in 16 more slow files: none. What is left is games and practice the tests need
- 01:21 PT | built "start only the runners a change needs" (#649, and app_builder #56), had it reviewed, and **closed both: not worth it**. Over 32 open pull requests it saves about 4% of runner time, and every big change would wait in GitHub's queue twice
- 01:22 PT | #638 merged on green; main's last finished run (8d30bc7) was green
- 02:15 PT | this log (#639) merged on green; #625's checks finished green at 01:36
- 02:26 PT | order of 00:45 (what uses the machines) answered below. Measured: every run created from 22:45 PT to about 02:16, 197,000 machine-seconds. Not found: a cheap way to make the engine faster
- 04:32 PT | main's last finished full run (1ac804a, 03:49) is red for one reason: `league_run`'s setup ran past its 3 minutes, the thing #625 fixes. No other test failed. #638 is in that run and is not the cause: that league's rule (a caught lateral) is one it never skips

- 11:14 PT | #625 and then #609 merged (from J's account; his OK is in orders.md)
- 11:58 PT | measured on main with both in: green, results below. Nothing of FC's is open or held. Order of 11:35: nothing left, so the lane stops here

## What it came to

The first full run on main with #638, #625 and #609 all in (3ce51da), against the middle of the five green ones just before #625 (d55b7cb to 0045a96):

| | Before | After |
| --- | --- | --- |
| All test time | 9,500 s | 6,800 s (28% less) |
| Machine time of the 12 test runners | 4,950 s | 3,550 s (28% less) |
| Slowest runner | 12.1 min | 7.8 min |
| `league_run`, the one that timed out | 142 to 236 s, and two timeouts on main in a day | 41 s |

One run so far, and runs differ by about 10%. No test, limit or expected value was dropped or loosened.

## What uses the machines tonight

| What | Machine-seconds | Share |
| --- | --- | --- |
| The 12 test runners | 179,000 | 91% |
| The long fingerprint check (87 runs) | 8,500 | 4% |
| Type check and builds | 5,900 | 3% |
| Everything else | 3,700 | 2% |

- 36,500 of it (18%) went to runs a newer push cancelled. The 00:45 orders fix that.
- Pull requests used 163,000 and main 31,000 of the test workflow's time.
- **Ten test files are 39% of all test time**, about 30 runs each: `new_plays_found_a` and `_b`, `trait_draft`, `trait_practice`, `difficulty`, `adapt`, `player_learning`, `run_pass_split`, `league_game_late`, `physics_practice`. They play thousands of snaps, or leagues for up to ten seasons, because that is what they prove.
- **What in the code is slow:** the engine playing snaps, spread thin. In a small league's season, playing snaps is 77% of the time, no single line of code is over 2.3%, and memory clean-up is 7%. Seven Node settings gained nothing, or too little to tell from noise. SP found the same last night: the next big step is an engine that changes its state in place, a rewrite.

What each held or merged piece is worth, from full runs tonight (ten others: middle one 4,850 machine-seconds of test runners):

| | Saves |
| --- | --- |
| #609 (held) | about 850 a full run, 17% |
| #625 (held) | about 320 test seconds of 9,300 a full run, 3% |
| #638 (merged) | one full run so far, 7% under the middle one, inside the usual spread: too soon to say |

## For the guide

- #625 and #609 are on main and the timeout has not come back: two full runs since, both green.
- `tools/test_shards/seconds.json` still holds the old times, so files are dealt a little unevenly (slowest runner 465 s, average 296). A refresh with `measure.mjs`, once a few runs like this one exist, may shorten the longest runner. It runs the whole suite once and is not started.
- Main had only one full run finish between 00:13 and 01:15; newer merges replace the waiting one. A break on main could take an hour to show.

## Questions for J

1. **Run the five slowest "does a league learn it over years" tests only on main?** (`new_plays_found_a` and `_b`, `trait_draft`, `trait_practice`, `run_pass_split`: 23% of the night's test time.) Recommendation: no. A break in how teams learn would then show only after merging. Default taken: nothing changed.

Answered: #609 and #625, both approved and merged.
