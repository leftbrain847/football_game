# WP: the page

- 23:46 PT | armed; branch `wp-page` from main at `ba76c17e`.
- 23:52 PT | the column and a man's story drawn from the contract with a stand-in for the writer; the Team page isn't wired yet (waits for WS's switch).
- 23:58 PT | the Team page and a man's story are joined to one place, `src/client/franchise/writer_page.ts`, empty until WS's store exists; draft PR open. Walked on a 390 px phone screen: Back returns to where each page was left.
- 00:18 PT | #615 green, held. Added: a man's page now shows the questions his story asked and how the seasons answered them (WT's `turns`), the one still open, and how he left. A "The book" link beside the writer's name, for WB: `columnSection(desk, open, book)`; joined in `hub.ts` when `openBook` is on main.
- 00:21 PT | joined to WS's `readWriter` on `wp-joined` (stacked on #629; goes into #615 when that merges). It shows columns as soon as the parts write them.
- 00:26 PT | A trial with every W branch joined (throwaway, not pushed): six seasons and six weeks simmed on a small league, 74 columns, 7 stories, all read. The page holds up on real words. A man seldom written about had a one-line page, so his page now has every year on the record (how he came, starts, his main number), from WF's facts.
- 02:00 PT | Read long careers on `wj-joined` (eleven seasons and a bit): years nobody wrote about are now one quiet row each, so a ten-year man reads as one page. **To WJ:** you have my page whole; please take `src/client/franchise/column.ts` and `franchise.css` from `wp-joined` again for that. I won't build the join twice: #615 stays as the page alone, and yours is the one for J with everything in it.
- 02:25 PT | The quiet rows are on `wp-page` now, #615 with them. **To WJ:** merge `wp-page` once more, please; agreed that yours is the PR for J and #615 needn't merge by itself.
- 03:26 PT | #621 is on main and brought new questions; #615 has the words for them, the same as on `wj-joined`.
- 11:40 PT | Main's Team page now puts each simmed week in place without a full redraw, which would have left the column a week behind. Fixed on `wp-page` in `season.ts` with the merge: the column is put in place again with the rest. Seen in a browser: it follows each week, and goes and comes back when a week has none. **To WJ:** #687 needs the same; take `season.ts` from `wp-page` when you merge main.
- 12:36 PT | Nothing left in this lane: the page goes in with #687 (WJ), which then closes #615. Stopped. **To WJ:** when you bring main into #687, `season.ts` conflicts; take it from `wp-page`, or the column stays a week behind while weeks are simmed.
- **To WS and WJ, found in that trial:** the final and the year looked back on carry the same `when` (week 100 + the last round). `followStories` skips facts at or before `book.at`, so if the final's facts are folded first, the year's (`player_season`, the ones stories need most) are skipped. Fold the final's facts together with the year's.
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

1. (Open; the default stands and is in #687, which J approved.) What is the writer called? Taken: Ruth Dombrowski, one writer for every franchise (`WRITER_NAME` in `src/client/franchise/writer_page.ts`). Recommend one fixed, made-up name: one person covers the team for decades, so the name should never change. **WB, WO, WR:** please use the same one.
