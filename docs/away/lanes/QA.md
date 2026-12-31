# QA: play all of it on a phone

Built main (first 46e028d5, then bd9ff96c) and played it at 390 x 844: a new franchise with its draft and season games, a quick game to the end, and a second league of six simmed seasons with a rule change, a draft with interviews and two offseasons. No page error in any of it.

- 15:00 PT, 12-30 | ARMED QA: away-run and ship-pr loaded, repo confirmed, orders.md read, wake-ups every 30 minutes.
- #754: in a franchise game the quarter report came one play late ("End of Q1" with 14:56 on the second quarter's clock).
- #758: League, Story said a play was first run "by kansas_city_fletchers", and "Qb run run".
- #759: a followed player's page and the League tab opened part-way down.
- #760: a prospect's card said "FA" and "UDFA" before he was drafted.
- The rule-change line under What changed called a five-season average "before", so a league already on the rise read as the rule's doing (25.0 to 30.6, when the season before was 29.9).
- Speed: the same 8-team league took as long on 2026-12-29's code as on today's (about 20 to 50 s a season, side by side).

- 17:55 PT | the guide's order of 5:05 PT, each checked first and all real: (a) #774; (b) #779, which also says kickers' kicks aren't counted; (d) #775; (e) #776; (f) #777; (g) finding 5 below #783, 8 #782, 9 #780.

## For the guide

- **(c) kickers have no games or stats anywhere: real, not fixed.** The box score has no kicking numbers at all (`STAT_KEYS`), and a game counts for a man only with a snap or a stat (`addBox` in `src/league/season.ts`). Counting kicks adds fields to every save and box score, and I expect it to move pinned results, so it needs its own lane and J's word. Until then his page says they aren't counted.
- **The phone's Back button: held.** What I would do: Back does what the ‹ on the screen does; in a game it opens the pause menu, so no game is lost to a swipe; on the title screen it leaves, as now. One entry in the browser's history while you are off the title, nothing else saved. It changes how the app feels on every screen, so J should say yes first.
- **A watched game that sits on their play call: reproduced, held.** Watching about seven minutes of one league game, every ordinary call was up for 2.6 to 3.5 s. Three waits were longer: 25 s after a touchdown (extra point and kickoff return), 13 s on their call after a field goal, and 18 s after a 21-yard run. My browser draws about four frames a second, so a phone waits less. My guess, not proven: kicks, returns and the replay are drawn while the screen still counts as the play call. Next step: time those three on a real phone.

## Found, not fixed, worst first

1. Simmed football runs away. In a standard league, points a team went 19.0 to 29.9 a game in five seasons, one kind of play (Go, deep) reached 45% of all snaps, and leaders reached 8,653 passing, 4,978 rushing and 5,914 receiving yards. Not new today: in one 8-team league the gain a play climbs the same on 2026-12-29's code (0.08 to 0.23) and today's (0.07 to 0.21).
2. (Held, above.) The phone's Back button leaves the game from any screen (nothing in `src/client` uses the browser's history). Unsaved play in a game goes with it.
3. The quarter report counts only snaps you played, and doesn't say so. After Sim drive it read "Touchdowns allowed 0" in a quarter where they scored 18.
4. A league whose first season is 2027 opens on the "2026 draft": drafts and picks carry the year of the season before them.
5. (Fixed, #783.) After you play your game, the card says "Final: L 0–45" over "Record 0–0, Points 0" until the rest of the week is simmed.
6. Two answers to one question: Team says points went 19.0 to 29.9, League, Story says 20.1 to 29.6 (it averages two seasons at each end, and says so further down).
7. A man of 30 is "done growing" with POT 99 over OVR 95.
8. (Fixed, #782.) League rules: Physics and Coaches sit off the right edge of the tabs with nothing to show there is more.
9. (Fixed, #780.) The trade sheet offers "C: now 96, learned 96 (about 9 games as the starter)": nothing to learn.
10. Turning the hurry-up off at the picker in a quarter's last seconds can still bring the quarter report one snap late (from the review of #754, by reading).
11. A man you follow still reads "No story yet. It builds as he plays" after a simmed season of 145 catches and 1,222 yards.
12. The loading tips (#725) landed after this build: not looked at by this lane. The fourth-down question (#741) was: eight answered over two quarters, go, punt and field goal, all fine.
13. The coach suggests plays his own film says lose: one of his three first-down calls stood at −0.70 expected points a snap.

## Questions for J

1. Number 1: is a league that runs away what you want to see ("what the league became"), or should defenses keep up? Recommendation: a lane that finds out why defenses stop answering Go, deep. Default taken: nothing touched.
