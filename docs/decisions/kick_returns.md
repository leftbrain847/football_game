# Kick returns: how far they go, and why too many scored (2026-12-29)

Kick returns as snaps in simmed games (`DEFAULT_KICKING_CONFIG`) are **on**. J, 2026-12-28: "I expect that everything will be switched on at the end of this yes?" They were left out of [that switch-on](switch_on_4.md) as unfinished; the pull request that turned them on waited for him by number. No block in the back on a return (`next.ki.returns.block.noneInTheBack`) went on in the pull request after it, with J's word on the one test it disagrees with (below).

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

## The block rule, and the check J dropped

With it on returns score about as often as football's, but there are even fewer long ones: `engine/test/next/ki_return.test.ts` asks for more than 5 of 300 punt returns of 20 yards or more, and gets 5. Over 3,000 returns with average men the share is 0.9% with the rule and 1.4% without, so the test was already passing on the luck of its first 300 seeds (eight of ten batches of 300 fall short even without the rule). J, 2026-12-29: "add kick/ punt returns to sim games and I don't need a rule on long punt returns". That one check is gone; no number in the game moved. The game still has too few long returns (below).

Where it comes from: the cover arrives nearly in a line, so 83% of punt returns end between 5 and 15 yards; football's are spread far wider. A guess at the cause, not checked: a punt that travels ten yards further leaves the cover only three yards further off (`punt.perGrossYd` 0.3), when they have ten more yards to run.

## Still not football

- Every punt returner who gets past 40 yards still scores; in football fewer than half do.
- No return here ends at 0 yards or less; in football 21% of punt returns do (muffs counted as 0).
- 4% of punt returns go 20 yards or more in league games with the rule, 6% without; 8% in football.
- A return touchdown is worth six points and no try, as the engine has always had it; quick games give the try.

## In the league (the same 300 games, a game, both teams)

| | points | plays from scrimmage | kicks run back | punt returns scored | kickoff returns scored |
| --- | --- | --- | --- | --- | --- |
| returns off | 39.3 | 131.4 | 0 | | |
| **returns on (as switched on)** | 39.1 | 129.1 | 8.6 | 2.0% (25 of 1,280, 11.4 yards each) | 1.9% (24 of 1,284, 27.8 yards each) |
| returns on, with the block rule | 38.3 | 129.4 | 8.3 | 1.0% (13 of 1,252, 10.3 yards each) | 0.9% (11 of 1,243, 26.5 yards each) |

Points differ by no more than luck (about 1.1 either way). So until the block rule goes on, about twice as many returns score as in football.

## The kickoff rule

The rulebook's Kickoffs had two choices, and its standard, "Touchback: every kickoff ends in a touchback", would have been untrue. It has three now (`specialTeams.kickoff.mode`): **some returned** (`some`, the standard: `next.ki.kickoffs.returnChance`, six in ten, run back), **touchback** (none, played or not) and **returned** (all). One function decides, for simmed and quick games (`kickoffRunBack`). A league that never touched the rule has the standard.

## Pins (old, new)

| Pin | Old | New |
| --- | --- | --- |
| fingerprint `games` | `5d516c892dbeb4c58213cd4624368a73` | `8e554647b299f050d9ca343f3c2f5ccb` |
| fingerprint `long` | `b5b04c1088771a782f31bd7725499270` | `6bdb0ccf28911ac5a9974712e27ddaf3` |
| `PLAY_LOG.engineVersion` | `de2d89b6-5d516c89` | `de2d89b6-8e554647` |
| stepper `standard full length` | `ae65b36fc20a8727:16785` | `65835e919cc86017:17900` |

`plays` and `inputs` stand, and so do the other eleven stepper results; every stepper log moved with the stamp alone, but for `standard kicks run back`'s (a return no longer rests everyone twice, so its tired-men layers moved). **Ablation:** `DEFAULT_KICKING_CONFIG` off returns `games`, `long` and `standard full length` to the old values with nothing else touched.

### Pins of the block rule (after returns went on)

| Pin | Old | New |
| --- | --- | --- |
| fingerprint `games` | `8e554647b299f050d9ca343f3c2f5ccb` | `e2d07d5c590f7384da0d40480aa0e0d8` |
| fingerprint `long` | `6bdb0ccf28911ac5a9974712e27ddaf3` | `9f8933237245ebb28f93365a5b92c725` |
| `PLAY_LOG.engineVersion` | `de2d89b6-8e554647` | `de2d89b6-e2d07d5c` |
| stepper `standard full length` | `65835e919cc86017:17900` | `e31adccaad268729:16874` |
| stepper `standard kicks run back` | `921865ad737c44a0:12230` | `65887a6ab1d13ee8:12512` |

**Ablation:** the rule off returns every one of them.

## Saved games

A franchise in progress opens and goes on. As at every switch-on, seasons played before this cannot be replayed from their snapshot, and old plays do not replay (`checkEngine`). A snapshot now says how the block rule stood (`engineDefaults.legalBlocks`; absent: off).

## On the game screen

A return in a league game you watch or sim is told in the banner ("Punt · 46 yards · Returned 12"), not drawn. Quick games draw and play them, as before.
