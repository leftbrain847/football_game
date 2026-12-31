# NF: the switch and the film

- 17:44 ET armed; away-run and ship-pr loaded; no orders for NF.
- 17:55 ET item 1 built: the setting, the two memories, the hooks (`docs/decisions/new_learning.md`, "How it is built"). Pull request #810.
- 18:05 ET independent review: pass with nits. Fixed: film only `new` keeps could reach classic after a mid-season switch; what the matrix and a rule change work out now reaches the games and the save; a test that didn't prove its name.
- 18:33 ET #810 merged: lanes can build on it.
- 18:40 ET the screens, the plays you give a team and the stored seasons follow the system in use: pull request next.

## For the other lanes

- Fill in your own file in `src/league/learning/`. It is only asked when the league learns by `new` and your part is on. Give back `null` for classic's answer.
- Turn it on in a script: `applySandbox(world, { ...sandboxOf(world.franchise), learning: { system: 'new', coaches: 1.5 } })`. One part off: `learning: { system: 'new', matrix: { enabled: false } }`.
- In a hook, `now.plays[id]` gives a play's kind and its backs, tight ends and receivers ("1-1-3"). A new idea of this summer isn't in it: use `factsOf(program)`.
- Never change what a hook is handed (it may be classic's own memory): give back something new.
- A part that remembers something from year to year adds an optional field to `LearningState` and its name to `EXTRAS` (`state.ts`).

## Questions for J

1. While `new` makes the calls, classic studies every season but invents nothing. Inventing too would double every summer's practice, for plays nobody runs. Recommendation and default taken: study only.
