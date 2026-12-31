# KS: kicks on the line of the man who kicked them

- 18:05 PT, 12-30 | ARMED KS: skills loaded, repo confirmed, orders.md read, wake-ups every 30 minutes.
- 18:20 PT | Built: field goals (by distance, longest), extra points and punts go on the kicker's line whatever his position, in quick games, league games simmed or played, careers, leaders and the hall. The league half (your franchise's games too) ships off, because the pinned results hold the whole box; turning it on is the next PR.
- Found while proving nothing moves: a kicker had no career on record, and a man's say when his deal ends reads that career. Counting kicks would have changed which kickers stay. It now reads the career without the seasons he only kicked in, so it answers as before.
- 18:40 PT | A fresh reviewer found two more: a punt run back in a quick game never reached the punter (fixed), and a kicker's trade price would have moved once he had 12 games (held as it was; the question is below).
- Stats nobody gets yet, whatever his position: listed in docs/decisions/kicking_stats.md.
- 18:47 PT | Saw J's pause (#786, open, not on main yet) and stopped. #788 was opened a few minutes after the pause was written, before I had seen it. Not merged.
- Left on this branch (`ks-roster_kicks`, on top of #788, no PR): Roster's kicking columns, and boards for whoever kicks or punts. No independent review yet.
- Not done: turning the league half on. With `DEFAULT_KICK_STATS` on, at main 2da47d7, `games` goes ecf3a75c -> 4eb9547e and `long` 01831cb4 -> 53d02a9a; `plays` and `inputs` stand. The stepper games and the engine stamp's second half are still to be worked out, and LD's pins may land first.

## Questions for J

- Trades: a drafted man's price is capped by where he was picked until he has played 12 games. Kickers never had games, so theirs stays capped for good. Should games he kicked in count? Recommend yes. Default taken: no, so nothing moves.
