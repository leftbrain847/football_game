# Switch on, fourth pass: contact, moves, bodies, kicking (2026-12-28)

- **J, 2026-12-28:** "I expect that everything will be switched on at the end of this yes?"; on kickoffs: "it should just be 2nd string players at those positions + the team's best returner - no inserting speed metrics"; on the stiff-arm: "keep it and let me UAT"; on the person's tackle bonus: "yeah remove that - if running is too hard that's what the difficulty settings are for".
- No number was tuned here: this is four defaults.

| Feature | Default | Built in | Now |
| --- | --- | --- | --- |
| Contact physics (one tackle contest, moves by who the two men are) | engine `moves.contact.enabled` | #543, #548, #549 | **on** |
| Engine-run carriers choose a move by expected points | engine `moves.ai.ev.enabled` | #536, #548, #549 | **on** |
| A back's legs, real weights in a run block, kick units by position | engine `run.bodies.enabled` | #547, #549, #550 | **on** |
| Kick returns as snaps and the onside kick in **simmed** league games | `DEFAULT_KICKING_CONFIG.enabled` | #529, #550 | off, next: with it on the explorer counts moves on returns that the box score does not, and about fifteen tests read a return's row as an ordinary play. Branch `claude/league_kicking`. On the game screen returns are played already, now with real units |
| Tacklers reach less and hit less often against a carrier a person drives | engine `yac.tackleAngle.enabled` | #193 | **off** |
| Engine-run defenders play the ball by expected points | `next.du.ai.enabled` | #533 | off, as before: a standard league falls to 55% complete with it |

## What a person will notice

Yards a carry with every feature on, a simple runner who never makes a move (300 carries a level):

| | Rookie | Pro | All-Pro | Legend | Hall of Fame |
| --- | --- | --- | --- | --- | --- |
| before | 7.2 | 5.6 | 5.5 | 4.9 | 3.9 |
| now | 7.6 | 5.4 | 4.7 | 3.9 | 3.1 |

Stiff-arms are common (25 a game by the engine's carriers). Carriers no longer lean on their own record of moves: the chooser by expected points does not read it yet.

## The league (48 games, seed 7, a game, both teams; taken with simmed kick returns on as well)

| | points | complete | intercepted | a carry | sacks | moves (stiff-arms) |
| --- | --- | --- | --- | --- | --- | --- |
| standard before | 38.2 | 60.9% | | 3.63 | | 25 (4) |
| standard now | 39.3 | 61.0% | 2.10% | 4.23 | 8.8 | 45 (24) |
| adaptive before | 51.2 | 61.3% | | 3.83 | 9.6 | |
| adaptive now | 47.0 | 62.6% | 2.22% | 4.72 | 7.6 | 46 (26) |
| standard now, with AI defenders | 40.0 | 56.8% | 2.79% | 4.51 | 8.6 | 44 (24) |

Still not football: an adaptive league scores 47 a game, and sacks are 8 to 9 (football about 5).

## Pins (old, new)

| Pin | Old | New |
| --- | --- | --- |
| fingerprint `plays` | `d76b168ae3a843df052c71f8a034132d` | `46f53d52d0bef57718cbe3bf4f8a5572` |
| fingerprint `inputs` | `ac0c8abedc8576366fbbcb60b774be6e` | `d869f0730337d3bd11cf0b194aa4c218` |
| fingerprint `games` | `d1ba9c979c9d9fce9556acdb1aab3a62` | `f2008a9db00c822a26bae12b7f42a528` |
| fingerprint `long` | `2076100ae4cdbe9a848c0f44824acf01` | `f0bf34e9389758235d45e60ea1c84bd2` |
| `PLAY_LOG.engineVersion` | `d76b168a-d1ba9c97` | `46f53d52-f2008a9d` |
| stepper `standard 1` | `c50359002b8abae1:8104`, log `2847b7948e935fcd:32397` | `a697ecf6edd53738:8573`, log `ea6c776692a84919:32166` |
| stepper `standard 2` | `eeb8e5df6bbda234:11200`, log `429fd48ed0b43522:37761` | `dc4f66d3736e7d52:8781`, log `5e984fd477200c2f:32067` |
| stepper `standard 3` | `cdc4a6e15d9864b5:10944`, log `9f7dff5bf62f35e8:37281` | `a5d5ddaec582a7f6:9151`, log `911155ddcf56a125:31946` |
| stepper `standard full length` | `6f7f8328e500f62c:16266`, log `dcee154c85536007:84542` | `aa0e06d07a179bc0:17001`, log `6cd1b53a166e3c32:85520` |
| stepper `standard overtime` | `2c6a53b3ba7210d0:10839`, log `bfc90fc1d8f40a7a:38797` | `b31011e67960fc22:13102`, log `430951a4d062f63f:42064` |
| stepper `standard xfl + house rule` | `96d7d413a07aa0eb:10378`, log `c79b6c3f2e0981d5:38051` | `9b13c91845cb772d:12206`, log `3f14ee00b581d1df:41030` |
| stepper `adaptive 0` | `b2131b6d26a8f214:13673`, log `00d985c54d896f9e:42082` | `f95c094140da9649:13897`, log `8a6a680096e198dd:43789` |
| stepper `adaptive 1` | `5528127bae3fc01f:15155`, log `e8f8f72eec151139:44768` | `7aa845ba7e176d0c:12955`, log `c599a995947304b5:42142` |
| stepper `adaptive 2` | `ed424c4f04b861e7:13241`, log `9d88f19d43a23c35:40697` | `a48cbfb33df83fa6:15307`, log `7991ee02ba361b4d:45155` |
| stepper `adaptive 3` | `a791617ebe52ecd9:14467`, log `befc0b411324e848:43786` | `e06e32eb3cfe0758:13180`, log `7fc9a1fe7711b56e:41022` |
| stepper `adaptive injuries + rotation` | `79f5a8559e308dfd:20569`, log `9c6b9856b431e421:64975` | `1c425eddde2e1000:19632`, log `e9b9a5512eda0865:53714` |
| `your_staff_watch` Sim drive | `2762:441b737e85a36` | `1736:120ffb44d0957d` |

All are results: every one of them is football played differently, which is the point. **Ablation:** the four defaults back, under the previous stamp, returns every old value (fingerprints 4 of 4, stepper 16 tests of 16, the Sim drive). `inputs` moves because its snaps have a person carrying. The overtime fixture then took a new seed (7, was 2): its game no longer went to overtime.

`classic_screen`'s recorded shots were not re-recorded: the test states the old physics, since it is about the camera.

## Saved games and old seasons

- A franchise in progress opens and goes on: finished weeks stand, the rest is played under the new physics.
- **Seasons played before this cannot be played again from their snapshot** (recalling an old play that has to be re-simmed, or starting a new file from an old season's start), and old plays do not replay: the engine that played them is gone (`checkEngine`). The same was true at the last two switch-ons. A snapshot now says how the engine's switches stood (`engineDefaults`: `contact`, `moveEv`, `bodies` beside `duAi`; absent means off), so a season under today's stamp is always played as it was taken.
- An adaptive league relearns its expected-points table the first time it is opened ("Learning the new rules", up to 24 practice games), though no rule changed: its old film is from another engine.
- Known, older than this change, found by the review: a standard (not adaptive) league stopped in the middle of the playoffs replays the games already played after any engine change. No way to make such a league was found in the app.

## Said plainly

- A punt played on the game screen goes all the way back about one time in fifty; football is nearer one in a hundred (from memory).
- Staffs find receiver carries about half as often under a rule that pays for them.
- With "Next gameplay" switched off a game is the bare engine, and its runs now gain about 6 yards a carry (4.6 before): real legs without the run fits that answer them.
- The wide shot keeps 5 yards round a catch dot, not 4 (`frame.catchPadYds`): a back's dot leads him further. The Classic camera is unchanged.
