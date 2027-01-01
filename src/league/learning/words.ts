/**
 * The way a league learns, in plain words (./config.ts, docs/decisions/new_learning.md): what each system is, and what
 * each slider means at the number it is on. Every size said here is worked out from the numbers the code uses
 * (`weightsAt`, `playersFilm`; test/client/learning_screen.test.ts). Pure.
 */
import { DEFAULT_SHARED_FILM } from '../shared_film';
import { DEFAULT_LEARNING, SLIDER, fullLearning, type LearningSystem } from './config';
import { weightsAt } from './film';
import { playersFilm } from './players';
import type { LearningStamp } from './stamp';

export type LearningSlider = 'coaches' | 'players';
export const LEARNING_SLIDERS: readonly LearningSlider[] = ['coaches', 'players'];

export const SYSTEM_LABEL: Record<LearningSystem, string> = { classic: 'Classic', new: 'New' };
export const SYSTEM_SAYS: Record<LearningSystem, string> = {
  classic: 'Every coach studies every game in the league. This is how it has always worked.',
  new: 'Coaches learn from their own games. Two sliders set how much they, and the players, take from everyone else.',
};
/** What switching does, under the choice. */
export const SYSTEM_SWITCH: Record<LearningSystem, string> = {
  classic: 'You can try New and come back: Classic goes on studying every season while New is on.',
  new: 'You can switch back to Classic whenever you like. It goes on studying meanwhile, but won’t have the plays teams draw up on New.',
};

export const SLIDER_LABEL: Record<LearningSlider, string> = { coaches: 'Coaches learn from others', players: 'Players learn from others' };
/** What both sliders are, once, above them. */
export const SLIDERS_SAY = 'A coach’s own snaps and a player’s own tries always count in full. These set how much other people’s count. How fast anyone learns is the setting above.';

/** A slider's value as it is shown: "1.0". */
export const sliderText = (v: number): string => v.toFixed(1);

const pct = (v: number): string => `${Math.max(1, Math.round(v * 100))}%`;
/** What a slider means at `v`, in a league of `teams`. */
export function sliderNow(which: LearningSlider, v: number, teams: number): string {
  if (which === 'players') {
    const tries = playersFilm({ config: { ...DEFAULT_LEARNING, players: v } }, DEFAULT_SHARED_FILM).tries;
    if (!tries) return 'A player goes only by what he has tried himself. What others at his position find out never reaches him.';
    return `What others at his position have found counts like ${tries} ${tries === 1 ? 'try' : 'tries'} of his own${v === 1 ? ', the same as on Classic' : ''}.`;
  }
  const { near, far } = weightsAt(v, teams / 2);
  if (v <= SLIDER.min) return 'Only the plays and calls they ran themselves. They still scout the next opponent, but copy nobody’s plays.';
  if (v < 1) return `Their own snaps in full. What the other team did in their games counts ${pct(near)} as much.`;
  if (v === 1) return 'Both sides of every game they played. From other games, only scouting of their next opponent. They can copy a play that was run on them.';
  if (v < SLIDER.max) return `Both sides of their own games in full. Each other game in the league counts ${pct(far)} as much.`;
  return 'Every game in the league counts as much as their own, about what Classic does.';
}
/** What 1.0 stands for, wherever the slider is, and what moving it does, each way. */
export const SLIDER_MOVES: Record<LearningSlider, { lower: string; standard: string; higher: string }> = {
  coaches: { lower: 'Lower: each staff goes its own way, on less film.', standard: '1.0: both sides of their own games.', higher: 'Higher: staffs share more film, so they see the same things work.' },
  players: { lower: 'Lower: each man finds out for himself.', standard: '1.0: his position’s lessons, as on Classic.', higher: 'Higher: what pays for one spreads to everyone at his position.' },
};

/** The setting as lines for a list of what's bent from the league's standard (`standard`: the system it was made on, ./made_on.ts; its sliders at 1.0). */
export function learningLines(s: unknown, standard: LearningSystem = 'classic'): string[] {
  const l = fullLearning(s);
  if (l.system === standard && (l.system === 'classic' || !slidersMoved(l))) return [];
  if (l.system === 'classic') return ['Classic learning'];
  return [`New learning: coaches ${sliderText(l.coaches)}, players ${sliderText(l.players)}`];
}
/** How many of the sliders are off 1.0. */
const slidersMoved = (l: Record<LearningSlider, number>): number => LEARNING_SLIDERS.filter((x) => l[x] !== DEFAULT_LEARNING[x]).length;
/** How many things the setting changes from the league's standard: the system, and on New each slider off 1.0. */
export function learningCount(s: unknown, standard: LearningSystem = 'classic'): number {
  const l = fullLearning(s);
  return (l.system === standard ? 0 : 1) + (l.system === 'new' ? slidersMoved(l) : 0);
}

const LEARNING_LABEL = 'Learning';
export interface LearningEdit { label: string; before: string; after: string; week: number }
/** Is this the label of a change to what the league learns from? */
export const isLearning = (label: string): boolean => label === LEARNING_LABEL || LEARNING_SLIDERS.some((s) => SLIDER_LABEL[s] === label);
type Learned = readonly [system: LearningSystem, coaches: number, players: number];
const CLASSIC: Learned = ['classic', DEFAULT_LEARNING.coaches, DEFAULT_LEARNING.players];

/** Each thing that differs from one way of learning to another: the system, then each slider. Classic has no sliders, so they are read as at 1.0 there, and going back to it is one change. */
function between(was: Learned, now: Learned): Omit<LearningEdit, 'week'>[] {
  const from = was[0] === 'new' ? was : CLASSIC, out: Omit<LearningEdit, 'week'>[] = [];
  if (was[0] !== now[0]) out.push({ label: LEARNING_LABEL, before: SYSTEM_LABEL[was[0]], after: SYSTEM_LABEL[now[0]] });
  if (now[0] === 'new') LEARNING_SLIDERS.forEach((s, i) => { const a = from[i + 1] as number, b = now[i + 1] as number; if (a !== b) out.push({ label: SLIDER_LABEL[s], before: sliderText(a), after: sliderText(b) }); });
  return out;
}

/** What changes from one setting to another: "Learning: Classic → New", then each slider that differs. On Classic the sliders do nothing, so a change of them alone is none. */
export function learningChanges(was: unknown, next: unknown): string[] {
  const at = (x: unknown): Learned => { const l = fullLearning(x); return [l.system, l.coaches, l.players]; };
  return between(at(was), at(next)).map((e) => `${e.label}: ${e.before} → ${e.after}`);
}

/** What the league learned by when a season ended (./stamp.ts). A season with no record was on Classic throughout. */
export const learnedAfter = (stamps: readonly LearningStamp[] | undefined): Learned => { const l = stamps?.at(-1); return l ? [l[1], l[2], l[3]] : CLASSIC; };
/** What a league's first season has to be a change from: the system it started on, its sliders at 1.0. Starting on New is no change. */
export const learnedFirst = (stamps: readonly LearningStamp[] | undefined): Learned => { const l = stamps?.[0]; return l && l[0] <= 1 ? [l[1], CLASSIC[1], CLASSIC[2]] : CLASSIC; };
/** Each change of it in a season, against how the one before ended (`before`), in the order they were made (as `speedEdits`, ../adapt/speed_words.ts). */
export function learningEdits(stamps: readonly LearningStamp[] | undefined, before: Learned = CLASSIC): LearningEdit[] {
  const out: LearningEdit[] = [];
  let was = before;
  for (const [week, ...now] of stamps?.length && stamps[0]![0] <= 1 ? stamps : [[1, ...CLASSIC] as LearningStamp, ...(stamps ?? [])]) { out.push(...between(was, now).map((e) => ({ ...e, week }))); was = now; }
  return out;
}
