# Lane PB: bugs on the page

- 17:56 ET | ARMED PB: away-run and ship-pr loaded, push access confirmed, orders.md read, next wake-up 18:27.
- 17:57 ET | Item 1 reproduced: on All-Pro, with no call of your own, 11 of 23 snaps in one game and 17 of 35 from the away seat were recorded differently from the snap shown, all of them plays they had run before.
- 18:17 ET | Item 1 fixed (`pb-repeat_snap`), 551 related tests pass, no expectation moved.
- 18:28 ET | #811 merged: item 1.
- 18:30 ET | Item 3, words. "He in one line, its in the next": a team's staff page (League, a team) said "Its coach as he stands now"; it now says "their" for the team throughout. EPA is explained under the rules lab's first number and on What pays. The staff report's opening line was out of date since #737; fixed.
- 18:30 ET | Item 3, the kick: looked, not changed (below).
- 18:36 ET | #813 merged: item 3, the words.
- 18:55 ET | Item 2 is #818, HELD: it changes how hard defenses play you on every level but All-Pro. Two fresh reviews failed it first; all fixed. Pictures are in this lane's chat.
- 19:00 ET | #818 went red: on Pro, the default, the same run all quarter was no longer noticed, which the quarter report's test asks for. Pro was too soft; made firmer. The test is as it was.
- 19:27 ET | #818 green on every run.
- 19:50 ET | #818 measured, 60 games a cell: on Pro a player who calls one play over and over gets 0.5 to 0.6 yards a snap back; at Hall of Fame he loses 0.1 to 0.2, too small to be sure. Every item in lane PB is built; #818 waits on J.

## Questions for J

1. **Is 12% right for a 74-yard field goal in the snow (#741)?** It is what the kick in the game really has, so the screen is honest, but it is far too kind next to real football.
   - The game's odds by distance, average kicker to a very strong one (90 power, 90 accuracy), clear sky: 50 yards 74 to 92%, 60 yards 43 to 63%, 65 yards 28 to 40%, 70 yards 17 to 21%, 74 yards 11% for both.
   - Snow hardly counts: only its light wind touches a kick. A good kicker (70, 70) from 74 in full snow has 9% into the wind, 13% with it, and 17% across it: a crosswind widens the spread, which makes a hopeless kick better.
   - Real NFL: the longest ever is 68 yards. From 60 and over, 14 of 37 (38%) in the last three seasons. From 65 and over, 1 of 21 from 2001 to September 2021. From 70 and over, none of the seven tried up to 2021 went in. ([Post-Gazette](https://www.post-gazette.com/sports/steelers/2026/06/26/nfl-field-goals-record-longest-kicks-boswell-little-tucker-mclaughlin/stories/202606180074/), [ESPN, 2021](https://africa.espn.com/nfl/story/_/id/32294240/a-70-yard-field-goal-how-big-hitters-make-nfl-record-moving-target))
   - Recommendation: keep the odds to about 62 yards and make them fall off fast after that (about 1% at 74), and let snow and cold take yards off a kick. **Default taken:** nothing changed, since it moves league results and pinned tests.
2. **#818, their defense reads you by your difficulty.** Recommendation: merge. You play on Pro unless you changed it, and Pro gets a little softer than today: one run over and over is caught after 5 calls, not 3. To approve: "OK to merge football_game #818". **Default taken:** held.
