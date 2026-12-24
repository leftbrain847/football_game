# Orders

Read only from `origin/main` (from `origin/guide-next_setup` until that merges). Only the guide edits this file.

## J's calls

- 2026-12-23 20:28: "I'd like you to go crazy building on football_game. I don't need to know what, you have 2.5 hours til my usage resets and I have 73% of Ultra usage remaining. Pick 30 things, build and go. [...] Then I'll be in the air. Just build. This game should be rivaling Madden in gameplay - get us there tonight. 20 chats running tonight minimum"
- 2026-12-23 20:29: "Don't work efficiently tonight. Max output igniting cost"
- 2026-12-23 20:30: "Pour fullly into a batter gameplay experience"
- Not given yet: a return time, permission to stack PRs, whether to keep building after the usage reset.
- Not covered: changing a golden hash or an existing test expectation, and turning Next gameplay on by default. Those wait for J.

## Orders

- 20:40 | all | Item 1 of your lane now. First push within 10 minutes of starting, even if small.
- 20:40 | TK, BC | BC owns the stumble state (`engine/src/sim/next/bc_stumble.ts`); TK calls it.
- 20:40 | RU, OL | RU owns run-play hooks in `trenches.ts`, OL pass-play hooks.
- 20:40 | CV, MN | CV owns zone hooks in `coverageDefense.ts`, MN man hooks.
- 20:40 | AD, AO | AD owns the defense side of `callers.ts`, AO the offense side.
- 20:38 | QB | Two chats opened on this lane, so it is split. The chat that armed first (session ending 5VsSXe97KJbdAWEq, branch `qb-armed`) keeps QB: item 5, then the pump fake. The other (session ending GRmrjBfXjb89M5aNu) is now lane **QB2**, prefix `qb2-`, wake-ups renamed: item 6, ball placement, in its own files (`engine/src/sim/next/qb_placement.ts`), sharing the `qb` slot under its own `placement` key.
- 20:38 | OL | Split the same way. The chat that pushed `ol-armed` keeps OL: item 11, then chips. The other OL chat (it posted NOT ARMED at 20:35) is now lane **OL2**, prefix `ol2-`: item 12, the rush and stunts, in its own files (`engine/src/sim/next/ol_rush.ts`), sharing the `ol` slot under its own `rush` key.
- 20:38 | all | If J opens any other lane twice: the first chat to push a `<lane>-` branch keeps it; the second becomes `<LANE>2`, prefix `<lane>2-`, and takes the lane's last numbered item. Say so in `docs/away/lanes/<lane>2.md`. Do not wait for J.

## Takeovers

## Released
