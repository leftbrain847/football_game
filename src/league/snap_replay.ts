/**
 * One snap of a league game played again, as it was lined up or with something about it changed, and what the finished play
 * was worth: what the teams' practice (./trait_practice.ts) and a changed league's trial (./learning/trial.ts) compare. Pure.
 */
import { applyPlay, runPlay, type PlaySetup, type ResolvedConfig, type SimEvent } from '../../engine/src';
import { snapEpa, type EpModel } from './adapt/epa';
import type { PreparedSnap } from './match';

export type Series = Parameters<typeof applyPlay>[0];
export type Ruled = ReturnType<typeof applyPlay>;
export const outcomeOf = (x: Ruled): string => x.last?.outcome ?? 'continue';
export const valueOf = (snap: Pick<PreparedSnap, 'offense'>, series: Series, x: Ruled, ep: EpModel): number =>
  snapEpa(ep, series.drive, outcomeOf(x), { down: x.drive.down, distance: x.drive.distance, yardsToGoal: x.drive.yardsToGoal, sameOffense: x.drive.offense === snap.offense });
/** The snap played out under `pc`: how it ended, and the same end ruled with no house rules. */
export function playedOut(snap: Pick<PreparedSnap, 'inputs'>, series: Series, setup: PlaySetup, pc: ResolvedConfig): { ruled: () => Ruled; plain: () => Ruled } | null {
  const events: SimEvent[] = [];
  const r = runPlay({ config: pc, setup, inputs: [...snap.inputs], inputsAt: (s) => { events.push(...s.events); return []; }, log: false });
  events.push(...r.state.events);
  if (!r.state.result) return null;
  return { ruled: () => applyPlay(series, r.state, pc, events), plain: () => applyPlay(series, r.state, { ...pc, customRules: { ...pc.customRules, list: [] } }, events) };
}
