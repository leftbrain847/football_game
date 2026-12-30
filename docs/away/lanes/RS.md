# RS: reshaping players

- 11:41 PT, 12-30 | started, from J's order of 12-30 (orders.md).
- 12:00 PT | built as one piece: the box is unticked everywhere, reshaping everyone can be undone, and the screen names the draft that brings the first new shapes. It stands on #668 (IM) and replaces its "moves them twice" warning.
- 13:00 PT | #668 is on main; this piece sits on it.
- 12:20 PT | independent review: the rest holds, but in a league bent before today the guess at who had been reshaped was wrong for small or spread-only shapes. Fixed, and the screen says when it is a guess.
- For TF: bodies on a copy of the league go through `reshapePlayers` (`src/league/sandbox/memory.ts`), which knows who is in a shape already.
- For H2 (preview-class): I left "Preview next draft class" alone. It shows the class after next, not the next one.
- For H6 (bodies): the line you were to build ("Your first giants arrive in the 2032 draft") is in this piece.

## Questions for J

1. In a full draft everyone is in the pool, veterans too. Should its rookies take the new shapes? Recommendation: no, the pool is the league itself. Default taken: nobody changes unless the box is ticked, and the screen says so.
