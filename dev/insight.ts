/**
 * Dev-only page (never built into the app): the insight section over a fixture league (`npm run sims:build` then
 * `node dist/sims/insight.js --seasons N --out <dir>`), served by `vite` at /football-game/dev/insight.html. The
 * fixture is read from ./insight-fixture.json beside this page (a Playwright script routes it there). `?at=` opens a
 * page: `explore`, `film`, `trends`, `season:2040`, `family:<key>`, `rule:2051`, `team:<id>`, `people[:season[:group]]`, `player:<id>`, `play:<id>`, `reels`, `reel:<id>`.
 */
import { gradeIndex, unpackWarehouse, type AlmanacSource, type LeagueWorld, type PackedWarehouse } from '../src/league';
import { memorySource, partsSource, type PlayerSeasonRow } from '../src/league/insight';
import { mountAt, type Route } from '../src/client/insight';
import { openPlaysStore, memoryChunks } from '../src/client/plays/store';
import { reelShelf } from '../src/client/plays/reels';

async function main(): Promise<void> {
  const root = document.getElementById('app')!;
  const t0 = performance.now();
  const fx = (await (await fetch('./insight-fixture.json')).json()) as { world: LeagueWorld; logs: PackedWarehouse[]; lines?: PlayerSeasonRow[][] };
  const t1 = performance.now();
  const w = fx.world;
  const almanac: AlmanacSource = { franchise: w.franchise, history: w.history, hall: w.hall, adapt: w.adapt };
  const logs = fx.logs.map(unpackWarehouse);
  // Player rows per season (fixtures made since player lines were kept), regular season only, as the store gives them.
  const lines = new Map((fx.lines ?? []).filter((rows) => rows.length).map((rows) => [rows[0]!.season, rows.filter((r) => (r as { season_type?: string }).season_type !== 'POST')]));
  const base = memorySource({ almanac, logs, label: 'Fixture league', ...(fx.lines ? { playerSeasons: async (s: number) => lines.get(s) ?? null } : {}) });
  // Graded as the store's digest grades them (the Film Room's grade sort), but for `?ungraded=<season>` (its Rebuild).
  const ungraded = Number(new URLSearchParams(location.search).get('ungraded') ?? NaN);
  for (const y of base.seasons()) { const idx = await base.index(y), wh = await base.rows!(y); if (idx && wh && y !== ungraded) gradeIndex(idx, wh, null); }
  // ?repeat=N: the fixture's seasons N times end to end (a long league for first-paint timing; rollups only).
  const repeat = Number(new URLSearchParams(location.search).get('repeat') ?? 1);
  const n = base.seasons().length;
  const source = repeat > 1 ? partsSource({
    id: 'long', label: `Fixture league ×${repeat}`, vocabulary: base.vocabulary, dictionary: base.dictionary(),
    rollups: Array.from({ length: repeat }, (_, k) => base.rollups().map((r) => ({ ...r, season: r.season + k * n }))).flat(),
    seasonLines: Array.from({ length: repeat }, (_, k) => base.seasonLines().map((l) => ({ ...l, season: l.season + k * n }))).flat(),
  }) : base;
  const t2 = performance.now();
  const at = new URLSearchParams(location.search).get('at') ?? 'story';
  const [k, arg] = at.split(':');
  const route: Route = k === 'explore' ? { k: 'explore' } : k === 'film' ? { k: 'film' } : k === 'reels' ? { k: 'reels' } : k === 'reel' ? { k: 'reel', id: Number(arg) } : k === 'trends' ? { k: 'trends', ...(arg ? { view: arg as 'moves' } : {}) } : k === 'season' ? { k: 'season', season: Number(arg) }
    : k === 'family' ? { k: 'family', key: at.slice(7) } : k === 'rule' ? { k: 'rule', season: Number(arg) } : k === 'team' ? { k: 'team', team: arg! }
    : k === 'snap' ? { k: 'snap', season: Number(arg), row: Number(at.split(':')[2] ?? 0) } : k === 'era' ? { k: 'era', cube: 'call', from: Number(arg), to: Number(at.split(':')[2]) } : k === 'decade' ? { k: 'decade', from: Number(arg) }
    : k === 'people' ? { k: 'people', ...(arg ? { season: Number(arg) } : {}), ...(at.split(':')[2] ? { group: at.split(':')[2] } : {}) } : k === 'player' ? { k: 'player', id: at.slice(7) } : k === 'play' ? { k: 'play', id: at.slice(5) }
    : k === 'call' ? { k: 'call', key: at.slice(5) } : k === 'compare' ? { k: 'compare', a: [source.seasons()[0]!, source.seasons()[9]!], b: [source.seasons().at(-10)!, source.seasons().at(-1)!] } : { k: 'story' };
  // Reels in a store of their own for this page (IndexedDB when there is one: a reload keeps them).
  const reels = reelShelf(await openPlaysStore({ ...(new URLSearchParams(location.search).has('memory') ? { backend: memoryChunks() } : {}), storage: null }), 'dev-insight');
  mountAt(root, { source, onBack: () => history.back(), backLabel: 'League', rebuild: (ss) => console.info('rebuild', ss), reels }, route);
  const t3 = performance.now();
  // Charts draw in a microtask after mounting: wait for the frame they're in.
  await new Promise<void>((r) => requestAnimationFrame(() => r()));
  const t4 = performance.now();
  document.body.dataset.timing = JSON.stringify({ seasons: source.seasons().length, fetch: Math.round(t1 - t0), build: Math.round(t2 - t1), mount: Math.round(t3 - t2), firstFrame: Math.round(t4 - t2) });
}
void main();
