# engine

The football simulation: pure, deterministic TypeScript with no dependencies.
A renderer reads its state; it never reads the renderer.

**Forked from** [leftbrain847/RedZone](https://github.com/leftbrain847/RedZone) `games/disk-football/engine` at commit `b76e5ec` (2026-12-02). It's a copy, not an import: changes here don't flow back, and RedZone changes are ported by hand.

**Removed in the fork:** RedZone's arcade layer (the Reader run: points per yard, touchdown bonus, lateral doublings, lineup growth by touchdown, lessons, the reader config and its tuning batch), the downfield "gauntlet" rows of waiting defenders, and the waiting "escort" teammates. Everything else (the step loop, routes, coverage, the QB read, the catch contest, the carrier and laterals) is unchanged.

## Rules

- `step(state, inputs, config) → state` on a fixed tick (`config.sim.tickMs`). Never mutates its input.
- Same seed + same inputs = the same play in every JavaScript engine: no `Math.sin/cos/atan2/exp/hypot/pow`, `**`, `Math.random` or clock in `src/` (use `src/math/det.ts`; `test/det.test.ts` enforces it).
- Every tunable lives in a typed config object under `src/config/` with a documented default (`DEFAULT_*`). No magic numbers in logic.
- Never imports from `src/` (the app), the client or `platform/`.

## Layout

| Path | What |
| --- | --- |
| `src/config/` | config types and defaults, one file per domain; `resolveConfig` layers sport and difficulty |
| `src/sim/` | `createPlay`, `step`, physics, ball flight, the catch contest, the carry after the catch |
| `src/policies/` | QB, defense and after-catch brains behind interfaces, picked by name |
| `src/routes/` | route, motion and QB-drop libraries (data) |
| `src/playcall/` | the automatic play-caller |
| `src/log/` | `PlayLog`: one serialisable record per tick (JSONL) |
| `test/` | vitest, run by the app's `npm test` |

Coordinates are yards: `x` across (0 = left sideline), `y` downfield (0 = the offense's own end line). The offense always attacks `+y`.
