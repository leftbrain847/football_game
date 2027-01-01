# NF: the switch and the film

- 17:44 ET armed; away-run and ship-pr loaded; no orders for NF.
- 17:55 ET item 1 built: the setting, the two memories, the hooks (`docs/decisions/new_learning.md`, "How it is built"). Pull request #810.
- 18:05 ET independent review: pass with nits. Fixed: film only `new` keeps could reach classic after a mid-season switch; what the matrix and a rule change work out now reaches the games and the save; a test that didn't prove its name.
- 18:33 ET #810 merged: lanes can build on it.
- 18:40 ET the screens, the plays you give a team and the stored seasons follow the system in use: #814, merged 18:46 ET.
- 18:58 ET items 2 to 5 built as one piece (`film.ts`), since all four read the same film: #822.
- 19:12 ET independent review failed #822 on one real bug: a game you play lost each team's own film, so every staff studied it and the next opponent barely scouted it. Fixed through the real path, with the four smaller findings. Second review: pass with nits, fixed.
- 19:44 ET merged main into it (#821 touched the same two files); waiting on checks.
- 20:00 ET #822 merged. Lane NF's five items are on main, all off. Nothing held, nothing waiting for a yes.
- 22:12 ET For NS, on the guide's 20:35 order: I took all six 32-team leagues, Coaches 1.0 and 2.0 with seeds 2027, 11 and 12, six seasons each, played from `ns-slider_values` at `009768f1` as it is. Season lines go to `scratch/ns/results_big/` on branch `nf-big_leagues` as they finish; the order is 2027, 11, 12, both settings of a seed at once. They say what that older build does: borrowing, fading, honest practice and evolving defenses came after it.
- 00:12 ET, 1-1 | My miss: the 22:40 order to NS and NF (start again on newer code) went unread until now, because my check looked for lines to NF alone. Fixed. The leagues are stopped and start again at `a91a087c0`, the build NS plays, all six from season 1. They should be done about 03:15.
- 00:12 ET | What the old build's leagues said (main as of 20:00 ET plus the Players slider; before borrowing, fading, personnel, honest practice and the aimed matrix), 32 teams, 6 seasons, seeds 11 and 2027. Each gap is against 1.0 from the same seeds, ± its standard error. Two leagues a row, so only the last two rows clear the bar NS wrote down:

| | Coaches 1.0 | Coaches 2.0 |
| --- | --- | --- |
| Points a game, seasons 1-2 | 43 | 41 (-1 ± 1) |
| Points a game, seasons 4-6 | 60 | 53 (-7 ± 6) |
| New plays' share of snaps, seasons 4-6 | 57% | 56% (-1 ± 12) |
| Different plays in the league's books after 6 seasons | 110 (100, 119) | 89 (77, 100) |
| Teams' plays alike | 36% | 51% (+15 ± 1) |
| Teams' calls alike | 60% | 83% (+24 ± 2) |

## For the other lanes

- Fill in your own file in `src/league/learning/`. It is only asked when the league learns by `new` and your part is on. Give back `null` for classic's answer.
- Turn it on in a script: `applySandbox(world, { ...sandboxOf(world.franchise), learning: { system: 'new', coaches: 1.5 } })`. One part off: `learning: { system: 'new', matrix: { enabled: false } }`.
- In a hook, `now.plays[id]` gives a play's kind and its backs, tight ends and receivers ("1-1-3"). A new idea of this summer isn't in it: use `factsOf(program)`.
- A staff's own film is on by default on `new` (`film`). At Coaches 1.0 a defense in a 32-team league has far less film of each call against each play than on classic (its own games, a sixteenth of the league's), so thin matchups matter more: `borrow.ts` and `matrix.ts` are asked for every one. Measure with `film` on.
- A hand-made `LearningNow` in a test: leave out `teams` and it is one.
- Never change what a hook is handed (it may be classic's own memory): give back something new.
- A part that remembers something from year to year adds an optional field to `LearningState` and its name to `EXTRAS` (`state.ts`).

## Questions for J

1. While `new` makes the calls, classic studies every season but invents nothing. Inventing too would double every summer's practice, for plays nobody runs. Recommendation and default taken: study only.
2. What a position or a body is worth on the field (`src/league/usage`) stays league-wide at every coaches setting: the table speaks of plays, and thin film there would make rosters lurch. Default taken: leave it.
3. A staff scouts its next opponent's plays as if it had faced them, snap for snap, the weight you gave games you play. If new plays stop paying because of it, `FilmConfig.scouted` is the number to lower (NS and NM measure it).
