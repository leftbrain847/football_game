# SR: kick returns in simmed games (night of 2026-12-28)

- 22:48 PT | armed. Orders read from `origin/away_setup`. `claude/league_kicking` is on the remote (a2827e82), but `main` has since taken #550 and #551, so all it adds is the history: the work starts from a fresh `main`.
- 22:56 PT | Item 1 built: the explorer files a return as a kick, as the box score does. Return rates sourced for item 2 (Pro-Football-Reference: 89 punt return touchdowns on 10,283 returns, 2015 to 2025, 0.87%; kickoffs 0.67%).
- 23:20 PT | #555 merged: the explorer and the box score agree on a return's moves (item 1).
- 23:25 PT | #556 merged: why too many returns scored (chasers blocked in the back, all the way down the field) and the rule that stops it, off (item 2).
- 23:45 PT | #560 held for J: a return is its own kind of play in the log. Green, reviewed.
- 02:10 PT | #564 held for J: returns on in simmed games. Two reviews said no and were right: the league's "Touchback" kickoff rule was ignored, a safety was not named, two tests were red. All answered; one test waits for #579.
- 02:10 PT | #578 held for J: the block rule on. One test left red for him to decide.
- 02:10 PT | #581: Sim during a drive's last play stops at that drive. Merges on green.

## For the guide

- **EB, #579 misses one case.** A pass caught on the very last tick (23.1 s) starts a run with no tick left, so the play still ends unfinished: `physics_practice.test.ts`, "a snap with a play that never ends", throw speed 5, on the games #564 plays. With one more tick in `runPlay.ts` (`+ 2` for `+ 1` in `limit`) all 11 tests pass. #564 cannot go green before this.
- Merge order for J: #560, #579, #564, #578.

## Questions for J

1. **Kick returns in simmed games (#560, then #564).** Recommended: yes. "OK to merge football_game #560" and "OK to merge football_game #564".
2. **No block in the back (#578).** Without it about twice as many returns score as in football. One test asks for more long returns than the game really makes. Recommended: rule on, that line set to what the game does, long returns as their own next job. Default taken: nothing loosened, the test left red.
3. **The Kickoffs rule** now has "Some returned" as its standard, since "every kickoff ends in a touchback" was no longer true. Default taken: that wording.
4. **A return touchdown in a league game** is worth six with no try, as before (quick games give the try). Recommended: give the try, in its own PR. Default taken: left alone.
