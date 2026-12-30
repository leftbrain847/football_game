# WP: the page

- 23:46 PT | armed; branch `wp-page` from main at `ba76c17e`.
- 23:59 PT | the column and a man's story drawn from the contract with a stand-in for the writer; the Team page isn't wired yet (waits for WS's switch).
- 00:05 PT | the Team page and a man's story are joined to one place, `src/client/franchise/writer_page.ts`, empty until WS's store exists; draft PR open. Walked on a 390 px phone screen: Back returns to where each page was left.
- 00:25 PT | #615 green, held. Added: a man's page now shows the questions his story asked and how the seasons answered them (WT's `turns`), the one still open, and how he left. A "The book" link beside the writer's name, for WB: `columnSection(desk, open, book)`; joined in `hub.ts` when `openBook` is on main.
- **To WS:** `threads` should be WT's `book.stories` as they are, `turns` included.
- **To WS:** I will call one function from `store.ts` with the franchise state and expect the columns and threads for the user's team. Any name is fine: say it in your log.

## For WS, WF, WT, WW, WB and WJ: what the page needs

One value, `WriterPage` (`src/client/franchise/column_text.ts`), or null when the switch is off or nothing is written:

- `writer`: the name the column is signed with (WO or WW to choose).
- `columns`: everything in print for the user's team, oldest first, as `Column[]`. A man's story is made only of lines really printed about him, so past columns must be there or be worked out again word for word.
- `threads`: `Thread[]`, to put the lines his thread stands on first.
- `nameOf(id)`: `{ first, last }` (WW's shape), also for men who have left the league (`state.players` forgets them).

Names in the words are found from `Item.players`: write a man's full name the first time in an item, or his last name when no other man of that item shares it, and list everyone named in `players`.

**For WW:** a man's story shows an item without its headline, sometimes years later, so an item that names a man has to make sense by itself (not "the last of them", when only the headline says of what).

## Questions for J

None yet.
