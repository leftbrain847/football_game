/**
 * All eleven on offense, one model (Q9 part 1, docs/decisions/designer_all_eleven_duties.md): every man in a
 * `PlayDesign` as a seat (the QB, the five linemen, the five others), each with his spot, his number, whether he
 * reported, his eligibility under the league's rules, and his duty: what he does on the play (throw, hand off, carry,
 * run a route, stay in as a read, block). One call places any seat (`placeSeat`), one sets any duty (`withDuty`), and `dutyChoices` says
 * for each duty a man could take whether the league's rules and the engine allow it, and if not, why, in plain words.
 *
 * Nothing new is stored: a seat and its duty are read from, and written to, the design's own fields (`men[i].route`,
 * `line[i].route`, `run.carrier`, `pass.action`, `pass.reads`), so every saved design loads, compiles (`programOf`) and
 * plays exactly as before. Legality is the design's (`violationsOf`: the league's formation rules plus the engine's
 * limits); a duty choice is allowed when taking it adds no broken rule. Pure, no DOM.
 */
import { DEFAULT_GAME_CONFIG, type GameConfig } from '../../../engine/src';
import { linemanNumber, linemenOf, manLabel, manNumber, moveLineman, moveMan, qbNumber, viewOfDesign, violationsOf, withLine, DESIGN_LIMITS, type DesignLimits, type DesignRoute, type PlayDesign, type Pt, type QbAction, type Violation } from './design';
import { eligibilityOf, type Eligibility } from './legality/rules';
import { lineLabel } from './legality/view';
import type { LegalRole } from './legality/types';

/** What a man does on the play. */
export type Duty =
  /** The QB on a pass: his drop, boot or slide (`QB_ACTIONS`), then he throws. */
  | { kind: 'throw'; action: QbAction }
  /** The QB on a run: he hands off (or, on a direct snap, lets the ball go past him). */
  | { kind: 'handoff' }
  /** He carries the ball on a run. */
  | { kind: 'carry' }
  /** He goes out for a pass: a library route or one drawn. */
  | { kind: 'route'; route: DesignRoute }
  /**
   * On a pass, no route of his own but in the QB's reads: the engine gives him no route (he stays in) while the QB may
   * still look his way, and the rules read him as going out (so he has to be eligible), as `viewOfDesign` does.
   */
  | { kind: 'read' }
  /** He blocks: in the trenches, as a back staying in, or downfield when split out (the engine's rules for his spot). */
  | { kind: 'block' };

export type DutyKind = Duty['kind'];
export const DUTY_KINDS: readonly DutyKind[] = ['throw', 'handoff', 'carry', 'route', 'read', 'block'];

/** One of the eleven. Keys as the legality rules use them: `qb`, `ol0`…`ol4` (left to right as drawn), `m0`…`m4`. */
export interface Seat {
  key: string;
  /** His position group (who plays the spot). */
  body: LegalRole;
  /** His name in messages ("LT", "WR 2", "the QB"). */
  label: string;
  at: Pt;
  number: number;
  reported: boolean;
  /** May he catch a pass where he stands, under the league's rules (absent for the QB). */
  eligibility?: Eligibility;
  duty: Duty;
}

/** One duty a man could take, and whether he may: `why` holds each reason he may not, in plain words. */
export interface DutyChoice {
  kind: DutyKind;
  allowed: boolean;
  why: string[];
}

export interface ElevenConfig {
  /**
   * The library route a man is given to ask "may he go out for a pass?" when he has none (`dutyChoices`). Any library
   * route reads the same to the rules (they ask only whether he goes out), so this only has to be one the game knows.
   */
  probeRouteId: string;
  /** Text for a duty the game can't play in this kind of play (a route on a run: everyone but the carrier blocks). */
  noRouteOnRun: string;
  /** Text for taking the ball away from the carrier by making him block. */
  carrierBlocks: string;
}

export const ELEVEN_CONFIG: ElevenConfig = {
  probeRouteId: 'go',
  noRouteOnRun: 'On a run everyone but the carrier blocks: the game has no routes on a run.',
  carrierBlocks: 'He carries the ball: give it to someone else first.',
};

type Who = { at: 'qb' } | { at: 'ol'; i: number } | { at: 'm'; i: number };

/** Which man a key names (null: nobody in this design). */
function whoOf(d: PlayDesign, key: string): Who | null {
  if (key === 'qb') return { at: 'qb' };
  const m = /^(ol|m)([0-9])$/.exec(key);
  if (!m) return null;
  const i = Number(m[2]);
  if (m[1] === 'm') return i < d.men.length ? { at: 'm', i } : null;
  return i < linemenOf(d).length ? { at: 'ol', i } : null;
}

/** Every seat's key in this design: the QB, the linemen left to right, the five others. */
export const seatKeys = (d: PlayDesign, base: GameConfig = DEFAULT_GAME_CONFIG): string[] => ['qb', ...linemenOf(d, base).map((_, i) => `ol${i}`), ...d.men.map((_, i) => `m${i}`)];

/** His duty, read from the design. On a run nobody runs a route (the engine blocks with everyone but the carrier). */
export function dutyOf(d: PlayDesign, key: string, base: GameConfig = DEFAULT_GAME_CONFIG): Duty | null {
  const w = whoOf(d, key);
  if (!w) return null;
  if (w.at === 'qb') return d.kind === 'pass' ? { kind: 'throw', action: d.pass.action } : { kind: 'handoff' };
  if (w.at === 'm') {
    if (d.kind === 'run') return d.run.carrier === w.i ? { kind: 'carry' } : { kind: 'block' };
    const r = d.men[w.i]!.route;
    return r ? { kind: 'route', route: r } : d.pass.reads.includes(w.i) ? { kind: 'read' } : { kind: 'block' };
  }
  const r = linemenOf(d, base)[w.i]!.route;
  return d.kind === 'pass' && r ? { kind: 'route', route: r } : { kind: 'block' };
}

/** All eleven as seats, with spots, numbers, eligibility under the league's rules (`base.formationRules`) and duties. */
export function elevenOf(d: PlayDesign, base: GameConfig = DEFAULT_GAME_CONFIG): Seat[] {
  const elig = eligibilityOf(viewOfDesign(d, base), base.formationRules);
  const line = linemenOf(d, base);
  const seats: Seat[] = [{ key: 'qb', body: 'QB', label: 'the QB', at: { ...d.qb }, number: qbNumber(d), reported: false, duty: dutyOf(d, 'qb', base)! }];
  line.forEach((l, i) => {
    const key = `ol${i}`;
    seats.push({ key, body: 'OL', label: lineLabel(i, line.length), at: { ...l.at }, number: linemanNumber(d, i), reported: !!l.reported, eligibility: elig[key]!, duty: dutyOf(d, key, base)! });
  });
  d.men.forEach((m, i) => {
    const key = `m${i}`;
    seats.push({ key, body: m.role, label: manLabel(d, i), at: { ...m.at }, number: manNumber(d, i), reported: !!m.reported, eligibility: elig[key]!, duty: dutyOf(d, key, base)! });
  });
  return seats;
}

/** Put any of the eleven anywhere (his drawn route, and the run path if he carries, move with him). Unsnapped: callers snap. */
export function placeSeat(d: PlayDesign, key: string, to: Pt): PlayDesign {
  const w = whoOf(d, key);
  if (!w) return d;
  if (w.at === 'qb') return { ...d, qb: { x: to.x, y: to.y } };
  return w.at === 'm' ? moveMan(d, w.i, to) : moveLineman(d, w.i, to);
}

/**
 * The design with man `key` on `duty`. A duty this kind of play can't hold is left alone (the design comes back as it
 * was): the QB throws only on a pass and hands off only on a run; on a run nobody runs a route; only a run has a
 * carrier, and making the carrier block is refused (someone else has to get the ball first). Anything else is set
 * even if the league's rules forbid it: the designer shows why (`violationsOf`), the user fixes it.
 */
export function withDuty(d: PlayDesign, key: string, duty: Duty, base: GameConfig = DEFAULT_GAME_CONFIG): PlayDesign {
  const w = whoOf(d, key);
  if (!w || !fits(d, w, duty)) return d;
  if (w.at === 'qb') return duty.kind === 'throw' ? { ...d, pass: { ...d.pass, action: duty.action } } : d;
  if (w.at === 'ol') {
    if (d.kind === 'run') return d; // block on a run: he already blocks (a route left from a pass stays, unused)
    const l = withLine(d, base);
    const route = duty.kind === 'route' ? duty.route : null;
    const before = l.line![w.i]!.route;
    if (route === before || (!route && !before)) return d;
    return { ...l, line: l.line!.map((x, j) => (j === w.i ? { ...x, route } : x)) };
  }
  const i = w.i;
  if (duty.kind === 'carry') return d.run.carrier === i ? d : { ...d, run: { ...d.run, carrier: i, path: null } };
  if (d.kind === 'run') return d; // block on a run: he already blocks (he isn't the carrier: `fits`)
  const route = duty.kind === 'route' ? duty.route : null;
  // A read stays in (or joins) the QB's reads; a block leaves them (a man in the reads goes out, as the rules read it).
  const inReads = d.pass.reads.includes(i);
  const reads = duty.kind === 'read' && !inReads ? [...d.pass.reads, i] : duty.kind === 'block' && inReads ? d.pass.reads.filter((j) => j !== i) : d.pass.reads;
  if (route === d.men[i]!.route && reads === d.pass.reads) return d;
  return { ...d, men: d.men.map((m, j) => (j === i ? { ...m, route } : m)), pass: reads === d.pass.reads ? d.pass : { ...d.pass, reads } };
}

/** Can this kind of play hold the duty for him at all (the engine's and the design's shape, not the league's rules)? */
function fits(d: PlayDesign, w: Who, duty: Duty): boolean {
  if (w.at === 'qb') return duty.kind === (d.kind === 'pass' ? 'throw' : 'handoff');
  if (duty.kind === 'throw' || duty.kind === 'handoff') return false;
  if (duty.kind === 'carry') return w.at === 'm' && d.kind === 'run';
  if (duty.kind === 'read') return w.at === 'm' && d.kind === 'pass';
  if (d.kind === 'run') return duty.kind === 'block' && !(w.at === 'm' && d.run.carrier === w.i);
  return true;
}

/** Why the play can't hold the duty for him (empty when it can). */
function unfitWhy(d: PlayDesign, w: Who, kind: DutyKind, cfg: ElevenConfig): string[] {
  if (w.at === 'qb') return [kind === 'throw' ? 'Only a pass has a throw: make the play a pass.' : kind === 'handoff' ? 'Only a run has a handoff: make the play a run.' : 'The QB throws on a pass and hands off on a run.'];
  if (kind === 'throw' || kind === 'handoff') return ['Only the QB throws or hands off.'];
  if (kind === 'carry') return [w.at === 'ol' ? 'A lineman can\'t carry: only a back takes the handoff.' : 'Only a run has a ball carrier: make the play a run.'];
  if (kind === 'read') return [w.at === 'ol' ? 'A lineman goes into the QB\'s reads by running a route.' : cfg.noRouteOnRun];
  if (kind === 'route') return [cfg.noRouteOnRun];
  return [cfg.carrierBlocks];
}

/**
 * A broken rule as a choice compares it: which rule and whom it names, not its words (a count in the text, "only 6 on
 * the line", may change while the same rule stays broken by the same men). Caveat: two breaks of one rule naming the
 * same men (or nobody) count once.
 */
const vKey = (v: Violation): string => `${v.rule}|${[...v.players].sort().join(',')}`;

/**
 * The duties man `key` could take in this kind of play, each allowed or not with why: a duty is allowed when the play
 * can hold it and taking it breaks no rule the design doesn't already break (the league's formation rules, house rules
 * and rules turned off included, and the engine's limits). The duty he has is always listed and allowed as he is.
 */
export function dutyChoices(d: PlayDesign, key: string, base: GameConfig = DEFAULT_GAME_CONFIG, lim: DesignLimits = DESIGN_LIMITS, cfg: ElevenConfig = ELEVEN_CONFIG): DutyChoice[] {
  const w = whoOf(d, key);
  if (!w) return [];
  const kinds: DutyKind[] = w.at === 'qb' ? [d.kind === 'pass' ? 'throw' : 'handoff'] : w.at === 'ol' ? ['block', 'route'] : d.kind === 'run' ? ['carry', 'block', 'route'] : ['route', 'read', 'block'];
  const now = new Set(violationsOf(d, base, lim).map(vKey));
  const cur = dutyOf(d, key, base)!;
  return kinds.map((kind): DutyChoice => {
    const duty = sample(d, kind, cur, cfg);
    if (!fits(d, w, duty)) return { kind, allowed: false, why: unfitWhy(d, w, kind, cfg) };
    const why = [...new Set(violationsOf(withDuty(d, key, duty, base), base, lim).filter((v) => !now.has(vKey(v))).map((v) => v.text))];
    return { kind, allowed: why.length === 0, why };
  });
}

/** A duty of this kind to try on him: his own if he has it, else a plain one (a route: `probeRouteId`). */
function sample(d: PlayDesign, kind: DutyKind, cur: Duty, cfg: ElevenConfig): Duty {
  if (cur.kind === kind) return cur;
  switch (kind) {
    case 'throw': return { kind, action: d.pass.action };
    case 'route': return { kind, route: { kind: 'library', id: cfg.probeRouteId } };
    default: return { kind };
  }
}

/** The broken rules that name this man (the league's and the engine's), in plain words. */
export const seatViolations = (d: PlayDesign, key: string, base: GameConfig = DEFAULT_GAME_CONFIG, lim: DesignLimits = DESIGN_LIMITS): Violation[] => violationsOf(d, base, lim).filter((v) => v.players.includes(key));

/** The same broken rule before and after an edit: the rule and the men it names (not its wording, which can carry numbers). */
const sameBreak = (a: Violation, b: Violation): boolean => a.rule === b.rule && a.players.join() === b.players.join();

/**
 * What an edit newly breaks (Q9 3b): the broken rules of `after` that `before` did not already have, by rule and the men
 * named, in the league's own words (the designer's strip lists the same). A placement that fixes things, or leaves a
 * formation as broken as it was, returns nothing, so an already-illegal drawing is never nagged about what it was.
 */
export const newBreaks = (before: PlayDesign, after: PlayDesign, base: GameConfig = DEFAULT_GAME_CONFIG, lim: DesignLimits = DESIGN_LIMITS): Violation[] => {
  const was = violationsOf(before, base, lim);
  return violationsOf(after, base, lim).filter((v) => !was.some((w) => sameBreak(w, v)));
};
