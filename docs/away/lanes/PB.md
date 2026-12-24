# Lane PB log

- 20:41 | armed: repo confirmed, orders and queue read, wake-up set for 21:10. Starting item 23 (RPO and read option).
- 20:52 | item 23 built: read option, RPO glance and stick. Goldens unmoved. Dropped a power read and an outside slant RPO: handing off into the crash still paid 3 yards more than keeping, so the read meant nothing.
- 21:12 | PR 441 open. Independent review: PASS WITH NITS. Fixed: a route or motion on the back killed the handoff; a tuck and quick pitch was a big-play button; RPO difficulty; hints at Hall of Fame; hole dots.
- 21:20 | item 24 built on pb-screens_sweeps: four screens, jet sweep, end-around, reverse. Played on the built page at phone size and frames looked at. PR waits for 441 to merge.
- 21:24 | stretch built on pb-shot_plays: PA post-cross. Tried and dropped: a seam and a flood (the safeties made no difference to them) and a slot post (27 yd a snap for a scripted reader at Pro: a money play).
- 21:33 | item 24 reviewed: FAIL on a pitch in a reverse's first half (a touchdown button), now fixed with the rest: a man sets the edge, receivers carry at 0.9 of their speed, a screen stays with the man it was called for.
- 21:40 | 441 retuned on TQ's harness and reviewed again at 751640a3: PASS WITH NITS. Its findings are fixed (the key let go of his orders late after a catch or a tuck; the RPO tag follows the harder setting).
- 21:47 | item 24 reviewed again at 4e4efe56: PASS WITH NITS, fixed (the edge man lets go once the ball is pitched on; no stuck reverse after motion). Shot plays reviewed at 11a6008b: PASS WITH NITS; the deep ball paid as well when they stayed. Fixed: a safety who stays now goes over the top. At Pro, EPA a snap: they come up, deep 1.31 and short 0.37; they stay, deep 0.28 and short 0.75. With average men and no difficulty layer the deep ball still gains more yards when they stay (9 against 5), but it works 1 time in 5 against 1 in 2.
- 22:01 | with New run blocking on, nobody blocked the outside linebacker on a jet sweep (53% of them lost yards): the back now leads. Last review's findings fixed, tests included.
- 22:19 | extra, on pb-they_run_them: in quick games about a third of their calls are new plays too, their QB reads you when you play the key man, and he holds a covered screen. Tried and dropped: a hitch and go (20 to 30 yd a snap at Pro however the corner played it).
- 22:33 | pb-they_run_them reviewed: FAIL, now fixed. Switching New plays off with the defense picker up left their call unknown; the QB measured the key man from where he lined up, not where he stood at the snap.
- 23:02 | for the guide: branch `pb-gathered_they_run` is in-all_features (5710d1f6) with all four PB branches, conflicts settled, 726 Next tests pass. It replaces `pb-gathered_for_in`. test/game/next/du_pad.test.ts (lane DU) relies on which play the computer calls on its first snap; if it fails next to these, name that play in its setup (the screen's `force` hook).
- 22:36 | jet sweep now comes behind the QB: with every ready feature on, half of them were tackled at the exchange (now a quarter lose yards; 4.2 yd a carry at Pro with or without the rest).
- 22:43 | pb-they_run_them reviewed again at adb2948e: PASS WITH NITS, fixed (a key man who runs at the back is read as crashing in Cover 3 too; a nudge of the stick isn't a choice).
- 22:56 | fresh review of all four branches (5ed03882, 361919f7, c5da9222, 2c38dd4c): PASS WITH NITS on each, fixed on the three that have no PR yet.
- 23:07 | for the guide: with New pursuit (#451) on, the end who bit on the back ran the quarterback down anyway, so keeping it always lost. Fixed on `pb-gathered_they_run` (4 words in `moveDisks.ts`: `pursuitPlan` skips men with `keyed` orders) with a test, `engine/test/next/pb_with_others.test.ts`. Whichever of #451 and #441 merges second needs that line. With it, every ready feature on: he bites, keep 6.7 yd and give 0.6; he sits, give 4.9 and keep -2.8.

## Questions
None yet.
