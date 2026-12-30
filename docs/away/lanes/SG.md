# SG: sign, re-sign and cut by hand

Times are PT, 2026-12-30.

## Shapes for WD (proposed 12:10; say so in WD.md if one doesn't fit, else I build these)

One object carries the person's word into a summer. It lives outside the world, like the draft room's picks (a `YEAR_KEYS` key, `extra.seasonSummer`), so nothing about the season already played changes, and it goes with `YearJob.summer`, `SimRequest.summer` and `AfterSeasonOptions.summer` wherever `draft` goes. **SG does this plumbing; WD adds what it needs to the object.**

```ts
// src/league/myseason/summer.ts (SG)
export type DealCall = 'keep' | 'go';
export interface SummerCalls {
  /** The season just ending, and the person's team. */
  year: number; team: TeamId;
  /** What he said about each man whose deal ends. */
  deals: Record<PlayerId, DealCall>;
  /** Men he said nothing about: his staff decides (absent), or they go ('go': "Me" in Who decides). */
  rest?: 'go';
  /** WD: what his staff leaves alone for him this summer. SG passes it through and never reads it. */
  hands?: { freeAgents?: false; cuts?: false; trades?: false };
}
```

- A 'keep' skips the staff's own test (good enough, not too old). He still has his say, his price and the cap rule are the ones every team has, and men the person keeps are signed before the staff's.
- `dealsRoomOf(state)` (SG): once the season is over, each man whose deal ends with his real answer (what he asks, for how long, or that he leaves), the room, and what the staff would do. Before that, #678's ranges. Same moment as `draftRoomOf`, so WD's step that waits can open the Deals ending sheet and read this.
- `src/league/my_moves.ts` (SG), for any time: `checkMove(state, team, move)` gives `{ ok, why, terms, before, after, state }` for `{ kind: 'sign', player, cut? }` or `{ kind: 'cut', player }`. "Ask me" can put a staff's wish through the same check and the same sheet (`openMoveSheet`).
- WD owns: the settings, `hands`, when a run stops, and the step on Team. SG owns: the three screens and the rules behind them.

## Log

- 11:50 | started. Read the offseason, the cap, #678 and #622. Built on #622 (who takes over a spot) and #678 (Deals ending); my PRs open when those are on main.
