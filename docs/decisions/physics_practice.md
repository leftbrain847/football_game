# Teams practice a physics change

- **J, 2026-12-28:** "How can we construct a scenario to let teams fully test rule changes/ physics etc? We could give them what changed so they know what to look for in practice." House rules came first ([trait practice](trait_practice.md)); this is the physics half (lane PP of the 2026-12-28 night run).

## Why it needs another comparison
A house rule scores a finished play, so one play can be scored with and without it. Physics change the play itself: there is no "same play" to score twice.

## What practice does
- The same practice as for house rules: the league's own teams, their own calls, every attribute at every position moved a step up or down by a coin and replayed the other way from the same seed.
- **Each nudged snap is played twice from one seed: under the league's physics and under the standard ones.** What is kept is the difference in what the two plays were worth (four replays a snap, not two). House rules count in neither.
- A change that does not touch a play leaves its two versions identical, so that snap adds no noise. This is what makes it affordable: the noise is only as large as the change.
- Everything after that is as for house rules, with the same bars. The nudge is wider and the snaps are twice as many (`traits.physics`, since 2026-12-29, below): 40 rating points, 6 in, 45 lb; 2,000 snaps twice the first season and 1,000 twice after, more (to 2,000) while the change has altered fewer than 80 replays, given up on early when it hardly ever will; both runs must agree (2 standard errors each) and together clear 4; seasons under the same physics add up (0.8 a year).
- **Nothing names a dial or a trait** (`src/league/physics_change.ts`). A rule is physics unless it is one of the parts around the play (`TABLE`: score, downs, clock, kicks, field, formations, house rules, which ratings and bodies exist, who calls what). So the rulebook's Contact choices (truck power, falling forward, tackler size) and how often the AI laterals are practiced too.

## Where it goes
`LeagueWorld.physicsTraits`, beside `traits`, worked out and saved with the season's start. `UsageModel.attrPoints` and position value add the two, held together to the same 10 points, so the draft, free agency, re-signing, cuts, trades and depth charts read it. A league that changed no physics practices none and is unchanged, bit for bit. A page says "Teams are practicing your physics changes: 40%" and stays alive, as for house rules.

It is under the switch practice already had (`UsageConfig.traits.enabled`, on), not a new one.

## Changes that remake every play (2026-12-29)
Top speed, traction and weight taught teams nothing in the first league tried. The guide asked for six leagues over three seasons, and the cause.

**It was not the comparison. It was too few snaps for the noise.** When every play comes out different, the luck of four plays goes into each snap: about 3 EPA, against 0.6 for a change that touches few plays. At 1,000 snaps twice and the house rules' nudge, six leagues over three seasons (54 practices) trusted three things, each in one league for one season: quarterbacks all round and quickness at WR under low traction, and speed at RB under high top speed. Read together, though, six leagues say plainly what each change rewards (below), so it was there to be found.

**What was tried**
- *Moving one attribute at a time:* the noise fell by about half to two thirds, but each attribute needs its own replays. Worse.
- *A wider nudge:* the noise grows only 4 to 12% when the men are moved twice as far, so most effects stand out further. Twice as far for ratings. For bodies one and a half: at 60 lb the effect of weight all but vanished, because the engine stops counting pounds past a cap, sooner when weight matters more. **Built.** It reads some effects low: about 30% for jumping, and by more than half for backs all round under low traction and a back's speed under high top speed, which stand out no better than before. So a man is under-credited, not over-credited. Accuracy at QB, receivers and weight gained.
- *Twice the snaps.* **Built.**

| Change, six leagues, two seasons | What six leagues together show | Leagues that trusted it, season 1 |
| --- | --- | --- |
| Traction 0.4× | accuracy at QB, by far (z 12.0; half an overall point each); then quickness at CB and speed at WR (0.16), backs and receivers all round | **5 of 6** accuracy at QB (0 of 6 before); 1 of 6 for others |
| Top speed 1.5× | backs all round (z 5.8, 0.4 of an overall point each), speed at RB (0.14), elusiveness at QB (0.2) | 1 of 6, backs all round |
| Weight 3× | weight at LB and RB (z 4.7, 4.6; 0.08 of an overall point a pound) | none |

**In plain words.** On a slick field an accurate quarterback is worth much more, and teams now learn it. Making everyone half again as fast, or weight count three times, changes who is worth having by less: 20 points of a back's speed is worth at least 3 points of overall (the old, narrower nudge said about 8 in two leagues, give or take 3), 30 lb on a linebacker about 2. Most teams will still not find these: they would need several times the snaps to clear the same bar. For weight little is lost; for backs under high top speed something may be.

**Changes that should do nothing, again:** six practices (three leagues each of everyone 0.1% faster, and quicker off the mark), 1,656 numbers in the first season. Their spread is what luck alone gives (1.02 standard errors), but one was trusted: height at RB in one league, z 4.1, gone the next season. The test that such a change teaches nothing uses this very league at 500 snaps, where it holds; at the full count it is the one that slipped. Under 3× weight the only two finds, both in league 3, have no football reason that I can give: quickness at S in season 1, weight at TE in season 2.

The nudge was chosen on these same six leagues, so 5 of 6 is not a fresh confirmation; the effect itself is not in doubt.

**A change that seldom shows** (about 1 play in 50) may be given up on before its 2,000 snaps. From 1,000 on (`traits.keepSnaps`) that season's practice still counts, so it adds up over the seasons; for one night's build it was thrown away.

**A league that practiced before this** adds the new sums to its old ones, which is sound (each carries how far the men were moved), and gets 1,000 new snaps, not 2,000.

To make these again: `LONG=1 DIALS='{"traction":0.4}' npx vitest run test/league/physics_practice_measure.test.ts`.

## Measured first, at 1,000 snaps twice and the house rules' nudge (8-team leagues, 2-minute quarters; EPA in thousandths a point, or an inch, a snap; z = standard errors, both runs together)

**Changes that should matter**

| Change | What was found | First season | By the fourth |
| --- | --- | --- | --- |
| Jumping carries every ball carrier's move (a test setting; no dial does this) | jumping at RB | league 12: z 3.6, **not trusted**; league 13: 2.9, z 5.1 | league 12: trusted in season 3, dropped just under the bar in season 4 (z 4.0); league 13: z 5.4, and jumping at WR (z 5.2) |
| Height: jump balls, 3× | height at WR | 7.6 an inch, z 7.2 | |
| Height: jump balls, 1× | height at WR | z 3.7, **not trusted** | trusted from season 2, z 5.7 |
| Tackle force 0.5× | better RBs all round, elusiveness at RB | z 3.1 to 3.7, **not trusted** in either league | league 13: both trusted (z 4.5, 4.8); league 12: all round in season 3 only |

Checked against jumping moved alone at every position (2,000 other snaps): 2.4 ± 0.4 at RB, nothing clear elsewhere. Practice said 2.0 and 2.9.

**Changes that should not**

| Change | What was found |
| --- | --- |
| Everyone 0.1% faster (three leagues, one of them for four seasons), or quicker off the mark (two leagues, four seasons each): nearly every play comes out different, nobody is worth more | nothing, in any season; the largest of about 270 numbers a practice was z 3.7 |
| Lateral toss speed (almost nobody laterals) | nothing, given up after 200 snaps |

**Misses, plainly**
- Jumping counting four times as much in the hurdle alone: not found. Moved alone over 3,000 snaps it is worth 0.6 ± 0.2, about a tenth of an overall point for each point of jumping: real perhaps, and too small to matter.
- Fumbles 5×, throw scatter 2×, loose ball to the offense 0.9, catch reach by height, weight 3×, top speed 1.5×, traction 0.4×: nothing trusted in one first season. The last three remake every play, so the noise is largest there (2.8 EPA a snap against 0.6 for a change that touches few): only a very large effect shows in one season. Whether there was something to find was not checked.
- Four seasons of practice in one league (12, the same rosters each time) did not change that for four of them. Top speed 1.5×: nothing near the bar (z 3.3 at most). Traction 0.4×: awareness at RB, z 3.9. Weight 3×: acceleration at QB, z 3.9 in season 2, then fading. Catch reach by height (three seasons): height at WR, z 3.7 in season 2, 3.5 in season 3. None was trusted.
- One likely fluke: with jump balls at 3× in a league that was simmed, height at RB was trusted in season 1 and gone in season 2.

**Drafts.** Against the same league with standard physics, each year's class the same men. Jump balls by height at 3× (league 12, six seasons, 66 receivers): the tallest third went 14 picks earlier, the shortest third 8 later, and starting receivers went from 72.3 to 73.9 in (72.3 in the other league). Jumping carrying every move (league 13, six seasons, 42 backs): practice found jumping at RB every season, but the best jumpers were **not** drafted earlier (0.1 picks later); starting backs' jumping was higher in five of six seasons, by 1.4 points on average over the six, which could be luck. One league each.

**Cost.** Four replays a snap at about 10 ms each: usually 170 to 215 seconds of one core the first season, 80 to 140 each after, with two first seasons at 270 and 310 while other work ran (it was 95 to 145, then about 40, before the snaps were doubled). The sim's workers share the games out (#582), so the wait falls with the cores a device has. House rules and physics together practice one after the other, so both are paid. Not timed on a phone.

## Known limits
- In a league that set its own wind, gravity, air or spiral, the standard side of a windy or rainy snap has still, dry air: the game's weather leaves those alone once the league sets them. So on those days the comparison is with a calm day, not with the weather a standard game would have had.
- A play that never ends (a pass at 2 yards a second) is left out of practice. If the practice game itself meets one, practice stops with an error, as any league game at such a setting can (pass speed 5 or slower, gravity near 0.02): the engine should end a play that runs out of time.

## Not covered
- The size of the field (length, width, end zones): a snap lined up on one field has no counterpart on another.
- The rest of the rulebook (downs, yards to gain, the clock, kicks).
