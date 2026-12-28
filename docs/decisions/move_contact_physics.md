# A move at contact, and the tackle under it (2026-12-27, 28)

**Since then ([moves_one_rule](moves_one_rule.md)):** a move starts from every way the tackle fails, not only the plain miss, and the stiff-arm gains from the side; the numbers below are from before that.

Why this was looked at: with carriers choosing by expected points (`moves.ai.ev`, [carrier_by_expected_points](carrier_by_expected_points.md)) an honest chooser moved at nearly every contact: 114 moves a game against 25, 77 broken tackles against 41. A move was nearly free. Underneath that, with no move at all a tackler's try failed 27% of the time against football's 12 to 13%. This file is the diagnosis of both, the mechanisms changed, and what is left.

- **One switch**, engine `moves.contact`, **ships off**, to go on in the same re-pin as `moves.ai.ev`. Off, every game is bit for bit what it was (the LONG pins, 21 of 21). **No number is tuned in it**: an earlier pass had one calibration (`baseShift`), now removed.
- **The tackle** (every tackle, move or none): a man who has run the carrier down from behind has him; a clip reads where the man's run is taking him, not that he has just come into reach.
- **The move**: one contest (the man who held a move has him); a juke takes its time; speed counts for the man it belongs to; a man is beaten when it happens and back by his own legs; and a move's odds start from how often this tackler misses this carrier anyway.
- **Where it lands, 48 league games, both switches on:** 18.3 broken tackles a game (football: about 14; everything off: 41.0), 28.2 moves, 33.9 points, 3.18 yards a carry. With the switch alone: 15.1 broken tackles a game.
- **Not right yet, said plainly:** the chooser's table does not predict on a league it never saw (predicted +0.0048 points a decision, measured −0.0023 ± 0.0030); yards a carry and points are under football once tackling is right; nine unedited tests fail with both switches on. All below.

## The diagnosis, per contact (switch off)

Forked league games (`test/league/move_ev_measure.ts`): at every point where an engine carrier decides on a closing tackler, the snap is replayed on the same seed with no move and with each kind forced. 40 games played with `moves.ai.ev` off (7,750 decisions with the carrier recovered) and 40 with it on (7,711): the same picture in both, the first shown.

**With no move**, the man he decided on makes the tackle on 40% of these snaps, and his try is missed, clipped off or broken on 14% (the rest: somebody else gets there, or the carrier is out of bounds or in). So of the tries that man gets, **26% fail** (14 of 54). A tackle of some man is broken on 27% of the snaps before the whistle.

**A move sent beats its man 35 to 42% of the time**: juke 42%, spin 35%, stiff-arm 40%, truck 41%, hurdle 39%.

**A move that is held changes almost nothing** (the same snaps with the move and without):

| held move | the man makes the tackle: with it / no move | his try is broken anyway: with it / no move | yards from there: with it / no move | points: with it / no move |
| --- | --- | --- | --- | --- |
| juke | 40% / 49% | 13% / 20% | 4.95 / 5.07 | 0.457 / 0.476 |
| spin | 60% / 52% | 13% / 22% | 3.55 / 4.82 | 0.269 / 0.444 |
| stiff-arm | 56% / 51% | 15% / 19% | 4.35 / 4.77 | 0.304 / 0.362 |
| truck | 59% / 51% | 13% / 20% | 4.14 / 4.98 | 0.260 / 0.366 |
| hurdle | 57% / 53% | 15% / 23% | 4.07 / 4.82 | 0.317 / 0.456 |

**Where the 40% comes from** (`moveChance`): the move's base (0.40 to 0.50) + 0.1 × how square the man is − 0.01 × closing speed + the carrier's ratings − the tackler's tackling and awareness (and the two bodies, for the truck and the stiff-arm), then × how well it was timed. One roll when the move starts, and a beaten man is out of the play for 0.9 to 2.4 seconds from that moment. Measured, it barely moved with the things it should depend on, and some went the wrong way:

| a move sent, beats its man | juke | spin | stiff-arm | truck | hurdle |
| --- | --- | --- | --- | --- | --- |
| contact under 100 ms away when he decides | 28% | 40% | 45% | 45% | 26% |
| 200 to 350 ms | 43% | 38% | 44% | 48% | 50% |
| the man behind him (running him down) | 34% | 35% | 55% | 47% | 23% |
| the man square in front | 46% | 36% | 34% | 41% | 47% |
| closing at under 4 yd/s | 32% | 34% | 50% | 44% | 20% |
| closing at 11 yd/s and over | 42% | 36% | 41% | 47% | 49% |

A juke pressed with the man a tenth of a second away still beat him 28% of the time; a back ran over a man who was chasing him from behind 47% of the time.

## Against real football

The anchors (seasons and definitions differ between them, so they are a mark to stand near, not a pin):

- Backs force a missed tackle about once in 6.6 carries on average, 0.15 a carry; the best once in 2.9, 0.34 (PFF, "Running Back Breakdown: Forcing Missed Tackles", pff.com/news/running-back-breakdown-forcing-missed-tackles). The 2021 leader 0.310 an attempt, good backs about 0.20 (PFF, pff.com/news/nfl-most-elusive-running-backs-2021-season).
- A team misses about 11.9 to 13% of its tackle tries (nfl.com's 2024 tackling-metrics ranking; an si.com piece on the Giants), about 7.2 a team a game (an si.com piece on the Packers), 14 a game for both.
- **The engine with every switch off: 41 broken tackles a game over 96 touches, 0.43 a touch; 26% of a tackler's tries fail before any move.** Two to three times real football before any chooser.

## The tackle with no move: what fails, and why

Every tackle try in 24 league games (everything off) was recorded with who, where and how it ended (a scratch copy of the engine that writes each try down; the engine's rolls untouched). 182 tries a game. 71 are by a man still in a run block reaching out (89% fail; they are not counted as broken tackles and are left alone). **108 are by a free man, and 27.4% of those fail** (29.6 a game). On a carrier making no move, per 100 free tries:

| how it failed | per 100 tries | |
| --- | --- | --- |
| the roll itself, a wrap | 11.0 | from behind the chance is × 0.7 by the angle alone |
| a clip (`next.bc.stumble.glance`: "would have held, only clips him") | 9.6 | likelier at the end of his reach and from behind |
| a dive that only trips him | 1.9 | |
| run through by a power back (`next.st`) | 1.7 | |
| a dive that misses | 1.5 | |
| a hold torn out of (`next.tk.grip`) | 0.8 | |
| a big hit that whiffs | 0.7 | |

By where the tackler is against the carrier's run (+1 square in front, −1 straight behind), the same tries:

| | tries a game | fail |
| --- | --- | --- |
| straight behind (under −0.5) | 21.6 | 36.8% |
| behind his shoulder (−0.5 to 0) | 25.7 | 30.8% |
| ahead of his shoulder (0 to 0.5) | 11.2 | 21.6% |
| in front (0.5 and over) | 25.0 | 17.9% |
| **in front, a wrap ("good position")** | 20.5 | **13.6%** |

By the rest: the tackler's position barely matters (linemen 25%, linebackers 26%, corners 30%, safeties 28%); the tackling rating not at all in league play (27.1% under 60, 28.5% from 60 up); nobody else within 3 yards 33%, three or more 17%; the tackler 20 to 60 lb lighter 32%, 20 to 60 heavier 23%.

**What is far above football is not the tackle in good position (13.6%, the sourced rate): it is that 57 of 100 tries come from beside or behind the carrier and a third or more of those fail.** Two mechanisms, each "in football this, in the engine that":

**A man who has run him down has him.** In football a faster man who catches a carrier from behind tackles him: the carrier cannot see him, brace or dodge. The tries from behind that fail are the other kind, an arm thrown out as the carrier runs away. In the engine both are one thing: a tackle from behind is scaled toward 0.7 and clips nearly twice as often, by the angle alone, so the worst tackle there is belongs to the man who has just outrun the ball. In these tries the tackler's median speed is 8.9 yd/s and the carrier's 7.4: mostly he is gaining. In the one-on-one drill a corner chasing the average back down from straight behind failed 72% of the time. On: both from-behind costs count only by as much as the carrier is getting away from him (`pullingAway`: the share of the carrier's speed away from the man that the man's own run does not make up; 0 for a man gaining, 1 for a man standing as the carrier runs off). No new number.

**Where his run takes him, not where he first touched.** In football a clipped tackle is a man reaching, getting a hand on a carrier who is going past the end of his arms. In the engine a try is rolled the tick the carrier first comes inside the man's reach, so every try is made at the end of his arms (the middle try is at 0.92 of his reach) whatever is about to happen, and the clip is keyed to exactly that: a linebacker running straight through a back clips him as often as one the back is slipping past. On: the clip reads how close the man's run will bring him if both keep their lines (`passYds`), never more than where he is now. A man running through the carrier does not clip him; one the carrier is slipping past at arm's length can. No new number.

**With both, and nothing else changed** (24 league games, the old chooser):

| | off | on |
| --- | --- | --- |
| free tries that fail | 27.4% | 16.1% |
| ... no move | 27.3% | 16.5% |
| ... straight behind / behind his shoulder / ahead of it / in front | 36.8 / 30.8 / 21.6 / 17.9% | 21.9 / 16.9 / 10.5 / 14.4% |
| ... in front, a wrap | 13.6% | 9.8% |
| failed free tries a game | 29.6 | 15.6 |
| broken tackles a game (the box score) | 40.0 | 15.4 |

**No level was set.** The instruction allowed one calibration to put an average tackler in good position on an average back at the sourced 12 to 13%. It was not needed: in the drill below, tries from in front fail 8.6% for the average linebacker, 22.4% for the average corner, 9.2% for a lineman and 9.3% for a safety on the average back, 12.3% in the league's mix of tacklers; in league games 16% of all free tries fail and 15 to 16 a game, against football's 12 to 13% and 14.

**The spread** (the drill, tries from in front, dives left out; first try fails):

| | |
| --- | --- |
| the average back on a linebacker with tackling 40 / 60 / 80 / 99 | 20.1 / 17.3 / 8.6 / 6.5% |
| on a corner with tackling 40 / 60 / 80 / 99 | 28.2 / 20.0 / 9.4 / 7.1% |
| a 185 / 212 / 240 / 260 lb back on the average linebacker | 7.8 / 8.6 / 10.6 / 12.8% |
| a 185 / 212 / 240 / 260 lb back on the average corner | 16.9 / 22.4 / 28.2 / 30.6% |
| the back's elusiveness 50 / 70 / 85 / 99, on the average linebacker | 6.5 / 6.5 / 8.6 / 15.8% |
| the back's strength 50 / 70 / 85 / 99, on the average linebacker | 7.9 / 9.4 / 10.8 / 13.7% |

About 140 tries a row for the linebacker and 85 for the corner, so a figure is good to about ±3 points. The tackling rating does its work against a back who is hard to tackle; against a neutral carrier the chance is at its ceiling (0.97) from a rating of about 60 up, which is why it does not show in league play (where the tackling ratings on the field run 30 to 70). That ceiling was left: it is its own piece.

## The move: the mechanisms

Each is "in football this happens, in the engine it did not".

**1. One contest.** In football a move is how the runner contests the tackle. If the man is not fooled, he has a runner who has given up his line. In the engine the move was an extra contest in front of the ordinary one: when the man won it, the tackle was then rolled again from scratch, and a juke's hop took the carrier out of his reach besides. On: the man who held the move goes with the hop, and his tackle holds while the carrier is exposed.

**2. A move takes time.** A juke is a 1.75-yard hop that takes a quarter of a second, and its odds did not know it. On: the juke's chance is times the share of the hop made when the man arrives (`hopShare`: the hop's own shape). The carrier's estimate counts it too (`planShare`).

**3. Speed counts for the man it belongs to.** In the engine the carrier's speed helped his truck and stiff-arm whichever way he was running, and the tackler's own speed was nowhere. On: each man's speed is the share of his top speed he carries at the other (`into`), weighed by the one number the engine already had (`body.moves.momentum`): in a collision the carrier's is for him and the tackler's against him; in a move that gets out of the way the tackler's is for the carrier. `perClosingYdsPerS` is not read.

**4. Beaten when it happens, back by his own legs.** In the engine a beaten man was out from the moment the move started, for the move's fixed time. On: his time out is counted from when the two meet (he is stunned from the move until then as well); a man knocked down or shoved off is out for the move's `beatMs` from the hit; a man got around is out for as long as his own acceleration takes to kill the speed he had when the move was made, and never less than any missed tackle.

**5. A move starts from the tackle it is made against.** In football a move is the runner's try at making *this* man miss, and how often it works starts from how often this man misses this runner anyway: a sure tackler square on a light back is hard to shake, a corner on a 250 lb back is not. In the engine every move started from its own fixed base (0.40 to 0.50) whoever the two men were, so with the tackle put right a move beat its man three times as often as doing nothing did, and the earlier pass needed a tuned shift (−0.34) to hold it down, which flattened the truck. On: the move's base is not read. Its chance starts from 1 − the tackle's own chance for these two men (`tackleChance`: tackling, strength, elusiveness, the two bodies), and the move's own terms (its ratings, the angle, the two weights for a collision, each man's speed, its timing) are what it adds or takes away. No number is set for it, and `baseShift` is gone.

## The drill

`test/league/move_drill_measure.ts`: one carrier, one tackler, nobody else, under the league's engine settings. The tackler starts 2.5 to 6 yards off (where the league's carriers decide: contact 0.38 s away in the middle, 0.76 s at the high tenth), up to 75 degrees off the carrier's heading, on a course to cut him off. The men are read off a generated league (seed 4242): the average of its 64 starting backs (212 lb, agility 83, elusiveness 78, strength 62, jumping 83) against each position's average starter, mixed as the league's decisions are (linebacker 44%, corner 25%, lineman 17%, safety 14%). Scored as the sources count: did the first man to reach him miss. 300 tries a position; a figure is good to about ±0.02.

Two things about the drill changed in this pass and both moved its numbers, so the earlier figures (no move 0.44 to 0.45) are not comparable: the tackler used to start 6 to 10 yards off, which gave the carrier time to run away from him, so most of its tries were tail chases (79% of a corner's), and the engine's from-behind tackle made those fail. With the start where the league decides, off: no move 0.34; on: 0.20.

| first try missed (got away) | no move | juke | spin | stiff-arm | truck | hurdle |
| --- | --- | --- | --- | --- | --- | --- |
| switch off | 0.34 (0.23) | 0.86 (0.78) | 0.72 (0.63) | 0.54 (0.46) | 0.55 (0.47) | 0.74 (0.64) |
| on | 0.20 (0.11) | 0.28 (0.22) | 0.35 (0.28) | 0.09 (0.08) | 0.12 (0.11) | 0.36 (0.30) |

On, by body and rating (first try missed):

| | no move | juke | spin | stiff-arm | truck | hurdle |
| --- | --- | --- | --- | --- | --- | --- |
| 185 / 212 / 240 lb, the average back's ratings | 0.17 / 0.20 / 0.23 | 0.27 / 0.28 / 0.28 | 0.33 / 0.35 / 0.36 | 0.07 / 0.09 / 0.09 | 0.09 / 0.12 / 0.18 | 0.35 / 0.36 / 0.37 |
| the rating that carries it at 50 / 70 / 85 / 99 | | 0.07 / 0.18 / 0.32 / 0.45 | 0.07 / 0.22 / 0.41 / 0.58 | 0.07 / 0.10 / 0.14 / 0.18 | 0.10 / 0.15 / 0.20 / 0.27 | 0.20 / 0.30 / 0.37 / 0.42 |
| the league's best back / the 10th of 64 / the median / the worst | 0.35 (best) | 0.50 / 0.36 / 0.26 / 0.12 | 0.66 / 0.46 / 0.33 / 0.14 | 0.25 / 0.08 / 0.08 / 0.09 | 0.38 / 0.18 / 0.12 / 0.12 | 0.59 / 0.44 / 0.35 / 0.24 |

(Ratings: agility and elusiveness together for the juke and the spin, strength for the stiff-arm and the truck, jumping for the hurdle.)

**Against the anchors.** The sources count missed tackles forced a carry, about 0.15 for an average back and 0.31 to 0.34 for the best; a touch in the league draws about one free tackle try, so a try is close to a carry. In this open-field drill the average back makes the first man miss 0.20 of the time doing nothing and 0.28 to 0.36 with a move that suits him; **the league's best back (229 lb, agility and elusiveness 99) 0.35 doing nothing**, and 0.50 to 0.66 with a move. In league games, where most contact is not one on one in the open, 16% of free tries fail. The average is a little over the source and the best is on it doing nothing and over it with a move. Nothing was set to bring these closer.

**The truck and the stiff-arm now go by the two bodies and strength**: nothing for the average back (212 lb, strength 62) against a 241 lb linebacker (0.05), 0.31 for him against a corner; 0.12 to 0.18 across 185 to 240 lb; 0.10 to 0.27 across strength; the best back 0.38. They are no longer flat, and they are low for an ordinary back. The stiff-arm is the weakest move in the engine for everyone but the strongest backs.

## The spin

In football a spin is for a man who has squared up and committed, with contact made or about to be: the move for when there is no time or room left for a cut.

- **What the engine gives it**: it is made at the hit (window 0 to 350 ms, where the juke's is 150 to 500), a juke needs its quarter second and a spin does not, and a man coming fast is easier to spin off (mechanism 3). In the drill it now beats a juke for the average back (0.35 against 0.28). In league forks it is worth less than no move on average (−0.047 points a decision) and engine carriers spin about once a game.
- **What the engine has and its carriers ignore**: a carrier wrapped by one man can still spin, truck or stiff-arm at a quarter of the odds (`next.tk.grip.moves`). A person can; an engine-run carrier decides on a man once, before contact, and never fights a hold with a move. Not built here.

## The table under it (`moves.ai.ev.contact`), and that it does not predict

**Superseded 2026-12-28 by [chooser_reach](chooser_reach.md):** the carrier now decides late and on a man who will reach him, `EvCell.miss` / `perMiss` are removed, the table is re-measured and predicts on an unseen league, and the hurdle needs a man coming in. What follows is the record of the table as it was.

Twelve cells a kind, measured as the first table was, with the switch on: rounds to settle, then 120 games of league seed 4242 (21,792 decisions, 20,436 recovered).

One thing was added to the model: **what a held move costs depends on how often this man would have missed anyway** (`EvCell.miss`, `EvMeasured.perMiss`: the slope of a held move's cost on the tackler's own miss chance, measured within cells; 0.53 to 0.94 points per unit). The first table has neither field and is read as before. The slopes moved a good deal between rounds (the spin's from −0.07 to 0.79), so they are not well pinned.

**Checked on 120 games of another league (seed 2027) that the fit never saw: choosing by the table was predicted to be worth +0.0048 points a decision and measured −0.0023 ± 0.0030; on the 24% of decisions where it moves, predicted +0.020 and measured −0.009 ± 0.013.** Both are a little over two standard errors apart. Before the held-cost term it was +0.0082 against +0.0005 ± 0.0032: the term did not close the gap. **The requirement that the chooser predict out of sample is not met.**

What the forks say about why (20,436 decisions on league 4242):

- **The carrier's odds are right.** Where he puts a juke at 0.30 to 0.45 it beats its man 29% of the time it is sent, a truck 30%, a hurdle 28%, a spin 32%.
- **A move sent is worth less than no move on average, every kind**: juke −0.029, spin −0.048, stiff-arm −0.032, truck −0.039, hurdle −0.029 points a decision (± 0.006). Only at the top of the odds is it worth something: where the carrier's odds are 0.45 and over, hurdle +0.042, spin +0.034, truck +0.001, juke −0.012 (300 to 500 decisions each); stiff-arm +0.058 at 0.30 and over (102).
- **The reason is in what no move does.** With no move the man the carrier decided on makes the tackle on only 43% of these snaps; on 51% he never gets a try (the carrier runs away from him and somebody else, or nobody, makes the play); his try fails on 6%. A move that is held gives that man the tackle 56 to 72% of the time, and costs 0.10 to 0.19 points even on the snaps where, left alone, he would never have got there. A move commits the carrier to this man. The table does not know whether this man was going to reach him: its cells are the carrier's weight, help behind the man, and square on or off his line.
- So what it picks is where the cell's average says a move about breaks even, and picking the best of five noisy near-zero values reads high. A guess, not measured: a term for how likely this man is to reach him (time to contact is the strongest sign: he gets a try on 84% of snaps when contact is under 0.15 s away, 31% when it is over 0.7 s) is what the model lacks.

## What the league does (48 games, 32 teams, seed 7)

| | points | yards a carry | broken tackles | moves | juke | spin | stiff-arm | truck | hurdle |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| everything off | 39.4 | 3.62 | 41.0 | 24.6 | 6.6 | 2.3 | 3.8 | 11.5 | 0.4 |
| `moves.ai.ev` only | 51.9 | 4.47 | 77.1 | 113.7 | 61.5 | 0.3 | 39.7 | 9.3 | 2.9 |
| `moves.contact` only | 34.6 | 3.18 | 15.1 | 3.4 | 1.1 | 0.5 | 0.2 | 1.5 | 0.1 |
| both | 33.9 | 3.18 | 18.3 | 28.2 | 4.4 | 1.1 | 1.0 | 7.8 | 13.9 |

Per game, both teams. **Broken tackles: 15.1 and 18.3 a game against football's 14.**

**Yards a carry and points fall out of the real range once tackling is right: 3.18 yards a carry (football: about 4.3) and 34 points (about 45).** The broken tackles were carrying the running game. That points at blocking and run fits, which is a separate piece; nothing was done here to make it up.

By weight, both on, per 100 touches: light backs (under 205 lb) hurdle 12.2, spin 1.7 (3.14 yards a carry, 0.15 broken tackles a touch); middle hurdle 19.0, truck 12.3, juke 2.6 (3.19, 0.18); heavy (230 and over) juke 17.5, truck 6.6, spin 3.4 (3.17, 0.27). Contact only: 0.11 / 0.16 / 0.24 broken tackles a touch.

**Hurdles, both on, no rule: 13.9 a game, by jumping third 5.9 / 12.8 / 24.6 per 100 touches** (won 21 / 26 / 26%). The table rates the hurdle as the kind nearest to paying (where it is picked on the fitted league: predicted +0.016, measured +0.023), and the better jumpers use it four times as often. Fourteen hurdles a game is not football; it is what the points say under a table that does not yet predict (above), and it was not held down.

Contact only, the old chooser makes 3.4 moves a game where it made 24.6: its rule is "move when the odds are over a mark", and the odds are now under its mark nearly always. It was not retuned; `moves.ai.ev` replaces it.

### The hurdle rule (24 games each, both on)

| a hurdle is worth a point when | hurdles a game | by jumping third, per 100 touches (won) | points from the rule | points a game |
| --- | --- | --- | --- | --- |
| it is tried | 76.5 | 78.4 (12%) / 80.4 (15%) / 81.7 (23%) | 79.0 | 108.8 |
| it beats its man | 65.0 | 58.1 (15%) / 73.0 (17%) / 74.2 (23%) | 14.9 | 45.2 |

## What a person playing will feel (with the switch on)

- **Tacklers miss far less.** A defender who catches the runner from behind gets him; a tackle run straight through him is not a clip. Running away from a faster man no longer works a third of the time.
- **Every move beats its man less often, and by who the two men are.** A neutral back's moves start from how often that tackler misses him, not from 40 to 50%. In the person-control tests (ratings near neutral, cue followed): a truck beats its man 8% of the time (the test wants over 20%), a stick juke 15% (wants over 20%), a big back trucking a corner 55% (wants 65%). [truck](truck.md) says a neutral back beats a neutral safety about half the time; with this on he does not.
- **Timing matters more, and a late juke fails.** Pressed with the man already on him it has made none of its hop.
- **A move that fails gets him tackled** by that man; there is no second chance to slip him.
- **A man beaten at speed stays beaten longer; one who had slowed down is back sooner.**

## What is left, not done

- **The chooser does not predict out of sample** (above). The missing term is whether this man will reach him.
- **Yards a carry and points** are under football with tackling right: blocking and run fits.
- **The tackle chance's ceiling** (0.97, reached from a tackling rating of about 60 against a neutral carrier): the rating does nothing above it in ordinary league play.
- **Dives**: 6 a game, 64% fail (half only trip him). Not looked at.
- **The old chooser** nearly stops moving with this on alone.
- **A carrier in a hold never fights it with a move** (the spin section).
- **A second move chained onto a first** drops the first man's pending time out. Rare; not measured.
- **The recording of tackle tries** was a scratch copy; nothing of it is in the repo. A harness like the drill's would make the table above repeatable.

## Unedited tests with both switches on (scratch copy)

13 files, 145 tests: 136 pass, 9 fail, none edited. With the switches off, as shipped, the full suite passes.

- `engine/test/body.test.ts`, "the truck works better for the bigger man; a juke does not care": a juke now does care a little (0.057 where it wants exactly 0.05), because its odds start from the tackle between the two bodies. The test states the old design.
- `engine/test/counterMatrix.test.ts`: the best play against `poach` is worth 0.391 points a snap (wants 0.4).
- `engine/test/next/bc_stumble.test.ts`, two: "a snap where nothing glances or stumbles plays exactly as with it off" (the snap now plays differently) and "a tackle that glances always does" (it finds 0 glances where it wants over 2: its fixture's tackler runs straight at the carrier, which no longer clips).
- `engine/test/next_rf_fits.test.ts`: "one safety fills" (the snap it looks for is not found).
- `test/game/carrier_moves.test.ts`, three: gesture truck beats 7.8% (wants over 20%); juke 22 beats (wants over 30); stick juke 15% (wants over 20%).
- `test/game/truck.test.ts`: a big back trucking a corner wins 55% (wants 65%).
- `engine/test/boxScore.test.ts` and `test/game/difficulty.test.ts` pass. On an earlier head two difficulty cases failed; the trace: over 6 seeds of 300 snaps, neighbouring easy levels differ by 1.3 to 1.6 times the spread between seeds, so a crossing on one seed is the sample. Measured spread; that it is sampling and not a mechanism is an inference.

These are for the owner to re-set or not when the switch goes on. None was touched.

## After the independent review of #543 (2026-12-28)

Fixed, all behind the switch but the first:

- **Off was not off to the last bit of arithmetic.** `moveChance` added its terms in another order for the truck and the stiff-arm (at most 1.1e-16 apart; no pin moved). Off adds them in the old order again.
- **A certain tackle was certain through a block and beyond his arms.** A man who held a move and was then picked up by a blocker still tackled every time, and a dive from beyond his reach held for certain. Now only a free man with the carrier inside his arms has him, and he does not leave his feet from further off (he was not fooled: he runs through the tackle) unless the carrier is getting away from him; in 24 games 27 of 297 such tackles were the wrong kind.
- **A juke's hop dragged a blocked man off his blocker.** Now he goes where the block takes him.

True and left, for the re-pin to weigh:

- **"Tackle force" (the sandbox's tackle dial) reaches the moves too**, because a move starts from how often this man misses: at 0.6 the example juke goes from 0.26 to 0.64 and the truck from 0.07 to 0.45. Easier to break a tackle is easier to beat a man.
- **A person's defender**: he is carried with the hop he held, without an input; his own hit or dive button does not ask whether he already has the carrier (`du_ball.ts`, `human.ts`), so by the code a pressed hit can miss where standing there cannot.
- **The screen** (fixed the same day, [moves_one_rule](moves_one_rule.md)): the move cue counts a juke's hop, and a beaten man lies down for his real time out.
- **Kick returns run on it**, with little effect (24 to 25 yard kickoffs, 10 yard punts either way).

