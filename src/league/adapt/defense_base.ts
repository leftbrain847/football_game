/**
 * The defenses every staff knows on opening day: the defense's side of the standard playbook (`baseBook`, ./program.ts).
 * Each is a whole defense: the men on the field, how the front lines up, who rushes, and the coverage behind them.
 * Data only: nothing here says when one is good, and what a staff makes of them is up to its film (./defense_evo.ts).
 *
 * Shape: `design` is a `DefenseDesign` (./defense_design.ts) with a `packageId` and its own `call`, drawn for an offense
 * strong to the right (it is turned over for one strong to the left), id `def.base.<name>`, `rev` 0. Give a spot or a
 * job only to the men the defense moves; `null` leaves him where the package and the coverage put him.
 */
import type { DefenseDesign, DefenseMan } from './defense_design';

export interface BaseDefense {
  design: DefenseDesign;
  /** What it is, in a coach's words (one line). */
  note: string;
}

/** Eleven men, with the ones named (by seat, the package's order: linemen, linebackers, corners, safeties) moved or given a job. */
export const elevenWith = (moved: Readonly<Record<number, Partial<DefenseMan>>> = {}): DefenseMan[] =>
  Array.from({ length: 11 }, (_, i) => ({ at: moved[i]?.at ?? null, duty: moved[i]?.duty ?? null }));

const base = (id: string, name: string, note: string, packageId: string, coverage: NonNullable<DefenseDesign['call']>['coverage'], blitzers: number, men = elevenWith()): BaseDefense =>
  ({ design: { v: 1, id: `def.base.${id}`, name, rev: 0, packageId, call: { coverage, blitzers }, men }, note });

export const BASE_DEFENSES: readonly BaseDefense[] = [
  base('43_cover3', '4-3 Cover 3', 'Four rush, three deep, four under.', 'base43', 'cover3', 0),
  base('43_run_blitz', '4-3 Run Blitz', 'A safety in the box and the front in the gaps at the snap, man behind it.', 'base43', 'runBlitz', 0),
  base('nickel_cover2', 'Nickel Cover 2', 'Four rush, two deep, five under.', 'nickel', 'zone', 0),
  base('nickel_cover1_blitz', 'Nickel Cover 1 Blitz', 'A linebacker comes, man behind him with one free safety.', 'nickel', 'cover1', 1),
  base('dime_quarters', 'Dime Quarters', 'Four rush, four deep.', 'dime', 'quarters', 0),
  base('dime_tampa', 'Dime Tampa 2', 'Two deep, and the linebacker runs the middle between them.', 'dime', 'tampa', 0),
];
