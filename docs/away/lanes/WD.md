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

## Questions for J
