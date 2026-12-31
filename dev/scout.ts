/**
 * Dev-only page (never built into the app): the staff report on you over a small new league, served
 * by `vite` at /football-game/dev/scout.html. The snaps are the engine's own, run here with your roster and its passer
 * throwing (nobody played them). `?habit=run|slants|mix` picks what was called, `?off=1` turns Smarter defense off,
 * `?run=rookie&pass=legend` the levels they were played at, `?fresh=1` starts with none, to play a game and see its snaps come back.
 */
import { DEFAULT_GAME_CONFIG, runPlay, type SimEvent } from '../engine/src';
import { generateFranchise, matchLineups, type FranchiseState } from '../src/franchise';
import { NEXT_AD } from '../src/game/next/ad';
import { levelLabel, readsOf, type DifficultyId, type DifficultySettings } from '../src/game/difficulty';
import { scoutSnapOf, withScouted, type ScoutSnap } from '../src/game/scout_report';
import { newGame, nextPlay } from '../src/game/session';
import { setFaceSource } from '../src/client/faces';
import { openSeason } from '../src/client/franchise/season';
import { NEXT_STORE } from '../src/client/game/next/panel';
import { appBar, hero } from '../src/client/kit';
import { leagueSim } from '../src/client/league/job_app';
import { installShell, setShellFranchise } from '../src/client/shell/shell';
import { worldKey } from '../src/league/store/chunks';
import { teamName } from '../src/teams';

const q = new URLSearchParams(location.search), nothing = (): void => {};
if (q.get('off')) localStorage.setItem(NEXT_STORE.key, JSON.stringify({ on: true, off: ['ad'] })); else localStorage.removeItem(NEXT_STORE.key);
const f0 = generateFranchise(21, { league: { conferences: 2, divisionsPerConference: 2, teamsPerDivision: 2 } });
let f: FranchiseState = { ...f0, userTeamId: f0.league.teams[0]!.id };
const me = f.league.teams[0]!, base = DEFAULT_GAME_CONFIG;

const at: DifficultySettings = { run: (q.get('run') ?? 'pro') as DifficultyId, pass: (q.get('pass') ?? 'pro') as DifficultyId };
const level = { names: { run: levelLabel(at.run), pass: levelLabel(at.pass) }, reads: readsOf(at) };

const CALLS: Record<string, string[]> = {
  run: ['insideZone', 'power', 'insideZone', 'outsideZone', 'slants', 'power'],
  slants: ['slants', 'slants', 'stick', 'slants', 'insideZone'],
  mix: base.plays.entries.map((p) => p.id),
};
if (!q.get('fresh')) {
  const calls = CALLS[q.get('habit') ?? 'run'] ?? CALLS['run']!, lineups = matchLineups(f, me.id, f.league.teams[1]!.id);
  for (let week = 1; week <= 3; week++) {
    const snaps: ScoutSnap[] = [];
    for (let i = 0; i < 48; i++) {
      const g0 = newGame(week * 1000 + i, base), down = 1 + (i % 3), distance = [10, 6, 1 + ((i * 7) % 11)][down - 1]!;
      const g = { ...g0, series: { ...g0.series, drive: { ...g0.series.drive, down, distance } } };
      const np = nextPlay(g, base, null, lineups, [NEXT_AD.layer]), events: SimEvent[] = [], id = calls[i % calls.length]!;
      const r = runPlay({ config: { ...np.config, qb: { ...np.config.qb, policy: base.qb.policy } }, setup: np.setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId: id } }, { tick: 1, input: { type: 'snap' } }], inputsAt: (s) => (events.push(...s.events), []), log: false });
      events.push(...r.state.events);
      const s = scoutSnapOf(r.state, events, np, id);
      if (s) snaps.push(s);
    }
    f = withScouted(f, { year: f.clock.year, week, snaps, level });
  }
}
(window as unknown as { scoutState: () => FranchiseState }).scoutState = () => f;
setFaceSource(f);
installShell();
setShellFranchise({ label: me.abbreviation, team: nothing, league: nothing, roster: nothing, film: nothing, design: nothing });
openSeason({
  state: () => f, save: async (n) => { f = n; }, sim: leagueSim(), host: { world: worldKey(f), state: () => f, save: async (n: FranchiseState) => { f = n; }, open: nothing },
  frame: { bar: () => appBar({ kicker: 'Franchise', title: me.abbreviation }), top: () => [hero(teamName(me), 'Made-up snaps, to judge the page by')], middle: () => [], sim: () => document.createElement('div'), bottom: () => [] },
});
document.body.dataset['ready'] = '1';
