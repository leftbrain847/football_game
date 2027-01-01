/**
 * The Coach's suggestion (J, 2026-12-06): in a franchise game's play picker, your staff's top calls for the down and
 * distance, from the same chooser that calls your plays in sims (`playWeights`: today's rule as the prior, its film by
 * situation, your snaps included: src/league/livefilm.ts), each with one counted line of why ("+0.21 EPA a snap on
 * 3rd–4th and medium, 48 snaps"). Only plays you can call in the picker are suggested (the standard book's plays and
 * your designs). Facts from the film, never invented. Pure.
 */
import type { GameConfig } from '../../engine/src';
import { situationOf } from '../league/adapt/epa';
import { playWeights, type Situation, type TeamStaff } from '../league/adapt/staff';

export interface SuggestConfig {
  /** At most this many suggestions… */
  max: number;
  /** …each with at least this share of the staff's calls in the situation. */
  minShare: number;
  /** Below this many snaps of film (in the situation, else overall) the reason says there's little film. */
  minSnaps: number;
  words: { noFilm: string; overall: string };
}

export const DEFAULT_SUGGEST: SuggestConfig = { max: 3, minShare: 0.05, minSnaps: 1, words: { noFilm: 'No film yet: the play caller’s odds', overall: 'overall' } };

export interface Suggestion {
  /** The picker's play id (what calling it sends). */
  playId: string;
  /** The staff's share of its calls in this situation (0–1). */
  share: number;
  /** One counted line: the film's EPA a snap and its snaps. */
  reason: string;
}

const ordinal = (n: number): string => `${n}${n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'}`;

/** A film situation key (`early-medium`) in words: "1st–2nd and medium" (downs as the league's series has them). */
export function situationWords(sk: string, base: GameConfig): string {
  const [part = 'early', band = ''] = sk.split('-');
  const downs = base.sport.series.downsPerSeries, lateFrom = Math.max(2, downs - 1);
  const range = (a: number, b: number): string => (a >= b ? ordinal(a) : `${ordinal(a)}–${ordinal(b)}`);
  return `${part === 'late' ? range(lateFrom, downs) : range(1, lateFrom - 1)} and ${band}`;
}

const snapsWords = (n: number): string => `${Math.round(n)} snap${Math.round(n) === 1 ? '' : 's'}`;
const signed = (x: number): string => `${x >= 0 ? '+' : '−'}${Math.abs(x).toFixed(2)}`;

/**
 * Your staff's top calls in `sit`: its weights over the book (`playWeights`), summed onto the picker's plays
 * (`callable`: a book program's id → the picker's id, or null when you can't call it), highest first.
 */
export function coachSuggestions(staff: TeamStaff, sit: Situation, base: GameConfig, callable: (programId: string) => string | null, cfg: SuggestConfig = DEFAULT_SUGGEST): Suggestion[] {
  const sk = situationOf(sit, base), w = playWeights(staff, sit, base);
  const by = new Map<string, { share: number; pid: string }>();
  staff.book.forEach((e, i) => {
    const id = callable(e.program.id);
    if (!id) return;
    const o = by.get(id);
    if (o) o.share += w[i] ?? 0;
    else by.set(id, { share: w[i] ?? 0, pid: e.program.id });
  });
  return [...by.entries()]
    .filter(([, v]) => v.share >= cfg.minShare)
    .sort((a, b) => b[1].share - a[1].share || (a[0] < b[0] ? -1 : 1))
    .slice(0, cfg.max)
    .map(([playId, v]) => ({ playId, share: v.share, reason: reasonOf(staff, v.pid, sk, base, cfg) }));
}

/** Why: the film's EPA a snap for this play in the situation (else overall) and how many snaps it's from. */
export function reasonOf(staff: Pick<TeamStaff, 'beliefs'>, pid: string, sk: string, base: GameConfig, cfg: SuggestConfig = DEFAULT_SUGGEST): string {
  const there = staff.beliefs[`${pid}@${sk}`], all = staff.beliefs[pid];
  if (there && there[0] >= cfg.minSnaps) return `${signed(there[1] / there[0])} EPA a snap on ${situationWords(sk, base)}, ${snapsWords(there[0])}`;
  if (all && all[0] >= cfg.minSnaps) return `${signed(all[1] / all[0])} EPA a snap ${cfg.words.overall}, ${snapsWords(all[0])}`;
  return cfg.words.noFilm;
}

/** The picker's id for a book program: a standard-book play (`base.<id>`) is the engine play `<id>`; a design is itself. */
export function pickerIdOf(programId: string, enginePlays: ReadonlySet<string>, designs: ReadonlySet<string>): string | null {
  if (programId.startsWith('base.')) { const id = programId.slice(5); return enginePlays.has(id) ? id : null; }
  return designs.has(programId) ? programId : null;
}
