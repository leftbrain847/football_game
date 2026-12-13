/**
 * The designer's one panel per man (Q9 part 2, docs/decisions/designer_all_eleven_duties.md), as data: which seat is
 * picked, his heading, and his duty chips, each allowed or not with the plain-words reason (`dutyChoices` from
 * src/league/adapt/eleven.ts). Pure, no DOM: designer.ts turns this into buttons, the tests read it directly.
 */
import { DEFAULT_GAME_CONFIG, type GameConfig } from '../../../engine/src';
import type { Eligibility } from '../../league/adapt/legality';
import type { PlayDesign } from '../../league/adapt/design';
import { dutyChoices, dutyOf, elevenOf, withDuty, ELEVEN_CONFIG, type Duty, type DutyKind, type ElevenConfig, type Seat } from '../../league/adapt/eleven';

/** The words on each duty chip. */
export const DUTY_WORDS: Record<DutyKind, string> = {
  throw: 'Throw',
  handoff: 'Hand off',
  carry: 'Carry the ball',
  route: 'Run a route',
  read: 'Stay in as a read',
  block: 'Block',
};

/** His eligibility in the panel's heading. */
export const ELIGIBILITY_WORDS: Record<Eligibility, string> = { eligible: 'eligible', reported: 'reported eligible', ineligible: 'not eligible' };

/** One duty chip: its words, whether he has it now, whether he may take it, and if not, why. */
export interface DutyChip {
  kind: DutyKind;
  label: string;
  on: boolean;
  allowed: boolean;
  why: string[];
}

/** The seat the screen has picked (`ol<i>`, `m<i>`, `qb`), from its three selection slots; null: nobody. */
export function seatKeyOf(sel: number | null, lineSel: number | null, qbSel: boolean): string | null {
  if (sel !== null) return `m${sel}`;
  if (lineSel !== null) return `ol${lineSel}`;
  return qbSel ? 'qb' : null;
}

/** The seat itself (null when the key names nobody in this design). */
export const seatOf = (d: PlayDesign, key: string, base: GameConfig = DEFAULT_GAME_CONFIG): Seat | null => elevenOf(d, base).find((s) => s.key === key) ?? null;

/** The panel's heading: who, his number, where he stands, and (not the QB) whether he may catch. */
export function seatHeading(s: Seat): string {
  const spot = s.at.y === 0 ? 'on the line' : `${-s.at.y} yards off the line`;
  const who = s.key === 'qb' ? 'QB' : s.label;
  return [who, `#${s.number}`, spot, ...(s.eligibility ? [ELIGIBILITY_WORDS[s.eligibility]] : [])].join(' · ');
}

/** His duty chips, in the order `dutyChoices` gives them. */
export function dutyChips(d: PlayDesign, key: string, base: GameConfig = DEFAULT_GAME_CONFIG): DutyChip[] {
  const now = dutyOf(d, key, base)?.kind;
  return dutyChoices(d, key, base).map((c) => ({ kind: c.kind, label: DUTY_WORDS[c.kind], on: c.kind === now, allowed: c.allowed, why: c.why }));
}

/** The duty a tap on a chip of this kind gives him: his own if he has it, else a plain one (a route: the config's probe). */
export function dutyFor(d: PlayDesign, key: string, kind: DutyKind, base: GameConfig = DEFAULT_GAME_CONFIG, cfg: ElevenConfig = ELEVEN_CONFIG): Duty {
  const cur = dutyOf(d, key, base);
  if (cur?.kind === kind) return cur;
  if (kind === 'throw') return { kind, action: d.pass.action };
  if (kind === 'route') return { kind, route: { kind: 'library', id: cfg.probeRouteId } };
  return { kind };
}

/** The design after a tap on his `kind` chip. A chip that isn't allowed changes nothing (the screen disables it too). */
export function tapDuty(d: PlayDesign, key: string, kind: DutyKind, base: GameConfig = DEFAULT_GAME_CONFIG): PlayDesign {
  const c = dutyChips(d, key, base).find((x) => x.kind === kind);
  if (!c || !c.allowed || c.on) return d;
  return withDuty(d, key, dutyFor(d, key, kind, base), base);
}

/**
 * May a finger draw a route for this seat now: a pass, not the QB, and a route is his already or allowed (the same
 * gate as the route chips). The screen stops drawing when this turns false (another man picked, a rule changed).
 */
export function canDrawRoute(d: PlayDesign, key: string | null, base: GameConfig = DEFAULT_GAME_CONFIG): boolean {
  if (!key || key === 'qb' || d.kind !== 'pass') return false;
  return dutyChips(d, key, base).some((c) => c.kind === 'route' && (c.allowed || c.on));
}

/** The line over the list of rules a drop newly broke. */
export const placedWords = (n: number): string => (n === 1 ? 'That spot breaks a rule:' : `That spot breaks ${n} rules:`);
