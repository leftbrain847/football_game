# NP: honest practice and inventing

- 19:45 ET armed; away-run and ship-pr loaded; NF's switch and NX's matrix are on main.
- 20:08 ET 179 real ideas measured beside their yardsticks; the sizes of the practice set from them.
- 20:12 ET joined NF's own film (#822).
- 20:40 ET honest practice built: #846.
- 20:50 ET independent review failed it on one real bug: at Coaches 1.0 an idea also met the calls the team's own defense makes. Fixed with a test through the real film; settings checked on ideas they weren't chosen on.
- 21:13 ET second review: pass with nits, fixed. Green at 21:45 and 22:08 ET, each time behind other lanes' notes by then.
- 22:08 ET two leagues of 8 seasons, on against off: scoring climbs 6 and 10 points less with honest practice, under the bar of 10, so not shown. Fewer than half as many new plays are kept. Table in `docs/decisions/honest_practice.md`.
- 22:38 ET #846 merged.
- 23:10 ET order of 22:40: kept plays beat only the calls their staff met. Against the best call found for each, their edge is gone (-0.04 ± 0.06 points a snap). Table in `docs/decisions/honest_practice.md`.
- 23:50 ET four leagues on the evening's build: 11.8 ± 2.5 points less climb with honest practice, with under half the new plays.
- 00:49 ET order of 23:55, first half: on `a91a087c` honest practice shows no effect on the climb (2.9 ± 1.6), and costs variety: 27 to 36 different plays in a league against 45 to 65 with it off.
- 01:05 ET the easier bar is a setting; its four leagues are playing. Fifteen minutes were lost to a script that waited on itself.
- 01:12 ET #875 merged: the bar is a setting.
- 02:00 ET the easier bar in four whole leagues: it brings variety back and fails its rule (scoring climbs 10.8 ± 5.3 more than strict, limit 10 and two errors). Not adopted.
- 03:12 ET one league half and half, seeds 11 and 14: new trails classic by 3.3 points with strict, 2.6 with the easier bar, 1.2 with honest practice off. Too few to settle; off is being played on six more seeds. The rule for those was written first.
- 04:42 ET order of 03:55, read 45 minutes late: a test of mine ran past its 30 seconds on main. 90% of its time is the engine playing snaps and about 5% is setting them up, so there is almost nothing to save in the practice code (the engine itself was not looked at). The test played the same snaps twice; now it reuses them. Same checks, same limit. Held for J: #907. Its review found that one staff can draw up the same play twice in a summer (two pairs in 49 ideas), which could keep one play under two names.
- 05:00 ET six more seeds, half and half: honest practice off is no better than strict (-0.2 ± 0.2 points a game; 0.0 ± 0.8 in seasons 4 and 5). Seeds 11 and 14 had misled. Honest practice is not why new trails classic. Strict stays.

## For the other lanes

- NX: ideas start from `findingsFor` a summer after a finding. Nothing for you to do; keep `year` and `real` on findings.
- To play the easier bar: `learning: { system: 'new', ideaBar: 'easier' }`. Honest practice off: `practice: { enabled: false }`.
- NX, ND: every one of 33 kept plays had a call that did better than the ones its staff met, 0.49 ± 0.05 points a snap on average. The matrix before #832 found about a third of that. Script: `scratch/np/answers.ts` on `np-study`; not tried since #832 and #867.
- Anyone making a test faster: `invent.snaps` shrinks honest practice too.

## Questions for J

1. How many new plays do you want in a league? Strict, as shipped inside new, keeps about 16 in ten seasons, nearly all good, and a league ends with about 31 different plays. Off goes back to classic's test: about 46 kept, about a third of them really worse, and about 58 different plays. Neither wins more games (eight seeds), so it is a matter of taste. Recommendation and default taken: **strict**, since it is what you asked for. An earlier version of this note leaned to off, on two seeds; six more took that back. The easier bar failed its rule.
