# Switch on, fifth pass: defenders play the ball (2026-12-29, waits for J)

- **Asked for:** J's queue for the night of 2026-12-28, lane SD, item 3: "The switch-on as its own PR, held for J, with what it does to completions, interceptions and points."
- One default: `DEFAULT_NEXT_DU.ai.enabled` → true (`engine/src/config/next/du.ts`). Defenders the engine runs go up for the pick, swat the ball or stay down, whichever is worth the most points. The jump's physics come with it, for a person's man too ([defender_jump_physics](defender_jump_physics.md)). No number was tuned.

## What it does to a league

179 or 180 games a league, both teams ([how measured](defender_completions.md)).

| | complete | intercepted | points |
| --- | --- | --- | --- |
| leagues the app makes (staffs that learn; four leagues), off | 65.5% | 1.98% | 42.3 |
| **on** | **63.9%** | **2.75%** | **39.5** |
| standard league (measuring only; three leagues), off | 61.1% | 2.45% | 39.9 |
| **on** | **58.1%** | **3.42%** | **39.9** |
| real football | 60 to 66% | 2 to 2.5% | 43 to 46 |

## What a person will notice

The same 358 slants thrown at a man you control, a yard off the ball (caught / picked by anybody):

| your man | today | switched on |
| --- | --- | --- |
| left alone | 34% / 9% | 24% / 12% |
| swats on time | 6% / 1% | 16% / 7% |
| goes for the pick on time | 28% / 18% | 20% / 16% |
| pick pressed late | 32% / 12% | 23% / 13% |

- Your teammates now play the ball as well, so fewer balls are caught when you do nothing.
- **Your own timing is worth less:** a swat on time cuts catches from 24% to 16%; today it cuts them from 34% to 6%.
- When you throw into coverage, expect more balls batted and picked.

## J's call

1. **On as it is.** Defenders make real plays on the ball. Costs about 3 points a game and puts interceptions a little over real football.
2. **Wait** for the passer's blind spot: he gives a pick 0.7% on throws picked 2.2% of the time, today. A passer who feared picks properly may throw fewer. That is a guess; it is not built.

Recommended: 2, then look again. The defenders are now choosing well; the passer they face is not.

## Pins (old, new)

| Pin | Old | New |
| --- | --- | --- |
| fingerprint `plays`, `inputs` | | unchanged |
| fingerprint `games` | `5d516c892dbeb4c58213cd4624368a73` | `a998c06401a4e8234bcfab1338de3b3f` |
| fingerprint `long` | `b5b04c1088771a782f31bd7725499270` | `14759b8548d8ce4f02617596e77d2b35` |
| `PLAY_LOG.engineVersion` | `de2d89b6-5d516c89` | `de2d89b6-a998c064` |
| stepper `standard full length` | `ae65b36fc20a8727:16785`, log `9cac6f75d5326fa3:84849` | `40246941e4ecb3c4:17342`, log `f8f512e5fa1de092:82675` |
| stepper, the other ten | results | unchanged; their logs moved with the stamp alone (every byte count the same) |

**Ablation:** the default back to off, over main's own `fingerprint` and `stepper` tests and stamp (`LONG=1`): 21 of 21 pass, so this one default explains every moved hash. The engine's own pins stand because "Your defender" is off there.

Any other pin that moves (kick returns, #564 and #578, move the same ones) means computing these again over the main of the day.

## Saved games

A season's snapshot already says how this switch stood (`engineDefaults.duAi`; absent means off), so an old season is still read as it was taken. As at every switch-on, old plays and seasons cannot be played again: another engine played them.
