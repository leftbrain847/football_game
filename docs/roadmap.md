# Roadmap

North star: see CLAUDE.md "Find your Cartavious". The game exists so a player can follow their own curiosity (giant backs who truck?), test the idea, commit to it, and live in the world they made for months.

## Core focus (J, 2026-12-02 evening): the commissioner + the adaptive league
J's primary interest: rewrite football's rules, sim centuries, and see what football becomes, with the league adapting in parallel. Build order:

**Phase 1: a league that runs itself.** Fast season sim (whole seasons in seconds; careers in `src/franchise/career/` take any box score; schedule on `claude/eager-wozniak-8nmbg9-season-schedule`). A full offseason with no player: aging, retirement, a generated draft class each year, AI GMs that draft, sign, cut and trade (trade value model in `src/franchise/trade/`), auto depth charts. A league-history recorder (per-season snapshots: averages, archetypes, champions, legends), small enough for 200+ seasons. Milestone: 10 seasons simmed headless and deterministic, with a readable league history.

**Phase 2: two tracks in parallel.**
- Commissioner rulebook: every rule is config (field, downs, scoring, players per side, passing, contact, clock, league economics); rules flow into the engine and the fast sim. When rules change, auto-calibrate: run a batch of real engine games under the new rules and refit the fast sim, so a no-passing league is simulated from real play under those rules, not guessed. That batch runner is also the curiosity lab.
- Adaptive league (toggle): each AI team has a strategy genome (run/pass balance, body-type preferences, scheme, 4th-down aggression, positional values). Each offseason losers copy and mutate winners; defenses counter dominant offenses; draft preferences follow what wins, so the league's bodies shift over decades. Optional AI rules committees that change rules when one style dominates too long.

**Adaptation rules (J):** change sets in over seasons, never an optimal style in week 1.
- All film is public (J, think of the tush push): every team sees every innovation as soon as it's run. The calibration batch runner is never visible to AI teams.
- Inertia: a small budget of changes per offseason, owners with limited patience, coaches loyal to their system until fired. Rosters lag: new styles need new bodies, which arrive through drafts and years of development.
- What slows copying is execution, not secrecy: fit (it only works with the right personnel and bodies), mastery (a new play starts rough and improves with reps) and proof (coaches trust ideas after enough games, so one-game flukes don't spread). Ideas spread fast to teams that fit them and slowly or never to those that don't; teams draft for the plays they want to run; a visible dominant idea invites counters.

**Innovation (J): genuinely new ideas, not a preset menu.** A play is a small program (formation geometry, personnel, assignments, routes as waypoints, blocking rules, motion, timing), so the idea space is open-ended. Every offseason each staff re-reads the rulebook (even if unchanged), sees what the rules allow and reward, and invents by recombining, mutating, borrowing from film and inventing from parts. New ideas get a small, noisy practice test, then live games; most fail. Coaches have creativity, risk appetite and job security. Ideas get names and histories (inventor, season, spread, the counter that ended them), which feeds the timelapse and the story log. The limit: "new" means new combinations of football primitives we define, so richer primitives make stranger football.

**Phase 3: see what football became.** A 200-season timelapse (league averages, named eras), an archetype tracker, record books, a hall of fame by era; share codes (rules + seed) so a viewer can watch a world, then download it and play inside it (the video pipeline idea below).

**Phase 4: the same machinery, played by hand.** The draft room with fog of war (reuses the Phase 1 draft; J's three modes below), the curiosity lab (reuses the batch runner), create-your-own play (plays join a team's genome, so the adaptive league can copy them), illustrated portraits.

**More tweakables to expose:** human limits (size, speed, injury rate, aging), AI coach dials (4th-down aggression, run love, how fast they copy), scouting realism (perfect info vs heavy fog), physics (ball speed, wind, weather per stadium), and a "what if" button that replays history from season 1 with one rule changed, side by side.

## Earlier picks (J, 2026-12-02), folded into the phases above

1. **Offseason scouting and the draft, with fog of war until draft day.** You see a limited view of every prospect and spend scouting points on the players you choose. Three ways to play it: hands-on (assign scouts and points yourself), position groups (pick the groups you care about and the rest is simmed), or simmed completely.
   - Built, parked on branches: `claude/eager-wozniak-8nmbg9-scout-gen` (prospects, hidden truth, scouts with biases, estimates as ranges) and `claude/eager-wozniak-8nmbg9-scout-season` (the scouting year, budget, media board, stock moves). Design: `docs/scouting-design.md` on those branches.
   - To build: the draft engine (order, AI boards, pick trades with the value model in `src/franchise/trade/`), the draft room UI, the three modes above, and the yearly scouting report card.
2. **Rare outlier bodies.** Most players ordinary; rare freaks (size with speed, tiny with balance) so a find feels like a discovery. In progress: branch `claude/eager-wozniak-8nmbg9-outliers`.
3. **Season sim.** Weeks advance without playing every game; careers (`src/franchise/career/`) take any box score. The schedule exists on `claude/eager-wozniak-8nmbg9-season-schedule`.
4. **Curiosity lab.** A practice field: any player at any position against any defense, run a play N times in the headless engine and see the distribution (yards after contact, broken tackles, fumbles). Plus what-if seasons (sim the rest of the year with and without a change).
5. **Create your own play.** A playbook editor on the route and motion data (waypoints in yards, so freehand routes fit). Scheme fit feeds player value.
6. **Commissioner sandbox.** Every rule is already config: expose it as saved, shareable rule sets (roster size, cap, overtime, field size).
7. **Adaptive league (on/off toggle).** AI coaches notice what dominates (your giant back) and adapt: bigger linebackers, more big backs drafted a year or two later.

## Parked ideas (J is considering)
Hidden traits revealed by use; scouts with blind spots as a learnable edge; stats that prove a hunch (yards after contact, success rate); development you steer (training focus, mentors, personality); bodies that change over a career; contract years; legacy (record book, retired numbers, retired players becoming coaches and scouts with their traits); generations (sons of retired players in later draft classes, linked to world_builder's mold); emergent rivalries; sharing (player cards, league files, a daily seeded league); illustrated portraits on cards and tables, 3D only in-game.

## Content idea (J, 2026-12-02): 200-season experiments
Videos that take a wild rule set (no passing, 9-man fields, no cap…), turn the adaptive league on, sim 200 seasons and show what the league became (bodies, positions, schemes, scoring, legends). Needs: commissioner sandbox (rules), adaptive league, a calibrated quick-sim fast enough for ~55,000 games in minutes, a league-history recorder (per-season averages, record book, legends), and timelapse charts for the video tooling (make-video skill / video_generator). Determinism makes every world reproducible from rules + seed, so viewers can download and play the exact world from the video.
