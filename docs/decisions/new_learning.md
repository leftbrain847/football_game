# New learning beside the old, with a way back

J, 2026-12-31: "Build and iterate on slider values. This new rules engine is a big change - I want a point documented that I can roll back to/ switch away from if needed. I intend to abandon the old system if this looks good, but just in case."

## Three ways back

1. **Switch a league back.** `LearningConfig.system` is `classic` or `new` (League rules, Coaches tab). Classic keeps recording its own film and memory even while `new` is making the calls, so a league switched back carries on with its film whole (what it doesn't do meanwhile: "How it is built"). `new` keeps its state under its own key and never writes classic's.
2. **Make new leagues classic again.** One word: `NEW_LEAGUE.system` in `src/league/learning/made_on.ts`. Leagues already made keep what they have. A save or a league in code that says nothing is `classic` either way, so every pinned result is the one it was, bit for bit.
3. **Go back in the code.** Branch `before_new_learning` is main at `3954327785897722bc3391de9ce21e1fa1b0d59b`, the last commit before any of this, all checks green. Never push to it or delete it. The live page then was build `b33ebf25`.

Classic is removed only in its own pull request, after J says so.

## The two sliders (J, 2026-12-31: "Coaches slider and players slider. Both default to 1.0"; "Your defaults sound fine to me")

How much a man learns from **other people's** experience. His own always counts in full. Adaptation speed is separate: how fast he learns.

| | 0 | 1.0 (default) | 2.0 |
|---|---|---|---|
| **Coaches** | Only plays they ran themselves | Both sides of every game they played; they scout the next opponent and may copy plays they faced | Every league game counts like their own (about what classic does) |
| **Players** | Only his own tries | The league's lesson at his position is worth 24 tries (exactly classic) | Worth 48 |

- **Coaches, 0 to 1:** the other side of their own games counts by the slider's value.
- **Coaches, 1 to 2:** other teams' games count by `w = (G^(c-1) - 1) / (G - 1)`, with `G` the league's games over the team's own. So 1.5 is halfway by feel in any size of league (4 times the film of 1.0 in a 32-team league), where a straight line would give 2.5 times by 1.1.
- **Players:** `DEFAULT_SHARED_FILM.tries` times the slider (`learning/players.ts`). `moveWon`'s lesson (how often a move beats its odds) has no tries of its own, so there: under 1 a man starts that share of the way to the league's average; over 1 he starts at the average and is surer of it (`oddsWeight`). Doubling the wins instead would have had him believe twice what the league found.
- Both are numbers in config. The range, the curve and the meaning of 1.0 may be tuned from measurements; the reason goes here.
- A saved league with no setting is `classic`. New leagues too, until J switches the default.
- **Measured (2026-12-31 and 2027-01-01, leagues of 12, three builds, `docs/away/lanes/NS.md`): both 1.0s stand, and the curve is as first written.**
  - Coaches mostly sets how alike teams are: two teams share 41 to 58% of their defensive calls at 1.0, by build, and about 80% at 2.0. Scoring doesn't pick a setting, and no setting stops it climbing. At 0 nobody copies, so offenses learn less.
  - In one league with classic staffs, New wins at 2.0 and loses at 1.0 (`docs/away/lanes/NM.md`): the film is the edge, and in an all-New league nobody has it.
  - Players changes little that three or four leagues can show. A house rule that pays for a move works at every setting, 0 too: carriers work out its points by themselves.
  - Leagues of 32: 1.0 stands there too (`docs/away/lanes/NF.md`).
