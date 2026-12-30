# IM: understanding the impact

- 23:50 PT | started. Traced every choice from its screen to the code that reads it; ranked table in docs/decisions/understanding_impacts.md.
- Finds that are bugs, not words: (1) your depth chart edits stop counting once your coach changes your chart in season; (2) a league started before its first draft can leave the drafted men without contracts, and most walk after a year; (3) setting the coach dials back to standard doesn't undo them.
- For M2: (2) touches who has a contract, not `expireContracts`. I am fixing it where the draft ends.
- For WP: the Team page's "Finish the offseason" and "Auto-draft for me" don't say your staff also re-signs, cuts and trades. Yours to word.
- 00:31 PT | #617 merged: the first draft's players get their contracts (found as (2) above).
- 00:36 PT | open, merge on green: #618 (your depth chart edits count after your coach changes your chart), #627 (a coach dial set back to standard goes back), #637 (the height words).
- 00:36 PT | HELD for J, new words on screen: #622 trades, #626 difficulty, #628 draft room, #631 the offseason, #634 depth chart (stacked on #618), #636 the designers. Screenshots of all six are in this lane's chat.
- 01:14 PT | HELD for J: #650, the "one clock" test takes 4 s in place of 15. It ran out of time on #618 and #622, and FC's PRs didn't cover it. It played a practice game for each clock setting; now it plays one. Same assertions, same limit. Independent review: pass. For FC: this is `clock_presets.test.ts`, so please don't redo it.
- #618 got a second CI run because main moved and its notes conflicted, not to try the slow test again.
- For WP: #631 opens a sheet over the Team page when an offseason ends (one line in `season.ts`). Nothing on the page itself changed.
- For M1 to M4: `teamImpact` (#622) and `summerOf` (#631) already read a team's ratings, cap and moves before and after. Use them rather than writing new ones.

- 01:16 PT | merged: #618 (your depth chart edits count all season), #637 (the height words). #634 now aims at main.
- `league_run`'s setup ran out of time on #627 and #636. FC's #625 speeds it up and waits for J.
## Questions for J

1. Your own defense is used every time your team calls one it fits, even over a call you make yourself. Should your staff choose between it and the normal call? Recommendation: yes, but only for calls your staff makes. Default taken: left as it is; #636 only says so.
2. Trading for a better player: should the box that starts him already be ticked? Recommendation: yes. Default taken: ticked when he beats the man there (#622).
