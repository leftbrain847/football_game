/**
 * Dev-only page (never built into the app): Film over a small league played in the browser, at
 * /football-game/dev/film.html. `?out` opens it outside a franchise (the reel shelves alone), `?tab=search|reels|best`
 * picks the tab, `?empty` starts with no reel. Reels go in a memory store that dies with the page.
 */
import { generateFranchise } from '../src/franchise';
import { DEFAULT_LEAGUE_SIM_CONFIG, gameSeed, gradeIndex, isKickRow, newSeason, newWorld, nextWeekGames, playGame } from '../src/league';
import { memorySource } from '../src/league/insight';
import { addEntry, entryOf } from '../src/league/store/reels';
import { franchiseLook } from '../src/client/game/watch3d';
import { openFilmHome, type FilmTab } from '../src/client/film';
import { reelShelf } from '../src/client/plays/reels';
import { memoryChunks, openPlaysStore } from '../src/client/plays/store';

async function main(): Promise<void> {
  const q = new URLSearchParams(location.search), fr = generateFranchise(31);
  const w = newWorld(fr, { adaptive: true }), s = newSeason(w.franchise, DEFAULT_LEAGUE_SIM_CONFIG);
  const logs = nextWeekGames(s).slice(0, 2).map((g) => playGame(w.franchise, g.home, g.away, gameSeed(w.franchise, s.year, g.id), { config: DEFAULT_LEAGUE_SIM_CONFIG.game, log: { season: s.year, week: 1 } }).log!);
  const source = memorySource({ almanac: null, logs, label: 'Dev league' });
  for (const y of source.seasons()) gradeIndex((await source.index(y))!, (await source.rows!(y))!, null);
  const st = await openPlaysStore({ backend: memoryChunks(), storage: null });
  const wh = (await source.rows!(s.year))!;
  if (!q.has('empty')) {
    let r = await reelShelf(st, 'device').create('Big plays');
    const rows = wh.plays.map((p, i) => (isKickRow(p) ? -1 : i)).filter((i) => i >= 0).slice(3, 6);
    for (const i of rows) r = addEntry(r, entryOf(wh, i, { world: source.id, season: s.year, row: i }, `${s.year} · week 1 · snap ${i}`));
    await reelShelf(st, 'device').save(r);
    await reelShelf(st, 'league-old').create('From another league');
  }
  const look = franchiseLook(() => fr);
  const root = document.getElementById('app')!;
  openFilmHome({
    root, store: async () => st, onBack: () => {}, ...(q.has('tab') ? { tab: q.get('tab') as FilmTab } : {}),
    ...(q.has('out') ? {} : { world: source.id, franchise: { source, ctx: { look, reels: reelShelf(st, source.id), deviceReels: reelShelf(st, 'device') } } }),
  });
  document.body.dataset['ready'] = '1';
}
void main();
