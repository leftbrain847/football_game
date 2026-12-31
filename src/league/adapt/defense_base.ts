/**
 * The defenses staffs know on opening day: the defense's side of the standard playbook (`baseBook`, ./program.ts).
 * Each is a whole defense: the men on the field, how the front lines up, who rushes, and the coverage behind them.
 *
 * Shape: `design` is a `DefenseDesign` (./defense_design.ts) with a `packageId` and its own `call`, drawn for an offense
 * strong to the right (it is turned over for one strong to the left), id `def.base.<name>`, `rev` 0. Give a spot or a
 * job only to the men the defense moves; `null` leaves him where the package and the coverage put him. Nobody guards a
 * man by his id: who stands there changes with the offense's formation. A run blitz names both safeties' spots: the
 * engine always rolls the same one down, so an unnamed one would not turn over with the rest. Elsewhere an unnamed man
 * plays what the engine gives him, and the engine settles a tie by his id, so some (Cover 1 Blitz's linebacker, the safety
 * in a deep middle) are the other man against an offense strong to the left.
 */
import { DEFAULT_GAME_CONFIG, type DefenseArea, type GameConfig } from '../../../engine/src';
import { defenseSeats, isDefenseLegal, type DefenseDesign, type DefenseDuty, type DefenseMan } from './defense_design';
import type { PlayKind } from './play_kinds';

/** Where a defense is meant to be called: a situation as staffs key it (`situationOf`, ./epa.ts), or one of two spots of their own. */
export const DEFENSE_MOMENTS = ['early-short', 'early-medium', 'early-long', 'late-short', 'late-medium', 'late-long', 'goalLine', 'twoMinute'] as const;
export type DefenseMoment = (typeof DEFENSE_MOMENTS)[number];

export interface BaseDefense {
  design: DefenseDesign;
  /** What it is, in a coach's words (one line). */
  note: string;
  /** What it is for: when, and against which plays. */
  answers: { when: readonly DefenseMoment[]; plays: readonly PlayKind[] };
}

type Moved = Readonly<Record<number, Partial<DefenseMan>>>;
/** Eleven men, with the ones named (by seat, the package's order: linemen, linebackers, corners, safeties) moved or given a job. */
export const elevenWith = (moved: Moved = {}): DefenseMan[] =>
  Array.from({ length: 11 }, (_, i) => ({ at: moved[i]?.at ?? null, duty: moved[i]?.duty ?? null }));

const at = (x: number, y: number, duty?: DefenseDuty): Partial<DefenseMan> => ({ at: { x, y }, ...(duty ? { duty } : {}) });
const covers = (area: string): DefenseDuty => ({ kind: 'cover', area });
const COMES: DefenseDuty = { kind: 'pressure' };

interface Draw { pkg: 'base43' | 'nickel' | 'dime'; call: NonNullable<DefenseDesign['call']>['coverage']; send?: number; men?: Moved; areas?: Record<string, DefenseArea> }
const base = (id: string, name: string, note: string, d: Draw, when: readonly DefenseMoment[], plays: readonly PlayKind[]): BaseDefense => ({
  design: { v: 1, id: `def.base.${id}`, name, rev: 0, packageId: d.pkg, call: { coverage: d.call, blitzers: d.send ?? 0 }, men: elevenWith(d.men), ...(d.areas ? { areas: d.areas } : {}) },
  note, answers: { when, plays },
});

/** A design brings its own zones, so they turn over with it: a hook zone over the ball. */
const MIDDLE: Record<string, DefenseArea> = { middle: { x: 0, y: 6, deep: false } };
const RUNS = ['runInside', 'runOutside', 'option'] as const;
export const BASE_DEFENSES: readonly BaseDefense[] = [
  base('43_cover3', '4-3 Cover 3', 'Four rush, three deep, four under.', { pkg: 'base43', call: 'cover3' }, ['early-long', 'late-long', 'twoMinute'], ['deep']),
  base('43_cover3_sky', '4-3 Cover 3 Sky', 'One safety comes down under the crossers, the other has the deep middle.', { pkg: 'base43', call: 'cover3', men: { 9: at(0, 13), 10: at(8, 5) } }, ['early-long', 'early-medium'], ['dropback']),
  base('43_run_blitz', '4-3 Run Blitz', 'A safety in the box and the front in the gaps at the snap, man behind it.', { pkg: 'base43', call: 'runBlitz', men: { 9: at(-8, 12), 10: at(3, 4) } }, ['early-medium', 'late-short'], RUNS),
  base('43_edge_blitz', '4-3 Edge Blitz', 'The run blitz with the safety outside the tight end, to turn runs back inside.', { pkg: 'base43', call: 'runBlitz', men: { 9: at(-8, 12), 10: at(8, 3.5) } }, ['early-medium', 'late-short'], ['runOutside']),
  base('43_pinch', '4-3 Pinch', 'The line squeezes the middle and the backers step up into it.', { pkg: 'base43', call: 'runBlitz', men: { 0: at(-3.2, 0), 1: at(-0.8, 0), 2: at(0.8, 0), 3: at(4.2, 0), 4: at(-3, 3), 5: at(0.5, 3), 6: at(5, 2.5), 9: at(-8, 12), 10: at(3, 4.5) } }, ['late-short'], ['runInside']),
  base('43_bear', 'Bear Front', 'Six men across the line, man behind them with one free safety.', { pkg: 'base43', call: 'cover1', men: { 0: at(-3.4, 0), 1: at(-1, 0), 2: at(1, 0), 3: at(3.4, 0), 4: at(-5.8, 1), 6: at(6.6, 1) } }, ['early-medium', 'early-long'], ['runOutside', 'screen']),
  base('goal_line', 'Goal Line', 'A man in every gap, and the backers and both safeties right behind them.', { pkg: 'base43', call: 'runBlitz', men: { 0: at(-3.2, 0), 1: at(-0.8, 0), 2: at(0.8, 0), 3: at(3.6, 0), 4: at(-3, 2.6), 5: at(1.8, 2.6), 6: at(6, 1), 9: at(-3, 5), 10: at(3.5, 4.5) } }, ['goalLine'], RUNS),
  base('nickel_cover2', 'Nickel Cover 2', 'Four rush, two deep, five under.', { pkg: 'nickel', call: 'zone' }, ['late-medium', 'late-long'], ['quick']),
  base('nickel_tampa', 'Nickel Tampa 2', 'Two deep, and a linebacker runs the middle between them.', { pkg: 'nickel', call: 'tampa' }, ['late-long', 'goalLine'], ['dropback']),
  base('nickel_trap', 'Nickel Cover 2 Trap', 'The corners squat on the flat for the quick throw.', { pkg: 'nickel', call: 'trap' }, ['early-medium', 'late-medium', 'late-short'], ['quick', 'option']),
  base('nickel_quarters', 'Nickel Quarters', 'Four deep, three under.', { pkg: 'nickel', call: 'quarters' }, ['early-medium', 'late-long'], ['playAction']),
  base('nickel_poach', 'Nickel Quarters Poach', 'Four deep, and the safeties jump whatever breaks in under them.', { pkg: 'nickel', call: 'poach' }, ['late-long', 'late-medium'], ['playAction']),
  base('nickel_sink', 'Nickel Cover 2 Sink', 'The five under drop to the sticks and let the short throw go.', { pkg: 'nickel', call: 'sink' }, ['late-long', 'late-medium'], ['dropback']),
  base('nickel_robber', 'Nickel Robber', 'Man, one safety deep, the other sitting over the middle to fill on a run.', { pkg: 'nickel', call: 'cover1', men: { 10: { duty: covers('robber') } }, areas: { robber: { x: 1, y: 9, deep: false } } }, ['early-short', 'early-long'], ['runInside', 'runOutside']),
  base('nickel_cover1_blitz', 'Nickel Cover 1 Blitz', 'A linebacker comes, man behind him with one free safety.', { pkg: 'nickel', call: 'cover1', send: 1 }, ['late-medium', 'early-short'], ['runInside', 'runOutside']),
  base('nickel_slot_fire', 'Nickel Slot Fire', 'The slot corner comes off the edge, a safety drops into the space he left, three deep behind it.', { pkg: 'nickel', call: 'cover3', men: { 8: at(-6.5, 2.5, COMES), 9: at(-8, 9, covers('slot')), 10: at(1, 13) }, areas: { slot: { x: -10, y: 6, deep: false } } }, ['early-medium', 'late-medium', 'late-long'], ['playAction']),
  base('nickel_slot_man', 'Nickel Slot Blitz', 'The slot corner comes off the edge and a safety has his man.', { pkg: 'nickel', call: 'cover1', men: { 8: at(-6.5, 2.5, COMES), 9: at(-8, 7) } }, ['early-medium', 'late-medium'], ['option', 'runOutside']),
  base('nickel_zero', 'Nickel Zero', 'Both linebackers come. Man on everyone and nobody deep.', { pkg: 'nickel', call: 'man', send: 2, men: { 4: at(-2.8, 2), 5: at(2.8, 2) } }, ['late-short', 'early-medium'], ['runInside', 'runOutside']),
  base('dime_quarters', 'Dime Quarters', 'Four rush, four deep, three under.', { pkg: 'dime', call: 'quarters' }, ['late-long', 'late-medium'], ['playAction']),
  base('dime_two_man', 'Dime 2 Man', 'Man on every receiver with two safeties over the top.', { pkg: 'dime', call: 'hybrid' }, ['late-long', 'late-medium'], ['screen', 'runInside']),
  base('dime_tampa', 'Dime Tampa 2', 'Two deep, and the linebacker runs the middle between them.', { pkg: 'dime', call: 'tampa' }, ['late-long', 'late-medium'], ['deep', 'dropback']),
  base('dime_drop8', 'Dime Drop Eight', 'Three rush and eight cover, with a tackle in the middle.', { pkg: 'dime', call: 'cover3', men: { 1: { duty: covers('middle') } }, areas: MIDDLE }, ['late-medium', 'late-long', 'twoMinute'], ['playAction']),
  base('dime_prevent', 'Dime Prevent', 'Four across the back, deep. Catch it in front of us and go down.', { pkg: 'dime', call: 'quarters', men: { 1: { duty: covers('middle') }, 9: at(-7, 18), 10: at(7, 18) }, areas: MIDDLE }, ['twoMinute', 'late-long'], ['playAction', 'deep']),
];

const ROLES = ['DL', 'LB', 'CB', 'S'] as const;

/**
 * A defense for the men this game puts on the field: as drawn when its package has the standard men, else its spots and
 * jobs handed to the men there are, position by position (with fewer, spread over the drawn ones; an extra man plays the
 * coverage). Null: the game has no such package, or its rules don't allow it.
 */
export function defenseFor(d: DefenseDesign, base: GameConfig): DefenseDesign | null {
  const now = base.formation.defensePackages.find((p) => p.id === d.packageId)?.counts, drawn = DEFAULT_GAME_CONFIG.formation.defensePackages.find((p) => p.id === d.packageId)?.counts;
  if (!now || !drawn) return null;
  let out = d;
  if (ROLES.some((r) => now[r] !== drawn[r])) {
    const men: DefenseMan[] = [];
    let first = 0;
    for (const r of ROLES) {
      const n = drawn[r], m = now[r];
      for (let j = 0; j < m; j++) {
        const from = m > n ? j : m === 1 ? (n - 1) >> 1 : Math.round((j * (n - 1)) / (m - 1));
        men.push(from < n ? { ...d.men[first + from]! } : { at: null, duty: null });
      }
      first += n;
    }
    out = { ...d, men };
  }
  return out.men.length === defenseSeats(base, d.packageId) && isDefenseLegal(out, base) ? out : null;
}

/** The starting book as this game can play it. */
export const playableDefenses = (base: GameConfig, all: readonly BaseDefense[] = BASE_DEFENSES): BaseDefense[] =>
  all.flatMap((b) => { const design = defenseFor(b.design, base); return design ? [design === b.design ? b : { ...b, design }] : []; });
