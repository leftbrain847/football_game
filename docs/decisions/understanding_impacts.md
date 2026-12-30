# Understanding impacts

J, 2026-12-29: "the user should be able to understand the impacts ... across the board - you've done a good job with this in house rules, apply it elsewhere where you think it's missing."

**The rule.** Every choice says, in one plain line before you make it, what it does; and says after what it did. Sizes come from the function the game itself uses, never typed by hand. A label that isn't true is a bug.

## The ranking (2026-12-30)

Every choice was traced from its screen to the code that reads it. **Matters**: how much it moves games or your team (1 to 5). **Unclear**: how far the screen is from what happens (1 fine, 5 untrue or silent). Sorted by the two multiplied.

| Choice | Matters | Unclear | Score | What the screen leaves out or gets wrong |
| --- | --- | --- | --- | --- |
| Depth chart, after your coach changed it in season | 5 | 5 | 25 | From week 3 a coach may change one job a week. After that, your own edits are ignored for the rest of the season, and the screen shows neither. |
| First draft of a new league (start before the draft) | 5 | 5 | 25 | Drafted men can start without a contract, so most leave after one season. A bug, not a choice. |
| Trade | 5 | 5 | 25 | Nothing about your own team. The man you get goes on the roster but not into your lineup: you must start him yourself, and the sheet doesn't say so. No word on the cap. |
| Offseason: finish it, or auto-draft | 5 | 4 | 20 | Your staff re-signs, lets go, signs, trades and cuts. No list of what happened to your team; the Moves page leaves out re-signings and expired deals. |
| Difficulty | 4 | 5 | 20 | One line serves runs and passes, so parts are untrue on one of them. When you defend the edge flips, at half size: unsaid. "Your league never changes with these" is untrue: a season game you play counts. |
| Finishing a draft | 4 | 4 | 16 | The roster is cut to 53 and nobody is named. "Round", "Picks" and "To end" also make your own picks. |
| Your own defense, given to your team | 4 | 4 | 16 | It is played on every matching call, and over the defense you call yourself. Never weighed against the others. |
| Coach dials | 3 | 5 | 15 | Setting them back to standard doesn't undo them. "0: calls evenly" is untrue (it calls by the standard odds). |
| Rulebook | 4 | 3 | 12 | Reviewed as "4 → 3" with no effect. Only the game clock carries measured sizes. |
| Moving a man to a new position | 4 | 3 | 12 | He only learns in games you play; simmed games teach nothing. |
| Physics dials | 3 | 4 | 12 | No size on any dial. Tackle force above standard does almost nothing. "Height counts only when you turn it on" is untrue. |
| Reshape every player now | 3 | 4 | 12 | Doing it twice stacks, and standard doesn't undo it. |
| Lock and pin on the depth chart | 3 | 3 | 9 | A lock only stops Auto and goes every offseason. A pin doesn't stop a man being cut. |
| Editing a play your team already has | 3 | 3 | 9 | Your team keeps the old one until you add it to the playbook again. |
| Third string, holder, long snapper, second returner, 2-minute group | 1 | 5 | 5 | Never used in a game. |
| Giving your team a play you drew | 3 | 2 | 6 | True, but no word on how often it is called (3 to 6 in 100 at first). |
| Coach's suggestion | 2 | 3 | 6 | Listed by how often he calls them, not by the worth shown. |
| Game speed, pace, tries, camera, field look | 2 | 2 | 4 | Fine. |

Not traced: first-down distance, touchback spot, extra point and forward-progress rules through to every reader.

Left to other lanes: the Team page, the player card, the title screen.

## What was fixed

- **Trades** (J approved it, 2026-12-30): the trade sheet has a "For your team" part: start him or not (a checkbox, on when he beats the man there), who takes over the spots you empty, every unit rating that moves, and the cap. After you accept, one line says what happened. A starter sent away can leave his backup starting at two spots; the sheet fills the second one (`fillHoles`) and names both men: a man of the position who isn't starting first, and nobody who starts on the other side of the ball while someone else can play. "Close: they want a bit more" showed from a third of the price; it now says how much of their price you're at. The man you tick is never moved back out by that filling (`lineupAfter`), locked spots aren't refilled, and a hurt starter keeps his job. Not covered: this season's injuries live in the season, not on the player, so in season the sheet reads a hurt man as healthy.

Added as each lands.

- **The rulebook** (J approved it, 2026-12-30): the review of a rule change has "Try it first". It plays the same 24 games under today's rules and yours and tells only what clearly changed, with the rest named as no clear change. Chosen over the rules lab, which plays only scrimmage snaps and so can't show a kickoff, extra point or clock rule. Measured on 24 games: a 4-point field goal, +3.4 points a game (± 0.5); three downs, passes from 58% to 62% of calls (± 1.0), points down 5 but not clearly (± 3.1); a kickoff always returned, nothing clear. The coaches in it haven't adjusted yet, and it says so.
- **Reshaping every player now** (J approved it, 2026-12-30): ticking the box says it can't be undone and that a second time moves them again, then each shaped position's average weight, height and overall before and after, worked out on the players there are. With every shape at standard it says nobody would change; before, it said everyone had been reshaped.
- **The first draft's contracts** (#617): players drafted in a new league are signed, so they no longer all leave after a year.
- **Your own plays and defenses** (J approved it, 2026-12-30): a defense in your book says which calls it plays on (all of them, unless another names that call first, and yours too), or that it never plays. A play says when a team still runs it as it was before your last change, and that deleting it leaves it in the playbooks that have it.
- **Still open**, worst first: the rulebook's effect before you confirm it; a size on each physics dial; "reshape every player now" stacking when used twice; a pinned player can still be cut in the offseason; the Moves page leaving out re-signings and expired deals.
- **The offseason** (J approved it, 2026-12-30): a sheet opens when it ends: how your team, offense and defense ratings moved, the cap room left, who stayed on a new deal, who came in and who left, with each man's deal and where he is now. Those who stayed come first. It is read from the league's own record of moves.
