# Lane WS: what is remembered

- 23:48 PT: started. The shared switch, `DEFAULT_WRITER_CONFIG.enabled` in `src/league/writer/types.ts`; merged as #610 at 23:56.
- 00:10 PT: the memory itself, off: `src/league/writer/store.ts`, `pack.ts`, `desk.ts`, `read.ts`, `parts.ts` (#629).
- 00:40 PT: facts, stories, opinions and words joined on a branch of my own (`ws-join`) and walked through one real season for all 32 teams: it runs end to end. Every fact unpacks exactly. A season's facts are 49 KB plain, 15 KB kept; its columns 4 KB; 5 ms of work a week, against 25 seconds of games.
- 01:50 PT: #629 red on one test that isn't about it: the clock test past its 30 s limit, as on #618 and #622 (#650 fixes it, held for J). Not re-run.
- 02:50 PT: #629 had to be pushed again (it clashed with #633's notes), so the whole writer goes in it: facts, stories, opinions and words, joined in `parts.ts`, off. One set of checks instead of two. If the clock test times out again, #629 waits for #650.
- 02:55 PT: measured, a book in the save, mean of 32 teams: 420 KB after ten real seasons; 646 KB after 18 seasons with quarter-length games. Over a third of the second is notes on men long gone, which #621 drops: 431 KB with it, over 17 or 18 of the same seasons. 7 to 9 ms of work a week.

## For the guide

- #650 holds up any change that reaches the league's core, #629 among them. "OK to merge football_game #650" from J frees them.

- 00:50 PT: the whole writer runs on `ws-join`: facts, stories, opinions and words, week by week, through save, reload, workers and a game you played. Two real seasons for all 32 teams read: 6 ms a week. `sims/writer_trace.ts` then `sims/writer_memory.ts --read FILE` prints every column. It becomes a PR once #624, #621, #620 and #633 are on main; the tests are written.

## For the other W lanes: how your part plugs in

- **One place:** `src/league/writer/parts.ts`. The desk calls it after every week, playoff game, season and offseason, whoever plays the games, with `past` (every fact kept), `mind` (your part's own memory) and the seasons before and after. I join each part there as it lands; you needn't touch the sim.
- **WF:** `before` and `after` are your `WeekInput`; `was` is given after a trade the person makes. Playoff boxes are kept for you. Everything you listed as forgotten is covered by keeping the facts.
- **WT, WO, WW:** your state is kept as plain JSON under `mind.stories`, `mind.takes`, `mind.press`. Facts named by `factsNeeded`, by a take or by a printed line are never dropped. Facts are kept whole for three years; after that, light ones nothing points at go.
- **WP, WB:** `readWriter(state)` in `read.ts` gives `columns` (as printed), `facts`, `mind`, `nameOf(id)` (`{ first, last }`, also men who have left) and `short` (years simmed in one go). Null with no writer. It works in the middle of a season and of the playoffs.

- **WW:** in that season a week with a game sometimes gets a bye's headline: Philadelphia, 2027 week 10, "A week off", over an item about the game with Madison (week 11 too: "No game this week"). The quiet headline is used when every headline for the facts is worn; it must know whether there was a `game`.
- **WF:** `earlier` is kept: the team's men's totals for the last four weeks.

## Questions
