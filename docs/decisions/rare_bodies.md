# Rare bodies in every draft class

From the hidden parts list (`docs/hidden_parts.json`, `freaks`): "Give every draft class the same small chance." Built 2026-12-30 (#710), switched on the same day: J, "Approving all to go in on".

- **What was wrong:** five rare bodies exist (`DEFAULT_OUTLIER_CONFIG`, `src/franchise/outliers.ts`: a 255 lb end with a back's speed, a tiny back who can't be caught, a giant receiver, a lineman with linebacker speed, a cannon with no touch). Only the men a new league starts with were ever rolled for them. The league's own draft classes (`addScoutingClass`) never were, so rare men retired and none replaced them.
- **What it does:** with `LeagueSimConfig.freaks` on, each prospect rolls the same archetypes at the same 1% as a new league's players, from his own seed. No other draw moves, and every other prospect is the same man. His testing numbers are measured again from his new body and ratings. A position whose shape the commissioner set keeps that shape.
- **`rareBodyOf`** reads the body off the man as he is, not off his seed: a man who grew into one counts, and one who has lost the speed no longer does.
- **It changes who is drafted**, and with that every league after its next summer. A season snapshot states it when it is on; one that does not is played again with it off.
- **On through the default** (`DEFAULT_FREAK_CLASS_CONFIG`), so the commissioner's sample class (`src/client/sandbox/index.ts`), which reads the default, draws them too.

## Measured

`npm run tune -- test/realism/freaks_league.tune.ts` (`SEEDS=4 YEARS=25`; whole 32-team leagues, results drawn, not played): men on a roster, those made rare from their seed apart from ordinary men who fit one of the five by themselves.

| | opening day | after 5 summers | after 10 | last ten of 25, average |
| --- | --- | --- | --- | --- |
| off: made rare | 14.3 | 6.0 | 1.8 | 0.0 |
| on: made rare | 14.3 | 16.8 | 18.3 | 15.6 |
| ordinary men as rare, either way | 9.0 | 3.0 | 1.0 | 1.1 |

The second kind are men nobody rolled for who fit one of the five anyway; the league's own classes seldom bring one. The league's average overall is the same either way (70.7 and 70.8 at the end).

**Pin it moved:** the two-season fingerprint `long`. `plays`, `inputs`, `games` and every stepper game stand (the stepper's practice league plays its one summer with this stated off, as it does the other offseason switches). With only this default off the pin before returns.
