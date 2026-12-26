/**
 * A season stage of the gauntlet: a small seeded league (the same for everyone on that stage, its rules bent by the
 * stage), your team average men around your five, one regular season simmed by the league's own engine; make the
 * playoffs to clear it. The league is built from the stage's seed; a try's seed only reseeds the season (schedule
 * draws, games, tiebreaks), so tries differ and every try can be re-simmed. Pure: a host steps it week by week.
 */
import { deepMerge, type GameConfig } from '../../../engine/src';
import { POSITION_SPECS, baselineRatings, type FranchiseState, type TeamId } from '../../franchise';
import { generateFranchise } from '../../franchise/generate';
import { deriveSeed } from '../../franchise/seeds';
import { DEFAULT_LEAGUE_SIM_CONFIG, type GamePlan, type LeagueSimConfig } from '../config';
import { newSeason, playWeek, rankTeams, seedConferences, type LeagueSeason } from '../season';
import { regularSeasonOver } from '../season';
import { SANDBOX_LIMITS } from '../sandbox';
import { DEFAULT_GAUNTLET, type GauntletConfig, type GauntletPlan } from './config';
import { GAUNTLET_ENGINE, PICK_SLOTS, bendsLayer, boughtOf, spentRatings, type Gauntlet, type Spend, type Stage } from './index';

/** A season stage ready to sim: the league (your team set up), the sim settings under the stage's rules, your team. */
export interface SeasonStageGame { state: FranchiseState; cfg: LeagueSimConfig; team: TeamId }

/** The league settings a season stage sims with (short games, few weeks, its playoff line). */
export function seasonSimConfig(stage: Stage, cfg: GauntletConfig = DEFAULT_GAUNTLET, plans?: Record<TeamId, GamePlan>): LeagueSimConfig {
  const S = cfg.season, D = DEFAULT_LEAGUE_SIM_CONFIG;
  // (Over the league's own layer, so a gauntlet season plays the Next gameplay features like every league game.)
  const engine = deepMerge(deepMerge({ ...D.game.engine, clock: { quarterSeconds: S.quarterSeconds } } as GameConfig, GAUNTLET_ENGINE as GameConfig), bendsLayer(stage.bends) as GameConfig);
  return {
    ...D,
    game: { ...D.game, engine, ...(plans ? { plans } : {}) },
    calendar: { ...D.calendar, regularSeasonWeeks: S.weeks },
    schedule: { ...D.schedule, gamesPerSeason: S.games, byeWindow: S.byeWindow },
    playoffs: { ...D.playoffs, perConference: S.playoffTeams, byes: 0 },
  };
}

/** A season stage's game plan by id (unknown or none: the first, Balanced). */
export const planOf = (id: string | undefined, cfg: GauntletConfig = DEFAULT_GAUNTLET): GauntletPlan => cfg.plans.find((p) => p.id === id) ?? cfg.plans[0]!;

/** What else a season stage reads: the AI teams' fives (from the draft, in seat order) and your game plan's id. */
export interface SeasonStageOptions { others?: readonly (readonly string[])[]; plan?: string }

/**
 * The stage's league (J, 2026-12-07: "Only QB, RB, WR and TE differ between teams"): every man on every team is an
 * average man for his position (the position baseline, the mean body), then each team's five are written over its
 * chart's starters at QB, X, Z, Y, RB: yours (spends included) on your team, the AI drafters' on the others (league
 * order, seat order). Your game plan rides the sim settings (`GameSimConfig.plans`).
 */
export function seasonStageGame(g: Gauntlet, stage: Stage, picks: readonly string[], spends: readonly Spend[], seed: number, opts: SeasonStageOptions = {}, cfg: GauntletConfig = DEFAULT_GAUNTLET): SeasonStageGame {
  if (stage.kind !== 'season') throw new Error('not a season stage');
  const S = cfg.season, leagueSeed = deriveSeed(g.seed, 'season', stage.index);
  const built = generateFranchise(leagueSeed, { league: { conferences: 1, divisionsPerConference: S.divisions, teamsPerDivision: S.teamsPerDivision } });
  const teams = built.league.teams;
  const team = teams[leagueSeed % teams.length]!.id;
  const players = { ...built.players };
  for (const t of teams) {
    const roster = built.rosters[t.id]!;
    for (const id of [...roster.active, ...roster.practice, ...roster.reserve]) {
      const p = players[id];
      if (!p) continue;
      const spec = POSITION_SPECS[p.position];
      players[id] = { ...p, ratings: baselineRatings(p.position), heightIn: Math.round(spec.heightIn.mean), weightLb: Math.round(spec.weightLb.mean), injury: null };
    }
  }
  const write = (teamId: TeamId, five: readonly string[], bought: readonly Record<string, number>[]): void => {
    const chart = built.depthCharts[teamId]!;
    five.forEach((pid, i) => {
      const mine = g.pool.find((x) => x.id === pid), slot = PICK_SLOTS[i]! as keyof typeof chart.slots;
      const starter = chart.slots[slot]?.[0];
      const p = starter ? players[starter] : undefined;
      if (!p || !mine) return;
      players[p.id] = { ...p, firstName: mine.firstName, lastName: mine.lastName, jersey: mine.jersey, heightIn: mine.heightIn, weightLb: mine.weightLb, ratings: spentRatings(mine, bought[i] ?? {}) };
    });
  };
  write(team, picks, boughtOf(spends));
  teams.filter((t) => t.id !== team).forEach((t, k) => { const five = opts.others?.[k]; if (five) write(t.id, five, []); });
  // Ratings past 100 and below 0 count through the sandbox's wide rating map (bridge.ts `ratingMapOf`).
  const extra = { ...built.extra, sandbox: { ratingMax: SANDBOX_LIMITS.engine.ratingMapMax, ratingMin: SANDBOX_LIMITS.engine.ratingMapMin } };
  const plan = planOf(opts.plan, cfg);
  const plans = plan.runShift || plan.risk !== 1 ? { [team]: { runShift: plan.runShift, risk: plan.risk } } : undefined;
  return { state: { ...built, players, extra, userTeamId: team, seed }, cfg: seasonSimConfig(stage, cfg, plans), team };
}

/** Where your team stands: its record, its rank, and whether it's in the playoff line. */
export interface SeasonStanding { w: number; l: number; t: number; rank: number; teams: number; made: boolean }

export function seasonStanding(sg: SeasonStageGame, s: LeagueSeason): SeasonStanding {
  const r = s.records[sg.team]!, ids = sg.state.league.teams.map((t) => t.id);
  const made = seedConferences(sg.state, s, sg.cfg).flat().includes(sg.team);
  return { w: r.w, l: r.l, t: r.t, rank: rankTeams(sg.state, s, ids).indexOf(sg.team) + 1, teams: ids.length, made };
}

/** The season, a week at a time (a host yields between weeks); `done` once the regular season is over. */
export function* seasonWeeks(sg: SeasonStageGame): Generator<{ week: number; weeks: number }, LeagueSeason, void> {
  let s = newSeason(sg.state, sg.cfg);
  while (!regularSeasonOver(s)) {
    s = playWeek(sg.state, s, sg.cfg);
    yield { week: s.week, weeks: s.schedule.weeks };
  }
  return s;
}

/** The whole season at once (tests, re-sim checks). */
export function simSeasonStage(sg: SeasonStageGame): { season: LeagueSeason; standing: SeasonStanding } {
  const it = seasonWeeks(sg);
  let r = it.next();
  while (!r.done) r = it.next();
  return { season: r.value, standing: seasonStanding(sg, r.value) };
}

/** The standing as the attempt's outcome line: "5–1, 2nd of 8: in the playoffs". */
export const standingLine = (st: SeasonStanding): string =>
  `${st.w}–${st.l}${st.t ? `–${st.t}` : ''}, ${ordinal(st.rank)} of ${st.teams}: ${st.made ? 'in the playoffs' : 'out of the playoffs'}`;

const ordinal = (n: number): string => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
