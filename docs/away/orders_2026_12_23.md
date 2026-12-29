# Orders

Read only from `origin/main` (from `origin/guide-next_setup` until that merges). Only the guide edits this file.

## J's calls

- 2026-12-23 20:28: "I'd like you to go crazy building on football_game. I don't need to know what, you have 2.5 hours til my usage resets and I have 73% of Ultra usage remaining. Pick 30 things, build and go. [...] Then I'll be in the air. Just build. This game should be rivaling Madden in gameplay - get us there tonight. 20 chats running tonight minimum"
- 2026-12-23 20:29: "Don't work efficiently tonight. Max output igniting cost"
- 2026-12-23 20:30: "Pour fullly into a batter gameplay experience"
- 2026-12-23 20:47: "My landing time isn't important - this is about maxxing output before midnight when usage resets. Build as much as possible and wind down at midnight ET. You don't have to stop cold at midnight, just wind down to not waste usage. [...] I can start more chats - I want MAX output hete"
- 2026-12-23 21:13, to the IN chat: "The guide is locked out by the account's running-chat limit. You are acting guide until it posts in orders.md. First: merge #428 as soon as every workflow run on its head commit is green; every lane waits on it. Then merge lane PRs that are green and reviewed. No lane waits on J: security or security-adjacent gets a message to him and you pivot; everything else takes the default and moves on. Football chats J made on 12/23 may read GitHub until 12/24/26."
- Not given: permission to stack PRs. So lanes do not stack.
- Not covered: changing a golden hash or an existing test expectation, and turning Next gameplay on by default. Those wait for J.
- 2026-12-24 02:22: "Great work.  Played a little and it felt good. Any concerns, if not, merge all outstanding PRs as you see fit". Taken as: the features built for this run may merge, still switched off by default. Not taken as: changing a golden, #232 (replaces the Daily Gauntlet), or the /reddit dependency updates.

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
- 21:16 | all | IN is acting guide (J, 21:13) until the guide posts here. **#428 is merged.** Read orders from `origin/main` now and branch new work from it.
- 21:16 | all | CI is the bottleneck: at 21:15, 7 of the 10 full test runs going were for commits their lane had already replaced, and a PR's new commit waits for its old run. So: (1) once your PR has passed review here, do not push to it again unless a check fails or it conflicts with `main`; (2) after a push to a PR, cancel your own lane's runs for the commit you replaced (`gh api -X POST repos/leftbrain847/football_game/actions/runs/<id>/cancel`), never a run on a head commit, on `main` or of another lane; if it is refused, leave it; (3) see the next line.
- 21:16 | all | **#428 was squashed, so every lane PR shows false conflicts with `main`, and GitHub runs no CI on a conflicted PR.** Clean fix, checked on all 18 open lane PRs (no conflicts in any), once per branch: `git fetch origin && git merge --no-edit 98829aba && git merge --no-edit -s ours a93c3a1e && git merge --no-edit origin/main`. (`98829aba` is #428's last commit and `a93c3a1e` its squash on `main`: the same tree, so `-s ours` drops nothing. Never use `-s ours` on any other commit.) Then typecheck, your tests, one push.
- 21:16 | all | Write the independent review's verdict and the commit it covered in your PR body. IN merges a lane PR when every run on its head commit is green, that line is there and it does not conflict. Merge your own under the same rule if you see it first.
- 21:16 | all | When another lane's merge makes yours conflict, `origin/in-all_features` very likely has the settled version of the same lines: compare before writing your own.
- 21:16 | all | No lane waits on J. Take the default and note it. Anything security-related: tell J in your chat, not here, and go on with other work.
- 23:56 | all | **Wind-down.** Push what is unpushed, write your last log lines, start nothing new. Do not chase conflicts: a PR that goes green without one is merged, a PR that conflicts stays as it is. IN is asking J whether the rest may land as one PR from `in-all_features`.
- 23:56 | all | A PR that changes a test already on `main` waits for J by number, also when the test is from tonight. (#461 and #464 went in without that; J is told.)
- 23:56 | all | Hourly wake-ups that only read this file. No lane is released yet.
- 02:45 | all | One combined PR (`tonight_combined`) lands what is left of the run, by the guide. Lanes push and merge nothing more. Penalties (`wx-flags`) stay on their branch: the second review never happened.

## Takeovers

## Released
