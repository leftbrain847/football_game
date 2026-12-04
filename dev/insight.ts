/**
 * Dev-only page (never built into the app): the insight section over a fixture league (`npm run sims:build` then
 * `node dist/sims/insight.js --seasons N --out <dir>`), served by `vite` at /football-game/dev/insight.html. The
 * fixture is read from ./insight-fixture.json beside this page (a Playwright script routes it there). `?at=` opens a
 * page: `explore`, `trends`, `season:2040`, `family:<key>`, `rule:2051`, `team:<id>`.
 */
import { unpackWarehouse, type AlmanacSource, type LeagueWorld, type PackedWarehouse } from '../src/league';
import { memorySource, partsSource } from '../src/league/insight';
import { mountAt, type Route } from '../src/client/insight';

async function main(): Promise<void> {
  const root = document.getElementById('app')!;
  const t0 = performance.now();
  const fx = (await (await fetch('./insight-fixture.json')).json()) as { world: LeagueWorld; logs: PackedWarehouse[] };
  const t1 = performance.now();
  const w = fx.world;
  const almanac: AlmanacSource = { franchise: w.franchise, history: w.history, hall: w.hall, adapt: w.adapt };
  const base = memorySource({ almanac, logs: fx.logs.map(unpackWarehouse), label: 'Fixture league' });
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
  const route: Route = k === 'explore' ? { k: 'explore' } : k === 'trends' ? { k: 'trends' } : k === 'season' ? { k: 'season', season: Number(arg) }
    : k === 'family' ? { k: 'family', key: at.slice(7) } : k === 'rule' ? { k: 'rule', season: Number(arg) } : k === 'team' ? { k: 'team', team: arg! }
    : k === 'snap' ? { k: 'snap', season: Number(arg), row: Number(at.split(':')[2] ?? 0) } : k === 'era' ? { k: 'era', cube: 'call', from: Number(arg), to: Number(at.split(':')[2]) } : k === 'decade' ? { k: 'decade', from: Number(arg) }
    : k === 'call' ? { k: 'call', key: at.slice(5) } : k === 'compare' ? { k: 'compare', a: [source.seasons()[0]!, source.seasons()[9]!], b: [source.seasons().at(-10)!, source.seasons().at(-1)!] } : { k: 'story' };
  mountAt(root, { source, onBack: () => history.back(), backLabel: 'League' }, route);
  const t3 = performance.now();
  // Charts draw in a microtask after mounting: wait for the frame they're in.
  await new Promise<void>((r) => requestAnimationFrame(() => r()));
  const t4 = performance.now();
  document.body.dataset.timing = JSON.stringify({ seasons: source.seasons().length, fetch: Math.round(t1 - t0), build: Math.round(t2 - t1), mount: Math.round(t3 - t2), firstFrame: Math.round(t4 - t2) });
}
void main();
