/**
 * A formation as the legality rules read it: who lines up where at the snap, his jersey number, whether he reported a
 * change of eligibility, and whether he goes out for a pass. Coordinates are the field from the ball: x yards toward
 * the offense's right, y yards downfield (0 = on the line, negative = the backfield). Pure data.
 */
export interface Pt { x: number; y: number }

/** Who plays the spot (the depth chart's position group). */
export type LegalRole = 'QB' | 'OL' | 'WR' | 'TE' | 'RB';

export interface LinedUp {
  /** Stable key for highlighting: `qb`, `ol0`…`ol4` (left to right as placed), `m0`…`m4` (the five others). */
  key: string;
  /** His name in messages ("WR 2", "LT", "the QB"). */
  label: string;
  role: LegalRole;
  /** Jersey number, 0–99. */
  number: number;
  /** Reported a change of eligibility to the referee before the snap. */
  reported: boolean;
  at: Pt;
  /** Goes out for a pass (a route, or one of the QB's reads). */
  catches: boolean;
  /** Moving at the snap: his direction (x across, y downfield). Absent: set. */
  motion?: Pt;
  /** Takes the snap (the QB, or the back on a direct snap). */
  takesSnap?: boolean;
  /** Carries the ball on a run (a designed carrier, or the first back). */
  carries?: boolean;
}

export interface FormationView {
  kind: 'pass' | 'run';
  men: LinedUp[];
}

/** One broken rule: which rule, why in plain words, and who it's about (keys of `LinedUp`). */
export interface Violation {
  rule: string;
  text: string;
  players: string[];
  /** A limit of the game's engine, not a rule of football: no rule set turns it off. */
  engine?: true;
}
