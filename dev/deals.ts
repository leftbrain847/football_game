/**
 * Dev-only page (never built into the app): the "Deals ending" sheet over a league some summers old, served by `vite` at
 * /football-game/dev/deals.html. The summers are the game's own, with men having a say switched on; only the records are
 * made up (no game is played here). `?team=` which team, `?open=` how many rows start open, `?gone` scrolls to last summer.
 */
import '../src/client/franchise/franchise.css';
import { generateFranchise } from '../src/franchise';
import { franchiseOf, newSeason, newWorld, offseason, DEFAULT_LEAGUE_SIM_CONFIG, type LeagueSeason, type LeagueWorld } from '../src/league';
import { DEFAULT_STAY_CONFIG } from '../src/league/mind/stay';
import { CHECKPOINT_KEY } from '../src/league/store/rewind';
import { openDeals } from '../src/client/franchise/deals';

const q = new URLSearchParams(location.search), cfg = { ...DEFAULT_LEAGUE_SIM_CONFIG, stay: { ...DEFAULT_STAY_CONFIG, enabled: true } };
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
const team = w.franchise.league.teams[Number(q.get('team') ?? 6)]!.id, f = franchiseOf(w, team), season = made(w, 4, 9);
openDeals({ ...f, extra: { ...f.extra, [CHECKPOINT_KEY]: { kind: 'year-checkpoint', v: 1, year: season.year, week: season.week, season } } }, team);
[...document.querySelectorAll('details')].slice(0, Number(q.get('open') ?? 0)).forEach((d) => { d.open = true; });
if (q.has('gone')) { const last = [...document.querySelectorAll('.dl-part')].at(-1)!; last.querySelectorAll('details').forEach((d, i) => { d.open = i < 3; }); last.scrollIntoView(); }
document.body.dataset['ready'] = '1';
