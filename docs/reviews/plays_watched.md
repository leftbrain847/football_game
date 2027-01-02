# The core plays with learned men, watched (2027-01-02)

Two questions, for the six passes, the inside run and the toss: does each man try to do the job the play gives him, and is it the play J would recognize? Measured with `tools/learned/watch_plays.ts` on `rs-together` (fa3247bf3), with the **drills' own trained files** (seed 1; the men had not yet practiced together), everyone on full assignment, 1st and 10, every man's ratings drawn at random.

60 to 120 snaps a play, defense and stage, the same snaps for every stage. One seed of training, so small differences mean nothing. Not watched: the looks other than the core one, the settings between EPA only and full, and the drawn picture (these are numbers from the plays, not someone looking at the screen).

## In short

- **Receivers: yes.** With 5,000 reps they are about 1 to 3 yards from their spot when due, on every play. They cut the corners off the routes.
- **The passer: no.** He only throws to a man past the line to gain. On stick and all curls he lets the short men go and often holds it until the clock runs out. One line fixes most of it, below.
- **Zone defenders: no.** They chase men and leave their areas. Today's passer scores on them in up to a third of snaps.
- **The line, inside run: barely.** It does not get better after 100 reps, and today's line is more than twice as good.
- **The back: runs to daylight, not to his gap.** With a learned back the toss turns up inside.

## What is off, by lane

### RT, R4: the passer's job in a play

His job in the drill is "complete it past the line". In a play that line is the line to gain, 10 yards off, so a completed stick route at 5 yards pays him nothing. His job in the play is "get it to an open man".

Tried in a scratch copy, no new training: when he looks at a man, the line he is asked to reach is a yard short of **that man's own spot**. In `in_play.ts`, `passer.views`:

```ts
views: (p, sit) => canCatch(p.s).map((target) => ({ ...sit, target, distance: Math.max(1, Math.round(p.jobs[target]!.spot!.y - p.s.losY) - 1) }))
```

Offense on 20,000 reps against today's defense in zone, 100 snaps a play, full assignment:

| Play | Never threw, now | with the change | Caught, now | with the change | Who he throws to, now | with the change |
|---|---|---|---|---|---|---|
| Mesh | 15% | 8% | 44% | 62% | right wide 59, left wide 22 | slot 25, tight end 23, left wide 22, right wide 20 |
| Stick | 16% | 8% | 43% | 65% | right wide 66, left wide 14, tight end 3 | tight end 41, left wide 32 |
| Shallow cross | 8% | 3% | 49% | 73% | right wide 35, left wide 34, slot 23 | slot 49, tight end 22 |
| Y-cross | 3% | 7% | 65% | 54% | tight end 36, left wide 33 | left wide 31, right wide 28, slot 23 |
| Four verticals | 1% | 5% | 55% | 49% | slot 50, tight end 20 | slot 40, left wide 26 |
| All curls | 31% | 8% | 57% | 64% | left wide 29, tight end 27 | tight end 49, left wide 15 |

Mesh, stick, shallow cross and all curls turn into the plays as drawn. Y-cross and four verticals are deep already and don't gain. EPA a snap hardly moves: it is the job that changes.

Two things to settle when it goes in:
- **Pay him by the same line.** `Team` judges his job with the situation he started with, so learning together would still pay him only past the line to gain. It has to be the line of the man he threw to.
- **On EPA only, leave the real line in.** There the real first down is what matters.

With 1,000 reps he throws 0.2 seconds after the snap, to a wide man nobody has had time to get open for (more than 8 in 10 throws). The same mind waits until about 1.7 seconds when today's receivers run the routes, so a fix may be in what he sees of a learned receiver. Not traced.

### R3, RT: zone

2 seconds in, a defender with a zone is 8 to 11 yards from the middle of it at every stage; today's AI is 3 to 5. He is about 2 to 4 yards from the nearest receiver instead. His mind learned to cover one man, and nothing it sees says where his zone is, so the zone and man calls come out nearly the same, and the deep middle is empty.

Learned defense, today's offense, zone, 100 snaps: touchdowns on stick 23%, shallow cross 23%, all curls 20%, mesh 17% at 20,000 reps.

The simple way, same mind: tell the man covering where his own spot is, as the receiver is told his. In man, the spot is his man. Needs new training, so it is a choice for the guide: in tonight, or say on the screen that zone isn't learned yet.

### R1, RT: the line

Only the five linemen learned, everyone else today's AI, the lines alone, 4 yards to gain, 100 snaps:

| Practice | Empty | 100 | 1,000 | 5,000 | 20,000 | today's AI |
|---|---|---|---|---|---|---|
| Inside run made it | 8% | 33% | 36% | 30% | 31% | 79% |
| Toss made it | 25% | 40% | 51% | 58% | 65% | 82% |

So the toss learns and the inside run doesn't. My guess, not traced: on the inside run five men block four, and the drill never had a helper or a second defender close by.

### RT: the back

Only the back learned, 20,000 reps: he makes the line 73% on the inside run and 77% on the toss, about today's 79% and 82%. But on the toss he crosses the line 3 yards right of the ball; today's back does at 5, and it is drawn at 11. His mind isn't told his gap. J will see a toss that turns into an inside run.

### R3: the routes

They run straight at the spot, so a dig becomes a slant. Most strayed from the drawn route with 5,000 reps: slot man's dig on shallow cross 5.5 yards, tight end's cross on mesh 5.1. Today's AI strays about 1 yard on those two. That follows J's rule (the job is a goal, never how), so I would leave it, and say so when he asks.

### RS

Nothing broken. Worth a word on the screen: a pass the learned passer never throws ends with nothing happening. "He held it too long" would say why.

## Again, when the men have practiced together

```
npx esbuild tools/learned/watch_plays.ts --bundle --platform=node --format=esm --alias:3d_engine=./vendor/3d_engine --outfile=dist/watch_plays.mjs
FROM=src/game/learned/trained/plays node dist/watch_plays.mjs 100 line no_lines,lines
MEN=offense node dist/watch_plays.mjs 100 line no_lines     # one side learned, today's AI on the other
```
