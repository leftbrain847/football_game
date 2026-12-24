# Queue: Football Next 0.0.01 (away run, 2026-12-23)

J, 20:28: "I'd like you to go crazy building on football_game ... Pick 30 things, build and go ... This game should be rivaling Madden in gameplay". J, 20:29: "Max output". J, 20:30: "Pour fully into a better gameplay experience".

So: how it plays on the field. No franchise, menu or homepage work. 22 lanes, 30 numbered items, then stretch items. Work your lane top to bottom. **Much already exists**: read your area notes, `engine/README.md` and the decision file first, and build on what is there. If an item is already covered, say so with the file, then build the next-best improvement in your lane.

"Feature" = your slot: `engine/src/config/next/<lane>.ts` + `src/game/next/<lane>.ts` (set `ready: true` in the PR that makes it work). See rules.md.

## TK. Tackling (`engine/src/sim/yac.ts` hooks)
- [ ] 1. Gang tackles and drags: a first man who wraps slows and holds the carrier; he drags him by strength and weight; help arriving ends it. Forward progress and "down" rules stay as decided.
- [ ] 2. Wrap or big hit: a hit trades a surer tackle for a knock-back, a jarred ball or a whiff; angle, speed and weight decide. Fumble rates stay believable (TQ measures).
- Stretch: ankle tackles and dives that trip him into a stumble (agree the stumble state with BC: BC owns it).

## BC. Ball carrier (`sim/moves.ts` hooks)
- [ ] 3. Stumble and recover: a glancing hit or a beaten tackle can send him stumbling; balance and the stick bring him back or he goes down.
- [ ] 4. Chained moves and change of pace: a second move flows out of the first at a cost, a hesitation freezes a flat-footed tackler, and repeating one move works less. Controls stay as J set them (stick left, d-pad right).
- Stretch: get skinny through a gap; reach for the pylon or the sticks at a fumble risk.

## QB. Passing (`sim/throwBall.ts`, `sim/qbTick.ts` hooks)
- [ ] 5. Accuracy from the body: set feet, throwing across the body, on the run, off the back foot and hit while throwing each change the miss in a way you can see and learn. Same rules for the engine's QB while the feature is on.
- [ ] 6. Ball placement on tap to pass: lead him, back shoulder, high or low from how he is covered and a small drag after the tap. **Tap to pass is the only throw** and a plain tap sends exactly what it sends today (`tap_inputs_pinned.test.ts` untouched).
- Stretch: pump fake that a zone defender can bite on.

## CT. Catching (`sim/contest.ts`, `config/resolution.ts` hooks)
- [ ] 7. Catch types: go up and get it, secure it, or catch and run, with a sensible automatic pick and a d-pad choice while the ball is in the air.
- [ ] 8. Contested catches and the sideline: body position, height and timing decide; toe taps in bounds; a hit at the catch can knock it out; tips can be picked.
- Stretch: record the real catch point and ball height in the view (game_screen's notes list this gap), so the right catch clip plays.

## RU. Run blocking (new files; `sim/trenches.ts` run hooks shared with OL)
- [ ] 9. Second level: double teams climb to a linebacker at the right moment, backside cut-offs, receivers block downfield with leverage.
- [ ] 10. Lanes that develop: zone, gap and counter each open differently, and a cutback appears when the defense over-runs. Reading it beats running straight ahead.
- Stretch: screens and pitches with blockers in front.

## OL. Pocket and pass rush (`sim/trenches.ts` pass hooks)
- [ ] 11. A pocket with a shape: tackles kick out and deepen, the inside holds, stepping up helps, drifting back hurts.
- [ ] 12. Rush with a plan: speed, bull, inside counter, tackle-end and end-tackle stunts, and delayed blitzes that the line can pass off or miss by awareness.
- Stretch: chips by backs and tight ends.

## CV. Zone coverage (`policies/coverageDefense.ts` hooks; MN shares it, add your own file)
- [ ] 13. Zones that match: pass off crossers, carry verticals, squeeze toward the nearest threat, no guarding grass.
- [ ] 14. Eyes and breaks: zone men read the QB's shoulders and drop; a stare-down gets jumped, looking a safety off moves him. Break speed comes from awareness.
- Stretch: disguise the shell before the snap and rotate at the snap (AD calls it, you play it).

## MN. Man coverage and routes (`sim/release.ts`, `routes/` hooks)
- [ ] 15. Press and trail: jam at the line, inside or outside leverage, trail technique, recovery speed. A beaten press opens a real window.
- [ ] 16. Routes with sharper edges: breaks by route running, stems that sell, sit down in zone, run away from man, and a scramble drill when the QB leaves the pocket.
- Stretch: rubs and picks that stay legal.

## DU. Your defender (`sim/human.ts` hooks, `src/game/defense_controls.ts`)
- [ ] 17. Rush the passer yourself: moves on the d-pad, timed off his hands, with a counter.
- [ ] 18. Play the ball: swat or pick, strafe in coverage, and a hit stick that rewards timing and punishes a miss. TK owns the tackle result; you own the control.
- Stretch: switch to the man nearest the ball in one tap while it is in the air.

## AN. Contact animation (`src/game/motion_pick.ts`, `src/client/game/contact.ts`; clips in 3D_engine `kits/football`)
- [ ] 19. Tackles that look like tackles: wrap and drag, big hit, ankle trip, gang tackle and pile, with hands on the body and no sliding. Check `docs/CATALOG.md` first; missing clips are built in 3D_engine.
- [ ] 20. Blocks and sheds: hands inside, drive, shed, pancake, with feet planted.
- Stretch: get-ups and short reactions after the whistle.

## MO. Movement animation (locomotion, QB and catch clips; 3D_engine `kits/football/motion`)
- [ ] 21. Weight in the run: lean into cuts, plant steps, deceleration, and stride matched to speed so feet don't skate.
- [ ] 22. QB and receivers: drop, hitch, set and throw from the platform he is on; catches at the right height, toe taps, tuck and turn upfield.
- Stretch: head and eyes track the ball.

## PB. New plays (`config/plays.ts`, `config/playbook.ts`: your own new file of plays)
- [ ] 23. RPO and read option: one key defender, a clear cue, give, keep or throw with the controls that exist.
- [ ] 24. Screens (back, receiver, tight end) with blockers who release, and jet sweep, end-around and reverse. The engine notes say a WR carry needs a play shape: build it.
- Stretch: shot plays off play action. New plays reach quick games only while the feature is on.

## PS. At the line (`src/game/presnap*.ts`, `src/client/game/hud.ts` hooks)
- [ ] 25. Answers before the snap: hot routes, slide the protection, keep a back in, name the Mike; on defense, shift the line, press or back off, show blitz. In reach of the thumbs, nothing covering the play, and J's d-pad map (`pad_play_map.md`) unchanged.
- Stretch: a hard count that can draw a jump (WX owns the flag).

## AD. Smarter defense (`series/callers.ts` hooks, your own file)
- [ ] 26. It learns you: it reads your calls this game (concept, side, down and distance), leans toward them with a cost you can exploit, and mixes disguise and simulated pressure. Seeded and fair: it reads only what a coach could see, never your call.

## AO. Smarter offense (`series/callers.ts` hooks, your own file)
- [ ] 27. It attacks you: finds your weak man and your habits, sets a play up with an earlier one, scripts openers, runs a real two-minute drill, and takes its shots at sensible times. Same fairness rule.

## KI. Kicking you play (`series/specialTeams.ts` hooks, new screen files)
- [ ] 28. A kick meter for field goals, tries and punts (aim, power, wind) with the ball flight drawn, using the engine's own ranges so an average press equals today's odds. Then punt and kick returns you run with real blockers.

## WX. Conditions (new files)
- [ ] 29. Weather, stamina and flags: rain, snow, wind and heat change footing, grip and flight; hard work tires a man across a drive; holding, offside, false start and pass interference called from what happened, never at random, with accept or decline. Three PRs, each its own switch inside your slot. Rare enough not to annoy.

## AU. Sound and impact (`src/game/sound.ts`, `src/client/game/audio.ts`)
- [ ] 30. Everything you feel: pads, cadence, a crowd that swells with down, distance and a big play, a few frames of hold and a small camera kick on a big hit, haptics where the device has them. Off switches kept. Synthesized or already licensed sound only.

## PF. Smoothness (supports every item)
- [ ] Measure frame time and hitches from the picker through the whistle on a phone-size view with all features on; fix the worst first. No stall before the snap or after the whistle (J, 2026-12-18). Report numbers as measured headless, never as phone numbers.
- [ ] Input to response: count ticks and frames from touch to visible motion; remove any that aren't needed.

## TQ. Balance and exploits (supports every item)
- [ ] Baseline now: AI-v-AI box score and a scripted person on today's `main`. Then each feature alone, then all together. Targets come from `docs/decisions/run_realism_test.md` and the tune files; any other target needs a named source. Send each lane its numbers in its PR.
- [ ] Hunt money plays: search plays, inputs and defenses for anything that wins too often; report with a seed. Tune a feature's own config with its lane, never an engine default.

## IN. One build of everything (supports every item)
- [ ] From 21:15 on, keep branch `in-all_features`: main plus every lane branch that passes typecheck and its tests, conflicts resolved with the lane's meaning kept. Never merged to main.
- [ ] After every few arrivals, play it headless in quick play, a franchise game, a rep, Oklahoma Run and defense, at 390x844 and 844x390. Send each bug to its lane as a PR comment.
- [ ] Build J's test page from it, published as a **private** Claude artifact: split files at relative paths, not one file. The title has the commit; Next gameplay starts on in that build only. First one by 22:15, last one after the final merges. Say plainly what is in it and not on main.

## PT. Game-day presentation (in the game only)
- [ ] Between plays that keep the rhythm: a quick replay after a big play (skippable, and never delaying the hurry-up), a drive summary, a down marker and a key-matchup card. Reuse `replay_reel.ts` and `camera_presets.ts`. J's fixed gameplay camera does not change.
