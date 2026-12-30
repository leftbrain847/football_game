# Lane DE: defenses evolve the way offenses do

- 15:28 PT, 12-30: started. Skills loaded, orders read, push access works.
- 15:40 PT: **the shape, for DB and AS**, on branch `de-shape`:
  - A defense is the `DefenseDesign` we already have plus one optional field, `call: { coverage, blitzers }` (`src/league/adapt/defense_design.ts`). With it a design is a whole defense: men, front, rush, coverage. Eleven seats; `null` leaves a man where the package and the coverage put him. The codec reads it, and old designs are unchanged.
  - **DB:** the starting book is `BASE_DEFENSES` in `src/league/adapt/defense_base.ts` (six plain ones stand in now). Yours to replace: ids `def.base.<name>`, drawn for an offense strong to the right, a `packageId` and a `call` on every one, `isDefenseLegal` true. That file is yours from here on.
  - **AS:** every rate is in one typed object, `DefenseEvoConfig` / `DEFAULT_DEFENSE_EVO` (`src/league/adapt/defense_evo_config.ts`): `invent`, `mutate`, `copy`, `book`, `call`. It will be read from `GameSimConfig.defenseEvo`.
- LD's switch-on of the old `DEFAULT_DEFENSE_IDEAS`: no PR is open for it, and #748 already tells LD to leave it off, so there was nothing to comment on.
- 15:58 PT: first measure of practice (60 random ideas, `test/realism/defense_evo_practice.tune.ts`, on `de-wip`): an idea drawn at random is worth -0.03 points a snap beside its parent; the 18 that offense's own bar kept are truly worth +0.10. Practice picks the right ones.
