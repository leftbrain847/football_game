/**
 * Dev-only page (never built into the app): the staff screens of a league whose former players coach
 * (src/league/mind/coaching.ts), served by `vite` at /football-game/dev/coaches.html. The summers are the game's own;
 * the win-loss records and points are made up (no game is played here). `?years=` how many (24), `?see=` staff (a team's
 * staff card), rival (the coach you face), him (a coach as he was as a player), hall.
 */
import { generateFranchise } from '../src/franchise';
import { hashNormal } from '../src/franchise/trade/noise';
import { DEFAULT_LEAGUE_SIM_CONFIG, franchiseOf, newSeason, newWorld, offseason, type LeagueSeason, type LeagueSimConfig, type LeagueWorld } from '../src/league';
import { coachTraits } from '../src/league/adapt/coach';
import { DEFAULT_COACHING_CONFIG, jobNow, withNewCoaches } from '../src/league/mind/coaching';
import { DEFAULT_MENTOR_CONFIG } from '../src/league/mind/mentor';
import { openCoach, rivalCoachRow, staffList, traitLines } from '../src/client/franchise/coach';
import { page, appBar } from '../src/client/kit';
import { installShell } from '../src/client/shell/shell';
import { el } from '../src/client/ui';

const q = new URLSearchParams(location.search), years = Number(q.get('years') ?? 24), see = q.get('see') ?? 'staff';
const cfg: LeagueSimConfig = { ...DEFAULT_LEAGUE_SIM_CONFIG, mentor: { ...DEFAULT_MENTOR_CONFIG, enabled: true }, coaching: { ...DEFAULT_COACHING_CONFIG, enabled: true } };
/** A season nobody played: records and points drawn, a team a little like itself from year to year. */
const made = (w: LeagueWorld): LeagueSeason => {
  const s = newSeason(w.franchise, cfg);
  for (const t of w.franchise.league.teams) {
    const r = s.records[t.id]!, of = (k: string): number => 0.7 * hashNormal(5, k, t.id, Math.floor(s.year / 5)) + 0.5 * hashNormal(5, k, t.id, s.year);
    r.pf = Math.round(390 + 60 * of('pf')); r.pa = Math.round(390 - 60 * of('pa'));
    r.w = Math.max(0, Math.min(17, Math.round(8.5 + (r.pf - r.pa) / 25))); r.l = 17 - r.w;
    for (const id of w.franchise.rosters[t.id]!.active) s.players[id] = { team: t.id, gp: 17, line: {} };
  }
  return { ...s, week: s.schedule.weeks, champion: w.franchise.league.teams[0]!.id };
};
let w = newWorld(generateFranchise(Number(q.get('seed') ?? 9)), { adaptive: true });
for (let y = 0; y < years; y++) {
  const season = made(w), gp = Object.fromEntries(Object.entries(season.players).map(([id, p]) => { const c = w.careers[id]; return [id, { gp: (c?.gp ?? 0) + 17, seasons: (c?.seasons ?? 0) + 1, first: c?.first ?? season.year, last: season.year, line: {}, teams: [...new Set([...(c?.teams ?? []), p.team])] }]; }));
  w = offseason({ ...w, careers: gp }, season, cfg).world;
  const c = withNewCoaches(w.adapt!.staffs, w.coaching!, season.year + 1, cfg.coaching);
  w = { ...w, adapt: { ...w.adapt!, staffs: c.staffs }, coaching: c.life };
}
const men = Object.values(w.coaching!.men), head = men.find((m) => jobNow(m)?.job === 'head' && m.jobs.length > 2) ?? men[0]!, team = jobNow(head)?.team ?? w.franchise.league.teams[0]!.id;
const f = franchiseOf(w, w.franchise.league.teams.find((t) => t.id !== team)!.id), t = f.league.teams.find((x) => x.id === team)!;
installShell();
const card = (...kids: (HTMLElement | null)[]): HTMLElement => el('section', { className: 'ui-card rh-staff' }, kids.filter((x): x is HTMLElement => !!x));
document.getElementById('app')!.appendChild(page(appBar({ kicker: 'Dev', title: `${t.city} ${t.nickname}`, back: { label: 'Back', onClick: () => undefined } }), [
  see === 'rival' ? card(rivalCoachRow(f, team, t.abbreviation)) : card(el('h3', { text: 'The staff' }), staffList(f, team), traitLines(coachTraits(w.adapt!.staffs[team]!.style, true))),
]));
if (see === 'him') openCoach(f, head.id);
if (see === 'rival') document.querySelector<HTMLButtonElement>('.co-rival')!.click();
console.log(men.filter((m) => m.jobs.some((j) => j.job !== 'position')).map((m) => `${m.name} ${m.pos}: ${m.jobs.map((j) => `${j.job} ${j.team} ${j.from}-${j.to ?? ''} ${j.end ?? ''}`).join('; ')}`).join('\n'));
document.body.dataset['ready'] = '1';
