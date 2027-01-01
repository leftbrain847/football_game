/**
 * What a play is up against and how well it is run, for the person calling it (docs/decisions/play_knowledge.md): how
 * well a defense knows it (`familiarity`, ./staff.ts) and how well its own team does (`BookEntry.mastery`). Read from the
 * staffs' own numbers with the functions a snap uses; nothing here changes one. Pure.
 */
import type { FranchiseState, TeamId } from '../../franchise/types';
import { emptyTape, type Tape } from '../match';
import { onlyPlay } from '../learning/film';
import { withLearning } from '../learning/state';
import { adaptNow, learningIn } from '../saved';
import { staffBefore } from './learn';
import { ratesOf } from './speed';
import { DEFAULT_CALLER_CONFIG, DEFAULT_FAMILIARITY, familiarity, type BookEntry, type TeamStaff } from './staff';

export const KNOWN = {
  /** Below `surprise` a play is a surprise, above `solved` it is solved (familiarity, 0 to 1): either way reactions move by more than 17%. */
  surprise: 0.25,
  solved: 0.75,
  /** Within this of 0.5 the change is small (7% at most). */
  even: 0.1,
};

export type KnownWord = 'Surprise' | 'New to them' | 'Even' | 'Known' | 'Solved';
/** Where a play stands with a defense, in a word. */
export const knownWord = (f: number): KnownWord => (f < KNOWN.surprise ? 'Surprise' : f < 0.5 - KNOWN.even ? 'New to them' : f <= 0.5 + KNOWN.even ? 'Even' : f <= KNOWN.solved ? 'Known' : 'Solved');

/** How much slower (above 0) or faster (below 0) defenders react to it, as a share of their usual time (`familiarityLayerOf`). */
export const reactionShift = (f: number): number => DEFAULT_FAMILIARITY.reactionCut * (1 - 2 * f);

/** "Defenders react 28% slower than usual." */
export function reactionWords(f: number): string {
  const p = Math.round(Math.abs(reactionShift(f)) * 100);
  return p ? `Defenders react ${p}% ${reactionShift(f) > 0 ? 'slower' : 'faster'} than usual` : 'Defenders react as usual';
}

export interface Execution {
  /** 0 to 1: how well the team knows it. */
  known: number;
  /** A pass: how much slower its routes run, as a share, and how far off a turn in one is on average, yards. Null for a run: it is run the same however new it is. */
  pass: { slower: number; offYds: number } | null;
}

/** A point off by a normal draw each way lands this many of its standard deviations away on average (√(π/2)). */
const MEAN_MISS = Math.sqrt(Math.PI / 2);

/** How a team runs a play it knows this well (`compileProgram`). */
export function executionOf(e: Pick<BookEntry, 'mastery'> & { program: Pick<BookEntry['program'], 'kind'> }): Execution {
  const known = Math.max(0, Math.min(1, e.mastery)), m = DEFAULT_CALLER_CONFIG.mastery;
  return { known, pass: e.program.kind === 'pass' ? { slower: (1 - m.speedAt0) * (1 - known), offYds: m.routeSd * (1 - known) * MEAN_MISS } : null };
}

/** What that does, in words. */
export function executionWords(x: Execution): string {
  if (x.known >= 1) return x.pass ? 'Routes are run exactly as drawn.' : 'Your staff calls it as often as any play it knows.';
  if (!x.pass) return 'It is run as drawn already. Your staff calls it less until it knows it.';
  return `Routes run ${(x.pass.slower * 100).toFixed(x.pass.slower < 0.0095 ? 1 : 0)}% slow and turn about ${x.pass.offYds.toFixed(1)} yards off. That gets better every offseason, faster the more your staff calls it.`;
}

/** The word on a play's card, where it moves their reactions by more than 17%. */
export function pickerTag(f: number | null): { word: string; good: boolean } | null {
  if (f === null) return null;
  const word = knownWord(f);
  return word === 'Surprise' ? { word, good: true } : word === 'Solved' ? { word, good: false } : null;
}
/** "50% learned", for a pass your team doesn't run clean yet; nothing for a run, which is run the same however new. */
export const learnedNote = (e: Parameters<typeof executionOf>[0]): string => { const x = executionOf(e), p = Math.round(x.known * 100); return x.pass && p < 100 ? `${p}% learned` : ''; };

export interface PlayStanding {
  /** Every other team's defense, best known first. */
  defenses: { team: TeamId; known: number }[];
  /** The middle one of them. */
  known: number;
  /** Whether defenses in this league learn plays at all (adaptation speed). */
  learning: boolean;
  /** Your team's hold on it; null when it isn't in your book. */
  mine: Execution | null;
}

/** Where a play stands today: each other staff's film, this season's games so far (`tape`) included, as a game next week would read it. Null in a league without staffs. */
export function standingOf(state: FranchiseState, pid: string, tape?: Tape): PlayStanding | null {
  const a = adaptNow(state), learning = learningIn(state), n = state.league.teams.length;
  if (!a) return null;
  // Only this play's line of the film is needed. Each team as if you were next: it has watched what you've shown.
  const l = tape?.plays[pid], live = tape?.live, r = ratesOf(state), n1 = (m: Readonly<Record<string, number>>): Record<string, number> => (m[pid] ? { [pid]: m[pid]! } : {});
  const film: Tape = { ...emptyTape(), plays: l ? { [pid]: l } : {}, ...(live ? { live: Object.fromEntries(Object.entries(live).map(([o, by]) => [o, Object.fromEntries(Object.entries(by).map(([d, m]) => [d, n1(m)]))])) } : {}), ...(tape?.own ? { own: onlyPlay(tape.own, pid) } : {}) };
  const seen = (s: TeamStaff): TeamStaff => staffBefore({ ...withLearning(s, learning), beliefs: s.beliefs[pid] ? { [pid]: s.beliefs[pid]! } : {}, defense: {} }, film, state.userTeamId ?? '', r);
  const defenses = Object.values(a.staffs).filter((s) => s.teamId !== state.userTeamId).map((s) => ({ team: s.teamId, known: familiarity(seen(s), pid, n) }))
    .sort((x, y) => y.known - x.known || (x.team < y.team ? -1 : 1));
  if (!defenses.length) return null;
  const e = state.userTeamId ? a.staffs[state.userTeamId]?.book.find((b) => b.program.id === pid) : undefined;
  return { defenses, learning: r.defense > 0, known: defenses[Math.floor(defenses.length / 2)]!.known, mine: e ? executionOf(e) : null };
}
