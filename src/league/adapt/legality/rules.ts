/**
 * The formation rules as data. Each standard rule is one named entry: what it says in plain words, its number when it
 * has one (seven on the line …), and the check, which says why in plain words and names the players involved. The
 * league's set is the standard rules, each of which the commissioner can turn off or renumber, plus any house rules
 * added on top (`FormationRulesConfig`). Sources and anything uncertain: docs/play-legality.md. Pure.
 */
import { DEFAULT_FORMATION_RULES, type FormationRuleValue, type FormationRulesConfig } from '../../../../engine/src';
import type { FormationView, LinedUp, Violation } from './types';

/** Geometry the rules measure with (yards). */
export interface LegalityGeometry {
  /** A man within this of the line (y 0) is on it. */
  lineTolYds: number;
  /** The snapper stands within this of the ball, across. */
  snapperReachYds: number;
  /** A man straight behind the snapper (within this, across) taking the snap hand to hand may be closer than a yard (under center). */
  underCenterYds: number;
}

export const LEGALITY_GEOMETRY: LegalityGeometry = { lineTolYds: 0.25, snapperReachYds: 0.75, underCenterYds: 0.75 };

/** Jersey numbers that are ineligible to catch a pass unless the man reports (standard: 50–79 and 90–99). */
export const INELIGIBLE_NUMBERS: readonly [number, number][] = [[50, 79], [90, 99]];
export const isIneligibleNumber = (n: number): boolean => INELIGIBLE_NUMBERS.some(([a, b]) => n >= a && n <= b);

/** What a check is handed: the formation, the rule's number, and which house rules are on. */
export interface RuleCtx {
  value: number;
  house: Readonly<Record<string, boolean>>;
  geo: LegalityGeometry;
}

export interface FormationRule {
  id: string;
  title: string;
  /** The standard rule, in plain words. */
  says: string;
  /** Its number, when it has one: the label on the commissioner's dial, the standard value and the range. */
  /** The commissioner's choices for its number, when it has one (the loosest turns it off in effect). Its standard is `DEFAULT_FORMATION_RULES`. */
  choices?: { value: number; label: string }[];
  check: (f: FormationView, c: RuleCtx) => Omit<Violation, 'rule'>[];
}

export interface HouseFormationRule {
  id: string;
  title: string;
  says: string;
  /** Extra checks the house rule adds (a stricter rule); absent: it only relaxes standard ones (read through `RuleCtx.house`). */
  check?: (f: FormationView, c: RuleCtx) => Omit<Violation, 'rule'>[];
}

// --- Reading a formation -----------------------------------------------------------------------------------------

export const onLine = (m: LinedUp, g: LegalityGeometry = LEGALITY_GEOMETRY): boolean => Math.abs(m.at.y) <= g.lineTolYds;
const lineMen = (f: FormationView, g: LegalityGeometry): LinedUp[] => f.men.filter((m) => onLine(m, g)).sort((a, b) => a.at.x - b.at.x);
const backs = (f: FormationView, g: LegalityGeometry): LinedUp[] => f.men.filter((m) => m.at.y < -g.lineTolYds);

/** The snapper: the man on the line nearest the ball, if he is over it. */
export function snapperOf(f: FormationView, g: LegalityGeometry = LEGALITY_GEOMETRY): LinedUp | null {
  const near = lineMen(f, g).sort((a, b) => Math.abs(a.at.x) - Math.abs(b.at.x))[0];
  return near && Math.abs(near.at.x) <= g.snapperReachYds ? near : null;
}

/** Men on the line who aren't an end of it: covered up. */
export function coveredOf(f: FormationView, g: LegalityGeometry = LEGALITY_GEOMETRY): LinedUp[] {
  const line = lineMen(f, g);
  return line.length > 2 ? line.slice(1, -1) : [];
}

/** Is he in an eligible spot (an end of the line, or a back)? */
export const inEligibleSpot = (f: FormationView, m: LinedUp, g: LegalityGeometry = LEGALITY_GEOMETRY): boolean => !coveredOf(f, g).includes(m);

const name = (m: LinedUp): string => m.label;
const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
const listOf = (ms: readonly LinedUp[]): string => ms.map(name).join(', ');

/** The `carriers` rule's settings: 0 backs only, 1 backs and the QB, 2 anyone (the standard). */
export const CARRIERS_RB_QB = 1, CARRIERS_ANY = 2;

// --- The standard rules -----------------------------------------------------------------------------------------

export const STANDARD_FORMATION_RULES: readonly FormationRule[] = [
  {
    id: 'maxMen', title: 'Eleven men',
    says: 'No more than eleven players on offense at the snap.',
    choices: [{ value: 11, label: '11' }],
    check: (f, c) => (f.men.length > c.value ? [{ text: `${f.men.length} players on the field: the rules allow ${c.value}.`, players: f.men.map((m) => m.key) }] : []),
  },
  {
    id: 'sevenOnLine', title: 'Seven on the line',
    says: 'At least seven players on the line of scrimmage at the snap.',
    choices: [{ value: 0, label: 'Off' }, ...[5, 6, 7, 8, 9].map((v) => ({ value: v, label: String(v) }))],
    check: (f, c) => {
      const line = lineMen(f, c.geo);
      if (line.length >= c.value) return [];
      const n = c.value - line.length;
      return [{ text: `Only ${line.length} on the line: the rules need at least ${c.value}. Put ${n} more on the line.`, players: backs(f, c.geo).map((m) => m.key) }];
    },
  },
  {
    id: 'offLine', title: 'Backs a yard off',
    says: 'A player not on the line is at least a yard behind it, except the man under center taking the snap hand to hand.',
    choices: [{ value: 0, label: 'Off' }, { value: 1, label: '1 yd' }, { value: 2, label: '2 yds' }],
    check: (f, c) => {
      const snapper = snapperOf(f, c.geo);
      return f.men
        .filter((m) => m.at.y < -c.geo.lineTolYds && m.at.y > -c.value)
        .filter((m) => !(m.takesSnap && snapper && Math.abs(m.at.x - snapper.at.x) <= c.geo.underCenterYds))
        .map((m) => ({ text: `${cap(name(m))} is half on the line: put him on it or at least ${c.value} yard${c.value === 1 ? '' : 's'} off it.`, players: [m.key] }));
    },
  },
  {
    id: 'maxBacks', title: 'Four in the backfield',
    says: 'No more than four players in the backfield (the quarterback included).',
    choices: [...[2, 3, 4, 5, 6].map((v) => ({ value: v, label: String(v) })), { value: 11, label: 'Any' }],
    check: (f, c) => {
      const b = backs(f, c.geo);
      return b.length > c.value ? [{ text: `${b.length} in the backfield (${listOf(b)}): the rules allow ${c.value}. Move ${b.length - c.value} up to the line.`, players: b.map((m) => m.key) }] : [];
    },
  },
  {
    id: 'fiveIneligibles', title: 'Five numbered linemen',
    says: 'At least five players on the line wear 50–79 and haven\'t reported eligible.',
    choices: [{ value: 0, label: 'Off' }, ...[3, 4, 5].map((v) => ({ value: v, label: String(v) }))],
    check: (f, c) => {
      const n = lineMen(f, c.geo).filter((m) => m.number >= 50 && m.number <= 79 && !m.reported);
      if (n.length >= c.value) return [];
      const off = f.men.filter((m) => m.number >= 50 && m.number <= 79 && !n.includes(m));
      return [{ text: `Only ${n.length} linemen numbered 50–79 (not reported eligible) on the line: the rules need ${c.value}.`, players: off.map((m) => m.key) }];
    },
  },
  {
    id: 'numbers', title: 'Linemen\'s numbers are ineligible',
    says: 'A player wearing 50–79 or 90–99 may catch a pass only after he reports eligible to the referee.',
    check: (f, c) => (c.house['anyEligible'] ? [] : f.men.filter((m) => m.catches && isIneligibleNumber(m.number) && !m.reported).map((m) => ({
      text: `${cap(name(m))} wears ${m.number}, so he can't catch a pass unless he reports eligible: report him, give him another number, or give him no route.`, players: [m.key],
    }))),
  },
  {
    id: 'covered', title: 'Covered men are ineligible',
    says: 'Only the two ends of the line and the backs may catch a pass; a man covered up on the line may not.',
    check: (f, c) => {
      if (c.house['anyEligible']) return [];
      const line = lineMen(f, c.geo);
      return coveredOf(f, c.geo).filter((m) => m.catches).map((m) => {
        const outer = (m.at.x < 0 ? line[0] : line[line.length - 1])!;
        return { text: `${cap(name(m))} is covered up on the line by ${name(outer)}, so he isn't an eligible receiver: give him no route, or move him off the line or to its end.`, players: [m.key, outer.key] };
      });
    },
  },
  {
    id: 'offside', title: 'Nobody offside',
    says: 'Nobody on offense lines up past the ball (in the neutral zone) at the snap.',
    check: (f, c) => f.men.filter((m) => m.at.y > c.geo.lineTolYds).map((m) => ({ text: `${cap(name(m))} lines up past the ball: offside.`, players: [m.key] })),
  },
  {
    id: 'snapper', title: 'A snapper over the ball',
    says: 'Someone on the line is over the ball to snap it.',
    check: (f, c) => (snapperOf(f, c.geo) ? [] : [{ text: 'Nobody is over the ball to snap it: put a man on the line at the ball.', players: [] }]),
  },
  {
    id: 'motion', title: 'One man in motion',
    says: 'At most one player in motion at the snap: a back, moving parallel to the line or away from it, never toward it.',
    choices: [{ value: 0, label: 'None' }, { value: 1, label: '1' }, { value: 2, label: '2' }, { value: 11, label: 'Any' }],
    check: (f, c) => {
      const moving = f.men.filter((m) => m.motion && (m.motion.x !== 0 || m.motion.y !== 0));
      const out: Omit<Violation, 'rule'>[] = [];
      if (moving.length > c.value) out.push({ text: `${moving.length} men in motion at the snap: the rules allow ${c.value}.`, players: moving.map((m) => m.key) });
      for (const m of moving) {
        if (onLine(m, c.geo)) out.push({ text: `${cap(name(m))} is on the line and in motion: only a back may move at the snap.`, players: [m.key] });
        else if (m.motion!.y > 0) out.push({ text: `${cap(name(m))} is moving toward the line at the snap: motion has to be parallel or away.`, players: [m.key] });
      }
      return out;
    },
  },
  {
    id: 'carriers', title: 'Who may carry',
    says: 'Which players may carry a designed run: backs only, backs and the quarterback, or anyone. The standard is anyone.',
    choices: [{ value: 0, label: 'RB only' }, { value: 1, label: 'RB+QB' }, { value: 2, label: 'Any' }],
    check: (f, c) => {
      if (c.value >= CARRIERS_ANY || f.kind !== 'run') return [];
      return f.men.filter((m) => m.carries && !(m.role === 'RB' || (c.value >= CARRIERS_RB_QB && m.role === 'QB'))).map((m) => ({
        text: `${cap(name(m))} carries the ball: this league lets ${c.value >= CARRIERS_RB_QB ? 'only backs and the quarterback' : 'only backs'} carry.`, players: [m.key],
      }));
    },
  },
  {
    id: 'maxReported', title: 'Reports a play',
    says: 'How many may report eligible on one play. The standard rules set no number (see the doc), so it is all of them.',
    choices: [{ value: 0, label: 'None' }, { value: 1, label: '1' }, { value: 2, label: '2' }, { value: 11, label: 'Any' }],
    check: (f, c) => {
      const r = f.men.filter((m) => m.reported);
      return r.length > c.value ? [{ text: `${r.length} have reported eligible: the league allows ${c.value} a play.`, players: r.map((m) => m.key) }] : [];
    },
  },
];

/** House formation rules a league can add on top. */
export const HOUSE_FORMATION_RULES: readonly HouseFormationRule[] = [
  { id: 'anyEligible', title: 'Anyone can catch', says: 'Every player is eligible: numbers and covered-up spots don\'t matter.' },
  {
    id: 'tightLine', title: 'No split linemen', says: 'Linemen (50–79) on the line stay within 3 yards of the next man on the line: no splitting them out wide.',
    check: (f, c) => {
      const line = lineMen(f, c.geo), out: Omit<Violation, 'rule'>[] = [];
      line.forEach((m, i) => {
        if (m.number < 50 || m.number > 79) return;
        const gap = Math.min(i > 0 ? m.at.x - line[i - 1]!.at.x : Infinity, i < line.length - 1 ? line[i + 1]!.at.x - m.at.x : Infinity);
        if (gap > 3) out.push({ text: `${cap(name(m))} is split out on his own: this league keeps linemen together.`, players: [m.key] });
      });
      return out;
    },
  },
  {
    id: 'qbUnderCenter', title: 'Quarterback takes the snap', says: 'The snap goes to the quarterback: no direct snaps to a back.',
    check: (f) => f.men.filter((m) => m.takesSnap && m.role !== 'QB').map((m) => ({ text: `The snap goes to ${name(m)}: this league snaps only to the quarterback.`, players: [m.key] })),
  },
];

// --- The league's set ----------------------------------------------------------------------------------------------

export interface ActiveRule { id: string; title: string; value: number; house: boolean; rule: FormationRule | HouseFormationRule }

/** A standard rule's setting in a league (its standard when the league doesn't set it). */
export const settingOf = (cfg: FormationRulesConfig, id: string): FormationRuleValue => cfg.rules?.[id] ?? DEFAULT_FORMATION_RULES.rules[id] ?? 'on';

/** Is a house rule on in a league? */
export const houseOn = (cfg: FormationRulesConfig, id: string): boolean => (cfg.house?.[id] ?? DEFAULT_FORMATION_RULES.house[id]) === 'on';

/** The rules a league plays: the standard ones still on (with its numbers), then its house rules. */
export function activeRules(cfg: FormationRulesConfig = DEFAULT_FORMATION_RULES): ActiveRule[] {
  const out: ActiveRule[] = [];
  for (const r of STANDARD_FORMATION_RULES) {
    const v = settingOf(cfg, r.id);
    if (v === 'off') continue;
    out.push({ id: r.id, title: r.title, value: typeof v === 'number' ? v : 0, house: false, rule: r });
  }
  for (const h of HOUSE_FORMATION_RULES) if (houseOn(cfg, h.id)) out.push({ id: h.id, title: h.title, value: 0, house: true, rule: h });
  return out;
}

/** Every rule the formation breaks under the league's set (empty: legal). */
export function checkFormation(f: FormationView, cfg: FormationRulesConfig = DEFAULT_FORMATION_RULES, geo: LegalityGeometry = LEGALITY_GEOMETRY): Violation[] {
  const house = Object.fromEntries(HOUSE_FORMATION_RULES.map((h) => [h.id, houseOn(cfg, h.id)]));
  const out: Violation[] = [];
  for (const a of activeRules(cfg)) {
    const check = a.rule.check;
    if (!check) continue;
    for (const v of check(f, { value: a.value, house, geo })) out.push({ rule: a.id, ...v });
  }
  return out;
}

/** Is the league's set the standard one (nothing off, renumbered or added)? */
export function isStandardSet(cfg: FormationRulesConfig = DEFAULT_FORMATION_RULES): boolean {
  return STANDARD_FORMATION_RULES.every((r) => settingOf(cfg, r.id) === settingOf(DEFAULT_FORMATION_RULES, r.id)) && HOUSE_FORMATION_RULES.every((h) => !houseOn(cfg, h.id));
}

/** A short key for the set (for caches): `std` for the standard rules. */
export function ruleSetKey(cfg: FormationRulesConfig = DEFAULT_FORMATION_RULES): string {
  return isStandardSet(cfg) ? 'std' : activeRules(cfg).map((a) => `${a.id}:${a.value}`).join(',');
}

/** What a player's marker in the designer says: he may catch a pass, may because he reported, or may not. */
export type Eligibility = 'eligible' | 'reported' | 'ineligible';

/**
 * Each player's eligibility under the league's set (keys as `LinedUp.key`; the QB is left out): covered men and
 * unreported 50–79s/90–99s are ineligible, a reported one is `reported`, everyone else eligible. Rules turned off and
 * the "anyone can catch" house rule count. Pure: the designer's markers read it live.
 */
export function eligibilityOf(f: FormationView, cfg: FormationRulesConfig = DEFAULT_FORMATION_RULES, g: LegalityGeometry = LEGALITY_GEOMETRY): Record<string, Eligibility> {
  const out: Record<string, Eligibility> = {};
  const any = houseOn(cfg, 'anyEligible');
  const covered = settingOf(cfg, 'covered') === 'off' ? [] : coveredOf(f, g);
  const numbers = settingOf(cfg, 'numbers') !== 'off';
  for (const m of f.men) {
    if (m.key === 'qb') continue;
    if (any) out[m.key] = 'eligible';
    else if (covered.includes(m)) out[m.key] = 'ineligible';
    else if (numbers && isIneligibleNumber(m.number)) out[m.key] = m.reported ? 'reported' : 'ineligible';
    else out[m.key] = 'eligible';
  }
  return out;
}
