# What defenses see (new system, off)

Part of the new way of learning ([new_learning.md](new_learning.md)). Lane ND's parts, each its own switch.

**All three are off by default inside `new` (2027-01-01): none showed that it helps.** The bar, written down first: points allowed a game lower by more than twice the error. Half the defenses of a league had the part and half didn't, then swapped; four aged leagues; the second row on main at `ed90e1ae`, where defenses act harder on what they know (`weigh`, #866; before #867), from leagues that had one summer on `new` behind them.

| Points allowed a game | Borrow | Fade | Personnel |
|---|---|---|---|
| The first runs | -0.29 ± 0.26 (48 seasons) | -0.20 ± 0.21 (24) | -0.43 ± 0.54 (24) |
| With `weigh`, 24 seasons each | -0.71 ± 0.63 | -0.45 ± 0.47 | +0.59 ± 0.32 |
| All together | -0.43 ± 0.27 | -0.33 ± 0.25 | +0.08 ± 0.32 |

"24 seasons" is 12 seasons of a league, each played twice with the halves swapped. The errors take a league's seasons as separate tries; counted by league they are wider still (personnel, all together: about ± 0.5), so no answer changes. "All together" adds runs of different builds. Each part was tried with the other two on; all three off together, which is what `new` now is, was not measured against them.

Borrowing and fading lean the right way, by about a third to half a point, and may be worth another look if a tighter test comes along. Seeing personnel leans the wrong way, if any. Each can still be turned on for a league by its setting (`learning: { system: 'new', fade: { enabled: true } }`); no screen does it.

## A thin matchup borrows from plays like it (`borrow`, 2026-12-31, `src/league/learning/borrow.ts`)

- **Before:** a call with little film against a play was taken to do what it does to the average play. A play seen three times was defended like any other.
- **Now** it starts from what the play makes, plus what the call does to plays: to every play, then to this kind of play (`play_kinds.ts`), then to this kind from the same backs, tight ends and receivers. Each step is believed by how much film it has. The matchup's own film is added after, as before.
- **Over the play's own average.** What a call does is measured against what each play usually makes. Otherwise a call that happened to meet the good plays is blamed for them, and a good play makes every call tried on it look worse than the calls nobody has tried. Borrowing raw film by kind, the first try, was no better than classic for that reason (worse in some leagues).
- **With the matrix:** a play the summer's tries cover goes by them, laid over the same two averages in place of the call's raw one (`usualOf`). Plays drawn up since borrow.
- Only the staff's own film is read: it borrows nothing it hasn't seen.

### What was measured

Two 12-team leagues aged 7 seasons (seeds 21, 22) to set the numbers, two more (23, 24) to score them. The truth: each league's 30 most-run plays against all 33 calls, 160 snaps a matchup. The film: made from that truth plus luck, as much as the league has or a sixth of it, and the league's real film. EPA a snap the chosen calls allow, less classic's:

| | Real film | Made, the league's | Made, a sixth |
|---|---|---|---|
| Set on (21, 22) | -0.008, -0.004 | -0.004, -0.001 | -0.015, -0.002 |
| Scored on (23, 24) | -0.010, -0.012 | -0.003, -0.003 | -0.010, -0.032 |

Over the matrix's tries, the two averages did better than the call's raw one in 10 of 12 such cells (by up to 0.012; one of the 10 is a tie in all but name; worse in 2, by up to 0.004).

**In leagues it doesn't show.** Half the defenses with it, half without, then swapped, matrix off, each team on its own film: 4 leagues, 24 seasons. Points allowed a game +0.04 ± 0.37, EPA a snap -0.001 ± 0.006. It is nearer the truth, but that doesn't show in games: a gain of 0.01 a snap is about half a point a game, too small for 24 seasons to see. It will not stop scoring from climbing by itself.

The same with the matrix on (24 more seasons): -0.62 ± 0.34 points a game, -0.005 ± 0.006 EPA a snap. It leans the right way and still isn't shown.

## Last year's calls fade (`fade`, 2026-12-31, `src/league/learning/fade.ts`)

- **Before:** what a defense expects of an opponent was last season's snaps, whole, plus this season's. A team runs about 65 snaps a game, so its old habits outweighed its new ones most of the year.
- **Now** last season is worth at most 50 snaps, shared out as he called them. Before his first game it is still all there is. After one game it is under half of what a defense expects.
- A defense that learns slowly counts his new snaps for less, so last year holds longer; at speed Off nothing fades.

### What was measured

- **Guessing a team's next game** from what came before, in 4 leagues (seeds 21 to 24), 2 seasons each, 864 team games. The miss is the squared gap between the shares expected and the shares he then called, added up over his plays: classic 0.065, this season alone 0.039, last season worth 25, 50, 75, 100 or 150 snaps: 0.035, 0.035, 0.036, 0.037, 0.041. In every league 50 is at or near the best, and the same by how surprising each call was. Fading it in other shapes (halved at so many snaps) did no better. The same leagues set the number and score it; the curve is flat enough round 50 for that not to matter much.
- **In leagues it leans the right way and isn't shown.** Half the defenses with it, half without, then swapped: 24 seasons. Points allowed a game -0.20 ± 0.21, EPA a snap -0.003 ± 0.005.

## The package goes by the men shown (`personnel`, 2026-12-31, `src/league/learning/personnel.ts`)

- **Before:** which package answers an offense was learned by its wide receivers and the distance. One back and two looked the same.
- **Now** it is learned by backs, tight ends and receivers ("2-1-2") and the distance, as its own film (`pkgmen@…`). Classic's film of the same choice is still kept. The coordinator's map is where every staff starts, and nothing is written down about which package answers which men: personnel is something a defense learns from, never a fixed response.
- Each group of men starts with no film of its own, so a league's first weeks with it lean on the coordinator's map again.

### What was measured

- **In leagues it isn't shown.** Half the defenses with it, half without, then swapped: 24 seasons, points allowed a game -0.43 ± 0.54, EPA a snap -0.009 ± 0.009, and the leagues disagree (+1.2, +0.5, -1.3, -2.1).
- **Nor is it nearer the truth, as far as could be told.** Each league's 45 most-run plays against all three packages, 120 snaps each: for most groups of men the packages are within luck of each other, and nothing says backs and ends change the answer beyond what the receivers already say. Nearly all snaps come from one back, one end and three receivers, where old and new are almost the same.
- It was built because J decided defenses should see personnel; the switch is there. It should matter more in a league whose offenses really do change their men; that is untested.

## How much of practice comes true in games (2027-01-01)

Asked while looking for why the matrix tells calls apart so little. Four leagues aged on classic, each league's 30 most-run plays against all 33 calls, 160 snaps a matchup, then two more seasons played and the same matchups read off the games' own film (about 15,000 snaps a league).

- **Calls really do differ:** against one play, by about 0.3 EPA a snap (one standard deviation, luck taken out); against the whole mix of plays, by 0.15 to 0.21. At the time the summer's table held 0.09 to 0.15 of that 0.3.
- **Looser pooling hardly helps.** A summer has too few snaps for it: halving or quartering every doubt left the table as far from the truth, and the calls it led to on thin film allowed only 0.002 to 0.009 EPA a snap less at a quarter. What did a little was a part for a play against a coverage (the matrix has it since #867).
- **More snaps on the plays run most help about as little.** 1,350 more, on the ten plays run most, led to calls that allow about 0.005 EPA a snap less on thin film, whether spread over every call or spent in rounds on the calls the estimate likes best. With no film at all the rounds did better (0.02 to 0.05 less, against 0.01 to 0.03). Not built.
- **About half of it comes true.** Where practice had a call 0.10 better than another against the same play, games had it 0.04 to 0.055 better (0.55, 0.39, 0.48 and 0.51 in the four leagues, each ± 0.04). Practicing the plays fully polished, or well known, or only on 1st and 10, brought it no closer in the two leagues tried (10 plays, 12 calls). What takes the other half is not known.
