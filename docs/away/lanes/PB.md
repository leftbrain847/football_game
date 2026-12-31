# Lane PB: bugs on the page

- 17:56 ET | ARMED PB: away-run and ship-pr loaded, push access confirmed, orders.md read, next wake-up 18:27.
- 17:57 ET | Item 1 reproduced: on All-Pro, with no call of your own, 11 of 23 snaps in one game and 17 of 35 from the away seat were recorded differently from the snap shown, all of them plays they had run before.
- 18:17 ET | Item 1 fixed (`pb-repeat_snap`), 551 related tests pass, no expectation moved.
- 18:36 ET | #811 merged: item 1.
- 18:40 ET | Item 3, words. "He in one line, its in the next": a team's staff page (League, a team) said "Its coach as he stands now"; it now says "their" for the team throughout. EPA is explained under the rules lab's first number and on What pays. The staff report's opening line was out of date since #737; fixed.
- 18:40 ET | Item 3, the kick: looked, not changed (below).
- Item 2: rebuilt on today's main as `pb-reads_by_level`, being measured. It changes how hard defenses play you, so it will be held.

## Questions for J

1. **Is 12% right for a 74-yard field goal in the snow (#741)?** It is what the kick in the game really has, so the screen is honest, but it is far too kind next to real football.
   - The game's odds by distance, average kicker to a very strong one (90 power, 90 accuracy), clear sky: 50 yards 74 to 92%, 60 yards 43 to 63%, 65 yards 28 to 40%, 70 yards 17 to 21%, 74 yards 11% for both.
   - Snow hardly counts: only its light wind touches a kick. A good kicker (70, 70) from 74 in full snow has 9% into the wind, 13% with it, and 17% across it: a crosswind widens the spread, which makes a hopeless kick better.
   - Real NFL: the longest ever is 68 yards. From 60 and over, 14 of 37 (38%) in the last three seasons. From 65 and over, 1 of 21 from 2001 to September 2021. From 70 and over, none of the seven tried up to 2021 went in. ([Post-Gazette](https://www.post-gazette.com/sports/steelers/2026/06/26/nfl-field-goals-record-longest-kicks-boswell-little-tucker-mclaughlin/stories/202606180074/), [ESPN, 2021](https://africa.espn.com/nfl/story/_/id/32294240/a-70-yard-field-goal-how-big-hitters-make-nfl-record-moving-target))
   - Recommendation: keep the odds to about 62 yards and make them fall off fast after that (about 1% at 74), and let snow and cold take yards off a kick. **Default taken:** nothing changed, since it moves league results and pinned tests.
