# Rules for this run (away run, night of 2026-12-28)

1. Load the away-run skill and follow its Build sessions section; open and merge PRs with ship-pr. CLAUDE.md wins wherever it is stricter.
2. **The goal by morning:** change any rule or physics setting and the league figures it out, and everything half done around it is finished.
3. Expected points drive every decision. Never tune a number to pass a count or a test. Fix causes.
4. **Checks are never gamed.** No skipped tests, no longer time limits, no changed expectations, no re-running for luck. If one fails, fix the cause or stop and say so plainly.
5. **Held for J, by PR number:** any golden or test expectation that moves, any change to a time limit or CI, any switch turned on, any change to how the game feels or looks. Build it, review it, get it green, hold it, go on.
6. Everything else merges on green CI (every workflow run on the head commit completed and green: `actions/runs?head_sha=`; no runs is not green) plus an independent review where ship-pr asks for one.
7. PRs aim at `main`, branch from a fresh `origin/main`, one purpose each. One open PR a lane where you can. Push work in progress before every turn ends.
8. The full suite takes 8 to 12 minutes on CI, split over 12 runners. Never run it here; run the related tests.
9. Files with one writer: `src/league/trait_practice.ts` and `src/league/usage/` belong to PP. If SP needs a change there, write it under "For the guide" in your lane file. `src/client/sandbox/` on `main` belongs to nobody tonight: HA, HB and HC each work on their own branch and never merge.
10. Your log is `docs/away/lanes/<lane>.md`: one line an event, questions at the bottom, each with a recommendation and the default you took. Never edit queue.md, orders.md, lanes.json or another lane's file.
11. No new dependencies. System fonts only. Fictional teams and players only. Public repo: no secrets, no real personal data, no local paths. Security findings go to J in chat, never in a file or PR.
12. Do not rebuild `live/`, the homepage or snapshots. The guide does the live page in the morning, for J.
13. Use `gh api` REST only. GraphQL, CI re-runs and workflow dispatch are refused. A draft PR is made ready with `POST /repos/{owner}/{repo}/pulls/{n}/ccr/ready_for_review`.
14. Write to J in plain words: what was wrong, what you did, what he will see. No test names or jargon.
