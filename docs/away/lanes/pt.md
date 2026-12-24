# Lane PT log

- 20:44 | started: repo attached with push access, skill loaded, rules/orders/queue read from `origin/guide-next_setup`, next wake-up 21:15.
- 20:46 | branch `pt-presentation` opened; quick replay first.
- 20:58 | quick replay plays in headless Chrome, both ways up; 21 new tests and 150 related pass. Review under way.
- 21:02 | independent review: FAIL (a replay could outlive Sim ▸▸; the half rule read the next quarter's clock); all seven findings fixed but one nit (a half-second wipe keeps moving under the pause sheet).
- 20:59 | drive summary, down card and matchup card built on their own branches (`pt-drive_cards`, `pt-matchup_card`), not hooked in yet.
- 21:03 | PR #443 open (quick replay). CI queue is long: 59 runs waiting at 21:23.
- 21:20 | cards between plays reviewed: FAIL (watched league games read stale state, "End of half" at the end of regulation, five-down leagues); all fixed with tests. Branch `pt-cards_on_screen`, waits for #443.
- 21:33 | replay caption and "Top play" (half's report, final card) built on `pt-play_of_game`, which holds everything this lane has. **For IN: merge `pt-for_all_features` (it sits on `in-all_features` with the clashes resolved).**
- 21:33 | **For PL:** the carrier's name chip (`.facecam`) stays up over the quarter report (seen at 844x390 and 390x844, in today's game too by reading: only `.final` hides it). At 844x390 the same report shows "Coach says" with no tip under it.
- 21:44 | caption and top play reviewed: FAIL (a skip tap could land on Menu or Play again; keys at the half reached the report; Play again kept the old top play); fixed, checked with real touches in Chrome.
- 21:47 | **For PL, in today's game with everything off:** a tap on the lower field after a first down also picks a play. The tap goes on at the press, the picker comes up at once under the finger, and the click lands on a card (2 of 2 tries, 390x844, touch). The replay's own skip had the same fault; fixed there by skipping on the click (`skipReplay` in screen.ts). Nobody had it, so it is fixed in PR #463.
- 22:03 | #443 pushed again: main brought in (OL, BC merged), its tests now switch only this lane (with every feature on they would have gone red as other lanes merged and blocked everyone), and a replay's skip can't pick a play.
- 22:21 | combined build played with every feature on: 344 related tests pass, one long quick game with kicks, every card true, no page errors. Handed to IN as `pt-for_all_features`.
- 22:23 | how often replays come, 8 simulated league games: 9.4 a game, one every 13.6 snaps, 4.3 s each. Numbers left as they are.
- 22:30 | replay camera kept in front of the end line (the posts crossed the picture on short touchdowns), and the man it follows has the ring at his feet.
- 22:47 | second review of the cards: FAIL (a drive joined part-way got a summary; a blocked kick in a league game read as a plain one; a card could cover a callout or stay over the quarter report). Fixed; third review PASS WITH NITS on 58ec46a7.
- 22:55 | `pt-for_all_features` refreshed (10e2e802). 5 tests fail there with or without this lane's last commit: 4 in `du_pad.test.ts` (KI has the fix) and 1 in `league_game.test.ts`, which reads the text of the `leagueLayers` line that the sky layers changed.
- 23:01 | combined build played headless with every feature on: 56 plays, quick and defense, both ways up, no page errors.
- 23:10 | last review of `pt-play_of_game`: FAIL on 9964d332 (a house-rule score counted as yards after the catch; a held-key change at the quarter report was not behind the switch); fixed with tests, PASS WITH NITS on 5ff76038, nit fixed in a14a3c7a. `pt-for_all_features` is at 5ce0c8bb.
- 23:12 | nothing left to build. Order from here, each on green CI: #443 and #463, then `pt-cards_on_screen`, then `pt-play_of_game`.

## Questions

- How often should replays come? Default taken: touchdowns and turnovers always; long gains, two beaten men and last-down stops at most every 4th snap. Numbers in `DEFAULT_QUICK_REPLAY`.
- CI starts twice for every PR push (`push` and `pull_request`), which doubles tonight's queue. Recommendation: run `push` on `main` only. That is a workflow change, so it is J's gate; nothing touched.
