/**
 * Dev-only page (never built into the app): Roster over a small generated league, with the shell's bar, served by
 * `vite` at /football-game/dev/roster.html. `?sim=N` sims N seasons first (0: a new league, no games); `?week=3` stops
 * the first one part-way, `?draft=1` opens a rookie draft. Plays stay in memory.
 */
import { generateFranchise, startDraft, type FranchiseState } from '../src/franchise';
import { DEFAULT_LEAGUE_SIM_CONFIG } from '../src/league';
import { worldKey } from '../src/league/store/chunks';
import { careerPage } from '../src/client/franchise/career';
import { simSeasons } from '../src/client/league/sim';
import { memoryChunks, openPlaysStore } from '../src/client/plays/store';
import { playsSink } from '../src/client/plays/seasons';
import { registerExploreHooks } from '../src/client/explore/hooks';
import { facePortrait } from '../src/client/faces';
import { installShell, setShellFranchise } from '../src/client/shell/shell';
import { openRosterHome } from '../src/client/roster';
import { render } from '../src/client/ui';

async function main(): Promise<void> {
  const q = new URLSearchParams(location.search), n = Number(q.get('sim') ?? 1), week = Number(q.get('week') ?? 0);
  const store = await openPlaysStore({ backend: memoryChunks(), storage: null, manager: null });
  const f0 = generateFranchise(21, { league: { conferences: 2, divisionsPerConference: 2, teamsPerDivision: 2 } });
  let f: FranchiseState = { ...f0, userTeamId: f0.league.teams[0]!.id };
  if (n > 0) {
    const d = DEFAULT_LEAGUE_SIM_CONFIG;
    const config = { ...d, calendar: { ...d.calendar, regularSeasonWeeks: 5 }, schedule: { ...d.schedule, gamesPerSeason: 4, byeWindow: { first: 2, last: 4 } }, playoffs: { ...d.playoffs, perConference: 2 } };
    const year = f.clock.year;
    await simSeasons(f, n, () => {}, async (x) => { f = x; }, { config, workers: 0, sink: playsSink(store, worldKey(f0)), ...(week ? { onWeek: async (x: FranchiseState) => { f = x; }, stop: { year, team: f.userTeamId!, week } } : {}) }).done;
  }
  if (q.has('draft')) f = startDraft(f, 'rookie');
  installShell();
  const nothing = (): void => {};
  setShellFranchise({ label: f.league.teams[0]!.abbreviation, team: nothing, league: nothing, roster: nothing, film: nothing, design: nothing });
  registerExploreHooks({ franchise: () => f, face: (p, size) => facePortrait(p.id, size) });
  openRosterHome({
    state: () => f, teamId: f.userTeamId!, onBack: nothing, backLabel: 'Back', store: async () => store,
    openPlayer: (id, back) => render(careerPage(f, id, { back, backLabel: 'Roster', following: false, onFollow: nothing })),
  });
  document.body.dataset['ready'] = '1';
}
void main();
