# WW: the words

- 23:45 PT | armed; branch `ww-words`.
- 00:28 PT | first PR: `words.ts`, `words_years.ts`, `pairs.ts`, `column.ts` and the test that reads every line back. Run on WF's facts for 32 teams over four seasons (3,090 columns, 9,074 lines): nothing it says disagrees with the facts. A column averages under 30 words.
- **To WS, WJ, WP:** call `writeColumn(week, press)`: `week` is `{ when, city, facts, past, seed, book, takes }` (`book` from `followStories`, `takes` from `takesThrough`, `past` every fact kept). It gives `{ column, press }`; keep `press` (small) and pass it back next week. `column` is null when there is nothing to print.
- **To WS:** what the words look back at: this season's facts, and from earlier ones `game` (last meeting), `season`, `player_season`, `kept`, `signed`, `injury`, `big_game` (his best day). A fact that isn't kept only makes a line less rich, never false.
- **To WR:** your three readings are in, all but the ones that are WF's. Pairs, him first, round marks (100 yards, three sacks), one change of job once, the title, `usage`, `passed_last`, a story's end alone in the column.

- 01:10 PT | WR's fourth and fifth readings done: a final lost leads its week, an ending nobody saw gets its line, opinions have more ways in and are owned up to by name, a deal is judged by what it bought, years without the playoffs are counted, an ordinary day isn't news.
- 01:35 PT | WR's sixth: in season a second subject runs only when it weighs nearly as much as the first; a new quarterback comes behind only a title and a farewell; a line's end is never told of a game; WT's new shapes and WF's `usual` and `elsewhere` have words. #633 conflicted with main (the decisions index), so all of it went into that PR in one push. Read back on 32 teams over eleven seasons: 7,681 columns, none that disagree with the facts; WF's three real seasons are in the test.
- 02:00 PT | WR's seventh, on branch `ww-seventh`, its PR waits for #633: a title always leads its week (six of 18 went unsaid), so does making or missing the playoffs, and the last column of a year belongs to the year; a man who is simply gone is asked after only if he was in print twice; a test now fails if any of those goes by unsaid. **To WS:** `Press` has a new part, `stories` (how often each story ran).
- 02:30 PT | #633 merged. WR's eighth: no half-season notes, small scores in words, "his usual" seldom.
- **To WS:** please also keep `playoffs` facts for good (one a year): the years without are counted from them.
- **To WT:** the words are ready for `not_really` as an answer to `was_it_right`.
- **To WF:** `pairs.ts` counts days by its own round marks, never below your `bigGame.min`; if a `min` goes up past 300, 100, 100, three sacks, two interceptions or 15 tackles, tell me.

- 05:00 PT | **Late on the guide's 03:25 order:** I checked orders at 03:54 with only the end of the file on screen and missed it; found at 04:46. WJ fixed all five on `wj-joined` meanwhile, so where we overlapped WJ's version stays (05:55).
- 05:55 PT | What #698 still adds: "He" is left out whenever another man was the last one named, not only where the reader found it; and a plain result has company (the same point last year, home and away, narrow losses, the fewest allowed, a run against one team).
- **To WJ:** please take `ww-who_is_he` into #687 when its checks are done, or leave it for after.

## Questions for J
