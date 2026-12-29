# Kick returns: how far they go, and why too many scored (2026-12-29)

Kick returns as snaps in simmed games are still **off** (`DEFAULT_KICKING_CONFIG`). This is what was wrong with them and what football does.

## What was wrong

A return that got past about 35 yards always scored: of 1,267 punt returns in 300 simmed games, none ended between 35 yards and the goal line. The chasers were there, level with him or a step or two back, but his blockers held them **from behind**, again and again, all the way down the field. In football that is a foul. The run game already had the rule ("never in the back", `next.ru.stalk`); a kick return never reached it.

`next.ki.returns.block.noneInTheBack` (built **off**) gives a return the run game's own rule and its own threshold: a blocker takes a man only from the runner's side of him, and leaves men the runner has passed. No number was set to reach a count.

## Measured (300 league games each way, same games, one standard error)

| | punt return, yards | punts scored | kickoff return, yards | kickoffs scored |
| --- | --- | --- | --- | --- |
| before | 11.3 ± 0.3 | 1.9% ± 0.4 (24 of 1,267) | 27.9 ± 0.3 | 2.0% ± 0.4 (26 of 1,285) |
| no block in the back | 10.3 ± 0.2 | 1.0% ± 0.3 (13 of 1,254) | 26.6 ± 0.2 | 1.0% ± 0.3 (12 of 1,237) |
| football, 2015 to 2025 | 8.9 (10.2 in 2025) | 0.87% (89 of 10,283) | 22.5 (2015 to 2022), 27.6 (2024), 25.9 (2025) | 0.67% (2015 to 2022), 0.76% (2024), 0.29% (2025) |

Football's figures: [Pro-Football-Reference, league kick returns by season](https://www.pro-football-reference.com/years/AFLNFL/returns.htm). They are after penalties. From [nflverse play-by-play](https://github.com/nflverse/nflverse-data/releases/tag/pbp), counted from the play descriptions: 32 more punt returns reached the end zone and were called back, so about 1.2% get there before flags. The game calls no flags on returns.

## Still not football

- Every punt returner who gets past 40 yards still scores (kickoffs: rather more than half); in football fewer than half do. Nobody ahead of him, chasers who are a shade slower never make up ground over 60 yards.
- No return here ends at 0 yards or less; in football 21% of punt returns do (muffs counted as 0).
- 4% of punt returns go 20 yards or more here, 8% in football.
