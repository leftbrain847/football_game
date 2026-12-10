# One field

- **One field** (J, 2026-12-04): `sport.field` (width, length, end zones; a sandbox's too) is the only field. The engine's sidelines, out of bounds, throw clamp, kicks and the AI route rule already read it; the drawn 3D field (turf, lines, hashes, numbers, end zones, posts) and the stands now do too (`fitFieldSpec` in `src/game/field_spec.ts` → `Stage`). 3d_engine draws at most 120 wide, 200 long, 30 deep end zones (`FIELD_FIT.limits`). Tests: `engine/test/fieldDims.test.ts`, `test/game/field_spec.test.ts`.
