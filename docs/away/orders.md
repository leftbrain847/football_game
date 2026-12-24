# Orders

Read only from `origin/main` (from `origin/guide-next_setup` until that merges). Only the guide edits this file.

## J's calls

- 2026-12-23 20:28: "I'd like you to go crazy building on football_game. I don't need to know what, you have 2.5 hours til my usage resets and I have 73% of Ultra usage remaining. Pick 30 things, build and go. [...] Then I'll be in the air. Just build. This game should be rivaling Madden in gameplay - get us there tonight. 20 chats running tonight minimum"
- 2026-12-23 20:29: "Don't work efficiently tonight. Max output igniting cost"
- 2026-12-23 20:30: "Pour fullly into a batter gameplay experience"
- 2026-12-23 20:47: "My landing time isn't important - this is about maxxing output before midnight when usage resets. Build as much as possible and wind down at midnight ET. You don't have to stop cold at midnight, just wind down to not waste usage. [...] I can start more chats - I want MAX output hete"
- Not given: permission to stack PRs. So lanes do not stack.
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
- 20:52 | all | **The 22:40 stop is gone.** Build at full output until 23:30, then push; wind down from midnight ET (rules.md, 14).
- 20:52 | all | Second wave: lanes BL, PU, RF, MQ, ST, BZ, FX, RD, TR, PL and PD. Read their "owns" lines in queue.md before touching the same file.
- 20:52 | IN | First test page by 22:15, a fresh one about 23:00, the last by 23:50.

## Takeovers

## Released
