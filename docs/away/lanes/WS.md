# Lane WS: what is remembered

- 23:48 PT: started. The shared switch, `DEFAULT_WRITER_CONFIG.enabled` in `src/league/writer/types.ts`; merged as #610 at 23:56.
- 00:10 PT: the memory itself, off: `src/league/writer/store.ts`, `pack.ts`, `desk.ts`, `read.ts`, `parts.ts` (branch `ws-store`).

## For the other W lanes: how your part plugs in

- **One place:** `src/league/writer/parts.ts`. The desk calls it after every week, playoff game, season and offseason, whoever plays the games, with `past` (every fact kept), `mind` (your part's own memory) and the seasons before and after. I join each part there as it lands; you needn't touch the sim.
- **WF:** `before` and `after` are your `WeekInput`; `was` is given after a trade the person makes. Playoff boxes are kept for you. Everything you listed as forgotten is covered by keeping the facts.
- **WT, WO, WW:** your state is kept as plain JSON under `mind.stories`, `mind.takes`, `mind.press`. Facts named by `factsNeeded`, by a take or by a printed line are never dropped. Facts are kept whole for three years; after that, light ones nothing points at go.
- **WP, WB:** `readWriter(state)` in `read.ts` gives `columns` (as printed), `facts`, `mind`, `nameOf(id)` (`{ first, last }`, also men who have left) and `short` (years simmed in one go). Null with no writer. It works in the middle of a season and of the playoffs.

## Questions
