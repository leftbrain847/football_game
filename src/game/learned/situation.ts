/**
 * What a learned rep is for (J, 2027-01-02; docs/decisions/learned_matchups.md): a down, a distance and a spot both men
 * know, scored in EPA and nothing else ("epa drives player and coach behavior"). The expected points are a 32-team
 * league's own film (`ep_table.json`, 52,905 simmed snaps), read here with two repairs of its coarse distance groups,
 * for this drill only: the value runs evenly between the groups, and a gain short of the line is never worth more than making it.
 * Yards beyond the line are counted (`beyondOf`) but earn nothing of their own.
 */
import { nextFloat } from '../../../engine/src';
import table from './ep_table.json';

export interface Situation { down: number; distance: number; yardsToGoal: number; /** A drill's own goal where it isn't the line to gain: seconds to hold him, yards the ball travels. */ ask?: number }

/** A lone tackler beaten for this many yards is beaten: the lane ends, and the ball is spotted there (a touchdown only when the goal line is nearer). */
export const LANE_YDS = 25;

/** The goals you can set, yards to the line: each is third down with that far to go, at the offense's own 40. */
export const GOALS = [1, 4, 10, 15, 20] as const;
export const goalSituation = (yards: number): Situation => ({ down: 3, distance: yards, yardsToGoal: 60 });

const ORDINAL = ['1st', '2nd', '3rd', '4th'];
export const situationWords = (s: Situation): string => `${ORDINAL[s.down - 1]} & ${s.distance >= s.yardsToGoal ? 'goal' : s.distance} · ${s.yardsToGoal === 50 ? 'midfield' : s.yardsToGoal > 50 ? `own ${100 - s.yardsToGoal}` : `their ${s.yardsToGoal}`}`;

/** Any down, any distance from 1 to 20 (short ones a little more often), anywhere on the field. */
export function drawSituation(seed: number): Situation {
  let rng = (seed ^ 0x2545f491) >>> 0;
  const u = (): number => { const r = nextFloat(rng); rng = r.state; return r.value; };
  u();
  const down = 1 + Math.floor(u() * 4), a = u(), b = u(), yardsToGoal = 1 + Math.floor(u() * 97);
  // Half the first downs are first and ten, as most are.
  const distance = down === 1 && a < 0.5 ? 10 : 1 + Math.floor(20 * a * (0.5 + 0.5 * b));
  return { down, distance: Math.min(distance, yardsToGoal), yardsToGoal };
}

/** The distances the table's three groups stand for. */
const AT = [2, 5, 10];

/** Expected points for the offense, even between the table's distance groups. */
export function pointsAt(down: number, distance: number, yardsToGoal: number): number {
  const rows = table.values[Math.min(4, down) - 1]!, xs = table.yardsToGoalPoints, y = Math.min(xs[xs.length - 1]!, Math.max(xs[0]!, yardsToGoal));
  let k = 0;
  while (k < xs.length - 2 && y > xs[k + 1]!) k++;
  const f = (y - xs[k]!) / (xs[k + 1]! - xs[k]!), row = (r: number[]): number => r[k]! + f * (r[k + 1]! - r[k]!);
  const d = Math.min(AT[2]!, Math.max(AT[0]!, distance)), g = d <= AT[1]! ? 0 : 1, h = (d - AT[g]!) / (AT[g + 1]! - AT[g]!);
  return row(rows[g]!) * (1 - h) + row(rows[g + 1]!) * h;
}

interface Scale { start: number; /** EPA at whole yards short of the line, from `LOW`, and from the line on. */ short: number[]; made: number[] }
const LOW = -12;
const scales = new Map<string, Scale>();
function scaleOf(s: Situation): Scale {
  const key = `${s.down}|${s.distance}|${s.yardsToGoal}`, had = scales.get(key);
  if (had) return had;
  const start = pointsAt(s.down, s.distance, s.yardsToGoal), made: number[] = [], short: number[] = [];
  for (let g = s.distance; g <= Math.max(s.distance, LANE_YDS); g++) made.push(g >= s.yardsToGoal ? table.touchdown - start : pointsAt(1, Math.min(10, s.yardsToGoal - g), s.yardsToGoal - g) - start);
  for (let g = LOW; g < s.distance; g++) {
    const to = Math.min(99, s.yardsToGoal - g);
    short.push((s.down >= 4 ? -pointsAt(1, 10, 100 - to) : pointsAt(s.down + 1, s.distance - g, to)) - start);
  }
  // From the line back: no shorter gain is worth more than a longer one.
  for (let i = made.length - 2; i >= 0; i--) made[i] = Math.min(made[i]!, made[i + 1]!);
  for (let i = short.length - 1, top = made[0]!; i >= 0; i--) top = short[i] = Math.min(short[i]!, top);
  const out = { start, short, made };
  if (scales.size > 6000) scales.clear();
  scales.set(key, out);
  return out;
}
const along = (a: readonly number[], x: number): number => { const i = Math.min(a.length - 1, Math.max(0, x)), k = Math.min(a.length - 1, Math.floor(i)), n = Math.min(a.length - 1, k + 1); return a[k]! + (i - k) * (a[n]! - a[k]!); };

/** The EPA of a gain: a made line, a touchdown, a turnover on downs and a lost ball each at what they are worth. */
export function epaOf(s: Situation, yards: number, lost = false): number {
  const c = scaleOf(s), g = Math.min(yards, LANE_YDS);
  if (lost) return -pointsAt(1, 10, Math.min(99, Math.max(1, 100 - (s.yardsToGoal - g)))) - c.start;
  return g >= s.distance ? along(c.made, g - s.distance) : along(c.short, g - LOW);
}
export const madeIt = (s: Situation, yards: number): boolean => yards >= s.distance;
/** Yards past the line (0 when short of it): tracked, never rewarded. */
export const beyondOf = (s: Situation, yards: number): number => Math.max(0, yards - s.distance);
/** How far off the ball the tackler lines up: tight on a short one, deeper on a long one. */
export const depthFor = (s: Situation): number => Math.round(Math.min(9, 3 + 0.3 * s.distance));
