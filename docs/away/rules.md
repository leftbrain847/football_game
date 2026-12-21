# Rules for this run (2026-12-21)

1. Load the away-run skill and follow its Build sessions section. Open and merge PRs with ship-pr. CLAUDE.md wins wherever it is stricter.
2. One lane, FG, one writer. All six items share `src/client/game/screen.ts` or `docs/areas/game_screen.md`, so there is no split without overlap.
3. Branches start with `fg-`. One purpose per PR, small enough to check from a phone in about a minute.
4. Before each commit: `npm run typecheck && npm run build`, plus `npx vitest related --run <changed files>`. CI runs the full suite. If the Play target is on, also `npm run build:play`.
5. **Existing test expectations are a gate.** Some items change what existing tests pin (below). New tests may merge on green CI. A PR that edits, removes or loosens an existing expectation is Risk: high, gets an independent review, and waits for J to name that PR number. Never delete or skip a test to get green. Leave the pure flick and slingshot tests alone: that code stays.
6. **Stacked PRs are allowed for this run** (J, 2026-12-21 16:42, in `orders.md`). Say in each PR what it is stacked on. Nothing stacked merges before the PR under it, and each merges on its own green CI.
7. No engine change is expected. If any golden hash moves, stop that item and log it. No new dependencies.
8. Tunables go in typed config objects. System fonts only. 3D or control pieces: check 3D_engine's `docs/CATALOG.md` first.
9. Every PR updates `docs/areas/game_screen.md`; new decisions go in `docs/decisions/` with a line in its README, marking what they replace.
10. Check layouts headless at 390x844, 844x390 and 360x640, in every mode the item names. Modes: quick play, league and franchise games, Play rep, Learn to play, Daily Drive, Gauntlet, Oklahoma Run. List any mode where a control does not apply, and why.
11. Do not rebuild `live/` or touch snapshots: that publishes. The guide builds the UAT.
12. Questions go in `questions_for_j.md` with a recommendation and the default taken. Security findings never go in these files: tell J in chat.
