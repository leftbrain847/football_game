# LA: look ahead

- 14:01 PT, 12-30 | ARMED LA: skills loaded, repo leftbrain847/football_game confirmed, orders.md read, next wake-up 14:31.
- 14:05 PT | "Try it first" (TF) isn't on main yet: it waits for #726 (RS). Built on TF's branch; this PR goes after both.
- 14:12 PT | one season of a league, timed in a browser with one worker: 501 s here. Slowed to a quarter, the practice games alone took 160 s and each game about 7 s.
- 15:15 PT | first whole look ahead in a browser: Giants, 3 seasons, both copies played, compared and deleted.
- 15:30 PT | first fresh review: fail (a job that always fails replayed for ever, a Pause could be lost, two tabs could mix). Fixed, with tests.
- 16:15 PT | **For the guide, LD and the hunts: a league with nothing changed runs away in its third season.** Points a team a game went from about 21 to 23.5, 26, 30 and 33 in four leagues, again on the evening's football, as coaches find the deep go route (0% of snaps, then 13 to 38%). Not mine to change. How to see it: `sims/look_luck.ts`. The page shows how far luck alone goes beside every number because of it.
- 16:50 PT | one season timed in a browser slowed to a quarter, one worker: 31 minutes. So 3 seasons ahead is about 3 hours on a slow phone and 10 is about 10; three is picked, and the page says why.
- 18:10 PT | second fresh review: fail on two points, fixed, then pass with nits, fixed.
- New screens for QA: League rules, Try it first (the Look ahead card under it); the Look ahead page while it runs, paused and done; the row on League rules; the chip.
- 02:40 PT, 12-31 | main merged in after #773. Timed again: a season is slower to play than a day before. In a browser slowed to a quarter 2,330 s against 1,850; in node 285 games took 505 s against 281 in `season_speed.md` (another machine, so only roughly). **For FC and the guide.** The waits on the page are the new ones: 3 seasons is about 50 minutes on a fast phone or computer and about 4 hours on a slow phone.
- 03:00 PT | #803 open. A third fresh review found that an offseason longer than two minutes with nothing heard is taken for a stall and started over, for ever. Fixed for Look ahead (15 minutes). **For the guide: by reading, the league's own sim has the same fault on main** (`SIM_JOB.stallMs`, `src/client/league/job.ts`): with one worker at a slow phone's speed the offseason is about 3 minutes, so a season may never end there. Not touched here: it needs its own PR.
- 02:55 PT | #803 merged: Look ahead is on main.
- 03:55 PT | luck measured again with the new defenses and rare bodies: a league with nothing changed can still run away in its third season: from about 21 points a team a game, four of them reached 23.8, 24.5, 29.0 and 31.0. It isn't only the deep go, as I wrote above: the 29.0 league ran it on 38% of snaps, the 31.0 league ran a quick slant on 33%. The table on the page now uses these. **LA has nothing left.**

## Questions for J

None.
