# Queue: away run, 2026-12-29 22:20 PT

J's words are in orders.md. Lanes WF to WR build one thing together: the writer. IM is his too. The rest are his picks from the first table.

## The writer: what WF, WT, WO, WW, WP, WB, WS and WR share

- J: "Less accounts, more depth, and stories followed over years. I care less about the players you cut and more about the ones you kept/ signed." One voice, no feed, no accounts.
- The contract is `src/league/writer/types.ts`. Need a change to it? Ask WS, who owns it, in your log; keep building meanwhile.
- Each lane owns only the files it names. Import others' through the contract; until theirs is on main, use WF's fixture or your own stand-in.
- Counted, never invented. True beats clever. When there is no story, a short honest week.
- It only reports. It never changes a game, a player or a choice.
- Player personality, promises, reputation and passing down are NOT part of this: superseded for now.
- Everything ships behind one switch, off (`DEFAULT_WRITER_CONFIG.enabled`, WS adds it first). Pure parts merge on green; screens are held for J.

## WF: Facts of a week

Branch prefix `wf-`. `src/league/writer/facts.ts`: find a week's facts for the user's team, from what the save and the league keep. The centre is the players he KEPT or SIGNED and how that turns out, then the team. Men he cut are a rare aside, never a subject. Weights in a typed config, explained. Give the other lanes a fixture early: three simmed seasons of facts for two teams (your first PR, within the hour).

## WT: Stories over years

Branch prefix `wt-`. `src/league/writer/threads.ts`: open, carry and close threads across seasons: the late pick who took four years to start, the man re-signed when others would have let him go, the comeback, the last season, the friendships of a long line. Recognise a story only once facts make one; few and long beats many and short; know when to be silent, when to bring one back, and how each ends (including badly, or never). At ten seasons a reader should remember three people.

## WO: The writer's opinions

Branch prefix `wo-`. `src/league/writer/takes.ts`: takes made from facts, settled later by facts, and owned up to: right or wrong, with the old line quoted from what was really printed. Hard on the user when the facts are; fair; a small lasting character that shows only in what they notice and how they judge. Never affects the game.

## WW: The words

Branch prefix `ww-`. `src/league/writer/words.ts` and `column.ts`: turn facts, threads and takes into a headline and two or three short items, 20 seconds to read. Dry, warm, exact. No kitsch, exclamation marks, emojis, invented quotes, feelings, crowds or causes. No template twice in nearby weeks. Write a lot, read all of it, throw most away. A test re-derives every claim of several seasons from the facts.

## WP: The page

Branch prefix `wp-`. The week's column on the Team page (`src/client/franchise/hub.ts`, `season.ts`): headline, items, the writer's name; tap a name for that player's own story so far (his thread, year by year). Quiet type, system fonts, reads at 390 px wide. Behind a switch that ships off. Held PR with screenshots J can judge on a phone.

## WB: The book

Branch prefix `wb-`. `src/league/writer/book.ts` and its screen: each season's columns become a chapter with an opening and a closing written looking back; the book so far, read like a book, and saved as one self-contained file he can share. A run of seasons simmed at once gets shorter chapters, still true. Held PR with screenshots.

## WS: What is remembered

Branch prefix `ws-`. Storage and speed (`src/league/writer/store.ts`, `extra` in the save): keep only what can't be worked out again, measure the bytes a season and at 30 seasons, old saves load, rewind and re-sims agree, the sim is no slower than you can measure, nothing pinned moves. Works for played, watched and simmed weeks. Also collect any fact the league throws away that WF or WT need (first tell them what there is).

## WR: The reader

Branch prefix `wr-`. Be the reader. Once words exist on main or a branch, generate ten and twenty seasons for several teams and READ them as a fan would. Until then, read other lanes' plans and write the standard: a short page of sample columns and one ten-year story, by hand, from real sim facts, that shows what great looks like. Then report, by example, what is false, dull, repeated or forgets someone; fix small things by PR to the lane's file only when its lane says yes in its log.

## IM: Understanding the impact

Branch prefix `im-`. J: "the user should be able to understand the impacts ... across the board - you've done a good job with this in house rules, apply it elsewhere where you think it's missing." Walk every choice a person makes (settings, difficulty, league setup, sliders, depth chart, trades, draft, releases, designers). Rank by how much it matters times how unclear it is. Fix the worst three to five: one plain line before, what it did after, sizes computed from what the code really does. A label that isn't true is a bug. The ranked table goes in docs/decisions/understanding_impacts.md. Not the Team page, player card or title screen.

## KN: The kneel and the spike

Branch prefix `kn-`. The engine has neither play. Add both: a person calls them (kneel in the runs, spike in the hurry-up), computer teams use them by the clock rules they already have (`src/league/adapt/late.ts`), clock, down and stats handled as in football. Both switched off for simmed games; the switch-on moves goldens, so it is its own held PR. A person's button for them is a look J has not seen: held PR with a screenshot.

## FC: Faster checks

Branch prefix `fc-`. J picked this. Start with `test/franchise/league_run.test.ts`: its setup went past its 3-minute limit four times on 2026-12-29 (#600's merge, #602, #604, #605). Measure what the setup spends its time on and remove the waste without asserting less. Then the next slowest files, and the time from push to green (docs/decisions/faster_checks.md). Never touch a time limit, never drop or weaken an assertion, never change what is tested. PR #607 (the guide's) already makes a pull request run only the tests it can reach: don't redo it, build on it. Next biggest: the runners themselves (each spends time on `npm ci`; a notes-only change still starts 15), and splitting src/league's hub files so a change to one part stops reaching 394 test files.

Every PR that edits a test file or CI is built, independently reviewed, green and HELD for J with one plain line; stack the next on it. Speeding up product code the tests call is not held if goldens stand.

## B1: Break the game: throwing

Branch prefix `b1-`. Extend `test/realism/next/money.tune.ts`. A scripted person on Pro, all ready features on, the learning defense AND the between-drives answers on (`new AdMemory({...DEFAULT_AD_IDEAS, enabled: true})`, see `test/realism/ad_ideas.tune.ts`). Search every pass, receiver, throw time, hot route and pocket drift over a whole game, not one snap. Confirm leaders on fresh seeds. The sideline habit of 2026-12-29 is known: do not redo it.

## B2: Break the game: running and moves

Branch prefix `b2-`. The same hunt for every run, carrier habit and move, including keeping it with the passer and laterals. J: a person's moves and the computer's stay identical, so no separate odds for a person. Trick plays and the sack rate are accepted: leave them.

## B3: Break the game: your defense

Branch prefix `b3-`. The same hunt from the other side: a scripted person controlling one defender. Which man, call and button habit stops the computer too often or too rarely, and does the computer's offense answer it over a game? #584 (smarter defenders) stays off.

## B4: Break the game: clock, kicks and scoring

Branch prefix `b4-`. Fourth downs, tries, field goals, punts, returns, onside kicks, timeouts, end of a half, overtime. Look for free points, clock tricks, impossible results and plays that never end. Fuzz the built page with `tools/next_play/fuzz.mjs`.

## CF: Clip factory

Branch prefix `cf-`. The game finds its best plays and cuts vertical clips of 6 to 15 seconds, with nobody choosing by hand. Pick with what exists: the play grade, reels, play of the week, milestones (docs/decisions/film_room.md, reels.md, play_of_the_week.md). Render the real players headless with `tools/clip/`; ffmpeg is on the machine. Fictional teams only, system fonts, no music you did not make. A tool under `tools/`, not in the app. Deliver 5 finished clips and a contact sheet to J in chat (SendUserFile). Post nothing anywhere, commit no video files.

## The four hunts (B1 to B4) share this

- A find counts only when it holds up on fresh seeds, over a whole game, against the defense or offense as it learns. Say how many snaps and how sure.
- Expected points rank finds, not yards.
- Find the cause before fixing. A bug gets its own small PR. A football trade is not a bug: write it down and leave it.
- Never write a rule against one play, and never tune a number to a count or a test.
- Write finds in your lane log as you go: what the person does, what it makes, the cause, fixed or not. Zero real finds is an honest result.

## The second wave: what M1, M2, M3, M4, SC, PS, FT and WJ share

- J, 2026-12-29: "queue up the on hold shit to go if you run out of stuff to build" and "Queue up more to launch when the current ones finish - I'm on a 5 hour flight". They start between 01:00 and 02:15 PT.
- On personality J said: "you should get an idea of who the player is as his career progresses - including a good chunk of it given pre-draft. Agreed this impacts decisions - not on field play. And the user should be able to understand the impacts."
- So: who a man is changes choices only, never a snap or a rating used in one. Every effect is shown in plain words before and after, with its real size worked out from the code. Counted, never invented. The same rules for every team, the user's included.
- Switches ship off and change nothing bit for bit while off; screens are held for J with phone screenshots; old saves load.
- The first wave keeps its files: WP owns the Team page, IM owns impact words elsewhere, the W lanes own `src/league/writer/`. Ask in your log before you touch them.
- Read what is on main first: a first-wave lane may already have built part of yours.

## M1: Who he is

Branch prefix `m1-`. `src/franchise/mind/character.ts`: what you know of each man's five scores (work ethic, composure, leadership, loyalty, ambition). A big first look before the draft, one more each season, sharper on your own team, near certain after about three seasons, never leaking the true number (reuse `fold` in `src/franchise/scouting/estimate.ts`). Words hedged by how sure you are. Show it on the player card (`src/client/explore/card.ts`) and on draft prospects. Impacts must be honest: today only work ethic does anything (growth, `src/league/develop.ts`), and only Iron man and Brittle of the labels. One list of impacts the other M lanes add to.

## M2: He has a say

Branch prefix `m2-`. `src/league/mind/stay.ts`: when a contract ends, he weighs true facts (years here, record, whether he starts, age, value, loyalty, ambition) and asks for less, more, or leaves. Give each reason its share and a preview while there is time to act. Wire into `expireContracts` (`src/league/cap.ts`) behind a switch that ships off. Measure the league on against off: money, turnover, parity.

## M3: Your word and reputation

Branch prefix `m3-`. Builds on M1 and M2; if they aren't on main, start on their branches' shapes and say so. Promises you can make ("you'll start", "we won't trade you"), settled by facts, not feelings: kept ones buy patience or a discount, broken ones cost. Reputation comes only from what you did and shows in who signs and what they ask. The effect is shown before you promise and after it settles.

## M4: Passing down and what he leaves

Branch prefix `m4-`. A good older man speeds the offseason growth of young men at his position: wire the Mentor label and leadership, both of which do nothing today. Never on-field play. When he goes: who he taught, his number, perhaps a coaching job. If a man you follow retires, keep his story (today it is deleted).

## SC: They're studying you

Branch prefix `sc-`. J liked this and has not locked it: build it off, held. Before a game, the opponent's staff report on YOU: your real habits counted from the snaps you played (calls by down, favourite man, sides, how long you hold it), and only what their defense really does about it. If they don't act on a habit, don't say they will.

## PS: Your play spreads

Branch prefix `ps2-`. J liked this and has not locked it: build it off, held. When other teams run a play you drew: who took it first, how it changed, how it does, who found the answer. Use the lineage and lore the league already keeps (`AdaptState.lore`, the family tree in `src/client/insight/people.ts`), and bring it out of the bottom of the play's page.

## FT: First ten minutes and slow phones

Branch prefix `ft-`. Script a new player from a cleared browser: title, tutorial, first game, first season. List dead ends, confusing words and waits, ranked. Then load time and stutter with the browser slowed to a cheap phone. Fix what is plainly broken; hold new looks. Files other lanes own: report to them in your log.

## WJ: The writer, joined up

Branch prefix `wj-`. When the W lanes have landed or stalled: join facts, stories, opinions, words, page and book end to end behind the one switch, play and sim ten seasons and more, read all of it, fix the seams. One held PR with the whole thing on a phone. Don't redo a lane's work while it is still moving; order of merging is yours to suggest in your log.

## 2026-12-30: J's updates

- **LD** (`ld-`): land the approved PRs that move pins or turn switches on, one at a time (orders.md has the list).
- **RS** (`rs-`): reshaping in-league players is off unless ticked, new franchises too; original bodies remembered, so it can be undone; the screen says when shapes arrive.
- **TF** (`tf-`): one "Try it first" for rules, physics and bodies on a copy of the league; 12, 24 or 100 games, and Play more; always plain that nobody in the league has changed.
- **LA** (`la-`): the same, 3 to 10 seasons ahead, two histories side by side. After TF.
- **WD** (`wd-`): Who decides: Me, Ask me or Staff for re-signing, free agents, cuts, trades, the draft and the depth chart.
- **SG** (`sg-`): the screens to sign, re-sign and cut by hand. Shares data shapes with WD.
- **DC** (`dc-`): your defenses are cards you call; for the staff, when and how often each is used.
- **LT** (`lt-`): loading screens with tips, and a line about a followed player in that game.
- **QA** (`qa-`): play all of it on a phone-sized screen; fix what is broken, picture what is new.

## 2026-12-30: from the hidden parts list (`docs/hidden_parts.json`, by id)

Bug fixes merge. J approved these looks in advance (orders.md): they merge on green after a fresh reviewer has judged the code and the pictures.

- **H1** (`h1-`): fourth-down, fourth-odds, in-game
- **H2** (`h2-`): move-learning, injuries-hidden, cap-trades, scheme-label, preview-class, deadline, follow-perks, kick-roles
- **H3** (`h3-`): stars, traits, growth-types, habits, freaks, backstories, faces
- **H4** (`h4-`): throwaway, hints that last, move-energy, the Controls sheet, drills
- **H5** (`h5-`): rule-answer, surprise, execution, coach-personality, coach-dials, exhibition-teaches, rule-reset, scheme-drift
- **H6** (`h6-`): bodies, pays-history, rules-lab, weather-record, settled, formations
- **H7** (`h7-`): one-way-trades, truth-edge
- **H8** (`h8-`): scouting as ten interviews a year, college-level

## 2026-12-30, evening: safe on every device (J: "I do want to queue those up")

Two small jobs before desktop. J wants one league to open on phone, PC and console and play the same. Not started; no lane is running them yet.

- **DM** (`dm-`): the league's maths gives the same bits on every device. The engine already uses `engine/src/math/det.ts` and `engine/test/det.test.ts` bans the built-in versions; `src/league/` does not. At 7c3d1e8 it has 24 `Math.log/exp/pow/hypot/log2` calls in 13 files, and 22 more lines using `**`, which that test bans too. Start with what changes a result: `injury.ts`, `usage/model.ts`, `season.ts` (playoff rounds from `log2`), `livefilm.ts`, `sandbox/`, `adapt/`; then `insight/spread.ts`, `warehouse/` and the rest. `det` has no `log2`: where a whole number is wanted, count it in integers. Then a test like the engine's over `src/league`, `src/franchise` and `src/teams`. If a pinned result moves, the re-pin is its own PR under docs/decisions/goldens.md.
- **SW** (`sw-`): keep the wall between the rules and the screens. Today nothing in `engine/`, `src/league/`, `src/franchise/`, `src/teams/` or `src/game/` imports from `src/client/` or touches the page or browser storage, and no check says so (`areas.links.json` can't: a league or franchise area holds its screens too). Add a test that fails when one does. No product code should need to change.
