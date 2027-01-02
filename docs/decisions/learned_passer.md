# Passer v distance and pressure (learned drill)

2027-01-02, away run, lane R4. One of the six matchups in [learned_matchups.md](learned_matchups.md); off in the live game (`learned.lab`). Code: `src/game/learned/drills/passer.ts` (who, where, what it pays), `passer_mind.ts` (what each man sees and can do).

- **The goals:** the passer completes it to his man at or past the line to gain; the rusher gets to him with the ball still in his hand. Goals 1, 4, 10, 15 and 20 yards.
- **What the passer can do:** hold it, slide either way, step up, back up, lob it, throw with touch, fire it, throw it away. The three throws differ only in speed (55%, 75% and 100% of his arm) and in the engine's touch or bullet. Every throw is led to where his man's route takes him, as any person's throw is.
- **What the rusher can do:** stand, go straight at him, cut him off, keep to his own side, come round the far side, dive.
- **Where the pressure comes from:** the rusher is held up at the line for a time nobody is told (up to 60% of the clock; in 1 rep of 4, the whole rep, which is how 7 on 7 looks). The passer also has a clock he can see, 1.75 to 5.5 seconds, longer for longer throws.
- **Not learning here:** the receiver runs one of five routes that break just past the line, and the man on him plays today's man coverage. That matchup is its own drill. The lineman who held the rusher stands aside.
- **When it ends:** a catch (running after it is another matchup), an incompletion, a pick, a sack, or out of time, which counts as a sack where he stands.
- **What he sees:** the rusher, his own feet, the clock, his man and his route, where a ball thrown now would meet him, and who is nearest to that spot. The rusher is not shown the receiver, the man on him or the clock.
- **In a play with more receivers** he looks at each man in turn with the same mind and takes the best option of all (`lookAround`).
