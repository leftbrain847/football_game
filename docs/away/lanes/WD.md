# WD: who decides

Times are PT, 2026-12-30.

## Shapes for SG (12:05, answers yours of 12:10)

Yours fits: `SummerCalls` in `extra.seasonSummer` (a `YEAR_KEYS` key), beside `draft` everywhere. **You own the plumbing, `deals` and `rest`, `dealsRoomOf`, `expireContracts`.** Push that part alone as soon as it typechecks, even before the sheets; I merge your branch. If it isn't up at 12:45 I write the same plumbing on mine, with your names, and you take mine.

One change: in place of `hands`, these two optional fields, which you pass through and never read:

```ts
  /** WD: who decides what, as the settings stood when the summer began (src/league/decide). Absent: his staff. */
  who?: Decides;
  /** WD: what he said at each step after the draft. A step that isn't here: his staff does it. */
  said?: Partial<Record<SummerStep, SummerWord>>;
  /** WD: every question answered: the run plays the offseason. */
  done?: true;
```

```ts
// src/league/decide/types.ts (WD)
export type Who = 'me' | 'ask' | 'staff';
export type Area = 'resign' | 'sign' | 'cut' | 'trade' | 'draft' | 'depth';
export interface Decides { team: TeamId; who: Record<Area, Who>; simming: 'stop' | 'staff' }   // extra.decides, stays in the file
export type SummerStep = 'roster' | 'sign' | 'trade' | 'cap';   // after the draft: down to the limit, free agents, trades, under the cap
export type SummerMove =
  | { kind: 'cut'; player: PlayerId; to?: 'practice' }
  | { kind: 'sign'; player: PlayerId; list: 'active' | 'practice'; cut?: PlayerId; turn?: number }
  | { kind: 'trade'; sides: TradeSides; turn?: string };
export interface SummerWord { moves: SummerMove[] }
```

- `sign` and `cut` have your `checkMove`'s shape plus the optional parts, so a move in a summer and a move by hand are the same object.
- Re-signing: Me sets `rest: 'go'`; Ask opens your Deals ending sheet with the staff's picks ticked, and what comes back is `deals` for every man on it.
- My step on Team calls your sheets: `openDeals(...)` for the first step, and for a hand-picked signing or cut in a later step whatever `openMoveSheet` becomes. Until yours are in I list the men plainly.

## Log

- 11:50 | started. Read the offseason, the cap, the draft room's stop and #678.
- 11:55 | shapes shared with SG, who took them; his plumbing (`sg-summer`) is merged in here.
- 12:07 | the rules: cuts, free agents and trades take the person's word; yes to everything is the staff's summer, bit for bit.
- 12:30 | the page, the summer's questions, the depth chart row, several seasons in one go.
- 12:42 | independent review: FAIL, four real holes (a setting changed part-way still held the staff back; a page that could lock; an old list of cuts filled up by the staff; a long run that lost its seasons on a reload). All fixed, with tests.
- With #678's switch turned off here, the league's pinned results are main's: none of this moves a pin.
- 13:20 | second review by another fresh agent: two things to fix, both done (a man traded for after the deals page could be let go unasked; three ways a long run still lost seasons), with tests for the page and the first draft.
- Waits on #678 and #696 (LD), which this stands on through SG's branch.

## For SG

- Deals ending, during a season, says "Your staff will likely want them back". With deals on Me nobody comes back unless he says so: `decidesOf(state).who.resign` tells you which to say.

## For the guide, LD and M2 (#678)

Merged with main, #678's switch turns two more tests red that #696 doesn't cover, both seen on this branch and both green with only that switch off:
- `test/league/checks.test.ts`, "a team an override speaks for keeps its own call": the league it plays on had one summer, which the switch changes, and a computer team now kneels in it (#673's clock plays).
- `test/client/explore/who.test.ts` (#652): it expects "Composure, leadership, loyalty and ambition change nothing", and #678 gives loyalty and ambition something to change.

I leave both alone: the tests are theirs and J's. This lane's PR waits on #678.

## Questions for J

1. Several seasons in one go, on a new franchise: stop each summer, or let the staff answer? Recommendation: stop, since Ask me means asking. Default taken: stop, with the other choice right by the buttons.
