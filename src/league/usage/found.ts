/**
 * What the teams' practice found, for the person who changed the rules (docs/decisions/trait_practice.md): each trait
 * practice trusts at a position, and what it moves a man's worth by, sized by the very function the staffs read
 * (`traitPoints`, at a staff's trust, held to its cap). Pure: it reads a finished practice and changes nothing.
 */
import { customRuleWords, type CustomRule } from '../../../engine/src';
import { RATING_LABELS } from '../../franchise/explore/table';
import { POSITIONS, type Position } from '../../franchise/positions';
import type { FranchiseState } from '../../franchise/types';
import { adaptNow, leagueOf } from '../saved';
import { physicsTraitsOf, traitsOf } from '../world';
import { isBodyKey, type AttributeKey, type Evaluated } from './attributes';
import { DEFAULT_USAGE_CONFIG, type UsageConfig } from './config';
import { traitPoints, type TraitState } from './traits';

export const FOUND = {
  /** The difference between two men a line is told by: rating points, inches, pounds. */
  step: { rating: 10, heightIn: 2, weightLb: 20 },
  /** Below this many overall points a line would read as nothing, so it isn't told. */
  least: 0.1,
  /** The same for a position's worth: 5 in 100. */
  leastTimes: 0.05,
};

export interface Finding {
  pos: Position;
  key: AttributeKey;
  /** Overall points the staff adds for `FOUND.step` more of it (negative: takes off). */
  size: number;
}

export interface Found {
  what: 'rules' | 'physics';
  /** The practice it comes from: the rules' key and the season. */
  key: string;
  year: number;
  /** Snaps practiced for that season (seasons before it, under the same rules, still count beside them). */
  snaps: number;
  /** The change almost never came up: they stopped early and kept nothing, so the next season starts afresh. */
  gaveUp: boolean;
  /** Biggest first. */
  list: Finding[];
  /** Positions whose better men, all round, earn more under the change: how many times as much a point of overall there counts. */
  positions: { pos: Position; times: number }[];
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const stepOf = (k: AttributeKey): number => (isBodyKey(k) ? FOUND.step[k] : FOUND.step.rating);

/** What one practice found, as a staff with this much trust in film counts it. */
export function findingsOf(what: Found['what'], t: TraitState, trust = 1, cfg: Pick<UsageConfig, 'traits' | 'value'> = DEFAULT_USAGE_CONFIG): Found {
  const list: Finding[] = [], positions: Found['positions'] = [], tr = clamp(trust, 0, 2);
  for (const pos of POSITIONS) {
    const rate = cfg.traits.perEpa[pos] ?? cfg.traits.perEpa.rest, by = t.by?.[pos] ?? {};
    for (const key of Object.keys(by) as AttributeKey[]) {
      // Two men alike but for the step: what the staffs' own sum makes of it.
      const at = by[key]!.mean + stepOf(key), man = { heightIn: 0, weightLb: 0, ...(isBodyKey(key) ? { ratings: {}, [key]: at } : { ratings: { [key]: at } }) } as unknown as Evaluated;
      const size = clamp(tr * traitPoints({ ...t, by: { [pos]: { [key]: by[key]! } } }, pos, man, rate), -cfg.traits.maxPoints, cfg.traits.maxPoints);
      if (Math.abs(size) >= FOUND.least) list.push({ pos, key, size });
    }
    // As the staffs' position value reads it (`ruleSwing`, ./model.ts).
    const whole = t.whole?.[pos] ?? 0, times = whole ? clamp(Math.pow(Math.max(1e-9, 1 + (whole / 1e6) * rate), tr), 1 / cfg.value.maxRatio, cfg.value.maxRatio) : 1;
    if (Math.abs(times - 1) >= FOUND.leastTimes) positions.push({ pos, times });
  }
  list.sort((a, b) => Math.abs(b.size) - Math.abs(a.size) || (a.pos < b.pos ? -1 : 1));
  positions.sort((a, b) => Math.abs(Math.log(b.times)) - Math.abs(Math.log(a.times)) || (a.pos < b.pos ? -1 : 1));
  return { what, key: t.key, year: t.year, snaps: t.snaps, gaveUp: !t.sums, list, positions };
}

/** What this franchise's teams found under the rules now in force, as its own staff counts it; none before their first practice. */
export function foundIn(state: FranchiseState): Found[] {
  const l = leagueOf(state);
  if (!l || (!l.traits && !l.physicsTraits)) return [];
  const trust = adaptNow(state)?.staffs[state.userTeamId ?? '']?.style.trust ?? 1, rules = traitsOf(l), physics = physicsTraitsOf(l);
  return [...(rules ? [findingsOf('rules', rules, trust)] : []), ...(physics ? [findingsOf('physics', physics, trust)] : [])];
}

/** The house rules in force, in words. */
export const houseRulesOf = (state: FranchiseState): string[] => ((leagueOf(state)?.rules.customRules?.list ?? []) as CustomRule[]).filter((r) => r && !r.off && r.when.length).map(customRuleWords);

/** "Jumping is worth more at RB". */
export function findingWords(f: Finding): string {
  if (f.key === 'heightIn') return `${f.size > 0 ? 'Taller' : 'Shorter'} is worth more at ${f.pos}`;
  if (f.key === 'weightLb') return `${f.size > 0 ? 'Heavier' : 'Lighter'} is worth more at ${f.pos}`;
  return `${RATING_LABELS[f.key][0]} is worth ${f.size > 0 ? 'more' : 'less'} at ${f.pos}`;
}
/** "10 more jumping adds 2.9 overall". */
export function sizeWords(f: Finding): string {
  const n = Math.abs(f.size).toFixed(1), verb = f.size > 0 ? 'adds' : 'takes off';
  if (f.key === 'heightIn') return `${FOUND.step.heightIn} inches taller ${verb} ${n} overall`;
  if (f.key === 'weightLb') return `${FOUND.step.weightLb} lb heavier ${verb} ${n} overall`;
  return `${FOUND.step.rating} more ${RATING_LABELS[f.key][0].toLowerCase()} ${verb} ${n} overall`;
}
/** "A better RB counts 1.2 times as much". */
export const positionWords = (p: Found['positions'][number]): string => `A better ${p.pos} counts ${p.times.toFixed(1)} times as much`;
