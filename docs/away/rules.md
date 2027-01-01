# Rules for this run (away run, 2026-12-31 18:00 ET to 2027-01-01 14:00 ET)

1. Load the away-run skill and follow its Build sessions section; PRs go through ship-pr. CLAUDE.md wins wherever it is stricter.
2. **The goal:** J comes back to a new learning system he can switch on, tune with two sliders, and switch away from; plus the planned items on his "What changed today" page.
3. Read `docs/decisions/new_learning.md`, then `docs/away/learning_plan.md`, then your lane in queue.md.
4. **Classic never changes.** Everything new acts only with `LearningConfig.system: 'new'`, which ships off. If a pinned result or an existing test moves, your change leaked: fix the leak. No re-pins in the N lanes.
5. Checks are never gamed: no skipped tests, no longer limits, no changed expectations, no re-running for luck.
6. **Held for J, by PR number:** the new system as the default, any moved golden or test expectation, any CI or time-limit change, a new dependency, the live page, #801, and how the game looks or feels on the field (lanes PL, PD, PC). Build those, review them, get them green, hold them with phone pictures, and go on.
7. Everything else merges on green (every workflow run on the head commit completed and green) plus an independent review where ship-pr asks for one. The two sliders' screen may merge after a fresh review of its pictures: J approved it.
8. Don't touch #584, #525, #603, #565, #557, #801 (NE only), branch `before_new_learning` or `personnel_read`.
9. GitHub runs about 20 jobs at once and a PR takes 14: push branches freely, open a PR only when a piece is finished, never push while its checks run, one open PR a lane that isn't held.
10. **Shared files.** After NF lands, `adapt/learn.ts`, `adapt/staff.ts`, `match.ts`, `season.ts` and `world.ts` hold thin calls into `src/league/learning/`. Each lane owns its own file there. A new hook in a shared file is a small PR of its own.
11. Judge by points a game, points a drive and wins, several seeds, with the margin written down first. Expected points alone hide a scoring boom. Say how many leagues and how sure. A guess is labeled.
12. Use the machine you are on for simulations (two cores: two leagues at a time). A 12-team league of 10 seasons takes about 20 minutes. Keep scripts and raw results on a branch, never on main.
13. Your log is `docs/away/lanes/<lane>.md`: one line an event; questions at the bottom with a recommendation and the default taken. Never edit queue.md, orders.md, lanes.json or another lane's file.
14. No new dependencies. System fonts. Fictional teams and players. Public repo: no secrets, personal data or local paths. Security findings go to J in chat only.
15. `gh api` REST only. CI re-runs and workflow dispatch are refused. Don't rebuild `live/`, the homepage or snapshots.
16. Start only the lane you were given. Create no scheduled tasks except your own wake-ups.
17. Write to J in plain words: what was wrong, what you did, what he will see.
