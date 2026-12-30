# Rules for this run (away run, 2026-12-29 22:20 PT, J on a flight of about 5 hours, then possibly the night)

1. Load the away-run skill and follow its Build sessions section; open and merge PRs with ship-pr. CLAUDE.md wins wherever it is stricter.
2. **The goal:** J lands to a game that is harder to break, faster to work on, and has a reason to play next week.
3. Expected points drive every decision. Never tune a number to pass a count or a test. Fix causes.
4. **Checks are never gamed.** No skipped tests, no longer time limits, no changed expectations, no re-running for luck. If one fails, fix the cause or stop and say so plainly.
5. **Held for J, by PR number:** any golden or test expectation that moves, any change to a time limit or CI, any switch turned on, any change to how the game feels or looks. Build it, review it, get it green, hold it, go on.
6. Everything else merges on green CI (every workflow run on the head commit completed and green: `actions/runs?head_sha=`; no runs is not green) plus an independent review where ship-pr asks for one.
7. PRs aim at `main`, branch from a fresh `origin/main`, one purpose each. One open PR a lane where you can. Push work in progress before every turn ends.
8. Once #607 is on main, a pull request runs only the tests it can reach; an engine or league-core change still takes 8 to 12 minutes over 12 runners. Never run it here; run the related tests. Up to 24 lanes share GitHub's runners tonight: push when a piece is ready, not after every edit.
9. Files with one writer: `src/league/adapt/late.ts` and the clock belong to KN; `src/game/next/ad_*.ts` and `src/league/adapt/defense_*.ts` to B1; test speed and `tools/test_shards/` to FC. PR #605 belongs to the guide: it waits for J and nobody merges it. Do not touch #584, #525, #603, #565, #557.
10. Your log is `docs/away/lanes/<lane>.md`: one line an event, questions at the bottom, each with a recommendation and the default you took. Never edit queue.md, orders.md, lanes.json or another lane's file.
11. No new dependencies. System fonts only. Fictional teams and players only. Public repo: no secrets, no real personal data, no local paths. Security findings go to J in chat, never in a file or PR.
12. Do not rebuild `live/`, the homepage or snapshots. The guide does the live page in the morning, for J.
13. Use `gh api` REST only. GraphQL, CI re-runs and workflow dispatch are refused. A draft PR is made ready with `POST /repos/{owner}/{repo}/pulls/{n}/ccr/ready_for_review`.
14. Write to J in plain words: what was wrong, what you did, what he will see. No test names or jargon.
