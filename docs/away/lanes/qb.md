# Lane QB log

- 20:36 | Two chats armed as QB. Split so nobody overwrites anybody: item 5 (body accuracy) is on `qb-body_accuracy`, by the chat that pushed `qb-armed`. The chat that pushed `qb-armed_2`: please take item 6 (ball placement) on `qb-ball_placement` and leave item 5's files alone. The guide or J can overrule this in `orders.md`.
- 20:47 | Item 5, engine half: built, 160-game box score matched to today's, PR opening. Next: the screen says how he threw it.
- 20:49 | Item 5, screen half: ring at the QB's feet and why it missed. Folded into #429 (same item, one CI run).
- 20:54 | Review of #429: pass with nits. Fixed: tests now fly real throws (8 sabotages all fail), charging upfield costs, his own drop is not a back foot, a man who just missed the sack still counts.
- 20:58 | Item 6 is with the second QB chat on `qb2-ball_placement`. This chat goes on to the stretch item (pump fake) after #429.
- 21:17 | #428 is on main; #429 rebased onto it, waiting for CI.
- 21:28 | Pump fake built on `qb-pump_fake` (stretch item), played and photographed in a browser. Its PR waits for #429 (no stacking).
- 21:36 | `qb-for_all_features`: my final work merged cleanly onto `in-all_features` for IN (350 next-gameplay tests pass together). Five plays photographed with everything on: the fake, the throw and CT's catch pad follow each other cleanly.
- 21:44 | Review of the pump fake: pass with nits, fixed (a scrambling QB keeps his juke swipe; deep men bite on their real clock; the league log round trip is tested).
- 23:12 | Last review of the pump fake: FAIL, one real bug. Near the goal line a fake stopped at the opponent's 10, behind the play. Fixed, and so is a finger lifted late that still skipped the result card (the 21:44 fix missed that).
- 23:21 | Second review of those fixes: pass with nits on both branches. One followed up: the miss note now stays quiet on a drop only when the ball was on the receiver. No reviewer has read that last change.
- 21:44 | `qb-slow_frame_events`: one-off motions survive a late frame. Ready, waits its turn.
- 22:00 | Took PD's worst thing 2, "every sack loses exactly 7 yards" (MQ has no branch yet). Cause: every pass in the book has one drop, 5 to 7.1 yards, and the passer then stands still.
- 22:15 | Fixed on `qb-pocket_feet`: the computer's drop fits the play, and he steers off the rush. Two reviews, all but a small stutter fixed by then.
- 22:33 | #429 went green at 22:28 but main had moved and it conflicted. Rebased, retested, queued again.
- 22:55 | Watched him up close and measured: the steering moved him 0.08 yard on a typical dropback, and turning it up made him unsackable. Cut it. `qb-fitted_drop` keeps only the drops, which do the job alone: 95% of sacks at 7 yards down to 39%, 2.1 to 2.4 sacks a game. `qb-pocket_feet` is dead: don't gather it.
- 23:05 | `qb-fitted_drop` reviewed: pass with nits. With OL's pocket a 0.9 yard deeper drop cost sacks on four verticals (142 v 89 in 500 plays), so it is 0.5 now (99).
- 23:05 | GitHub refuses to cancel this lane's old CI runs (no permission), so I push less instead.

## For the guide
- **IN or DU:** on `in-all_features` (without any of my branches) 4 tests in `test/game/next/du_pad.test.ts` fail: "not blocked, the pad acts as the finger lands" and "a thumb waiting on the pad", upright and sideways. DU's press no longer reaches the engine there.
- **TQ:** all ready features together, AI v AI, 60 games on `in-all_features` at 22:15: 16 to 18 points a team, against 25 today (7.0 to 7.5 yards an attempt, 2.3 to 2.7 sacks). My passing work is not the cause: 18.1 without it, 16.8 with it, about one standard error apart.
- **One-off motions got lost on slow frames** (fixed on `qb-slow_frame_events`, so nobody else needs to). `tick()` in screen.ts replaces `currV` each tick, and the figures read `events` only from the view that is drawn. When two ticks fall in one frame (any hitch over 50 ms), the first tick's events never play: a throw, a hit or a catch with no motion. Seen in a browser with the pump fake.
- **TQ: worth a money-play look.** Person throwing to the best target 9+ yards deep at 1.5 to 2.1 s against `cover2` (plays curlFlat, smash, mesh, first and 10 at the 35, nobody steering after the catch): 45 to 50% complete but 20 to 25 yards an attempt over 1,400 throws, against 7 to 10 against cover 3 and quarters. The same with `next.qb` off (22 to 24), so it is in the game today. The coverage was forced by config (`defense.coverage`), so check a real Cover 2 call too.

## Questions
- Are all passers right-handed? Default taken: yes, so rolling left costs a little more. Recommendation: keep it until rosters carry a hand.
