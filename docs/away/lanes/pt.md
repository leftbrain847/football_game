# Lane PT log

- 20:44 | started: repo attached with push access, skill loaded, rules/orders/queue read from `origin/guide-next_setup`, next wake-up 21:15.
- 20:46 | branch `pt-presentation` opened; quick replay first.
- 20:58 | quick replay plays in headless Chrome, both ways up; 21 new tests and 150 related pass. Review under way.
- 21:02 | independent review: FAIL (a replay could outlive Sim ▸▸; the half rule read the next quarter's clock); all seven findings fixed but one nit (a half-second wipe keeps moving under the pause sheet).
- 20:59 | drive summary, down card and matchup card built on their own branches (`pt-drive_cards`, `pt-matchup_card`), not hooked in yet.
- 22:03 | #443 pushed again: main brought in (OL, BC merged), its tests now switch only this lane (with every feature on they would have gone red as other lanes merged and blocked everyone), and a replay's skip can't pick a play.

## Questions

- How often should replays come? Default taken: touchdowns and turnovers always; long gains, two beaten men and last-down stops at most every 4th snap. Numbers in `DEFAULT_QUICK_REPLAY`.
