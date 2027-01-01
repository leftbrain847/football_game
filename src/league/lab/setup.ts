/**
 * League setup before a new league's first game (every start; a draft start before its draft): the sandbox and the
 * commissioner's rulebook applied from season 1, and the rules lab's findings handed to every staff's draft board.
 *
 * Elsewhere a rule change takes effect next season: the season in progress keeps its rules. A league that hasn't
 * played has no season in progress, so here everything applies now: the rules go into the league's rulebook (read
 * when season 1 starts), and a rookie draft's class takes the player shapes. Everyone already in the league keeps his own
 * body unless asked (`reshapeNow`; J, 2026-12-30: "only draft classes catch changes by default"). Pure.
 */
import { deepMerge, type DeepPartial, type GameConfig } from '../../../engine/src';
import { draftOf, withPosPrefs } from '../../franchise/draft';
import { autoDepthChart } from '../../franchise/generate';
import type { FranchiseState } from '../../franchise/types';
import { withRules, type RuleValue } from '../rulebook';
import { applySandbox, leagueEngine, reshapePlayers, rulebookPart, sandboxEngine, sandboxOf, type SandboxSettings } from '../sandbox';
import { leagueFor, leagueOf, withLeague } from '../saved';
import { DEFAULT_LAB_PREFS, type LabPrefsConfig } from './config';
import { labOf, labPrefs, rulesKey, withLab, type LabRecord, type LabResult } from './index';

/** A franchise whose league hasn't played a game: setup applies now, from season 1. */
export const beforeFirstSeason = (state: FranchiseState): boolean => (leagueOf(state)?.history.length ?? 0) === 0;

/** The rules the league will play season 1 under (rulebook, physics, house rules): `LeagueWorld.rules`. */
export const setupRules = (state: FranchiseState): DeepPartial<GameConfig> => leagueFor(state).rules;

/**
 * The rules a setup would give, without applying it (the lab and the play test read this): `rulebook` (rule id →
 * value) over the league's rulebook, and the sandbox's engine settings on top.
 */
export function rulesOf(state: FranchiseState, sandbox: SandboxSettings, rulebook: Record<string, RuleValue> = {}): DeepPartial<GameConfig> {
  const book = withRules(rulebookPart(setupRules(state), sandboxEngine(sandboxOf(state))), rulebook), engine = leagueEngine(sandbox, { rules: setupRules(state), sandbox: sandboxOf(state) });
  return (Object.keys(engine).length ? deepMerge(engine as GameConfig, book as GameConfig) : book) as DeepPartial<GameConfig>;
}

/**
 * Apply a setup from season 1: the rulebook picks and the sandbox into the league's rules, the sandbox saved in the
 * franchise, every staff's coaching drawn, and (player shapes) this draft's class reshaped; `reshapeNow`: every player.
 * A full draft's pool is the league itself, not a class, so it waits for `reshapeNow` too. The franchise is otherwise
 * untouched (rosters, the draft in progress). Throws once the league has played. A screen applies every edit to the
 * franchise as it was before setup, so unticking the box is the same as never having ticked it.
 */
export function applySetup(state: FranchiseState, sandbox: SandboxSettings, rulebook: Record<string, RuleValue> = {}, opts: { reshapeNow?: boolean } = {}): FranchiseState {
  if (!beforeFirstSeason(state)) throw new Error('setup applies before the first season only');
  // A new league's staffs date from the season it plays (the clock sits in the year before while the draft is on).
  const d = draftOf(state);
  const league = leagueOf(state) ?? leagueFor(d ? { ...state, clock: { year: d.seasonYear, phase: 'preseason', week: 0 } } : state);
  let w = { ...league, franchise: state, rules: withRules(rulebookPart(league.rules, sandboxEngine(sandboxOf(state))), rulebook) };
  w = applySandbox(w, sandbox, opts);
  if (d?.kind === 'rookie' && sandbox.players) w = { ...w, franchise: reshapePlayers(w.franchise, sandbox.players, d.pool) };
  const { franchise, ...rest } = w;
  // A preseason start has no draft to set the charts after: reshaped rosters line up by who they are now.
  return withLeague(!d && opts.reshapeNow && sandbox.players ? withFreshCharts(franchise) : franchise, rest);
}

/** Every team's depth chart made again from its roster as it is. */
const withFreshCharts = (s: FranchiseState): FranchiseState =>
  ({ ...s, depthCharts: { ...s.depthCharts, ...Object.fromEntries(s.league.teams.map((t) => [t.id, autoDepthChart(s, t.id)])) } });

/** The season these rules start with: the draft's own, or (no draft on) the one the clock is at. */
export const firstSeasonOf = (state: FranchiseState): number => draftOf(state)?.seasonYear ?? state.clock.year;

/** Whether a lab on file was run under the rules the league has now. */
export const labIsCurrent = (state: FranchiseState): boolean => labOf(state)?.rulesKey === rulesKey(setupRules(state));

/** Every staff's position values from the lab, put on the draft in progress (none in progress: the franchise as is). */
export function withLabDraft(state: FranchiseState, lab: Pick<LabRecord, 'here' | 'standard'>, cfg: LabPrefsConfig = DEFAULT_LAB_PREFS): FranchiseState {
  return withPosPrefs(state, labPrefs(lab, state.league.teams.map((t) => t.id), state.seed, cfg));
}

/**
 * A lab's findings kept in the franchise (`extra.lab`, no save version bump) and on the draft in progress. Rules at
 * the standard (`here` is `standard`): nothing kept, and the draft values every position as the trade model does.
 */
export function withStudy(state: FranchiseState, here: LabResult, standard: LabResult): FranchiseState {
  const rec: LabRecord = { rulesKey: rulesKey(setupRules(state)), here, standard };
  return withLabDraft(withLab(state, rec), rec);
}

export { sandboxOf };
