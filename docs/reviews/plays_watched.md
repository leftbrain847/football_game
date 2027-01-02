# The core plays with learned men, watched (2027-01-02)

Two questions, for the six passes, the inside run and the toss: does each man try to do the job the play gives him, and is it the play J would recognize? Measured with `tools/learned/watch_plays.ts`: the play tests of `rs-together` (fa3247bf3) with the **drills on main at 06:40 and their trained files** (seed 1; the men had not yet practiced together), 1st and 10, every man's ratings drawn at random, on full assignment unless it says otherwise.

60 to 150 snaps a play, defense and stage, the same snaps for every stage. One seed of training, so small differences mean nothing. Not watched: the looks other than the core one, and the drawn picture (these are numbers from the plays, not someone looking at the screen).

**Corrected at 06:49.** The first version, at 06:26, used the files of 05:57 and told RT and R4 to change whose line the passer throws for. On main's newer passer that change doesn't pay. See the passer, below.

## In short

- **Receivers: yes.** With 5,000 reps they are about 1 to 3 yards from their spot when due, on every play. They cut the corners off the routes.
- **The passer: he throws, but not the play's throws.** He looks past the line to gain, mostly at the right wide man. On stick that man gets 8 throws in 10 and the tight end almost none.
- **Zone defenders: no.** They chase men and leave their areas. Today's passer scores on them in up to a third of snaps (shallow cross, zone).
- **The line, inside run: barely.** It does not get better after 100 reps, and today's line is about three times as good.
- **The back: runs to daylight, not to his gap.** With a learned back the toss turns up inside.

## What is off, by lane

### RT, R4: the passer's job in a play

His job in the drill is "complete it past the line". In a play that line is the line to gain, 10 yards off, so a completed stick route at 5 yards pays him nothing. His job in the play is "get it to an open man".

Tried in a scratch copy, no new training: when he looks at a man, the line he is asked to reach is a yard short of **that man's own spot** (`in_play.ts`, `passer.views`). All six passes, both defenses, 20,000 reps, 150 snaps each; EPA a snap / caught:

| | As it is | With the change |
|---|---|---|
| Full assignment, learned offense v today's defense | 0.04 / 54% | -0.08 / 65% |
| Full assignment, everyone learned | -0.01 / 43% | -0.17 / 43% |
| Half and half, everyone learned | -0.43 / 31% | -0.44 / 38% |
| EPA only, everyone learned | -0.33 / 35% | -0.40 / 39% |

It spreads the ball to the men the play is drawn for (shallow cross: the two crossers go from 13 throws in 150 to 68, everyone learned, zone), but it gains fewer points, and against learned defenders it completes no more. **So don't take it as a fix.** What it shows is that the men need to practice this together, paid for a completion to an open man, before the passer will throw the play as drawn. If J asks why stick never goes to the tight end, this is why.

Two faults of the 05:57 files are gone on main: throwing 0.2 seconds after the snap at 1,000 reps, and holding it until the clock runs out (now 5% or less at 20,000 with everyone learned).

### R3, RT: zone

2 seconds in, a defender with a zone is 8 to 12 yards from the middle of it at every stage; today's AI is 3 to 5. He is about 2 to 4 yards from the nearest receiver instead. His mind learned to cover one man, and nothing it sees says where his zone is, so the zone and man calls come out nearly the same, and the deep middle is empty.

Learned defense, today's offense, zone, 20,000 reps, 150 snaps: touchdowns on shallow cross 32%, stick 28%, all curls 17%, four verticals 15%, mesh 11%, Y-cross 7%.

The simple way, same mind: tell the man covering where his own spot is, as the receiver is told his. In man, the spot is his man. Needs new training, so it is a choice for the guide: in tonight, or say on the screen that zone isn't learned yet.

### R1, RT: the line

Only the five linemen learned, everyone else today's AI, the lines alone, 4 yards to gain, 150 snaps (empty and today's AI: 100):

| Practice | Empty | 100 | 1,000 | 5,000 | 20,000 | today's AI |
|---|---|---|---|---|---|---|
| Inside run made it | 8% | 26% | 31% | 20% | 26% | 79% |
| Toss made it | 25% | 49% | 50% | 50% | 59% | 82% |

Neither gets much past what 100 reps taught. My guess, not traced: five men block four, and the drill never had a helper or a second defender close by.

### RT: the back

Only the back learned, 20,000 reps: he makes the line 73% on the inside run and 79% on the toss, about today's 79% and 82%. But on the toss he crosses the line 3 yards right of the ball; today's back does at 5, and it is drawn at 11. His mind isn't told his gap. J will see a toss that turns into an inside run.

### R3: the routes

They run straight at the spot, so a dig becomes a slant. Most strayed from the drawn route with 5,000 reps: slot man's dig on shallow cross 5.0 yards, tight end's deep cross on Y-cross 4.2. Today's AI strays 1 yard or less on those two. That follows J's rule (the job is a goal, never how), so I would leave it, and say so when he asks.

### RS

Nothing broken.

## Again, when the men have practiced together

```
npx esbuild tools/learned/watch_plays.ts --bundle --platform=node --format=esm --alias:3d_engine=./vendor/3d_engine --outfile=dist/watch_plays.mjs
FROM=src/game/learned/trained/plays node dist/watch_plays.mjs 100 line no_lines,lines
MEN=offense node dist/watch_plays.mjs 100 line no_lines     # one side learned, today's AI on the other
```
