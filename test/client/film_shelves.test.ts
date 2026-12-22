/** The device's reel shelf beside the leagues' own: old reels stay, each says where it is, looks are checked on the way in. */
import { describe, expect, it } from 'vitest';
import { generateFranchise } from '../../src/franchise';
import { isKickRow, DEFAULT_LEAGUE_SIM_CONFIG, gameSeed, newSeason, newWorld, nextWeekGames, playGame, type Warehouse } from '../../src/league';
import { addEntry, createReel, entryOf, readReelsExport, reelsExport } from '../../src/league/store/reels';
import { memoryChunks, openPlaysStore } from '../../src/client/plays/store';
import { reelShelf } from '../../src/client/plays/reels';
import { allShelves, listReels } from '../../src/client/film/shelves';
import { entryLook } from '../../src/client/film/reels';

const kv = (): Pick<Storage, 'getItem' | 'setItem'> => { const m = new Map<string, string>(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) }; };
const open = async () => openPlaysStore({ backend: memoryChunks(), storage: kv(), manager: null, gzip: false });
const fr = generateFranchise(31);
const { wh, row } = ((): { wh: Warehouse; row: number } => {
  const w = newWorld(fr, { adaptive: true }), s = newSeason(w.franchise, DEFAULT_LEAGUE_SIM_CONFIG), g = nextWeekGames(s)[0]!;
  const wh = playGame(w.franchise, g.home, g.away, gameSeed(w.franchise, s.year, g.id), { config: DEFAULT_LEAGUE_SIM_CONFIG.game, log: { season: s.year, week: 1 } }).log!;
  return { wh, row: wh.plays.findIndex((r) => !isKickRow(r)) };
})();
const [home, away] = fr.league.teams;

describe('the reel shelves', () => {
  it('lists the device\'s reels and every league\'s, each labelled; a league\'s old reels are untouched', async () => {
    const st = await open(), from = { world: 'league-1', season: 2030, row };
    await reelShelf(st, 'league-1').save(addEntry(createReel([], 'Old one'), entryOf(wh, row, from, 'a')));
    await reelShelf(st, 'league-2').save(createReel([], 'Other'));
    const store = async () => st;
    const shelves = await allShelves({ store, own: { world: 'league-1', label: 'My league' } });
    await shelves[0]!.reels.create('Phone');
    expect((await listReels(await allShelves({ store, own: { world: 'league-1', label: 'My league' } }))).map((x) => [x.reel.name, x.shelf.label]))
      .toEqual([['Phone', 'On this device'], ['Old one', 'My league'], ['Other', 'From a league']]);
    expect((await listReels(await allShelves({ store }))).map((x) => x.reel.name)).toEqual(['Phone', 'Old one', 'Other']);
  });

  it('an entry keeps the teams\' looks, without rosters; bad ones are left off and old entries still read', () => {
    const from = { world: 'game', season: 0, row };
    const e = entryOf(wh, row, from, 'x', { home: home!, away: away! });
    expect(e.looks?.home.city).toBe(home!.city);
    const back = readReelsExport(JSON.parse(JSON.stringify(reelsExport([addEntry(createReel([], 'r'), e)]))));
    expect(back.ok && back.reels[0]!.entries[0]!.looks?.away.city).toBe(away!.city);
    expect(back.ok && back.reels[0]!.entries[0]!.looks?.home.roster).toEqual([]);
    const bad = readReelsExport(JSON.parse(JSON.stringify(reelsExport([addEntry(createReel([], 'r'), { ...e, looks: { home: { kind: 'no' } as never, away: away! } })]))));
    expect(bad.ok && bad.reels[0]!.entries[0]!.looks).toBeUndefined();
    const old = entryOf(wh, row, from, 'x');
    expect(old.looks).toBeUndefined();
    expect(entryLook(old).team(wh.games[0]!.home)).toBeUndefined();
    expect(entryLook(e).team(wh.games[0]!.home)?.city).toBe(home!.city);
  });
});
