# Lane DB: a real book of defenses to start with

- 15:36 PT, 12-30: started. Skills loaded, orders read. DE's branch `de-shape` read: its shape is right for the book, no change asked for. `src/league/adapt/defense_base.ts` is mine.
- 15:50 PT: **what I add to the shape, for DE** (branch `db-base_defenses`, built on `de-shape`):
  - Each `BaseDefense` gets `answers: { when, plays }`: the situations it is for (`when`: `situationOf`'s own keys, or `goalLine` / `twoMinute`) and the kinds of play it is for (`plays`).
  - Kinds of play come from one function, `playKindOf(program)` in `src/league/adapt/play_kinds.ts`: `runInside`, `runOutside`, `option`, `quick`, `dropback`, `deep`, `playAction`, `screen`. It reads the program's own data (its run, its concept, its depth, its fake), never its name. Please use the same one for "the kind of play that hurt it", so a defense's claim and your test speak of the same thing.
  - `startingBook(state, team, seed)` gives a staff its share. You decide what a staff does with it; I don't touch `learn.ts` or `match.ts`.
  - No design uses `guard` with a man's id: who stands there changes with the offense's formation.
