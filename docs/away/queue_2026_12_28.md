# Queue: rules and physics the league figures out (away run, night of 2026-12-28)

J cut the plan to these nine lanes at 22:39 PT. Work your lane top to bottom. Read your area notes and the decision files named here first; much already exists.

## PP. Teams practice a physics change (`pp-`)
Read `docs/decisions/trait_practice.md` ("Not covered") and `src/league/trait_practice.ts`. House rules are practiced by valuing one finished play with and without the rule. A physics change alters the play itself, so that comparison is not there.
- [ ] 1. A short design in `docs/decisions/physics_practice.md`: how teams learn which attributes a physics change makes worth more or less. A starting idea, not an order: the same seeded, attribute-nudged pairs run under the league's physics and under the standard physics, and the difference between the two kept. Say what it costs in snaps and what luck looks like. Name no trait and no setting in the code.
- [ ] 2. Build it for leagues that changed physics. A league that changed nothing is identical, bit for bit.
- [ ] 3. Check it on one change that makes jumping matter more and one that should change nothing a team can use. Report what was found with its error, misses included.
- [ ] 4. The page stays alive while it runs and says so, as for house rules.
- Done when: after a physics change, teams practice, the draft and depth charts read what they found, and the second check in 3 finds nothing.

## SP. Seasons run faster (`sp-`)
- [ ] 1. Time a 32-team season three ways: standard, a house rule's first season, a later season. In node and in headless Chrome at phone size with the CPU slowed 4x. Write the table first.
- [ ] 2. Profile, then fix the biggest cause. Repeat. Every result stays bit for bit the same (goldens do not move).
- Done when: before and after for all three, and no golden moved.

## TS. The tests run faster (`ts-`)
Read `docs/decisions/faster_checks.md`. #551 raised limits from 1 to 2 minutes on boxScore, realism and clock_presets, and set 2 on mn_adjust. J had said no longer timeouts.
- [ ] 1. List the 20 slowest test files from recent CI logs, with what each spends its time on.
- [ ] 2. Make those four fast enough for their old limits by removing wasted work (a world built twice, a table relearned), never by asking less.
- [ ] 3. One PR putting the old limits back. Hold it for J.
- [ ] 4. Go on down the list. Say for each file what it still proves.
- Done when: the four pass under their old limits with room, and the slowest shard is shorter.

## HA, HB, HC. Three house rules screens (`ha-`, `hb-`, `hc-`)
J: "we want x resulting in y = z but I still want and available"; "maybe instead of that lead to it should be that caused". Each lane builds ONE direction, working in the real app (`src/client/sandbox/`), at 390 px wide, on its own branch, never merged.
Every version has: "and" and "that caused" between conditions, switchable by a tap and mixable; only pairs the engine can judge offered for "that caused" (today: a move that caused a broken tackle), the rest said plainly; a choice of 100, 300, 500 or 1,000 practice snaps, with what fewer costs in certainty; a plain sentence of the rule; existing saved rules still open.
- HA: **the sentence.** The rule is one large sentence and every word of it is tapped to change.
- HB: **the chain.** Cause, result, reward as three stacked cards joined by "and" or "that caused".
- HC: **start from an idea.** Pick a kind of play to reward or punish, answer two or three questions, then fine-tune.
- [ ] 1. Build it. [ ] 2. Use it at phone size, look at the pictures, fix what is awkward. [ ] 3. Publish the built app page as a PRIVATE artifact and put its link in your lane file. Never make it public. Hand-built page, not the Design type.
- Done when: J can open the link on his phone and build "a hurdle that caused a broken tackle, 3 points" in it.

## SR. Kick returns in simmed games (`sr-`)
Read `docs/decisions/switch_on_4.md` and `docs/areas/league.md`. The branch `claude/league_kicking` holds the start; take main into your own branch. Known: the explorer counts moves on returns that the box score does not, and about fifteen tests read a return's row as an ordinary play.
- [ ] 1. The box score and the explorer agree on a return's moves. This merges on its own, switch still off.
- [ ] 2. Return rates against sources you can cite: punt and kickoff return averages and touchdowns. Known: a played punt goes all the way about 1 in 50, real football nearer 1 in 100 (from memory: check it). Find the cause; never tune to the count.
- [ ] 3. The switch-on as its own PR, held for J.
- Done when: 1 is merged and 3 is green except for what J must approve, listed.

## SD. Smarter defenders (`sd-`)
Read `docs/decisions/defender_jump_physics.md`, `ai_defender_moves.md`, `switch_on_4.md`. `next.du.ai.enabled` is off: with it on a standard league completes about 55 to 57% of passes, against 60 to 66% intended.
- [ ] 1. Say where the missing completions go, play by play, same seeds on and off, now that #551 is in.
- [ ] 2. Fix the cause in how defenders or passers choose (the quarterback may simply not know what these defenders can do). No number set to reach a completion rate.
- [ ] 3. The switch-on as its own PR, held for J, with what it does to completions, interceptions and points.
- Done when: the cause is proven and 3 is ready, or you can say plainly why it is not.

## EB. A tired player's energy bar (`eb-`)
Read `src/game/next/wx_stamina.ts` and `docs/areas/game_screen.md`. J: "Can we have a visual displaying their stamina/ energy once it drops below a certain point?"
- [ ] 1. A small bar by the player, only once he is below a set level (config, documented), gone when he has recovered. Played, watched and simmed games on the screen.
- [ ] 2. Look at pictures at phone size: readable, never over the ball or a tap target.
- [ ] 3. PR with a private link to try it, held for J's look.
- Done when: J can see it on his phone.
