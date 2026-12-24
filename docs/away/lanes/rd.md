# Lane RD log (Reading the play)

- 22:15 | armed. The workspace was refused from 21:03 to 22:11 (account at its running-session limit), so the lane started late. Item 38 started.
- 22:29 | item 38: closing window, run lane and incoming hitter built. The key defender on an RPO or read option is not: PB's #441 brings those plays and marks him itself.
- 22:38 | PR #474 open. CI has about 300 runs queued, so fixes go up in one batch.
- 22:41 | window warnings retuned on 320 passes (`late.smooth` 0.35 to 0.5): 70 to 72% right, from 61 to 64%. The figure moves with the setup: 78% in my last count, 57% in the reviewer's (see #474).
- 22:48 | independent review of #474: PASS WITH NITS. Four findings fixed, lane remeasured against five defenses (better in all).
- 22:52 | with every ready feature on (local copy of `in-all_features`), following the lane still gains 3.0 to 6.9 yd against three defenses.
- 22:55 | re-review of #474 at 62c11325: PASS WITH NITS. The arrowhead reaching past you at contact is fixed on `rd-arrow_at_contact` (PR once #474 merges). `rd-for_all_features` = this lane settled on `in-all_features`, for IN.
- 22:58 | PL's list, item 3 (the throw for the wrong man), checked on `in-all_features` (1186c02a): 1,280 exact taps on dots, touch and bullet each. Everything off: 366 (28.6%) name another receiver, mostly slants, mesh and drive. Everything on: 0. So `next.qb.placement` (#446) fixes it; the game without the switch still has it.
- 23:00 | looked at the marks upright (390x844): arrowhead and quiet chevrons were too small and faint, made bigger and stronger on `rd-arrow_at_contact`.
- 23:22 | for the guide and every lane: editing a PR's description starts a full CI run (`ci.yml` listens to `edited`), and nothing cancels the old one. My four edits to #474 added four runs. Edit once, or not at all, while the queue is long. Changing the trigger is a CI change, so it waits for J.
- 23:26 | `rd-arrow_at_contact` reviewed at 4250656c: PASS WITH NITS, all taken in the next commit. It opens as a PR once #474 merges.
- 00:09 | #474's test runs were all green, but tonight's merges clashed with one import line. As that needs a new CI run anyway, the reviewed follow-up is folded into #474.

## Questions
- Should CI stop re-running every test when only a PR's description changes? Recommendation: yes, run just the areas check on `edited`. Default taken: left as it is.
