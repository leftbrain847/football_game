# Learned drills: how to add one

For lanes building a matchup. What a drill is for: [learned_matchups.md](learned_matchups.md). The type is `Drill` in `src/game/learned/drill.ts`; the worked example is `src/game/learned/drills/oklahoma.ts`.

1. **Fill in your file** in `src/game/learned/drills/` (`run_block`, `pass_block`, `coverage`, `passer`, `at_the_ball`): export a `Drill` where it says `null`. Nothing else to register: `DRILLS` in `drills/index.ts` picks it up, in the lab only. More files of your own beside it are fine.
2. **Sides.** `back` is always the offense's man and `tackler` the defense's, whatever they do in your drill.
3. **Option 0 does nothing**, for both men. An empty mind takes it, so he must stand there.
4. **Take the men from `men`** in `see`, `open`, `inputs` and `read`, never by looking for the only defender: the full play calls the same functions with two of 22.
5. **See only what he could see.** The coach adds his assignment share as the last number; `see` doesn't.
6. **The goal** goes in the situation: the line to gain as it is, or your own number in `sit.ask` (seconds to hold him, yards of air). `goals` lists the ones J can tap; `draw(seed, null)` draws any.
7. **The engine ends the rep** (`sim.maxPlayDurationMs` in your config, or the whistle). A rep is at most 8.4 s of looks. Build each config once and keep it.
8. **Pay:** `job` is 0 to 1 for the goal and nothing for how; `epa` is the offense's EPA. The share between them is the coach's work. A man on full assignment tells his options apart three times finer than one on EPA only (`JOB_FINER`, 2027-01-02): a job pays 0 to 1, EPA runs from about -5 to 5, and with one fineness the men held to their jobs played them worst. Oklahoma, the 20,000-rep back on full assignment against the same 20,000-rep tackler, seeds 1/2, 300 reps each: 27/25% before, 34/31% with the same minds, 33/39% trained with it. EPA only is unchanged. Tried and dropped: a job paying 3 (as good, but it changes what a share means) and job looks teaching three times louder (no gain).
9. **Others on the field** (a passer who must throw it) get their inputs from `extra`, every tick from the snap. `live` says when the two minds start deciding, so a lead-in (a route run, a ball thrown) goes in `extra` before it. Everything the drill sends is the engine's `step` input, a mind’s orders included (`docs/decisions/minds.md`).
10. **On the screen:** `marks` draws lines on the field for the man in a seat (`ringAt` for a spot); `goalWords` names a goal's button; `mine` turns a person's stick into orders for a man without the ball.
11. **Trained stages:** `trained: () => import('./yours_stages.json')`, a list of `Stage` (`session.ts`: `{ reps, back, tackler }`, packed minds). Lane RT writes the files.

**Off means off:** in the lab a man with no assignment prices everything at 0, so he stands even with a trained mind (`decide`).

Train with no screen: `new Coach(seed, null, COACH, drill)`, then `coach.ask(...)`, `coach.goal = ...` (or `coach.plan` to draw a goal and both men's assignments each rep), `coach.left = 5000`, `coach.run(() => false)`. `coach.save()` is everything to resume from but the kept looks. Play one rep: `playRep(seed, drill.draw(seed, sit), drivers, asks, drill)`. Use the drill from `DRILLS` or `withStrength(yours)`, or the minds won't fit the lab's.

In a full play: `decide(net, state, { config, sit, drill, asks }, side, roll, last, CHOICE, men)` gives the option, `drill.inputs(state, scene, side, option, men)` what to send.
