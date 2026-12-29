# Kick returns: how far they go, and why too many scored (2026-12-29)

Kick returns as snaps in simmed games (`DEFAULT_KICKING_CONFIG`) and no block in the back on a return (`next.ki.returns.block.noneInTheBack`), both **on**. J, 2026-12-28: "I expect that everything will be switched on at the end of this yes?" They were left out of [that switch-on](switch_on_4.md) as unfinished; the pull request that turned them on waited for him by number.

## What was wrong

A return that got past about 35 yards always scored: of 1,267 punt returns in 300 simmed games, none ended between 35 yards and the goal line. The chasers were there, level with him or a step or two back, but his blockers held them **from behind**, again and again, all the way down the field. In football that is a foul. The run game already had the rule ("never in the back", `next.ru.stalk`); a kick return never reached it.

`next.ki.returns.block.noneInTheBack` gives a return the run game's own rule and its own threshold: a blocker takes a man only from the runner's side of him, and leaves men the runner has passed. No number was set to reach a count.

## Measured (300 league games each way, same games, one standard error)

| | punt return, yards | punts scored | kickoff return, yards | kickoffs scored |
| --- | --- | --- | --- | --- |
| before | 11.3 ± 0.3 | 1.9% ± 0.4 (24 of 1,267) | 27.9 ± 0.3 | 2.0% ± 0.4 (26 of 1,285) |
| no block in the back | 10.3 ± 0.2 | 1.0% ± 0.3 (13 of 1,254) | 26.6 ± 0.2 | 1.0% ± 0.3 (12 of 1,237) |
| football, 2015 to 2025 | 8.9 (10.2 in 2025) | 0.87% (89 of 10,283) | 22.5 (2015 to 2022), 27.6 (2024), 25.9 (2025) | 0.67% (2015 to 2022), 0.76% (2024), 0.29% (2025) |

Football's figures: [Pro-Football-Reference, league kick returns by season](https://www.pro-football-reference.com/years/AFLNFL/returns.htm). They are after penalties. From [nflverse play-by-play](https://github.com/nflverse/nflverse-data/releases/tag/pbp), counted from the play descriptions: 32 more punt returns reached the end zone and were called back, so about 1.2% get there before flags. The game calls no flags on returns.

## Found on the way, fixed

Fielding a kick begins the receivers' drive, and their first snap began it again, so a change of sides rested everyone twice (`begunBy` in `match.ts`; test in `sim_kicking.test.ts`).

## Still not football

- Every punt returner who gets past 40 yards still scores (kickoffs: rather more than half); in football fewer than half do. Nobody ahead of him, chasers who are a shade slower never make up ground over 60 yards.
- No return here ends at 0 yards or less; in football 21% of punt returns do (muffs counted as 0).
- 4% of punt returns go 20 yards or more here, 8% in football.

## In the league (the same 300 games, a game, both teams)

| | points | plays from scrimmage | kicks run back |
| --- | --- | --- | --- |
| returns off | 39.3 | 131.4 | 0 |
| returns on | 38.3 | 129.4 | 8.3 |

The point between them is within luck (about 1.1 either way on 300 games). As switched on, 1.0% of punt returns score (13 of 1,252, 10.3 yards each) and 0.9% of kickoff returns (11 of 1,243, 26.5 yards each).

## Pins (old, new)

| Pin | Old | New |
| --- | --- | --- |
| fingerprint `games` | `5d516c892dbeb4c58213cd4624368a73` | `e2d07d5c590f7384da0d40480aa0e0d8` |
| fingerprint `long` | `b5b04c1088771a782f31bd7725499270` | `9f8933237245ebb28f93365a5b92c725` |
| `PLAY_LOG.engineVersion` | `de2d89b6-5d516c89` | `de2d89b6-e2d07d5c` |
| stepper `standard full length` | `ae65b36fc20a8727:16785` | `e31adccaad268729:16874` |
| stepper `standard kicks run back` | `921865ad737c44a0:12230` | `65887a6ab1d13ee8:12512` |

`plays` and `inputs` stand, and so do the other ten stepper results; every stepper log moved with the stamp. **Ablation:** `DEFAULT_KICKING_CONFIG` off returns `games`, `long` and `standard full length` to the old values with nothing else touched; the block rule alone moves only `standard kicks run back`, whose returns it plays.

## Saved games

A franchise in progress opens and goes on. As at every switch-on, seasons played before this cannot be replayed from their snapshot, and old plays do not replay (`checkEngine`). A snapshot now says how the block rule stood (`engineDefaults.legalBlocks`; absent: off).

## On the game screen

A return in a league game you watch or sim is told in the banner ("Punt · 46 yards · Returned 12"), not drawn. Quick games draw and play them, now with the block rule, so long runs there are rarer too.
