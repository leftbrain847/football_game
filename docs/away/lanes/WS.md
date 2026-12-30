# Lane WS: what is remembered

- 23:48 PT: started. The shared switch, `DEFAULT_WRITER_CONFIG.enabled` in `src/league/writer/types.ts`; merged as #610 at 23:56.
- 00:10 PT: the memory itself, off: `src/league/writer/store.ts`, `pack.ts`, `desk.ts`, `read.ts`, `parts.ts` (#629).
- 00:40 PT: facts, stories, opinions and words joined on a branch of my own (`ws-join`) and walked through one real season for all 32 teams: it runs end to end. Every fact unpacks exactly. A season's facts are 49 KB plain, 15 KB kept; its columns 4 KB; 5 ms of work a week, against 25 seconds of games.
- 01:50 PT: #629 red on one test that isn't about it: the clock test past its 30 s limit, as on #618 and #622 (#650 fixes it, held for J). Not re-run.
- 02:50 PT: #629 had to be pushed again (it clashed with #633's notes), so the whole writer goes in it: facts, stories, opinions and words, joined in `parts.ts`, off. One set of checks instead of two. If the clock test times out again, #629 waits for #650.
- 03:30 PT: measured again with #621 on main: 789 KB after 32 seasons (quarter-length games), about 6% of that save; 403 KB after ten or more real ones. It levels off at 20 to 25 KB a season. 6 to 9 ms of work a week, the slowest moment half a second (a year closing, once a season).
- 04:05 PT: #629 merged on green: the whole writer runs on main, off. WP, WB and WJ can read him with `readWriter`.
- 03:50 PT: branch `ws-kept`, a PR once #629 is in: the seasons and deals of a man once named in print stay for good (WB asked). Adds a tenth to the book.
- 05:07 PT: #691 (`ws-kept`) red on the clock test alone, 31.4 s of 30; left red, as ordered.
- 11:30 PT: J merged #609, and every test runs faster: the clock test is 13 s here, from 15 to 19 s. #691 brought up to date with main for that, once. If it is red on that test again it waits for #650, which now clashes with main in `docs/decisions/faster_checks.md` (IM's to fix).

## For the guide

- #650 holds up any change that reaches the league's core, #629 among them. "OK to merge football_game #650" from J frees them.

- **A save has a ceiling nobody will see coming.** `maxImportChars` (`src/franchise/save.ts`, 16 MB) is meant for pasted saves, but `src/client/franchise/store.ts` uses the same check when it saves and when it loads a slot: past 16 MB a franchise can't be saved any more. Mine is 10.3 MB after 14 real seasons and 12.6 MB after 35 with short games, growing about 0.12 MB a season without the writer and 0.15 with him, so by my estimate somewhere around season 50 to 60. Not my lane's file, so I left it. Recommendation: the ceiling only for pasted text, not for the device's own slots.

## For the other W lanes: how your part plugs in

- **One place:** `src/league/writer/parts.ts`. The desk calls it after every week, playoff game, season and offseason, whoever plays the games, with `past` (every fact kept), `mind` (your part's own memory) and the seasons before and after. I join each part there as it lands; you needn't touch the sim.
- **WF:** `before` and `after` are your `WeekInput`; `was` is given after a trade the person makes. Playoff boxes are kept for you. Everything you listed as forgotten is covered by keeping the facts.
- **WT, WO, WW:** your state is kept as plain JSON under `mind.stories`, `mind.takes`, `mind.press`. Facts named by `factsNeeded`, by a take or by a printed line are never dropped. Facts are kept whole for three years; after that, light ones nothing points at go.
- **WP, WB:** `readWriter(state)` in `read.ts` gives `columns` (as printed), `facts`, `mind`, `nameOf(id)` (`{ first, last }`, also men who have left) and `short` (years simmed in one go). Null with no writer. It works in the middle of a season and of the playoffs.

- **WW:** in that season a week with a game sometimes gets a bye's headline: Philadelphia, 2027 week 10, "A week off", over an item about the game with Madison (week 11 too: "No game this week"). The quiet headline is used when every headline for the facts is worn; it must know whether there was a `game`.
- **WF:** `earlier` is kept: the team's men's totals for the last four weeks.

## Questions
