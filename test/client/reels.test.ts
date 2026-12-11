import { describe, expect, it } from 'vitest';
import { generateFranchise } from '../../src/franchise';
import { COL, DEFAULT_LEAGUE_SIM_CONFIG, gameSeed, isKickRow, newSeason, newWorld, nextWeekGames, packWarehouse, playGame, unpackWarehouse, type PackedWarehouse } from '../../src/league';
import { planEviction, STORE_CONFIG } from '../../src/league/store/chunks';
import { replayExact } from '../../src/league/store/recall';
import { addEntry, createReel, entryOf, entryPlay, reelsExport } from '../../src/league/store/reels';
import { memoryChunks, openPlaysStore } from '../../src/client/plays/store';
import { reelShelf } from '../../src/client/plays/reels';

const kv = (): Pick<Storage, 'getItem' | 'setItem'> => { const m = new Map<string, string>(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) }; };
const store = () => openPlaysStore({ backend: memoryChunks(), storage: kv(), manager: null, gzip: false });
const log = ((): PackedWarehouse => {
  const w = newWorld(generateFranchise(31), { adaptive: true });
  const s = newSeason(w.franchise, DEFAULT_LEAGUE_SIM_CONFIG);
  const g = nextWeekGames(s)[0]!;
  return packWarehouse(playGame(w.franchise, g.home, g.away, gameSeed(w.franchise, s.year, g.id), { config: DEFAULT_LEAGUE_SIM_CONFIG.game, log: { season: s.year, week: 1 } }).log!);
})();

describe('reels in the plays store', () => {
  it('round trip: save, list, get, change, remove', async () => {
    const st = await store(), shelf = reelShelf(st, 'league-7');
    const wh = unpackWarehouse(log), i = wh.plays.findIndex((r) => !isKickRow(r));
    const a = addEntry(createReel([], 'First'), entryOf(wh, i, { world: 'league-7', season: 2030, row: i }, 'a snap'));
    await shelf.save(a);
    await shelf.save(createReel([a.id], 'Second'));
    expect((await shelf.list()).map((r) => [r.id, r.name, r.entries.length])).toEqual([[1, 'First', 1], [2, 'Second', 0]]);
    expect(JSON.stringify(await shelf.get(1))).toBe(JSON.stringify(a));
    await shelf.save({ ...a, name: 'Renamed' });
    expect((await shelf.get(1))?.name).toBe('Renamed');
    await shelf.remove(2);
    expect((await shelf.list()).map((r) => r.id)).toEqual([1]);
    // Another league's reels are its own.
    expect(await reelShelf(st, 'league-8').list()).toEqual([]);
    // A damaged chunk is left out of the list, not thrown.
    await st.put({ world: 'league-7', kind: 'reel', season: 5 }, { kind: 'reel', v: 1, name: 3 });
    expect((await shelf.list()).map((r) => r.id)).toEqual([1]);
  });

  it('a new reel never takes the id of a damaged one', async () => {
    const st = await store(), shelf = reelShelf(st, 'league-3');
    await shelf.create('One');
    await shelf.create('Two');
    await st.put({ world: 'league-3', kind: 'reel', season: 3 }, { kind: 'reel', v: 1, name: 3 });
    expect((await shelf.list()).map((r) => r.id)).toEqual([1, 2]);
    expect(await shelf.ids()).toEqual([1, 2, 3]);
    const r = await shelf.create('Four');
    expect(r.id).toBe(4);
    expect(await st.get({ world: 'league-3', kind: 'reel', season: 3 })).toEqual({ kind: 'reel', v: 1, name: 3 });
    expect((await shelf.get(4))?.name).toBe('Four');
  });

  it('an entry still replays bit for bit after its season\'s rows are cleared', async () => {
    const st = await store(), world = 'league-9', season = 2030, shelf = reelShelf(st, world);
    await st.put({ world, kind: 'rows', season }, log);
    const rows = unpackWarehouse((await st.get<PackedWarehouse>({ world, kind: 'rows', season }))!);
    const picks = rows.plays.map((r, i) => (isKickRow(r) ? -1 : i)).filter((i) => i >= 0).filter((_, k) => k % 15 === 0);
    let r = createReel([], 'Keepers');
    for (const i of picks) r = addEntry(r, entryOf(rows, i, { world, season, row: i }, `row ${i}`));
    await shelf.save(r);
    await st.delete({ world, kind: 'rows', season });
    expect(await st.get({ world, kind: 'rows', season })).toBeNull();
    const back = (await shelf.get(r.id))!;
    expect(back.entries.map((e) => e.from.row)).toEqual(picks);
    for (const [k, e] of back.entries.entries()) {
      const rep = replayExact(entryPlay(e), 0);
      expect(rep.exact).toBe(true);
      expect(rep.final.tick).toBe(rows.plays[picks[k]!]![COL.ticks]);
    }
  });

  it('reels are never evicted, and count in the store\'s bytes', async () => {
    const st = await store(), shelf = reelShelf(st, 'w');
    const wh = unpackWarehouse(log), i = wh.plays.findIndex((r) => !isKickRow(r));
    await shelf.save(addEntry(createReel([], 'R'), entryOf(wh, i, { world: 'w', season: 1, row: i }, '')));
    await st.put({ world: 'w', kind: 'rows', season: 1 }, log);
    const metas = await st.list('w');
    const plan = planEviction(metas, 1, 0, [], STORE_CONFIG);
    expect(plan.evict.map((m) => m.kind)).toEqual(['rows']);
    expect((await st.usage()).used).toBe(metas.reduce((n, m) => n + m.bytes, 0));
    expect(metas.find((m) => m.kind === 'reel')!.bytes).toBeGreaterThan(0);
  });

  it('import: a good file adds its reels after the shelf\'s; a bad one changes nothing', async () => {
    const st = await store(), shelf = reelShelf(st, 'w');
    const wh = unpackWarehouse(log), i = wh.plays.findIndex((r) => !isKickRow(r));
    const mine = addEntry(createReel([], 'Mine'), entryOf(wh, i, { world: 'w', season: 1, row: i }, 'x'));
    await shelf.save(mine);
    const text = JSON.stringify(reelsExport([mine, createReel([1], 'Two')]));
    const r = await shelf.importText(text);
    expect(r.ok && r.added.map((x) => [x.id, x.name])).toEqual([[2, 'Mine'], [3, 'Two']]);
    expect((await shelf.list()).length).toBe(3);
    for (const t of ['not json', '{"kind":"football-game-reels","v":1,"reels":[{"name":"x","entries":[{}]}]}', '[]']) {
      const bad = await shelf.importText(t);
      expect(bad.ok).toBe(false);
    }
    expect((await shelf.list()).length).toBe(3);
  });
});
