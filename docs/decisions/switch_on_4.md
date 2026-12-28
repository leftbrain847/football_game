# Switch on, fourth pass: contact, moves, bodies, kicking (2026-12-28)

- **J, 2026-12-28:** "I expect that everything will be switched on at the end of this yes?"; on kickoffs: "it should just be 2nd string players at those positions + the team's best returner - no inserting speed metrics"; on the stiff-arm: "keep it and let me UAT"; on the person's tackle bonus: "yeah remove that - if running is too hard that's what the difficulty settings are for".
- No number was tuned here: this is five defaults.

| Feature | Default | Built in | Now |
| --- | --- | --- | --- |
| Contact physics (one tackle contest, moves by who the two men are) | engine `moves.contact.enabled` | #543, #548, #549 | **on** |
| Engine-run carriers choose a move by expected points | engine `moves.ai.ev.enabled` | #536, #548, #549 | **on** |
| A back's legs, real weights in a run block, kick units by position | engine `run.bodies.enabled` | #547, #549, #550 | **on** |
| Kick returns as snaps and the onside kick in league games | `DEFAULT_KICKING_CONFIG.enabled` | #529, #550 | **on** |
| Tacklers reach less and hit less often against a carrier a person drives | engine `yac.tackleAngle.enabled` | #193 | **off** |
| Engine-run defenders play the ball by expected points | `next.du.ai.enabled` | #533 | off, as before: a standard league falls to 55% complete with it |

## What a person will notice

Yards a carry with every feature on, a simple runner who never makes a move (300 carries a level):

| | Rookie | Pro | All-Pro | Legend | Hall of Fame |
| --- | --- | --- | --- | --- | --- |
| before | 7.2 | 5.6 | 5.5 | 4.9 | 3.9 |
| now | 7.6 | 5.4 | 4.7 | 3.9 | 3.1 |

Stiff-arms are common (25 a game by the engine's carriers). Carriers no longer lean on their own record of moves: the chooser by expected points does not read it yet.

## The league (48 games, seed 7, a game, both teams)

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
| fingerprint `games` | `d1ba9c979c9d9fce9556acdb1aab3a62` | `5176fe384674dc8b5bc474c85b48568e` |
| fingerprint `long` | `2076100ae4cdbe9a848c0f44824acf01` | `dce84bda5763ffc17891238484aa82f1` |
| `PLAY_LOG.engineVersion` | `d76b168a-d1ba9c97` | `46f53d52-5176fe38` |
| stepper | all eleven games, results and logs | in the file; the old ones at 700e2ead |
| `your_staff_watch` Sim drive | `2762:441b737e85a36` | `1736:120ffb44d0957d` |

All are results: every one of them is football played differently, which is the point. **Ablation:** the five defaults back, under the previous stamp, returns every old value (fingerprints 4 of 4, stepper 16 tests of 16, the Sim drive). `inputs` moves because its snaps have a person carrying. The overtime fixture then took a new seed (7, was 2): its game no longer went to overtime.

`classic_screen`'s recorded shots were not re-recorded: the test states the old physics, since it is about the camera.

## Saved seasons

A season snapshot says how each engine switch stood (`engineDefaults`: `contact`, `moveEv`, `bodies` beside `duAi`), so a season from before plays again as it was played. One that does not say was played with them off.
