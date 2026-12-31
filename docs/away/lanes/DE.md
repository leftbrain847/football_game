# Lane DE: defenses evolve the way offenses do

- 15:28 PT, 12-30: started. Skills loaded, orders read, push access works.
- 15:40 PT: **the shape, for DB and AS**, on branch `de-shape`:
  - A defense is the `DefenseDesign` we already have plus one optional field, `call: { coverage, blitzers }` (`src/league/adapt/defense_design.ts`). With it a design is a whole defense: men, front, rush, coverage. Eleven seats; `null` leaves a man where the package and the coverage put him. The codec reads it, and old designs are unchanged.
  - **DB:** the starting book is `BASE_DEFENSES` in `src/league/adapt/defense_base.ts` (six plain ones stand in now). Yours to replace: ids `def.base.<name>`, drawn for an offense strong to the right, a `packageId` and a `call` on every one, `isDefenseLegal` true. That file is yours from here on.
  - **AS:** every rate is in one typed object, `DefenseEvoConfig` / `DEFAULT_DEFENSE_EVO` (`src/league/adapt/defense_evo_config.ts`): `invent`, `mutate`, `copy`, `book`, `call`. It will be read from `GameSimConfig.defenseEvo`.
- LD's switch-on of the old `DEFAULT_DEFENSE_IDEAS`: no PR is open for it, and #748 already tells LD to leave it off, so there was nothing to comment on.
- 15:58 PT: first measure of practice (60 random ideas, `test/realism/defense_evo_practice.tune.ts`, on `de-wip`): an idea drawn at random is worth -0.03 points a snap beside its parent; the 18 that offense's own bar kept are truly worth +0.10. Practice picks the right ones.
- 16:35 PT: #757 (the shape) was red only on main's own fourth-down test; waited for #751, which went in at 16:58.
- 16:45 PT: a fresh review of the ideas and the call by film found a real one: a defense was marked down for being called in a hard situation when the plain call had little film there. Fixed, with a test that fails without the fix. Also fixed: practice counted twice, defenses the rules no longer allow kept slots.
- 17:00 PT: practice measured on 257 ideas: it shows 0.34 points a snap for what it keeps, and 0.04 is there. So a new defense is believed by about a fifth, and real games settle it.
- For DB: when your book lands, my tests hold it to: legal, unique, a `packageId` and a `call` on each, and every zone a man covers listed in the design's own `areas` (a zone named after the engine's own can't be turned over for a left-handed look). Your `playKindOf` is what I'll aim ideas with once it is on main.
- For AS: every rate is in `DefenseEvoConfig` (`invent`, `mutate`, `copy`, `book`, `call`, with `call.perEpa` and `call.explore`). Wire it when mine lands: scale the config you pass; at 0 don't call `evolveDefenses`. Its film in `TeamStaff.decisions` is `evo@…`, the defense's side.
