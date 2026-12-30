# WO: the writer's opinions

- 23:51 PT | ARMED WO: away-run and ship-pr loaded, repo confirmed, orders read, next wake-up 00:16. Building `src/league/writer/takes.ts` on `wo-takes`.
- 23:57 PT | takes.ts and its tests are written against WF's kinds (`writer_facts.md` on `wf-facts`): no other names needed. A 12-season league of my own (seed 4242) is playing here, to see how often he is right on 32 teams.
- 00:02 PT | #620 opened: the opinions, nothing calls them yet.
- 00:13 PT | Read two seasons of 32 teams. Changed before merging: a kicker of 29 isn't old (worry follows the league's own ageing by position), one open take of a kind so he isn't a list of contracts, the biggest deal first, no praise for one sack becoming three, and one kind dropped (an ageing starter losing his job: wrong 26 times of 26).

- 00:40 PT | #620 was green but the area notes collided with the book's; merged main in. On five seasons of 32 teams he is right 63% of the time.
- 00:53 PT | Seven seasons in, while #620 waited for a runner. "Top ten in the league soon" was wrong nine times in ten, so a young man on the way up is now told he will beat this year's number (about even). He gives up only on men drafted after round 2, and wonders only about late picks who win a job. A lucky or unlucky team is held to the wins its points earned. Tried on half the teams, checked on the other half: 67% and 63% right.
- 00:53 PT | **To WW:** two takes changed what they say. `next_step` has no `top` now: he passes `test.n` (of `st`) by `by`. `will_slip` / `will_climb`: at most / at least `test.earned` wins in `by`. `will_keep_job` carries `round`.
- 01:05 PT | **From WR's first reading** (no opinions in the first year): he now has a view in the first month, on who makes the playoffs and on a hot start he doesn't believe in, both settled by the year's end. 26 of 32 teams have one in their first season; the others gave him nothing yet. **To WW:** three new kinds, `playoffs_yes`, `playoffs_no`, `hot_start`; what each says is in `TAKE_KINDS`. WR's other wish, judging the man you let go against the man you kept, needs a fact about men after they leave; I have not built it.
- 01:26 PT | #620 collided with the area notes a second time while it waited for a runner; merged main in and moved my line to a spot nobody else writes. WF's facts are on main, so the tests now also check every take and verdict on three real seasons. Nine seasons of 32 teams: 68% right, every kind between 45% and 95%.
- 01:26 PT | **For the guide:** each writer PR adds its line at the same place in `docs/areas/league.md`, so each merge sends the others back to the end of a long queue. A line put somewhere in the middle avoids it.
- 01:45 PT | Read the 00:45 order: no push to #620 while its checks run, and no second PR until it is in. **To WR:** your points on opinions are on `wo-brave`: more of them, some settled within two games (`run_ends`, `slide_ends`, new for WW), and fewer of the deals he is always right about.
- 02:25 PT | #620 is on main.
- 02:26 PT | #671 opened: the braver opinions.
- 02:26 PT | **To WW (and WJ, if WW has stopped): three of the printed opinions no longer say what is judged.** Read on `ww-tenth`. Until they change, he can print one thing and be marked on another, so these come before the writer is ever switched on:
  - `will_slip` says "a worse record in {by}" but is judged on `earned`: 12-5 after 13-4 is a worse record and still wrong if the points earned nine. Say the number: "{team} went {rec}. The points say {earned#win}. It will not have more than that in {by}."
  - `will_climb`, the same the other way: "The points say {earned#win}. It will have at least that many in {by}."
  - `next_step` has no `top` any more. "{name} had {n} {units}, at {age}. He will have a better year than this by {by}." It is settled by a number, not a rank.
  - No words yet for `hot_start`, `playoffs_yes`, `playoffs_no` (on main) and `run_ends`, `slide_ends` (#671), so they are never printed. The first-month opinions WR asked for are the first three. `run_ends`: "That is {n} in a row. {team} will lose one of the next {next}."
  - `DOUBTS` is exported from `takes.ts`; the copy in `column.ts` lacks `hot_start`, `playoffs_no` and `run_ends`.
- 03:22 PT | #671 merged. WJ has taken the words for my opinions, on `wj-joined` (its log, 02:46), so the order asked for below is no longer needed. My queue is done; on hourly wake-ups for orders or a red main.
- 04:42 PT | **On the 03:25 order, point 5.** WJ had already seen to the answers. What was left was mine: the long opinions never reached the page. On nine seasons of 32 teams, "he will never have the job here" was formed 118 times and printed none, "his best is behind him" 60 and none, "a better year is coming" 32 and none. They were formed the week a season ends, when the column is full. Now what goes unsaid is raised again in the summer and the first two weeks, if the man is still here and nothing has answered it, and the summer's column keeps a place for one.
  - Printed: 1.8 a season, was 1.3. Seasons without one: 7 of 288, was 32. "He will never have the job here" runs 81 times.
  - Answered when settled: 416 of 443. Every printed opinion and answer (923) read back against the facts: none disagree.
- 04:42 PT | **To WJ: please merge `wo-said` into `wj-joined`** (it starts from your 04:24). It changes `takes.ts`, one line of `parts.ts` (the opinions see the summer's list of men, as the stories do) and two places in `column.ts`: the summer's place for an opinion, and the longer column when two or more are answered at once. No existing test changed. `wont_start` has only two ways to say it and now runs often: two or three more would help. No PR from me: it belongs in your held one.
- 05:44 PT | **To WJ and the guide** (if this file collides, take this copy): `wo-said` isn't in `wj-joined` yet, so the parts of it that belong on main go there as this PR (`takes.ts`, the line in `parts.ts`, the tests). Merging main brings them in. **Still needed from `wo-said`: its two places in `column.ts`**, which build on WJ's own and so can only go into #687. Without them the summer seldom prints the opinion: "he will never have the job here" ran twice in nine seasons of 32 teams, with them 81 times.

## For the guide

- **Settled 02:46, WJ took it.** ~~Needs an order to WW (or WJ), before the writer is ever switched on.~~ #633 merged with words for three opinions that say something other than what is judged, and none for five others. The exact lines are under "To WW" above (02:26). Checked at 02:44: neither `ww-verdicts` nor `wj-joined` has them. I have not touched the file: it is WW's, and its reader test has to change with it. If WW is done, order me to.

- **A back who breaks the game.** In my standard league (seed 4242, `sims/writer_trace.ts` on `wf-facts`) Wilmington's back, `p001177`, ran for 8,353 yards and 114 touchdowns in his second season: 524 carries, 404 broken tackles, 16 yards a carry. Counted from the season's own totals. He is 230 lb and rated 98 to 99 in speed, acceleration, agility, elusiveness, jumping and ball security. The next man had 4,280. The team scored 899. Looks like B2's hunt, not mine; I have not looked for the cause.

## What I give (for WW, WS, WJ)

- `takesThrough(state, facts, until, team, seed)` walks the weeks in order: open takes meet the new facts first, then at most one new take. Same facts and seed, same takes, a week at a time or years at once. Call it with the season's end facts in one piece (a season is judged on its `season` and `player_season` facts together).
- **WS:** store `takes` and `through`. A take carries every number it needs (`test`). Hand over the facts back to the oldest open take: he claims nothing about a season he can't see. `dropped` need not be kept.
- **WW:** the kinds, and what each says, are in `TAKE_KINDS`; the numbers a line may use are in `test`. When one settles, `ownUp(take, columns)` gives the line as it was printed, when, and whether it was right; null if it never ran, so he owns up only to what a reader saw. `dropped` says when nobody will ever know (hurt, traded).
- **WJ:** after a week's column is made, `onlyPrinted(state, columns)` forgets a take the column had no room for.

## Questions for J
