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

- With "Your defender" switched off in the settings, no defender the engine runs plays the ball either, in the games you play. League sims keep it.

## Not ready: three tests fail with it on, and each needs J

None is changed here. A limit moves only with J's OK.

| Test | What it says | What was found |
| --- | --- | --- |
| `test/realism/realism.test.ts` | 5.51 yards a carry over its six games, limit 5.4 | Probably luck: over 66 games 4.73 on, 4.78 off, and the same six games already read 5.25 off |
| `test/league/gauntlet_draft.test.ts` | the other team's share of runs moves 0.23, limit 0.15 | Probably luck: it rests on two short games; over 12 pairs of seeds 0.15 is passed in 5 on and in 3 off |
| `test/game/pile_no_slide.test.ts` | a downed ball carrier lies 2 yards past the goal line with no touchdown | A case the test never met: he fumbled a yard and a half short and his body went on over the line without the ball. That is right football. The test would have to leave out a man who has lost the ball |

A fourth (`duRush`) said the game is the same with "Your defender" on when nobody uses it. That is no longer true by design, so it now states the engine's men as off.

## J's call

1. **Wait** (recommended). Learning leagues score 39.5 a game with it on against 42.3 off, further from real football's 43 to 46, and interceptions go over the real range. A passer who foresees where the coverage will run was tried in a throwaway build ([what it did](defender_completions.md#why-the-passer-expects-so-few-picks)): with the switch on, picks fell in two leagues of three; points did not come back.
2. **On as it is.** Defenders make real plays on the ball. It needs a yes to each of the three tests above first.

## Pins (old, new)

| Pin | Old | New |
| --- | --- | --- |
| fingerprint `plays`, `inputs` | | unchanged |
| fingerprint `games` | `5d516c892dbeb4c58213cd4624368a73` | `ca10ff9c15776ef1ab6092947c4cee12` |
| fingerprint `long` | `b5b04c1088771a782f31bd7725499270` | `e4853dd970fac642bbb01d7d7af0c486` |
| `PLAY_LOG.engineVersion` | `de2d89b6-5d516c89` | `de2d89b6-ca10ff9c` |
| stepper `standard full length` | `ae65b36fc20a8727:16785`, log `9cac6f75d5326fa3:84849` | `1491bad3af0ce883:17251`, log `ba82dfde061c92f4:82675` |
| stepper, the other ten | results | unchanged; their logs moved with the stamp alone (every byte count the same; the pairs are in `test/league/stepper.test.ts`) |

Each result is football played differently: a game in which a defender went up for a pass is another game from there on. The first pins of this branch also held a bug (defenders going up for fumbles on the ground, fixed in #586) and were computed again; no score had moved with it.

**Ablation:** the default back to off, over main's own `fingerprint` and `stepper` tests and stamp (`LONG=1`): 21 of 21 pass, so this one default explains every moved hash. The engine's own pins stand because "Your defender" is off there.

Any other pin that moves (kick returns, #564 and #578, move the same ones) means computing these again over the main of the day.

## Saved games

A season's snapshot already says how this switch stood (`engineDefaults.duAi`; absent means off), so the season store knows which way a season was played. As at every switch-on, old plays and seasons cannot be played again: another engine played them.
