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

- 21:40 PT | Resumed under "The rest of the night". Main's full run with #678 in it is green.
- 21:51 PT | Merged, tested joined together first: #784, #783, #782, #780, **#778 (older men teach the young ones)**, #772, #773, #770. #699 closed: its change is in #778.
- 22:18 PT | **Main red for about 25 minutes, my miss.** One test from #764 counted on fewer starting defenses than the 23 #772 brought; my joined test didn't include it. #787 already had it right, so it went first. It is on main (22:18 PT).
- 22:27 PT | #768, #788, #785, #761 and #746 pushed with main merged in, stacked in that order; 332 related tests, the pinned ones included, pass on the last of them. #789 (three words) stands on those.
- 22:35 to 22:53 PT | Merged, each on its own green checks and in order: #768, #788, #785, #761, #746, #789. #712, #720, #732 and #733 closed: #746 carried them, and everything they added is on main.

## Where it stands (22:55 PT)

- Every pull request on tonight's list is on main but three, and each of those waits for J on one test.

- **#717, your defenses as cards: waits for J.** It and #787 disagree on one test: does your own design go on a standard call you make without you picking it? #787's test says yes (the old way), #717 says no. Main is merged in on `ld-wip_dc-pick_designs`.
- **#781, rare bodies, and #686, your word: wait for J**, on one test (question 2). `test/league/speed.test.ts` asks that with the defense at Off every offense's new plays match a Normal league's exactly. They can't always: rosters differ, and an offense tries ideas with its own roster. At seed 11 it passes on main by luck; as of #762 seeds 12 to 16 all failed.
- **#789's time-out** was the machine: two other tests on it were 6 to 20 times slower than usual in the same half minute. The limit is untouched, and its next checks, with main merged in, passed.

## Questions

1. **Defenders planting a foot: on as it is, or first find what makes running and scoring too hard with it?** Recommend finding that first: the foot is truer, but points a game fall out of football's range. Default taken: off.
2. **OK to change the one test in `test/league/speed.test.ts` so both leagues have the same rosters when their new plays are compared?** Recommend yes: as written it passes by luck. #781 and #686 wait on it. Nothing is built yet.
3. **OK to change the one test in `test/league/defense_evo.test.ts` so your design goes on a call only when you pick its card?** Recommend yes: it is what #717 is for. #717 waits on it.
