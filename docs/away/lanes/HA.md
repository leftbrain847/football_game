# Lane HA: house rules, "the sentence" (night of 2026-12-28)

Branch `ha-the_sentence`. Never merges: J picks one of HA, HB and HC.

## Log
- 22:45 PT armed. Read rules, orders and the lane from `away_setup` (main's orders are from the 23rd).
- 22:52 PT first version pushed: the rule is one large sentence, every word tapped to change.
- 22:57 PT used at 390 and 360 px in Chrome, pictures looked at. Fixed: the "+ and" button broke up the sentence (now under it), the choice of snaps sat too far from Try it (now beside it), the name box looked like the main thing (now quiet).
- 22:58 PT first private test page up. Built "a hurdle that caused a broken tackle, 3 points" in it: six taps after "Add a house rule", kept after a reload.
- 23:13 PT checked what fewer practice snaps cost, on three rules in small leagues (table below).
- Item 1 built, item 2 done, item 3 done. Not a pull request, so CI has not run on it: the type check, the build and the related tests pass here (named in the last commit). The full suite has not been run.
- 01:20 PT order of 00:50: main had moved and this branch conflicted (teams now practice physics changes too). Main merged in. The choice of snaps is for house rules only; practice for a physics change keeps its own amount.
- 03:22 PT main merged in again (one clash, in the area notes). The test page is still the 01:25 build; this screen has not changed since.
- 04:25 PT main merged in again (teams now practice in the background workers; the choice of snaps still reaches them, with a test that says so).
- 06:30 PT main merged in again, and the test page rebuilt from it for the morning.

## Try it
Private page (only J can open it): https://claude.ai/artifact/26hFEEqTg1oxiEg6SfHhFv
Design (bottom bar), Rules, Change the rules, House rules, Add a house rule. Then tap the words.

## What fewer practice snaps cost
Did the teams work out what the rule rewards at running back, in their first practice? One league for each rule, 1 point a play.

| Snaps | Hurdle | Juke | Truck | Wait here |
| --- | --- | --- | --- | --- |
| 100 | no | no | no | about 10 s |
| 300 | yes | no | no | about 23 s |
| 500 | yes | no | no | about 37 s |
| 1,000 | yes | yes | yes | about 74 s |

Three leagues is a small sample, and practice adds up over seasons.

## Known limits
- "That caused" works for one pair, because it is the one the game can judge: a move that caused a broken tackle. Any other "and" says so when tapped.
- Outside a league no teams practice, so there the number of snaps is only for Try it and goes back to 1,000 when the page is opened again.
- The rule in one line on other screens (Design's Rules page) still uses the old wording.

## Questions for J
1. Which of the three screens? Recommendation: none from this lane, since it built one of them. Default: nothing merges.
2. Should 100 snaps be offered for the teams' own practice? It found nothing in three tries. Recommendation: keep it for Try it only. Default taken: offered in both, as the queue says.
