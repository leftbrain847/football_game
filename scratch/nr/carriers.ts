// How much a ball carrier's weight counts, twice (classic) and once: the same seasons, each summer run both ways.
import { afterSeason, newWorld, pendingJobs, playJob, ruledOf, startYear, withResults, DEFAULT_LEAGUE_SIM_CONFIG, type LeagueWorld } from '../../src/league';
import { generateFranchise } from '../../src/franchise';
import { applySandbox } from '../../src/league/sandbox';
import { leaguePrefs } from '../../src/league/adapt/prefs';
import { usageModelOf } from '../../src/league/world';
import { adaptInUse } from '../../src/league/learning/state';
const seed = Number(process.argv[2]), years = Number(process.argv[3] ?? 4), C = DEFAULT_LEAGUE_SIM_CONFIG;
const cfg = { ...C, calendar: { ...C.calendar, regularSeasonWeeks: 11 }, schedule: { ...C.schedule, gamesPerSeason: 10, byeWindow: { first: 4, last: 8 } }, playoffs: { ...C.playoffs, perConference: 4, byes: 0 }, game: { ...C.game, engine: { ...C.game.engine, clock: { quarterSeconds: 300 } } } } as typeof C;
const L = (change: boolean) => ({ learning: { system: 'new' as const, matrix: { enabled: false }, practice: { enabled: false }, change: { enabled: change } } });
let w: LeagueWorld = applySandbox(newWorld(generateFranchise(seed, { league: { conferences: 1, divisionsPerConference: 2, teamsPerDivision: 4 } }), { adaptive: true }), L(true));
const wt = (ps: { weightLb: number }[]) => Math.round(ps.reduce((a, p) => a + p.weightLb, 0) / Math.max(1, ps.length));
for (let y = 0; y < years; y++) {
  let j = startYear(w, cfg); while (pendingJobs(j).length) j = withResults(j, pendingJobs(j).map((x) => playJob(j.context, x)));
  const ruled = ruledOf(j.start, cfg), run = (on: boolean) => afterSeason(applySandbox(j.start, L(on)), j.season, ruled, cfg), once = run(true), twice = run(false);
  const teams = w.franchise.league.teams.map((t) => t.id), model = usageModelOf({ ...twice, franchise: twice.franchise });
  const prefs = leaguePrefs(adaptInUse(twice)!.staffs, null), all = teams.flatMap((t) => Object.entries(prefs[t]!));
  const rbs = Object.values(twice.franchise.players).filter((p) => ['RB'].includes(p.position));
  const worthSpread = (() => { const v = rbs.map((p) => model.bodyPoints(teams[0]!, 'RB', p.weightLb)); return [Math.min(...v), Math.max(...v)]; })();
  const year = j.season.year, picks = (x: LeagueWorld) => Object.values(x.franchise.players).filter((p) => p.draft?.year === year && p.draft.round > 0);
  const slot = (x: LeagueWorld) => new Map(picks(x).map((p) => [p.id, p.draft!.pick] as const)), a = slot(once), b = slot(twice);
  const carriers = picks(twice).filter((p) => ['RB', 'WR', 'TE'].includes(p.position) && a.has(p.id)), moved = carriers.map((p) => Math.abs(a.get(p.id)! - b.get(p.id)!));
  console.log(JSON.stringify({ seed, year, prefMeanAbs: +(all.reduce((s, [, v]) => s + Math.abs(v), 0) / Math.max(1, all.length)).toFixed(3), prefMax: Math.max(0, ...all.map(([, v]) => Math.abs(v))), bodyPointsRB: worthSpread, samePick: moved.filter((m) => m === 0).length, carriers: moved.length, meanMove: +(moved.reduce((s, m) => s + m, 0) / Math.max(1, moved.length)).toFixed(1), rbWeightOnce: wt(picks(once).filter((p) => p.position === 'RB')), rbWeightTwice: wt(picks(twice).filter((p) => p.position === 'RB')) }));
  w = once;
}
