# New plays in the league

- **Staffs can hold, call and invent the engine's new plays** (J, 2026-12-26: "New plays are essential"; "If x truly drives y and y truly drives a meaningful change to epa then x should be found and drafted for / schemed for / have plays designed around it"). Before this the `next.pb` plays (read option, two RPOs, jet sweep, end-around, reverse, four screens, the play-action shot) were on in every league game but could not happen in a simmed one: the engine's caller draws from `plays.entries`, a staff's book is `PlayProgram`s, and a program could not say any of them.
- **The gene** (`src/league/adapt/program.ts`): `PlayProgram.concept?: { play, slot? }`. `play` is the engine's entry id in `PB_PLAYS`; `compileProgram` emits that entry itself (its option, carry, screen or shot untouched) under the program's id, in `plays.entries` and `next.pb.entries`, with `PB_RUNS` among the runs. Nothing about how a play works is written twice. The staff's part is the rest of the program: the men on the field, a run's side, the other receivers' routes, and (`slot`) which man takes a receiver carry. `kind` stays `run` or `pass`, so the chooser, the priors, the film, the defense's read of the opponent's mix, the play log and the replay take it like any program. A program without the gene compiles to the same layer as before.
- **Discovery is mutation, nothing is seeded** (`src/league/adapt/concept.ts`, read by `mutate.ts`): `newPlays.chance` (0.15) of an idea's edits (measured: 28% of ideas from the standard book, since an idea is more than one edit) turn an ordinary play into a new play of its kind, drawn evenly (a run: read option or a receiver carry; a pass: an RPO, a screen, the shot), the engine's play on the parent's men; the other edits keep their old shares. A new play then has its own edits (`mutateConcept`: side, sibling play, carrier, a route bent or swapped, one man's role). The idea is practiced against the staff's yardstick and kept only if it wins, like every idea; a kept one is called as its film earns, copied on proof, dropped by the same trim. No number says any of them is good. Books were not seeded: a standard league's opening book is still the standard book (a staff with a 1.8-yard jet sweep in its book on opening day would be told something, and `newAdaptState` cannot see the league's rules).
- **Only where the league has them**: a concept is drawn only when `base.next.pb.enabled` (every league game since [Next gameplay](next_gameplay.md), not the engine's default), and `programLegal` benches one elsewhere (`conceptLegal`: New plays on, the entry is the program's kind, every man it needs is on the field by the engine's own `slotsOf`, an RPO's target has a route, a screen's man has none). A league whose config has New plays off draws ideas exactly as before.
- **One switch**: `DEFAULT_MUTATE_CONFIG.newPlays.enabled` (`AdaptConfig.mutate`). Off, or with the league's New plays off, `ideaFrom` makes the same draws as before the gene existed (`test/league/new_plays.test.ts`).
- **Families and words**: `familyOf` gives a concept its own family (`run:jet_sweep`, `run:read_option`, `pass:rpo`, `pass:screen_back` …, `FamilyConfig.concepts`); `familyLabel` has their words.
- **Audibles**: a concept's design stands at the line (no carrier change, no motion); a hot route still may.
- **Goldens**: none moved. The pinned games are opening-day books, and the pinned small leagues (`SMALL` in `test/league/fixtures.ts`) replace `game.engine`, so New plays are off in them.
- **Measured** (2026-12-26; reported, not tuned). Each engine play as a program at mastery 1, 480 snaps (8 teams' lineups against the next team's defense, the practice situations, the standard coordinator's calls, EPA on the engine's table):

  | play | yards a play | EPA a play | success |
  | --- | --- | --- | --- |
  | Play-action shot (PA post-cross) | 11.15 | +0.68 | 64% |
  | RPO glance | 4.50 | −0.09 | 43% |
  | Tunnel screen | 4.27 | −0.04 | 45% |
  | RPO stick | 3.87 | −0.19 | 31% |
  | Reverse | 3.62 | −0.16 | 42% |
  | Read option | 2.71 | −0.24 | 35% |
  | Back screen | 2.13 | −0.43 | 26% |
  | Bubble screen | 1.94 | −0.33 | 26% |
  | Jet sweep | 1.84 | −0.35 | 26% |
  | Tight end screen | 1.75 | −0.44 | 20% |
  | End-around | 1.39 | −0.46 | 18% |
  | the standard runs, for scale | 3.6 to 5.0 | −0.13 to +0.09 | 44 to 64% |
  | the standard passes, for scale | 4.6 to 7.6 | −0.11 to +0.24 | 35 to 60% |

  So under today's rules only the shot beats the standard book; the tunnel screen and the RPO glance are about average; the rest lose, and a staff that tries one in practice drops it. A standard small league (8 teams, 2-minute quarters, 3 seasons, seed 11) kept none: 0 calls. The same league with a house rule paying 3 points for a designed run that ends with a wide receiver: receiver carries 0 → 17% → 61% of snaps (3, then 10, then 13 jet sweeps and an end-around in the 8 books), found by mutation and practice alone. Whether the weak ones are weak by design or broken in engine-run hands is not settled here.
