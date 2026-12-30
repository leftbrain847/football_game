# Rare bodies in every draft class

From the hidden parts list (`docs/hidden_parts.json`, `freaks`): "Give every draft class the same small chance." Built 2026-12-30, off.

- **What was wrong:** five rare bodies exist (`DEFAULT_OUTLIER_CONFIG`, `src/franchise/outliers.ts`: a 255 lb end with a back's speed, a tiny back who can't be caught, a giant receiver, a lineman with linebacker speed, a cannon with no touch). Only the men a new league starts with were ever rolled for them. The league's own draft classes (`addScoutingClass`) never were, so rare men retired and none replaced them.
- **What it does:** with `LeagueSimConfig.freaks` on, each prospect rolls the same archetypes at the same 1% as a new league's players, from his own seed. No other draw moves, and every other prospect is the same man. His testing numbers are measured again from his new body and ratings. A position whose shape the commissioner set keeps that shape.
- **`rareBodyOf`** reads the body off the man as he is, not off his seed: a man who grew into one counts, and one who has lost the speed no longer does.
- **Off, because it changes who is drafted**, and with that every league after its first summer. A season snapshot states it when it is on; one that does not is played again with it off.

## Measured

`npm run tune -- test/realism/freaks_league.tune.ts` (`SEEDS=4 YEARS=25`; whole 32-team leagues, results drawn, not played): men on a roster whose body is rare today.

| | opening day | after 5 summers | after 10 | last ten of 25, average |
| --- | --- | --- | --- | --- |
| today (off) | 23.0 | 5.0 | 0.8 | 1.0 |
| on | 23.0 | 13.8 | 12.3 | 13.0 |

The league's average overall is the same either way (70.7 and 70.8 at the end).

**Pins it moves when switched on** (checked by turning the default on): the two-season fingerprint `long` and the adaptive stepper pairs. `plays`, `inputs`, `games` and the standard stepper results stand. Off, every pin stands.
