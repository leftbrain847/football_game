import { deepMerge, type DeepPartial, type GameConfig } from '../../engine/src';
import { describe, expect, it } from 'vitest';
import { generateFranchise, type FranchiseState } from '../../src/franchise';
import { handleSim, newSimWorker, regenerateSeason, worldOf, type PackedWarehouse, type SeasonSnapshot, type SimReply } from '../../src/league';
import { chunkId, STORE_CONFIG, worldKey } from '../../src/league/store/chunks';
import { BUDGET_KEY, canGzip, memoryChunks, openPlaysStore, type ChunkBackend } from '../../src/client/plays/store';
import { exportSeason, importSeason, playsSink } from '../../src/client/plays/seasons';
import { simSeasons } from '../../src/client/league/sim';
import { remakeSeason, rewindChoices, startNewFile } from '../../src/client/plays/rewind';
import { storeParts } from '../../src/client/plays/source';
import { getBooks, getSnapshot, putSnapshot } from '../../src/client/plays/snapshots';
import { listSlots, loadFranchise, memoryBackend, saveFranchise, SAVE_KEYS } from '../../src/client/franchise/store';
import { openPool, type WorkerLike } from '../../src/client/league/pool';
import { DEFAULT_LATE_CONFIG } from '../../src/league/adapt/late';
import { DEFAULT_LINE_CHECK_CONFIG } from '../../src/league/adapt/line';
import { DEFAULT_ONE_EP } from '../../src/league/adapt/ep_table';
import { DEFAULT_CONDITIONS_CONFIG, DEFAULT_KICKING_CONFIG } from '../../src/league/config';
import { DEFAULT_USAGE_CONFIG } from '../../src/league/usage/config';
import { SMALL } from '../league/fixtures';
import { quickLearn } from '../league/quick_learn';

const MB = 1024 * 1024;
const TINY = quickLearn({ ...SMALL, calendar: { ...SMALL.calendar, regularSeasonWeeks: 4 }, schedule: { ...SMALL.schedule, gamesPerSeason: 3, byeWindow: { first: 2, last: 3 } }, playoffs: { ...SMALL.playoffs, perConference: 2 } });
const mine = (): FranchiseState => {
  const f = generateFranchise(21, { league: { conferences: 1, divisionsPerConference: 2, teamsPerDivision: 2 } });
  return { ...f, userTeamId: f.league.teams[0]!.id };
};
const kv = (): Pick<Storage, 'getItem' | 'setItem'> => { const m = new Map<string, string>(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) }; };
const noise = (n: number): string => { let s = '', x = 1; for (let i = 0; i < n; i++) { x = (x * 1103515245 + 12345) >>> 0; s += String.fromCharCode(33 + (x >>> 24) % 90); } return s; };

/**
 * `seasons` seasons of `mine()` under TINY, on this thread, their play log kept: the run several tests start from, simmed
 * once per file. Each caller gets its own copy of the states and of the store's chunks, so none sees another's writes.
 */
const runs = new Map<number, Promise<{ chunks: ChunkBackend; states: FranchiseState[]; simmed: number }>>();
async function simmedRun(seasons: number) {
  let run = runs.get(seasons);
  if (!run) runs.set(seasons, (run = (async () => {
    const chunks = memoryChunks(), f = mine(), states: FranchiseState[] = [];
    const st = await openPlaysStore({ backend: chunks, storage: kv(), manager: null });
    const r = await simSeasons(f, seasons, () => {}, async (x) => { states.push(x); }, { config: TINY, workers: 0, sink: playsSink(st, worldKey(f)) }).done;
    return { chunks, states, simmed: r.seasons };
  })()));
  const { chunks, states, simmed } = await run, copy = memoryChunks();
  for (const m of await chunks.metas()) await copy.write(m, (await chunks.read(chunkId(m)))!);
  return { st: await openPlaysStore({ backend: copy, storage: kv(), manager: null }), world: worldKey(mine()), states: structuredClone(states), simmed };
}

/**
 * The writer's one honest difference between years simmed in one go and a year of them simmed alone: the first are
 * marked for a shorter chapter (`short`, `withShortYear`). Only that mark is left out; every fact and column of his is compared.
 */
const sameChapter = (extra: Record<string, unknown>): Record<string, unknown> => {
  const w = extra['writer'] as { years: Record<string, unknown>[] } | undefined;
  return w ? { ...extra, writer: { ...w, years: w.years.map(({ short: _s, ...y }) => y) } } : extra;
};

describe('the plays store on a device', () => {
  it('gzips (Node has CompressionStream too) and reads back what it stored', async () => {
    expect(canGzip()).toBe(true);
    const st = await openPlaysStore({ backend: memoryChunks(), storage: kv(), manager: null });
    const v = { a: 'x'.repeat(10_000), n: [1, 2, 3] };
    await st.put({ world: 'w', kind: 'rows', season: 1 }, v);
    expect(await st.get({ world: 'w', kind: 'rows', season: 1 })).toEqual(v);
    const [m] = await st.list('w');
    expect(m!.gzip).toBe(true);
    expect(m!.bytes).toBeLessThan(m!.raw / 10);
    expect(await st.get({ world: 'w', kind: 'rows', season: 2 })).toBeNull();
  });

  it('stores uncompressed where a browser can\'t gzip, and says so', async () => {
    const st = await openPlaysStore({ backend: memoryChunks(), storage: kv(), manager: null, gzip: false });
    await st.put({ world: 'w', kind: 'snapshot', season: 1 }, { ok: true });
    expect((await st.list())[0]!.gzip).toBe(false);
    expect(await st.get({ world: 'w', kind: 'snapshot', season: 1 })).toEqual({ ok: true });
    expect((await st.usage()).gzip).toBe(false);
  });

  it('over budget, the oldest rows go and every snapshot stays', async () => {
    const cfg = { ...STORE_CONFIG, minBudget: 0 };
    const storage = kv();
    storage.setItem(BUDGET_KEY, String(1.5 * MB));
    const st = await openPlaysStore({ backend: memoryChunks(), storage, manager: null, gzip: false, config: cfg });
    for (let y = 1; y <= 4; y++) {
      await st.put({ world: 'w', kind: 'snapshot', season: y }, noise(50_000));
      await st.put({ world: 'w', kind: 'rows', season: y }, noise(400_000));
    }
    const left = await st.list('w');
    expect(left.filter((c) => c.kind === 'snapshot').map((c) => c.season)).toEqual([1, 2, 3, 4]);
    expect(left.filter((c) => c.kind === 'rows').map((c) => c.season).sort()).toEqual([2, 3, 4]);
    expect((await st.usage()).used).toBeLessThanOrEqual(1.5 * MB);
    // A smaller budget trims at once.
    const gone = await st.setBudget(0.6 * MB);
    expect(gone.map((c) => c.season)).toEqual([2, 3]);
  });

  it('the budget is capped by the quota the browser reports', async () => {
    const st = await openPlaysStore({ backend: memoryChunks(), storage: kv(), manager: { estimate: async () => ({ quota: 300 * MB, usage: 0 }), persisted: async () => false } });
    const u = await st.usage();
    expect(u.setting).toBe(STORE_CONFIG.defaultBudget);
    expect(u.budget).toBe(150 * MB);
    expect(u.persisted).toBe(false);
  });
});

describe('league sims fill the play log', () => {
  it('each simmed season stores its snapshot and rows (workers or not, the same), and a season regenerates from the store', async () => {
    const make = async (workers: number) => {
      if (!workers) {
        const one = await simmedRun(2);
        expect(one.simmed).toBe(2);
        return { st: one.st, world: one.world, saved: one.states };
      }
      const st = await openPlaysStore({ backend: memoryChunks(), storage: kv(), manager: null });
      const f = mine(), world = worldKey(f), saved: FranchiseState[] = [];
      const pool = (size: number) => {
        // the real handler behind stand-in workers (messages cloned both ways)
        return openPool(size, () => {
          let s = newSimWorker();
          const w: WorkerLike = { onmessage: null, onerror: null, terminate() {}, postMessage(m) { const c = structuredClone(m); setTimeout(() => { const r = handleSim(s, c); s = r.state; if (r.reply) w.onmessage?.({ data: structuredClone(r.reply) } as MessageEvent<SimReply>); }, 0); } };
          return w;
        });
      };
      const r = simSeasons(f, 2, () => {}, async (x) => { saved.push(x); }, { config: TINY, workers, pool, sink: playsSink(st, world) });
      expect((await r.done).seasons).toBe(2);
      return { st, world, saved };
    };
    const a = await make(0), b = await make(2);
    expect(JSON.stringify(b.saved)).toBe(JSON.stringify(a.saved));
    const ca = await a.st.list(a.world);
    expect(ca.map((c) => `${c.kind}${c.season}`).sort()).toEqual((await b.st.list(b.world)).map((c) => `${c.kind}${c.season}`).sort());
    expect(ca.filter((c) => c.kind === 'rows').length).toBe(2);
    // Each season's digest is stored, the league's dict once, and no week parts are left behind.
    for (const k of ['index', 'rollup', 'keep', 'lines', 'weeks', 'snapshot', 'books'] as const) expect(ca.filter((c) => c.kind === k).length).toBe(2);
    expect(ca.filter((c) => c.kind === 'dict').length).toBe(1);
    expect(ca.filter((c) => c.kind === 'part').length).toBe(0);
    const year = ca.find((c) => c.kind === 'rows')!.season;
    const rows = await a.st.get<PackedWarehouse>({ world: a.world, kind: 'rows', season: year });
    expect(JSON.stringify(await b.st.get({ world: b.world, kind: 'rows', season: year }))).toBe(JSON.stringify(rows));
    const snap = await getSnapshot(a.st, { world: a.world }, year);
    expect(JSON.stringify(regenerateSeason(snap!))).toBe(JSON.stringify(rows));

    // Out to a file and into another device's store.
    const e = await exportSeason(a.st, a.world, year);
    const other = await openPlaysStore({ backend: memoryChunks(), storage: kv(), manager: null });
    expect(await importSeason(other, JSON.stringify(e))).toEqual({ ok: true, world: a.world, season: year });
    expect(JSON.stringify(await other.get({ world: a.world, kind: 'rows', season: year }))).toBe(JSON.stringify(rows));
    expect((await importSeason(other, '{"kind":"nope"}')).ok).toBe(false);
    expect((await importSeason(other, 'not json')).ok).toBe(false);
  }, 300_000);

  it('a sim stopped after week 2 resumes from the saved week and ends the same as one never stopped', async () => {
    const f = mine(), world = worldKey(f);
    const { st: whole, states: [done] } = await simmedRun(1);

    const st = await openPlaysStore({ backend: memoryChunks(), storage: kv(), manager: null });
    let saved: FranchiseState | null = null, weeks = 0;
    const run = simSeasons(f, 1, () => {}, async () => {}, { config: TINY, workers: 0, sink: playsSink(st, world), onWeek: async (x) => { saved = x; if (++weeks === 2) run.stop(); } });
    expect((await run.done).seasons).toBe(0);
    expect((await st.list(world)).filter((c) => c.kind === 'part').length).toBe(2);
    let back: FranchiseState | null = null;
    await simSeasons(saved!, 1, () => {}, async (x) => { back = x; }, { config: TINY, workers: 2, pool: () => null, sink: playsSink(st, world) }).done;
    expect(JSON.stringify(back)).toBe(JSON.stringify(done));
    const year = (await whole.list(world)).find((c) => c.kind === 'rows')!.season;
    for (const kind of ['rows', 'lines', 'rollup'] as const) expect(JSON.stringify(await st.get({ world, kind, season: year }))).toBe(JSON.stringify(await whole.get({ world, kind, season: year })));
    expect((await st.list(world)).filter((c) => c.kind === 'part').length).toBe(0);
  }, 300_000);

  it('a new file from week 2 of the second season goes in its own slot and store key, plays on like the original, and an evicted season is made again', async () => {
    const { st, world, states } = await simmedRun(2);
    const after2 = states[1]!, y2 = after2.clock.year - 1;
    const saves = memoryBackend();
    const orig = await saveFranchise(saves, null, after2, 'Original', '2026-12-04T00:00:00Z');
    const before = await saves.get(`${SAVE_KEYS.prefix}${orig}.save`);

    const r = await startNewFile(st, saves, after2, { season: y2, week: 2, name: 'Branch', savedAt: '2026-12-04T00:00:01Z', pool: () => null });
    expect(r.slot).not.toBe(orig);
    expect(await saves.get(`${SAVE_KEYS.prefix}${orig}.save`)).toBe(before);
    expect(r.lineage).toEqual({ world: `${world}~${y2}`, parent: { world, from: y2 } });
    const loaded = await loadFranchise(saves, r.slot);
    expect(loaded.ok).toBe(true);
    const branch = (loaded as { state: FranchiseState }).state;
    expect(worldKey(branch)).toBe(r.lineage.world);
    expect((await st.list(r.lineage.world)).filter((c) => c.kind === 'part').length).toBe(2);
    expect((await rewindChoices(st, branch)).map((c) => c.season)).toEqual([y2, y2 - 1]);

    // Played on, the branch's season is the original's: same franchise, same rows and lines.
    let next: FranchiseState | null = null;
    await simSeasons(branch, 1, () => {}, async (x) => { next = x; }, { config: TINY, workers: 0, sink: playsSink(st, r.lineage.world) }).done;
    // Without the store lineage (key order aside: a branch's `extra` has it from the start, the original's gets it later).
    const strip = (x: FranchiseState): unknown => {
      const { plays: _lineage, ...extra } = x.extra as Record<string, unknown>;
      void _lineage;
      return { ...x, extra: sameChapter(extra) };
    };
    expect(JSON.stringify(strip(next!))).toBe(JSON.stringify(strip(after2)));
    for (const kind of ['rows', 'lines', 'rollup', 'index'] as const) expect(JSON.stringify(await st.get({ world: r.lineage.world, kind, season: y2 }))).toBe(JSON.stringify(await st.get({ world, kind, season: y2 })));
    // The branch reads the first season from the original.
    const parts = await storeParts(st, r.lineage);
    expect(parts.rollups.map((x) => x.season)).toEqual([y2 - 1, y2]);
    expect((await parts.index(y2 - 1))?.season).toBe(y2 - 1);
    expect((await parts.playerSeasons(y2))!.every((p) => p.source === 'sim' && p.season_type === 'REG')).toBe(true);

    // Rows dropped and the snapshot gone: made again from the season before's snapshot, chained.
    const rows1 = JSON.stringify(await st.get({ world, kind: 'rows', season: y2 }));
    await st.delete({ world, kind: 'rows', season: y2 });
    await st.delete({ world, kind: 'snapshot', season: y2 });
    await remakeSeason(st, after2, y2, { sim: { workers: 0 } });
    expect(JSON.stringify(await st.get({ world, kind: 'rows', season: y2 }))).toBe(rows1);
  }, 600_000);

  it('with later snapshots thinned away, a new file from any season and week chains on from the nearest earlier one and equals the league simmed straight there; books stay for every season', async () => {
    const f = mine(), world = worldKey(f), st = await openPlaysStore({ backend: memoryChunks(), storage: kv(), manager: null });
    const states: FranchiseState[] = [];
    await simSeasons(f, 3, () => {}, async (x) => { states.push(x); }, { config: TINY, workers: 0, sink: playsSink(st, world) }).done;
    const y1 = f.clock.year, y3 = y1 + 2, last = states[2]!;
    // Every season's playbooks, even with its snapshot gone; equal to the world's books as that season began.
    const booksAt = (s: FranchiseState) => Object.fromEntries(Object.entries(worldOf(s).adapt!.staffs).map(([t, x]) => [t, x.book]));
    expect(JSON.stringify(await getBooks(st, { world }, y1 + 1))).toBe(JSON.stringify(booksAt(states[0]!)));
    await st.delete({ world, kind: 'snapshot', season: y1 + 1 });
    await st.delete({ world, kind: 'snapshot', season: y3 });
    expect(JSON.stringify(await getBooks(st, { world }, y3))).toBe(JSON.stringify(booksAt(states[1]!)));
    expect((await rewindChoices(st, last)).map((c) => c.season)).toEqual([y3 + 1, y3, y1 + 1, y1]);

    const saves = memoryBackend(), shares: number[] = [];
    const r = await startNewFile(st, saves, last, { season: y3, week: 1, name: 'Chained', savedAt: '2026-12-04T00:00:00Z', pool: () => null, sim: { workers: 0 }, onProgress: (p) => shares.push(p.share) });
    expect(shares.length).toBeGreaterThan(1);
    expect(shares[shares.length - 1]).toBe(1);
    const branch = (await loadFranchise(saves, r.slot) as { state: FranchiseState }).state;
    let next: FranchiseState | null = null;
    await simSeasons(branch, 1, () => {}, async (x) => { next = x; }, { config: TINY, workers: 0, sink: playsSink(st, r.lineage.world) }).done;
    // Compared with keys sorted: the branch rebuilds `extra` from its snapshot, so a key the straight run added early
    // (`career`, once a followed player has a moment) can come after `plays`; the data, value for value, must match.
    const canon = (v: unknown): unknown => (Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon((v as Record<string, unknown>)[k])])) : v);
    const strip = (x: FranchiseState): unknown => canon({ ...x, extra: sameChapter({ ...x.extra, plays: null }) });
    expect(JSON.stringify(strip(next!))).toBe(JSON.stringify(strip(last)));
    for (const kind of ['rows', 'lines'] as const) expect(JSON.stringify(await st.get({ world: r.lineage.world, kind, season: y3 }))).toBe(JSON.stringify(await st.get({ world, kind, season: y3 })));

    // Stopped part way: nothing saved, the original untouched.
    const ctl = new AbortController();
    const slotsBefore = (await listSlots(saves)).length;
    await expect(startNewFile(st, saves, last, { season: y3, week: 0, name: 'Stopped', savedAt: '2026-12-04T00:00:00Z', sim: { workers: 0 }, signal: ctl.signal, onProgress: () => ctl.abort() })).rejects.toThrow(/Stopped/);
    expect((await listSlots(saves)).length).toBe(slotsBefore);
  }, 600_000);

  it('a new file reached by playing on from an older snapshot plays the seasons between under that snapshot\'s own settings (a switch it does not state was off), not today\'s defaults', async () => {
    // The league as it was before the second switch-on: the end of a half, the check, the conditions, the kicking and one worth off.
    const off = <T extends { enabled: boolean }>(d: T): T => ({ ...d, enabled: false });
    // The one expected-points table (the third switch-on, docs/decisions/switch_on_3.md) was off then as well.
    // And the contact physics, moves by expected points and real bodies (the fourth, docs/decisions/switch_on_4.md).
    // And the end-of-game fixes (docs/decisions/end_of_game.md).
    const ENDS = { clock: { overtime: { tryDecides: false }, noKickAfterTime: false }, specialTeams: { fourthDown: { overtimeLastBall: false } } };
    const BEFORE = { ...TINY, oneWorth: off(DEFAULT_USAGE_CONFIG.oneWorth), game: { ...TINY.game, engine: deepMerge(TINY.game.engine as GameConfig, { moves: { contact: { enabled: false }, ai: { ev: { enabled: false } } }, run: { bodies: { enabled: false } }, ...ENDS } as DeepPartial<GameConfig>), oneEp: off(DEFAULT_ONE_EP), lineCheck: off(DEFAULT_LINE_CHECK_CONFIG), late: off(DEFAULT_LATE_CONFIG), conditions: off(DEFAULT_CONDITIONS_CONFIG), kicking: off(DEFAULT_KICKING_CONFIG) } };
    const f = mine(), world = worldKey(f), st = await openPlaysStore({ backend: memoryChunks(), storage: kv(), manager: null });
    let last: FranchiseState | null = null;
    await simSeasons(f, 1, () => {}, async (x) => { last = x; }, { config: BEFORE, workers: 0, sink: playsSink(st, world) }).done;
    const y1 = f.clock.year, from = last! as FranchiseState;
    // Its first season's snapshot as one taken then would be: none of them stated, no engine defaults. The next season's is gone.
    const snap = (await getSnapshot(st, { world }, y1))!;
    const { lineCheck: _c, late: _l, conditions: _w, kicking: _k, oneEp: _p, ...game } = snap.config.game, { engineDefaults: _e, ...rest } = snap, { oneWorth: _o, ...config } = snap.config;
    const old = JSON.parse(JSON.stringify({ ...rest, config: { ...config, game } })) as SeasonSnapshot;
    expect([old.config.game.late, old.config.game.conditions, old.config.game.oneEp, old.config.oneWorth, old.engineDefaults]).toEqual([undefined, undefined, undefined, undefined, undefined]);
    await putSnapshot(st, world, old);
    await st.delete({ world, kind: 'snapshot', season: y1 + 1 });
    expect((await rewindChoices(st, from)).map((c) => c.season)).toEqual([y1 + 1, y1]);

    const saves = memoryBackend();
    const r = await startNewFile(st, saves, from, { season: y1 + 1, week: 0, name: 'From before', savedAt: '2026-12-27T00:00:00Z', pool: () => null, sim: { workers: 0 } });
    const branch = (await loadFranchise(saves, r.slot) as { state: FranchiseState }).state;
    const canon = (v: unknown): unknown => (Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon((v as Record<string, unknown>)[k])])) : v);
    // The new file starts with the league that season left as it was played (but for the file's own place in the store, `extra.plays`).
    const league = (x: FranchiseState): string => JSON.stringify(canon({ ...x, extra: { ...x.extra, plays: null } }));
    expect(league(branch)).toBe(league(from));
    // The new file's own first snapshot says the settings it got there under, so playing on from it stays under them.
    const made = (await getSnapshot(st, r.lineage, y1 + 1))!;
    expect(made.config.game.late).toEqual(off(DEFAULT_LATE_CONFIG));
    expect(made.config.game.conditions).toEqual(off(DEFAULT_CONDITIONS_CONFIG));
    expect(made.config.oneWorth).toEqual(off(DEFAULT_USAGE_CONFIG.oneWorth));
    expect(made.config.game.oneEp).toEqual(off(DEFAULT_ONE_EP));
    // And that is not the league today's defaults play from the same start.
    const { states: [today] } = await simmedRun(1);
    expect(league(today!)).not.toBe(league(from));
  }, 600_000);
});
