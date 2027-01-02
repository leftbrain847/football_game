# Rules for this run (away run, 2027-01-02 05:00 to 11:00 ET): the learning rebuild, playable

1. Load the away-run skill and follow its Build sessions section; PRs go through ship-pr. CLAUDE.md wins wherever it is stricter.
2. **The goal, in J's words:** "all 6 matchups being built with 2 player test and a full play test available for UAT where I can switch learning & assignments from off to full and various spots in between for any player. All 6 air raid concepts" out of one core look, runs off the same look. "I want all that done by tmw." He is back at 11:00.
3. Read `docs/decisions/learned_matchups.md` in full first ("Decided" and "Asked for next"), then your lane in `queue.md`, then `src/game/learned/`.
4. **If time runs short, drop from the bottom:** six drills playable, the full-play test, all six concepts, the measured EPA, more formations.
5. **The current game never changes.** Everything new is off unless the learned mode turns it on. If a pinned result or an existing test moves, your change leaked: fix the leak. No re-pins, no changed checks, limits or expectations in this run.
6. **Live stays as J saw it in #948.** New drills and the full-play test sit inside the Learned tile behind one config switch, `learned.lab`, off in the live game and on in the test page. So they merge without J having seen them. J turns it on.
7. Every matchup works like Learned Oklahoma: empty minds (every option exactly 0), an assignment that is a goal and never how, then EPA, the same stages (0, 100, 1,000, 5,000, 20,000), learning on the phone, a live panel of what each man thinks, play or watch. No hand-written advice on what to choose. The running moves stay as they are.
8. **Agree the joins early.** RC and RF push their types and a short "how to use" note as their first PR by 05:45. Until then the drill lanes build on their own branch against what is on the RC and RF branches. They don't wait.
9. **One owner a file.** `src/client/game/screen.ts`, `learned_run.ts` and `session.ts`: RF only (RS for its own new files). Engine step and inputs: RC only. Play log: RD only. Each drill is its own new files under `src/game/learned/` plus one line in RF's list. Need a change in someone else's file: write it under "For the guide" in your lane log and carry on.
10. **GitHub runs about 20 jobs at once and a PR takes 14, about 9 minutes.** So about six PRs an hour for everyone. Push branches freely; open a PR only when a piece is finished; at most three PRs a lane all night, apart from fixes; never push while its checks run.
11. Merge your own PR on green (every workflow run on the head commit completed and green), with an independent review where ship-pr asks. Anything in rule 5 is held for J.
12. Claims need numbers: three seeds, how many reps, and what was not checked. A flat line while both men learn is not "nothing learned": also play each stage against an empty opponent.
13. A mind sees only what the man could see at that moment. Measured EPA may look ahead; the passer's mind may not.
14. Long trainings save as they go and can resume. Two cores a machine. Never stop a process you can't restart.
15. Your log is `docs/away/lanes/<lane>.md`: one line an event. Never edit queue.md, orders.md, lanes.json or another lane's log. Decisions you make go in your PR description; the guide gathers them.
16. `gh api` REST only. CI re-runs and workflow dispatch are refused. Don't touch `live/`, the homepage, snapshots, leagues, franchise, or PRs #525, #557, #565, #584, #603, #801, #886, #902, #907, #914.
17. No new dependencies. System fonts. Public repo: no secrets, personal data or local paths. Security findings go to J in chat only, never in a file.
18. **No new feature PRs after 10:00.** From then on: fixes, and your line for the brief.
19. Create no scheduled tasks except your own wake-ups. Write to J in plain words.
