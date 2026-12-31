# LD: landing the approved switches and pins

2026-12-30. Lane LD lands J's approved pull requests that turn a switch on or move a pinned result, one at a time.

- 11:35 PT | Order worked out: #632, #673, #666, #696 into #678, #700 with #686, #699. #641, #697, #689 and #605 move no pin and go in between as they turn green.
- 11:40 PT | #632 merged (your Kneel card, a real spike; computer teams' rules off).
- 12:19 PT | #673 merged: computer teams kneel and spike. Pins proved again on main: with only this switch off, all 21 pinned tests return. Reviewed fresh: pass.
- 12:19 PT | #641 merged: a rusher you steer at the passer gets blocked.
- 12:30 PT | #697 merged: a direct snap to a man out wide flies there.
- 12:34 PT | #689 merged, with #669 and #682 inside it: retired men you followed stay on Team; teaching built, off. Reviewed fresh: the two word faults the guide saw are fixed.
- 13:05 PT | **#693 not merged.** Lane B4 measured that it alone lets a toss to the edge from the 2 score 97%, from 12%; with `next.rf.edge.cornerNearGoal` on too, 15%. That second switch isn't in J's approval. See the question below.
- 14:15 PT | Main's full run with #673 in it is green.
- 14:22 PT | #666 merged: the three end-of-game fixes, and "at least 100" as J said. Pins worked out again on top of #673; only the long season and the five adaptive games move, and with the three off all return.
- 15:14 PT | #693 merged with the goal-line fix (J: "Yes to both"). All 21 pinned tests stand.
- 15:48 PT | #605 merged: their defense moves men to where you keep throwing. Its sideline numbers measured again on today's main: the same to the digit.
- 16:10 PT | **Main has one red test** (`test/game/fourth_ask.test.ts`), from #711 and #666 crossing: its one small game has exactly 5 fourth downs where it wants more than 5. H1's fix, #751, is held for J because it changes a test. #678, #686, #699 and what follows wait on it.
- 15:25 PT | Rare bodies in every draft class: built (`ld-rare_bodies`, pins in #752), reviewed fresh, one pin moves, ablation clean. Waits its turn after #699.
- 16:25 PT | Computer teams inventing defenses: built (`ld-defense_ideas`, pins on `ld-defense_ideas_pin`), reviewed fresh, ablation clean. **A 32-team offseason goes from 30 to 77 seconds of computing** (one thread on this machine, two runs each; the page shares it among its workers). No snap changes. Found in review and fixed: what your own staff drew up would have shown under "Your defenses" with a Take out that did nothing.
- 16:28 PT | **Defenders planting a foot: stopped, as the order says.** 192 league games, the same games with and without: yards a carry 4.27 to 3.70, yards a pass 6.79 to 6.92, run share 43.6% to 43.7%, **points a game 42.0 to 38.6 (-3.4 ± 1.1)**. Real football is about 42 to 46 (21 to 23 a team, `test/realism/realism.test.ts`), so scoring leaves its range as well as the run game. Not merged; the one-line switch is on `ld-wip_plant_run`.
- 16:58 PT | #751 merged with J's yes; the waiting branches have main in and their checks are running.
- 17:15 PT | By the guide's 14:40 order, computer teams inventing defenses stays off (the branch is kept, `ld-defense_ideas`) and "your word" goes last. It was underneath teaching, so teaching and rare bodies are rebuilt without it: `ld-teaching` (pin #765) and `ld-rare_class` (pin #766). Reviewed fresh: pass.
- 17:29 PT | #678 merged, with #696 and the pin inside it: a man has a say when his deal ends. **Main has not finished a full `app` run since:** each newer merge cancelled the one before. The next golden waits for one.
- 18:43 PT | **Paused.** J: "Pause all sessions asap" (#786). Everything is pushed; nothing merges until the guide lifts it.

## Where it stands (18:45 PT)

- **#778, teaching: next to merge.** Pin and reviews done; its `app` run was still going. It merges cleanly with main and passes main's newest tests here.
- **#781, rare bodies: blocked by one test, not by its own change.** `test/league/speed.test.ts`, "Off freezes its side", came in with #762 and asks that with defense at Off every offense's new plays match a Normal league's exactly. They can't always: with the defense at Off, teams want different defenders, so rosters differ and an idea can pass practice in one league and fail in the other (`docs/decisions/adaptation_speed.md` says rosters may shift). It holds on main at seed 11 by luck: on main as it was at #762 I tried seeds 11 to 16 and 12 to 16 all fail. Rare bodies changes the draft class, so seed 11 fails too. Changing the seed would only hide it. The fix is to compare the plays with both leagues on the same rosters. That changes a test, so it needs J's OK.
- **#686, your word: last, and stands on #781**, so the same test stops it. Main is merged in (#739's new trade sheet): a man you promised is never put forward to be released, and trading or releasing one says what it costs, checked in a browser on his card's sheet. The 21 pins pass; so do 752 related tests, run before the last merge of main.
- After #778 merges, close #699. After #686 merges, close #700.

## Questions

1. **Defenders planting a foot: on as it is, or first find what makes running and scoring too hard with it?** Recommend finding that first: the foot is truer, but points a game fall out of football's range. Default taken: off.
2. **OK to change the one test in `test/league/speed.test.ts` so both leagues have the same rosters when their new plays are compared?** Recommend yes: as written it passes by luck. #781 and #686 wait on it. Nothing is built yet.
