/**
 * Dev-only page (never built into the app): a franchise's own screens over a league some summers old, served by `vite`
 * at /football-game/dev/hub.html. The summers are the game's own; the win-loss records are made up (no game is played
 * here). `?team=` which team, `?weeks=` how far into its season (0: about to start), `?over` its season is finished.
 */
import { generateFranchise } from '../src/franchise';
import { DEFAULT_LEAGUE_SIM_CONFIG, franchiseOf, newSeason, newWorld, offseason, type LeagueSeason, type LeagueWorld } from '../src/league';
import { CHECKPOINT_KEY, checkOf, yearWorld } from '../src/league/store/rewind';
import { showHub } from '../src/client/franchise/hub';
import { installShell } from '../src/client/shell/shell';

const q = new URLSearchParams(location.search), cfg = DEFAULT_LEAGUE_SIM_CONFIG, weeks = Number(q.get('weeks') ?? 0);
const made = (w: LeagueWorld, y: number, games: number): LeagueSeason => {
  const s = newSeason(w.franchise, cfg);
  w.franchise.league.teams.forEach((t, i) => {
    const r = s.records[t.id]!;
    r.w = Math.round(((((i * 7 + y * 5) % 13) + 2) / 17) * games); r.l = games - r.w;
    for (const id of w.franchise.rosters[t.id]!.active) s.players[id] = { team: t.id, gp: games, line: {} };
  });
  return { ...s, week: games };
};
let w = newWorld(generateFranchise(9));
for (let y = 0; y < 4; y++) w = offseason(w, made(w, y, 17), cfg).world;
const team = w.franchise.league.teams[Number(q.get('team') ?? 3)]!.id, over = q.has('over'), games = over ? 18 : weeks;
let f = franchiseOf(w, team);
if (games) {
  const season = { ...made(w, 4, games), ...(over ? { champion: w.franchise.league.teams[0]!.id } : {}) };
  f = { ...f, extra: { ...f.extra, [CHECKPOINT_KEY]: { kind: 'year-checkpoint', v: 1, year: season.year, week: season.week, season, check: checkOf(yearWorld(f)) } } };
}
installShell();
showHub(f, null, { onBack: () => undefined, onExport: () => undefined });
document.body.dataset['ready'] = '1';
