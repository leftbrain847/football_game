/**
 * One practice snap and what it was worth: a real engine snap played out and scored in expected points for the
 * offense, house rules and all. What offenses practice new plays with (`practiceTotal`, ./learn.ts) and defenses
 * their answers (./defense_ideas.ts). Pure.
 */
import { applyPlay, runPlay, startSeries, type PlaySetup, type PlayState, type ResolvedConfig, type RunPlayOptions, type SimEvent } from '../../../engine/src';
import { DEFAULT_EPA_CONFIG, rulePoints, snapEpa, type EpModel, type EpaConfig } from './epa';

export interface Rep {
  /** The game's settings the drive starts under (its spot and score), and the snap's own. */
  drive: ResolvedConfig;
  config: ResolvedConfig;
  /** What a design goes on, when the snap carries men sent somewhere already and the design stands in their place. Absent: `config`. */
  bare?: ResolvedConfig;
  setup: PlaySetup;
  inputs: NonNullable<RunPlayOptions['inputs']>;
}

/** What a finished snap was worth to the offense: EPA, and what a house rule put on the scoreboard for it. `events`: the whole snap's (read only by house rules). */
export function worthOf(rep: Pick<Rep, 'drive' | 'config' | 'setup'>, end: PlayState, events: readonly SimEvent[], ep: EpModel, cfg: EpaConfig = DEFAULT_EPA_CONFIG): number {
  const { config, setup } = rep, s0 = startSeries(rep.drive), house = config.customRules.list.length > 0;
  const series = { ...s0, drive: { ...s0.drive, down: setup.down, distance: setup.distance, yardsToGoal: setup.yardsToGoal } };
  const after = applyPlay(series, end, config, house ? events : undefined), last = after.last ?? { outcome: 'continue' as const, yards: 0 }, nd = after.drive;
  const plain = house && cfg.rulePoints ? applyPlay(series, end, { ...config, customRules: { ...config.customRules, list: [] } }, events) : null;
  const ruled = plain ? rulePoints(series.score, { score: after.score, outcome: last.outcome }, { score: plain.score, outcome: plain.last?.outcome ?? 'continue' }, series.drive.offense, cfg) : 0;
  return snapEpa(ep, series.drive, last.outcome, { down: nd.down, distance: nd.distance, yardsToGoal: nd.yardsToGoal, sameOffense: nd.offense === series.drive.offense }, cfg) + ruled;
}

/** Plays the snap; what it was worth. */
export function repEpa(rep: Rep, ep: EpModel, cfg: EpaConfig = DEFAULT_EPA_CONFIG): number {
  const { config, setup } = rep;
  // House rules read the whole play's events (kept only when there are any).
  const seen: SimEvent[] | undefined = config.customRules.list.length ? [] : undefined;
  const r = runPlay({ config, setup, inputs: rep.inputs, ...(seen ? { inputsAt: (st: PlayState) => { seen.push(...st.events); return []; } } : {}), log: false });
  return worthOf(rep, r.state, seen ? [...seen, ...r.state.events] : [], ep, cfg);
}
