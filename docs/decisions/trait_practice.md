# Teams practice a rule change

- **J, 2026-12-28:** "How can we construct a scenario to let teams fully test rule changes/ physics etc? We could give them what changed so they know what to look for in practice." On snaps: 500, twice, trusting what shows both times. On words: a move "that caused" a broken tackle. On the test: a house rule on a small league, looked at after 5, 7 and 10 seasons, a meaningful change by any of them is a pass.

## Why film was not enough
Game film shows an 8-team league 20 to 25 backs, each different in everything at once. Under a rule paying 3 points for a hurdle, seven seasons of film never put jumping past 2.1 standard errors at RB (the bar is about 2.8), in either of two leagues. Practice does not count men, it counts snaps.

## What practice does (`src/league/trait_practice.ts`)
- Before a season, an adaptive league with house rules plays practice games under them, its staffs calling their own books (about 60% passes, 40% runs).
- Every scrimmage snap is replayed as a pair from one seed: at each position on each side every attribute is moved a step up or down by a coin (20 rating points, 4 in, 30 lb), and the second replay has every coin the other way. A snap the rules ruled on gets three pairs, counted as one snap.
- What is compared is only what the rules did: the finished play valued as ruled, less the same finished play valued with no house rules. The noise of football cancels.
- Two separate runs, 1,000 snaps each the first season under a rule and 500 each after (more, to 2,000, until the rule has paid 80 times). A trait is trusted when both runs show it the same way (2 standard errors each) and together they clear 4. Seasons under the same rules add up (0.8 a year).
- Beside the attributes, the man as a whole (his overall's ratings together) is one more line: a position whose better men earn the points weighs more in position value.
- No rule is named in the code, and no trait. The staffs are told what changed, never what to look for.

## Where it goes
`LeagueWorld.traits`, worked out and saved with the season's start like the expected-points start (the "Learning the rules" step). `UsageModel.attrPoints` adds the points, at each team's trust and at most 10, so the draft, free agency, re-signing, cuts, trades and depth charts all read them. A league with no house rules practices nothing and is unchanged.

A point of EPA a snap is worth 185 overall points at QB, 127 at RB, 300 elsewhere (the film's ceiling): 1 over what a point of overall is worth in the standard game, measured on 17,280 pairs in two 32-team leagues.

## What you are told (2026-12-30)
From the hidden parts list ("You see a progress bar, never the answer"). After practice Team shows a card, "What teams found", until dismissed; it comes back only when they find something else. The whole list stays under Design › Rules, on House rules and on Physics. Each line is a trait practice trusts and what 10 rating points, 2 inches or 20 lb of it moves a man's overall by, at your own staff's trust in film (`src/league/usage/found.ts`). When practice trusts nothing it says so.

## Measured (8-team leagues, 2-minute quarters)
- Why 1,000 and not 500 the first season: over five leagues at 500 twice, a hurdle rule put jumping at 5.0, 3.2, 3.0, 5.3 and 2.9 together. Over twelve such practices (3,300 position-traits) nothing without a football reason passed 3.8. One has since, at 1,000 twice (a quarterback's run blocking, hurdle rule): a fluke now and then gets through.
- **How soon a hurdle rule is learned** (2026-12-29; 3 points for a hurdle that caused a broken tackle; twelve 8-team leagues, seeds 1 to 12, each simmed season by season). Leagues whose practice trusted jumping at RB that season:

  | Season | 1 | 2 | 3 | 4 | 5 |
  | --- | --- | --- | --- | --- | --- |
  | of 12 | 5 | 10 | 10 | 11 | 10 |

  So it is a coin toss in the first season (4 of 12 in another twelve, by lane HB) and mostly settled by the second. One league first trusted it in season 4 and lost it again in season 5 (z 3.9, just under the bar); one never did (z 2.3 to 2.7 every season). Along the way practice also trusted tackling at CB or LB (three leagues) and jumping at WR (one), which have a football reason, and ball security at QB once, for one season, which has none. No bar was changed.
- Jukes: elusiveness and agility at RB, and tackling at LB. Trucks: strength and weight at RB, strength and weight at LB and CB. Hurdles: jumping at RB, tackling at LB and CB.
- Drafts, 3 points a play, against the same league with no rule: jukes, the backs who fit best about 8 picks earlier (four seasons); trucks, 8 earlier for the best and 8 later for the worst (five seasons), starting backs from 211 to 224 lb; hurdles, 2 earlier and 4 later (three seasons). At 1 point: trucks 3 picks, hurdles no clear change.
- Sacks, deep catches and catches by a position are found slowly: no one trait matters much to them.
- Cost here, two leagues at once: 2 to 3 minutes the first season under a rule, under a minute each after. Every 100 snaps, a rule that would miss 80 payments by the cap even if it has been unlucky so far is given up on, so what it rewards is not learned: one that never pays goes after 300 snaps, in seconds; interceptions (about 2 payments in 100 snaps) usually go later. The first version gave up on the pace of the first 100 snaps alone, and a review found it dropped touchdowns and scrambles 1 time in 10. Not timed on a phone.
- A snap no rule can touch is not replayed (2026-12-30, `noRuleCanMatch` in `engine/src/rules/custom.ts`): a rule about third down on first down, or about a designed run on a pass, is worth nothing however the play goes. Same answer to the last digit over 16 rule and league pairs; practice takes 0 to 55% less, most for rules about a down, a place on the field or a run. Rules that could match anywhere (a juke) take as long as before.

## Not covered
The rulebook outside house rules, and the size of the field. Changes to the physics are [practiced by another comparison](physics_practice.md).

## A move that caused a broken tackle
"A hurdle" and "a broken tackle" are read separately, so a held hurdle and someone else's miss paid too. The condition `moveBeat` holds only when the move beat the man it was aimed at; an engine-run carrier choosing by expected points reads it that way.
