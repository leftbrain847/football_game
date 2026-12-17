# Overnight queue (Haiku run, 2026-12-17)

Written by Opus for an unattended Haiku session. Work top to bottom. Re-read this file and `docs/overnight/log.md`
after every task and after every compaction, before doing anything else.

## Rules for the run (on top of CLAUDE.md, which wins on any conflict)

- **One task = one subagent = one area = one PR.** CLAUDE.md says a session works in one area; a subagent per task
  keeps that true. The subagent reads `docs/areas/<area>.md` first, works on a fresh branch from `main`, and returns
  at most 5 lines: PR number, what changed, test names, anything odd.
- **Ship with the ship-pr skill.** Say "Using skill: ship-pr" in the log line and put `Skill: ship-pr` in the PR body.
  Merge on green CI. High-risk PRs (CLAUDE.md list) get an independent review first; if that can't happen, leave the
  PR open and log it.
- **Done means the "Done when" line is true and proved by a test** that fails before the change and passes after.
  Before every commit: `npm run typecheck`, `npm run build`, and `npx vitest related --run <changed files>`; CI runs the full suite.
- **Never game a check.** If a check, test or guard fails and the real fix isn't clear in two tries: stop that task,
  log what failed, what you tried and what you'd do next, mark it BLOCKED, move on. If an existing golden, tuning or
  realism test changes its numbers because of your change, that's a BLOCKED item for J unless it meets every condition in `docs/decisions/goldens.md` (J's auto re-pin rule, 2026-12-17); only then may you re-pin it, as its own PR. Otherwise log it as a BLOCKED item in `docs/overnight/questions_for_j.md`, not something to update.
- **Stay in the lane.** Lane C is not for tonight: don't start it, even when you run out of A and B. When A and B are
  done or blocked, stop and write the summary.
- **Caps:** no more than 12 merged PRs tonight. No changes to `.github/`, `platform/`, `wrangler.toml`, secrets,
  repo settings, `vendor/` by hand, or dependencies.
- **Log every task** in `docs/overnight/log.md` (one line: id, DONE/BLOCKED/SKIPPED, PR, one sentence). The log goes
  in each task's own PR (one line added), so no extra PRs.
- **End of run:** a last PR that adds a `## Summary` to the log: merged, blocked (with the why), what J should look at
  on his phone first.

## Keep moving (added 2026-12-17 after the run sat idle 04:40–09:02)

- **Never end a turn on a question for J.** Any decision for J goes into `docs/overnight/questions_for_j.md` (one
  line: id, the question, the options, what you'd pick) in that task's PR, and the run moves on to the next task.
- **Parallel by area.** Up to one running agent per area, each in its own worktree
  (`/home/claude/football_game-<id>`), each branched from `origin/main`. Never two agents in one area. Never stack PRs.
- **At most 3 overnight PRs on CI at once.** Check open `overnight/*` PRs' CI before opening a new one.
- **Time cap: 90 minutes per task** (not counting the wait on the full local test run). Past it: mark BLOCKED with
  what failed, what was tried and what's next, add a questions line if J must decide, move on.
- **Never wait on one agent.** When an agent reports, start the next task in that area in the same turn. When any
  area is free and has a next task, start it.
- **Wake-ups every 30 minutes.** The session chains a wake-up message every 30 minutes (each wake-up schedules the
  next). On each wake-up, before anything else: re-read this file, `log.md` and `questions_for_j.md` on
  `origin/main`; list open `overnight/*` PRs and their CI; check each running agent; restart any agent that stopped
  without a report (fresh or existing clean worktree; never discard another agent's uncommitted edits); start the
  next task in every free area; post J one line saying what's running. Stop scheduling only when every Lane A and B
  task is DONE or BLOCKED and the Summary PR is open.
- **Next task per area** (in order): engine: A3, then A1's engine PR (J answered: re-baseline plays and games fingerprints and stepper logs; high risk,
  independent review before merge).
  client_shell: A5. franchise: A6, A7, B3. game_screen: A8, A9, A10, A4 (only after A3 merges: it needs A3's
  event), B1, B2. B4: whichever area is free first (docs and tests only).

## Lane A: build (clear pass/fail)

**A1. A move that beats its tackler also emits `brokenTackle`** (area: engine)
- Where: `engine/src/sim/moves.ts` (~line 196–227 makes the `move` event with `outcome`). `brokenTackle` today comes
  only from `engine/src/sim/yac.ts` ~line 240 (a free defender's missed roll).
- Do: when a move's outcome is `beat` and it has a `defenderId`, also push `{ type: 'brokenTackle', defenderId, timeMs }`.
  Don't emit twice for the same defender in the same tick. Consume no extra RNG.
- Done when: a test in `engine/test/` drives a hurdle (and one other move) that beats its tackler and finds both the
  `move` (beat) event and a `brokenTackle` for that defender; `engine/src/rules/custom.ts` reads `brokenTackle: true`
  for that play, so a house rule like "hurdle + broken tackle" can fire.
- Watch: career stats count `brokenTackle` (`src/franchise/career/stats.ts`). If realism or tuning tests shift, BLOCKED.

**A2. Catch animation picked by where the ball meets the receiver** (area: game_screen)
- Where: `src/game/motion_pick.ts`. `setCatch` (~line 164) only picks `catch` or `catch_over` by speed. The kit
  already has `catch_high` and `catch_low` clips (`vendor/3d_engine/kits/football/motions.js`).
- Do: pick by the ball's height and side at the catch relative to the receiver: high → `catch_high`, low (below the
  waist) → `catch_low`, on the run or from behind → `catch_over`, else `catch`. All thresholds in the motion-pick
  config with documented defaults. Same rule for interceptions. Extend `CATCH_ACTIONS`, `catchHoldS` and
  `catchFrom` so the tuck still happens after each.
- Done when: a table test in `test/game/` gives four ball positions and gets the four clips; the existing catch and
  tuck tests still pass.

**A3. Pass breakup: who broke it up** (area: engine), then **A4. breakup reaction** (area: game_screen)
- A3: the `incomplete` event (`engine/src/sim/state.ts`) has no defender. Add an optional `defenderId`: the nearest
  defender within a config reach (yards) of the ball when it arrives, else none. Pure geometry, no RNG.
  Done when: an engine test with a defender at the catch point gets his id; one with nobody near gets none.
- A4: in `motion_pick.ts`, that defender plays a reaction (use `catch_high` for now; a real swat clip is Lane C).
  Done when: a test where the event names him picks the clip for him and nobody else.

**A5. "Trade for" during a sim: never hangs** (area: client_shell, `src/client/explore/` + `src/client/franchise/hub.ts`)
- Today `tradeFor` in hub.ts (~line 177) calls `waitForSim()`, which toasts when `sim.busy(world)`. J sees a hang.
- Do: first reproduce (find which path hangs: explorer card, draft room, player page; `grep -rn tradeFor src/client`).
  Then: while simming, the button is disabled and greyed with the reason as its label ("Simming: stop it to trade"),
  and re-enables when the sim stops.
- Done when: a client test (see `test/client/`) shows the button disabled while `busy` and enabled after, and the
  hang's cause is named in the PR.

**A6. Column header filters: roster** then **A7. draft** (area: franchise)
- Roster: `src/client/franchise/roster.ts` already has `View.filters` (empty) and header-tap sorting. Add a filter
  control per column header (text contains for text columns, min/max for numbers), kept in the view. Draft:
  `src/client/franchise/draft.ts`, same control, same code (share it, don't copy it).
- Done when: unit tests on the filter function (text, number range, clearing) pass; the PR says "needs J's thumb"
  for the look on a phone.

**A8. Pass target discs fade with pass difficulty** (board item n1) then **A9. RB hole guide** (area: game_screen)
- `src/game/difficulty.ts` has run and pass axes, levels rookie → hallOfFame. Find where the throw target discs are
  drawn (`grep -rn -i "disc" src/client/game src/game`).
- A8: a pure `guideOpacity(axis, level)` from a config table (1 at rookie down to 0 at hallOfFame), applied to the
  pass discs.
- A9: on run plays, a few dots at the play's designed hole/gap, same fade on the run axis. Find where the run play's
  aiming point lives in the engine (read only; no engine change in this PR).
- Done when: table tests for the fade; a test that a run play produces hole dots at the gap's x and none at
  hallOfFame.

**A10. QB faces downfield and stays alive pre-throw** (area: game_screen)
- Where: heading and action for the QB in `src/game/motion_pick.ts` (stance ~line 201, `qb_drop` ~line 218) and
  how figures turn in `src/client/game/players.ts` / `engine_kit.ts` (`createMotion(..., { facing: false })`).
- Do: find why the QB faces the wrong way and stands frozen before the throw. Pre-snap and in the drop he faces
  downfield; in the pocket he plays `qb_drop` (or set feet), not a still idle.
- Done when: a test samples the QB's heading and action at snap −1 s, snap +0.5 s and just before release and gets
  downfield-facing and a non-idle action each time.

## Lane B: find the cause, fix only if a test proves it

Each gets a findings file in `docs/overnight/findings/<id>.md` (what you measured, the cause, the fix or why not).
A fix ships only with a test that fails before it.

**B1. Side-to-side glitch pre-snap and post-whistle, never mid-play** (area: game_screen)
- Suspects: pre-snap confinement in `engine/src/sim/boundaries.ts` (read only), the dead-ball lie/catch-up easing
  in `motion_pick.ts` (`catchUpMps`, `lockEaseS`, `clearEaseS` ~line 553), `src/client/game/los_shift.ts`.
- Probe: run a play headless, record each player's drawn x every frame before the snap and after the whistle; flag
  any sign flip of x-velocity above a small threshold. The probe becomes the test.

**B2. Slow, laggy first plays of a game** (area: game_screen)
- Notes: `docs/areas/game_screen.md` (level prewarm ~316 ms on SwiftShader, kit swap unmeasured on phone). See
  `src/game/warm.ts`.
- Measure frame times for plays 1–3 vs 6–8 headless; list what runs only on the first plays (first figure builds,
  shader compiles, first draw of each level, gear builds). Fix only what's clearly first-use work that can move
  before kickoff.

**B3. Draft ratings: midpoint or real?** (area: franchise, read only unless clear)
- Where: `src/client/explore/radar.ts`, `src/franchise/draft/known.ts`, `src/franchise/scouting/estimate.ts`
  (`overallEstimate`, `rangeOf`).
- Answer for each place a prospect's rating shows (radar/web, table, card): does it show the range midpoint, a
  separate estimate, or the truth (it must never be the truth)? Write it up. If the web plots `(lo+hi)/2` while a
  real estimate already exists in `estimate.ts`, switch it in a small PR with a test. If the estimate itself is just
  the midpoint, don't redesign it: that's J's call, log it.

**B4. Board clean-ups** (board items c9, c10)
- c9: close the #315 gaps: a test for the two-point-try path, and move the line-change text into config.
- c10: stale line 45 in `docs/areas/league.md`; list stale worktrees (don't delete anything outside the repo).

## Lane C: not tonight (needs J's eyes, taste, another repo, or a decision)

- 3 QB throwing animations, 3 handoff/toss animations with the RB's take, a real pass-breakup swat clip: new clips are
  authored in leftbrain847/3D_engine and re-vendored; "fantastic" needs eyes.
- Shoulder holes, collar/backplate (board p3): 3D_engine geometry, visual check needed.
- Roster Grader: min-reps toggle (default off), attempted/successful moves, the layout break. Its code is vendored from
  leftbrain847/nfl_roster_grader (`vendor/nfl_data/README.md`: never edit here); the layout break also needs J's
  screenshot.
- Board items: c1 (Q11, high risk), c2 (league evolution), c3–c7 (designer), c8 (busts), c11 (camera, waits on J),
  p1, p2, p4–p10, n2.
