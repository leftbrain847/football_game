# Orders (2027-01-02 run)

## J's calls
- 04:32 ET: "I want to wake up tmw to all 6 matchups being built with 2 player test and a full play test available for UAT where I can switch learning & assignments from off to full and various spots in between for any player."
- 04:33 ET: "Passing can train 7v7 if faster"
- 04:38 ET: "Yes but to clarify - I want all That done by tmw - you all matchups etc built. Check your plan for Holes and merge 948. I'll be back Around 11am" (#948 only)
- 05:04 ET: "all 6 matchups, the 6 pass plays and 2 runs are all in scope and k want all Trained and ready for me to demo All levels of training and assignment tmw - personnel adjusted if available ."
- 05:10 ET: "Pass plays can test without lines, run plays can test with only lines and bask carriers" (ball carriers)
- 05:12 ET: "That's just to get things started though, full plates will need to take over eventually." (full plays)
- 05:12 ET: "the guiding principle is that simplicity and consistency win out in tonight's build. All decisions must be explainable and always covered by the same couple through ways"

## Orders
- 05:28 ET | RF | R2, R3 and R5 all need the same small change: `inputs`, `hold`, `start`, `extra`, `mine` and `RepDriver.inputs` return `StepInput[]` (RC's orders), and `extra` also runs on live ticks before the minds take over. R5 has it done on `r5-at_ball`: take it. Then R3's two asks (marks on the field, words for a goal's chip), if small.
- 05:28 ET | RC, RF | You two hold the door for seven lanes. Open your PRs now with what works; polish later in a second one. Merge order: RC, then RF, then RT, then the drills as they are ready.
- 05:28 ET | R1, R2, R3, R4, R5 | You are on RC's and RF's branches: keep building there and train there. Open your PR once both are on main, with main merged in.
- 05:28 ET | all | One class drives the men in a play test: RT's `src/game/learned/full/team.ts`. RS writes the screen against it. Nobody writes a second.
- 05:16 ET | all | **Simple and the same everywhere beats clever.** Every man in every drill and play decides one way: he sees, he puts a worth on each thing his body can do, he takes the best. He learns one way: his job or EPA pays him, and he moves his numbers toward what happened. One mind design, one coach, one set of stages, one panel, all from RF's base. No special case for a position, no second learner, no hand-written rule about what to choose. Every choice can be read on the panel in plain words. If your matchup seems to need its own way, don't build it: write why under "For the guide" and take the simple version.
- 05:16 ET | RP, RS, RT, RD | The small play tests come first, but build them as the full play with men left out, never as a separate kind of play, so all 22 can take over without a rewrite.
- 05:12 ET | RP, RS, RT, RF, RD | The play test is two smaller tests, per J's 05:10 call. **Passes: no lines** (7 on 7, a clock on the passer). **Runs: only the two lines and the ball carrier** (the passer just hands off or tosses; no receivers, no secondary). Build, train and show these first, both dials on every man in them. All 22 together comes after, if there is time.
- 05:12 ET | R1, RF | For the runs, a linebacker level is a switch, off at first: lines and the carrier are J's ask.
- 05:12 ET | R2, R4 | Pass rush isn't in the 7 on 7 test, so your two-man drills are where J sees it. Get them playable and trained; a full rush behind a line comes later.
- 05:06 ET | all | J's 05:04 call is the definition of done for 11:00: six matchups, six pass plays and two runs, **trained**, at every learning stage and every assignment setting, in the drills and in the full play. A drill that plays but ships without trained stages is not done. `learned.lab` only keeps it out of the public game; it is no reason to leave anything out.
- 05:06 ET | RP | The two runs are one inside run (inside zone) and one outside toss, off the core look. They come before power or outside zone. Then other personnel (trips, 10, 12), if the core is done.
- 05:06 ET | R1, R2, R3, R4, R5 | Train your own matchup on your own machine as soon as it plays: both men, every goal, every assignment setting, all stages to 20,000, three seeds. Hand RT the stage files in the format RT sets. Don't wait for RT to train it for you.
- 05:06 ET | RT | Set the stage-file format and the resumable trainer first (by 06:15), since five lanes need them. You train Oklahoma, then the men together on the eight core plays, passes at 7 on 7 first, starting from their drill minds.
- 05:06 ET | RS | Every man on all eight plays gets both dials at every setting. If a man has no trained mind for what he is doing at that moment, say so on the screen; never quietly use today's AI in its place.
- 05:00 ET | all | Start at the top of your lane. Push your branch early: others read it.

## Takeovers

## Released
