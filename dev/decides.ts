/**
 * Dev-only page (never built into the app): a franchise some summers old whose season is over, with its questions
 * waiting ("Who decides", docs/decisions/who_decides.md), served by `vite` at /football-game/dev/decides.html. The
 * summers are the game's own; the win-loss records are made up (no game is played here). `?team=` which team, `?who=`
 * me | ask | staff for every row (none: a new franchise's settings), `?full` deals run two seasons longer (someone has to go),
 * `?changed` an adaptive league whose house rules changed once its season was over: its teams have practice to do first,
 * `?rich=1.6` his men are paid that many times as much (over the cap).
 */
import { generateFranchise } from '../src/franchise';
import { DEFAULT_LEAGUE_SIM_CONFIG, franchiseOf, newSeason, newWorld, offseason, setRules, type LeagueSeason, type LeagueWorld } from '../src/league';
import { AREAS, withDecides, withNewDecides, type Area, type Who } from '../src/league/decide';
import { CHECKPOINT_KEY, checkOf, yearWorld } from '../src/league/store/rewind';
import { showHub } from '../src/client/franchise/hub';
import { installShell } from '../src/client/shell/shell';

const q = new URLSearchParams(location.search), cfg = DEFAULT_LEAGUE_SIM_CONFIG, who = q.get('who') as Who | null;
const made = (w: LeagueWorld, y: number): LeagueSeason => {
  const s = newSeason(w.franchise, cfg), games = 17;
  w.franchise.league.teams.forEach((t, i) => {
    const r = s.records[t.id]!;
    r.w = Math.round((((i * 7 + y * 5) % 13) + 2)); r.l = games - r.w;
    for (const id of w.franchise.rosters[t.id]!.active) s.players[id] = { team: t.id, gp: games, line: {} };
  });
  return { ...s, week: s.schedule.weeks, champion: w.franchise.league.teams[0]!.id };
};
let w = newWorld(generateFranchise(9), { adaptive: q.has('changed') });
for (let y = 0; y < 3; y++) w = offseason(w, made(w, y), cfg).world;
if (q.has('changed')) w = setRules(w, { customRules: { list: [{ when: [{ id: 'run' }, { id: 'gainAtLeast', n: 5 }], then: { id: 'offensePoints', n: 2 } }] } });
const team = w.franchise.league.teams[Number(q.get('team') ?? 3)]!.id;
let f = withNewDecides(franchiseOf(w, team));
if (who) f = withDecides(f, { team, who: Object.fromEntries(AREAS.map((a) => [a, who])) as Record<Area, Who>, simming: 'stop' });
const pay = Number(q.get('rich') ?? 1), his = new Set([...w.franchise.rosters[team]!.active]);
if (q.has('full') || pay !== 1) f = { ...f, players: Object.fromEntries(Object.entries(f.players).map(([id, p]) => {
  const c = p.contract, more = c && q.has('full') ? [c.salaries.at(-1)!, c.salaries.at(-1)!] : [];
  return [id, c ? { ...p, contract: { ...c, guaranteed: c.signingBonus, salaries: [...c.salaries, ...more].map((s) => Math.round(his.has(id) ? s * pay : s)) } } : p];
})) };
const season = made(w, 3);
f = { ...f, extra: { ...f.extra, [CHECKPOINT_KEY]: { kind: 'year-checkpoint', v: 1, year: season.year, week: season.week, season, check: checkOf(yearWorld(f)) } } };
installShell();
showHub(f, null, { onBack: () => undefined, onExport: () => undefined });
document.body.dataset['ready'] = '1';
