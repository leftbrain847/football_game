/** The men a play sends out, backs, tight ends and receivers ("1-1-3"). Loads nothing: the staffs' own file is on the way here (./personnel.ts). */
export const groupOf = (receivers: readonly string[]): string => ['RB', 'TE', 'WR'].map((r) => receivers.filter((x) => x === r).length).join('-');
