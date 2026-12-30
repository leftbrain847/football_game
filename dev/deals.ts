/**
 * Dev-only page (never built into the app): the "Deals ending" sheet over a league some summers old, served by `vite` at
 * /football-game/dev/deals.html. The summers are the game's own, with men having a say switched on; only the records are
 * made up (no game is played here). `?team=` which team, `?open=` how many rows start open, `?gone` scrolls to last summer,
 * `?word` has every team make two promises in each of the last two summers (`?to` scrolls there).
 */
import '../src/client/franchise/franchise.css';
import { generateFranchise, type FranchiseState } from '../src/franchise';
import { franchiseOf, newSeason, newWorld, offseason, weekStep, DEFAULT_LEAGUE_SIM_CONFIG, type LeagueSeason, type LeagueWorld } from '../src/league';
import { DEFAULT_STAY_CONFIG } from '../src/league/mind/stay';
import { stayPreview } from '../src/league/mind/stay_before';
import { promise } from '../src/league/mind/word';
import { CHECKPOINT_KEY } from '../src/league/store/rewind';
import { openDeals } from '../src/client/franchise/deals';
import { el } from '../src/client/ui';
import { teamName } from '../src/teams';

const q = new URLSearchParams(location.search), cfg = { ...DEFAULT_LEAGUE_SIM_CONFIG, stay: { ...DEFAULT_STAY_CONFIG, enabled: true } };
const made = (w: LeagueWorld, y: number, games: number): LeagueSeason => {
  const s = newSeason(w.franchise, cfg);
  w.franchise.league.teams.forEach((t, i) => {
    const r = s.records[t.id]!;
    r.w = Math.round(((((i * 7 + y * 5) % 13) + 2) / 17) * games); r.l = games - r.w;
    for (const id of w.franchise.rosters[t.id]!.active) s.players[id] = { team: t.id, gp: games, line: {} };
  });
  // Every week counted for the men who were promised a job, as a season does.
  const step = weekStep(w, { ...cfg, inSeason: { enabled: false } });
  let x: LeagueSeason = s;
  for (let k = 1; k <= games; k++) { const before = x; x = { ...x, week: k, games: [...x.games, ...x.schedule.games.filter((g) => g.week === k).map((g) => ({ ...g, score: [1, 0] as [number, number], ot: false, plays: 1 }))], out: [...(x.out ?? []), []] }; if (step) x = step(x, before); }
  return { ...x, games: [] };
};
/** Two promises a team, to men its staff wants: one a job, one that he is safe. */
const vowed = (w: LeagueWorld, s: LeagueSeason): LeagueWorld => {
  let f = w.franchise;
  for (const t of w.franchise.league.teams) {
    const want = stayPreview(w.franchise, t.id, s, () => ({}), cfg).filter((r) => r.staff === 'wants'), sits = want.find((r) => !r.facts.starts) ?? want[1], other = want.find((r) => r !== sits);
    if (sits) f = promise(f, t.id, sits.player, 'start');
    if (other) f = promise(f, t.id, other.player, 'safe');
  }
  return { ...w, franchise: f };
};
let w = newWorld(generateFranchise(9));
for (let y = 0; y < 4; y++) { const s = made(w, y, 17); w = offseason(q.has('word') && y > 1 ? vowed(w, s) : w, s, cfg).world; }
const season = made(w, 4, 9), teams = w.franchise.league.teams, wins = (i: number): number => season.records[teams[i]!.id]!.w;
const open = (i: number): void => {
  const team = teams[i]!.id, f = franchiseOf(w, team);
  let now: FranchiseState = { ...f, extra: { ...f.extra, [CHECKPOINT_KEY]: { kind: 'year-checkpoint', v: 1, year: season.year, week: season.week, season } } };
  openDeals({ state: () => now, edit: (next) => { now = next; } }, team);
};
// The best record, one in the middle and the worst, to see what winning does.
const ranked = teams.map((_, i) => i).sort((a, b) => wins(b) - wins(a) || a - b), picks = [ranked[0]!, ranked[16]!, ranked[31]!];
document.getElementById('app')!.replaceChildren(el('div', { className: 'dev' }, [
  el('h1', { text: 'Deals ending' }), el('p', { className: 'ui-note', text: 'A sample league four summers old. The players, prices and answers are the game’s own; the win-loss records are made up.' }),
  ...picks.map((i) => el('button', { className: 'ds-btn secondary', text: `${teamName(teams[i]!)}, ${wins(i)}-${9 - wins(i)}`, onClick: () => open(i) })),
]));
open(q.has('team') ? Number(q.get('team')) : picks[2]!);
[...document.querySelectorAll('details')].slice(0, Number(q.get('open') ?? 0)).forEach((d) => { d.open = true; });
if (q.has('gone')) { const last = [...document.querySelectorAll('.dl-part')].at(-1)!; last.querySelectorAll('details').forEach((d, i) => { d.open = i < 3; }); last.scrollIntoView(); }
if (q.has('to')) [...document.querySelectorAll('h3')].find((h) => h.textContent === 'Your word')?.scrollIntoView();
document.body.dataset['ready'] = '1';
