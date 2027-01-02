# The core plays with learned men, watched (2027-01-02, main at 51d1d4597)

Two questions, for the six passes, the inside run and the toss: does each man do the job the play gives him, and is it the play J would recognize? Points alone can't say: a back who ran round the whole play once scored better than one who ran it.

Measured with `tools/learned/watch_plays.ts` on the minds the play test loads, everyone on full assignment, 150 snaps of each play against each defense, the same snaps at every stage, ratings drawn at random. Passes without the lines on 1st and 10; runs with only the lines and 4 yards to gain. **One seed of training.** Numbers only: how it looks on a phone is in lane RK's and RP's logs.

## Does learning show?

**Offense learned, today's defense: yes on passes, half on runs.**

| Practice | Six passes, yards a snap, zone / man | Never thrown, zone / man | Inside run made it | Toss made it |
|---|---|---|---|---|
| Empty | 0.0 / 0.0 | 100 / 100% | 0% | 0% |
| 100 | 1.0 / 2.6 | 82 / 63% | 24% | 29% |
| 1,000 | 5.9 / 4.4 | 11 / 12% | 35% | 42% |
| 5,000 | 5.4 / 3.8 | 0 / 1% | 33% | 34% |
| 20,000 | 8.4 / 7.4 | 3 / 6% | 15% | 28% |
| Today's AI | 12.4 / 9.5 | 0 / 0% | 77% | 83% |

**Defense learned, today's offense: the big step is from empty to 1,000,** then it stops. Passes, yards a snap given up, zone / man: empty 50.0 / 48.5, 100 reps 24.4 / 23.4, 1,000 19.9 / 19.5, 5,000 19.9 / 21.7, 20,000 19.7 / 21.1. Today's defense gives up 12.4 / 9.5.

**All 22, offense at 20,000 against today's defense: runs go nowhere,** 0 yards a snap on both, where today's AI gains 7 to 10.

## Is it the play?

- **Receivers: yes.** Between 0.4 and 4 yards from their spot when due, mostly 1 to 3. They run straight at it, so corners get rounded off. That is J's rule: the job is a goal, never how.
- **The passer: no.** He looks for a man past the line to gain. On stick at 20,000 the right wide man gets 117 of 141 throws and the tight end 4. Asking him to reach each man's own spot instead was tried without new training: it spread the ball and cost points, so it isn't in. He would have to practice it.
- **Zone defenders: no.** They are 7 to 8 yards from the middle of their area 2 seconds in; today's AI is 3 to 5. Nothing they see says where it is. The screen says so.
- **The back: on the inside run, yes** (crosses 2.5 yards right of the ball, drawn at 2). On the toss he turns up inside, at 3.3; today's back crosses at 5.4. He isn't told his gap.

A second training round, where defenders see their area and the back is paid for his own gap, was being built when this was written.

## Again

```
npx esbuild tools/learned/watch_plays.ts --bundle --platform=node --format=esm --alias:3d_engine=./vendor/3d_engine --outfile=dist/watch_plays.mjs
MEN=offense node dist/watch_plays.mjs 150 line no_lines,lines     # one side learned, today's AI on the other; leave MEN out for everyone
```
