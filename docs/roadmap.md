# Roadmap

North star: see CLAUDE.md "Find your Cartavious". The game exists so a player can follow their own curiosity (giant backs who truck?), test the idea, commit to it, and live in the world they made for months.

## Chosen by J (2026-12-02), in build order

1. **Offseason scouting and the draft, with fog of war until draft day.** You see a limited view of every prospect and spend scouting points on the players you choose. Three ways to play it: hands-on (assign scouts and points yourself), position groups (pick the groups you care about and the rest is simmed), or simmed completely.
   - Built, parked on branches: `claude/eager-wozniak-8nmbg9-scout-gen` (prospects, hidden truth, scouts with biases, estimates as ranges) and `claude/eager-wozniak-8nmbg9-scout-season` (the scouting year, budget, media board, stock moves). Design: `docs/scouting-design.md` on those branches.
   - Built: start modes (preseason, before the draft, full draft), the draft engine (order, AI boards from the trade and fit models, needs, sims) and the draft room (`src/franchise/draft/`, `src/client/franchise/draft.ts`).
   - To build: fog of war on the class (the scouting branches), trading picks during the draft, the three scouting modes above, and the yearly scouting report card.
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
