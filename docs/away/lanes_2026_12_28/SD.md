# Lane SD: smarter defenders

- 22:50 PT | armed. Starting item 1: where the missing completions go, same seeds with the defenders' own ball plays on and off.
- 23:12 PT | the "55 to 57%" was partly a counting slip: the reader behind it calls a pass complete only when the man it was thrown to caught it, so it misses about 1.3 points of catches, and it came from 48 games, where the figure moves by about a point by luck. Counted from the box score.
- 23:49 PT | 537 standard-league games each way: 61.1% complete with it off, 59.0% on. Every lost catch is on a ball with a defender within 3 yards. One adaptive league (179 games) completes 65.5% off and 65.8% on, but scores 43.8 off and 36.1 on. More adaptive leagues running.
- 23:50 PT | tried: a passer who knows what these defenders will do. Worth about 0.2 points of completions in a standard league, so his not knowing is not the main cause.
- 00:25 PT | three learning leagues each way: 65.2% complete off, 64.4% on, so no completions are missing in the leagues the app makes; points fall from 42.8 to 38.0. A passer who knows: no change there either; dropped (branch `sd-both_know`).
- 00:40 PT | found: a defender weighs a simpler contest than the one played (nothing on how the receiver goes for it, the ball's placement, or styles) and undervalues a pick by 0.36 points. Fixed on `sd-defender_weighs`, being measured.
- 00:48 PT | item 1 written up (`docs/decisions/defender_completions.md`), PR opened.
- 01:16 PT | the fix measured: passes 63.9% complete in learning leagues with it on, picks 2.75% (1.98% off), points 39.5 (42.3 off). Reviewed by a fresh agent: pass with notes, all fixed (the write-up overclaimed in three places; corrected).
- 01:40 PT | #572 merged. The fix goes up as its own PR; the switch-on follows, held for J.
- 02:20 PT | switch-on built as #584, stacked, held for J. Its review found a real bug from #533: with the switch on, defenders also "went up" for fumbles bouncing on the ground (half of all jumps). No score depends on it (32 games identical with and without); it put false jumps on screen and in players' records.
- 03:04 PT | #577 merged.
- 03:15 PT | the fumble bug fixed in #586 (merged 03:27).
- 03:25 PT | #584 is not ready, and says so: three tests fail with the switch on (two probably luck, one a case it never met). Each needs J.
- 04:26 PT | found why the passer expects so few picks: he forecasts defenders by rules older than the zones' way of running with a man. A near-perfect forecast, tried in a throwaway build: about 0.3 yards more a throw, one more sack a game, fewer picks in two leagues of three with the switch on, points not clearly moved. Not built: it changes today's game and slows sims.
- 04:30 PT | queue done: 1 and 2 merged (#572, #577, #586), 3 is #584, held for J.

## For the guide

- Seen, not touched: your own defender is offered "pick" and "swat" at a fumble on the ground too (`duBallMoves` in `engine/src/sim/next/du_ball.ts`). It does nothing there. It is how the game feels, so it waits for J.


## Questions

1. Switch the defenders on (#584)? Recommended: wait. It costs about 3 points a game, picks go over real football, and three tests need a yes. Default taken: off.
2. Should the passer learn to forecast the coverage? Recommended: yes, but as its own piece of work behind a switch, with a cheap forecast. Default taken: not built.
