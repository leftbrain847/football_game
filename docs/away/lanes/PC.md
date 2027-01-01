# PC: player cards and coaches

- 18:08 ET, 12-31 | Armed: away-run and ship-pr loaded, push access confirmed, no orders for PC.
- 18:45 | Merged #812: a new league's made-up draft picks are one draft a year, and a full draft's pick stays on the man.
- 18:46 | #815 open, held for J: the line under his name that says where he was drafted, and as what.
- 18:58 | #819 open, held for J: kickers' and punters' numbers on Roster.
- 19:10 | Former players who coach, rebuilt on today's main and switched off. A fresh reviewer found nothing that moves with it off, and four bugs with it on; all fixed.
- 19:20 | #827 open, held for J: kicks count in league games. Every moved pin gives back its old value once the kicking entries are taken out.
- 19:38 | #823 merged (the coaches, switched off). #830 open, held for J: the switch-on.
- 20:10 | J approved #815 and #819 (19:44); both are in.
- 20:10 | #830 went red: three existing tests compare whole leagues, and the rule had put "your team" into the league itself. Your team now goes to the summer directly; those tests pass untouched.
- 20:43 | #839 merged: your team goes to the summer directly.
- 20:51 | #847 open, held for J: a saved season may be 1.2 KB bigger, for the four kicking boards. #827 stays red on that one test until it is in.
- 21:05 | #830 brought up to date, with four real seasons played with and without coaches: nothing that can be told from luck.
- 21:15 | Built on `pc-who_teaches`, to be held for J: the card says why he passes down as much as he does.

## Questions for J

1. Should former players go on to run sides and teams in your leagues? Recommend yes. In four test leagues about one in ten of those jobs is theirs after 10 years, and about one in three after 30. Coaches do grow a little more alike over the decades. Default taken: off, with the switch-on held for you.
2. Should hard work and years in the league also decide how much a man passes down, beside leadership? Built, both at 0. At a quarter each a lesson is worth 13% more and the league is no different that we could measure. Recommend yes, later: it moves a pinned result for a small effect. Default taken: 0.
3. A kicker's or coach's numbers start the day these switches go on; older seasons aren't filled in. Recommend leaving it so, and saying so on the page, as it does now.
