/** A number and what it counts, the same everywhere: one "try", two "tries". Pure. */

/** "1 tackle", "1,204 tackles", "2 tries" (`countOf(2, 'try', 'tries')`). Yards can be one short of zero: "-1 yd". */
export const countOf = (n: number, one: string, many = `${one}s`): string => `${n.toLocaleString('en-US')} ${Math.abs(n) === 1 ? one : many}`;
