import { describe, expect, it } from 'vitest';
import { generateFranchise } from '../../src/franchise';
import { COL, DEFAULT_LEAGUE_SIM_CONFIG, packWarehouse, gameSeed, isKickRow, newSeason, newWorld, nextWeekGames, playGame, replayPlay, type Warehouse } from '../../src/league';
import { replayExact } from '../../src/league/store/recall';
import {
  addEntry, cleanText, createReel, deleteReel, entryExact, entryOf, entryPlay, importReels, moveEntry, readReelsExport, readStoredReel, reelName, reelsExport, reelWorld,
  removeEntry, renameReel, REEL_CONFIG, type Reel, type ReelEntry,
} from '../../src/league/store/reels';

/** One adaptive game's log (programs, calls, moves: every dimension a snap can point at). */
const game = ((): Warehouse => {
  const w = newWorld(generateFranchise(2027), { adaptive: true });
  const s = newSeason(w.franchise, DEFAULT_LEAGUE_SIM_CONFIG);
  const g = nextWeekGames(s)[0]!;
  return playGame(w.franchise, g.home, g.away, gameSeed(w.franchise, s.year, g.id), { config: DEFAULT_LEAGUE_SIM_CONFIG.game, log: { season: s.year, week: 1 } }).log!;
})();
const snaps = game.plays.map((r, i) => (isKickRow(r) ? -1 : i)).filter((i) => i >= 0);
const entry = (i: number): ReelEntry => entryOf(game, i, { world: 'league-1', season: 2030, row: i }, `Snap ${i}`);
const stub = (n: number): ReelEntry => ({ from: { world: 'w', season: 1, row: n }, label: String(n), play: entry(snaps[0]!).play });
const labels = (r: Reel): string[] => r.entries.map((e) => e.label);

describe('reels: the model', () => {
  it('create, rename, add, remove, reorder, delete', () => {
    const a = createReel([], 'Cartavious');
    expect([a.id, a.name, a.entries.length]).toEqual([1, 'Cartavious', 0]);
    const b = createReel([1, 4], '   ');
    expect([b.id, b.name]).toEqual([5, 'Reel 5']);
    expect(renameReel(a, 'Big runs').name).toBe('Big runs');
    let r = a;
    for (const n of [0, 1, 2, 3]) r = addEntry(r, stub(n));
    r = addEntry(r, stub(9), 1);
    expect(labels(r)).toEqual(['0', '9', '1', '2', '3']);
    expect(labels(removeEntry(r, 1))).toEqual(['0', '1', '2', '3']);
    expect(removeEntry(r, 7)).toBe(r);
    expect(labels(moveEntry(r, 0, 4))).toEqual(['9', '1', '2', '3', '0']);
    expect(labels(moveEntry(r, 4, 0))).toEqual(['3', '0', '9', '1', '2']);
    expect(labels(moveEntry(r, 2, 99))).toEqual(['0', '9', '2', '3', '1']);
    expect(moveEntry(r, -1, 0)).toBe(r);
    // No cap, and the same snap may be in a reel twice.
    let big = a;
    for (let k = 0; k < 500; k++) big = addEntry(big, stub(k % 3));
    expect(big.entries.length).toBe(500);
    expect(deleteReel([a, b], 1).map((x) => x.id)).toEqual([5]);
    // Edits never change the reel they're given.
    expect(a.entries.length).toBe(0);
  });

  it('names and captions are one line of plain text', () => {
    expect(cleanText('  a\u0000b\nc d\t e  ', 99)).toBe('a b c d e');
    expect(reelName('x'.repeat(200), 3)).toHaveLength(REEL_CONFIG.maxName);
    expect(reelName('<b>Hi</b>', 3)).toBe('<b>Hi</b>'); // kept as typed: screens put it in as text
    expect(reelName('\u0007\u0007', 3)).toBe('Reel 3');
  });

  it('reels belong to the league: a rewound file uses its first world', () => {
    expect(reelWorld({ world: 'b', parent: { world: 'a', from: 2040, lineage: { world: 'a' } } })).toBe('a');
    expect(reelWorld({ world: 'a' })).toBe('a');
  });

  it('an entry is its own snap: it replays bit for bit from its one row, after any trip through JSON', () => {
    expect(() => entryOf(game, game.plays.findIndex((r) => isKickRow(r)), { world: 'w', season: 1, row: 0 }, '')).toThrow(/kick/);
    for (const i of snaps.filter((_, k) => k % 9 === 0)) {
      const e: ReelEntry = JSON.parse(JSON.stringify(entry(i)));
      const wh = entryPlay(e);
      expect(wh.plays.length).toBe(1);
      const own = replayExact(wh, 0), there = replayPlay(game, i);
      expect(own.exact).toBe(true);
      expect(own.final.tick).toBe(game.plays[i]![COL.ticks]);
      expect(JSON.stringify(own.events)).toBe(JSON.stringify(there.events));
      expect(e.from).toEqual({ world: 'league-1', season: 2030, row: i });
    }
  });
});

describe('reels: a replay that isn\'t its snap is told apart', () => {
  it('entryExact: true for a saved snap; false when the replay differs from its record', () => {
    const e = entry(snaps[2]!);
    expect(entryExact(e)).toBe(true);
    const wh = entryPlay(e);
    wh.plays[0]![COL.check] = wh.plays[0]![COL.check]! + 1;
    expect(entryExact({ ...e, play: packWarehouse(wh) })).toBe(false);
    // A logged move the replay doesn't make: not exact either.
    const i = snaps.find((k) => game.moves.some((m) => m[0] === k))!, m = entry(i), moved = entryPlay(m);
    expect(entryExact(m)).toBe(true);
    moved.moves[0]![1] = moved.moves[0]![1]! + 1; // its time
    expect(entryExact({ ...m, play: packWarehouse(moved) })).toBe(false);
  });
});

describe('reels: the file', () => {
  const reel = (): Reel => addEntry(addEntry(createReel([], 'Mine'), entry(snaps[3]!)), entry(snaps[5]!));
  const file = (): Record<string, unknown> => JSON.parse(JSON.stringify(reelsExport([reel(), createReel([1], 'Empty')])));
  const reels = (f: unknown): Record<string, unknown>[] => (f as { reels: Record<string, unknown>[] }).reels;
  const firstEntry = (f: unknown): Record<string, unknown> => (reels(f)[0]!['entries'] as Record<string, unknown>[])[0]!;
  const play = (f: unknown): Record<string, unknown> => firstEntry(f)['play'] as Record<string, unknown>;

  it('round trip: export, read, import after the shelf\'s own ids', () => {
    const r = readReelsExport(file());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.reels.map((x) => [x.id, x.name, x.entries.length])).toEqual([[1, 'Mine', 2], [2, 'Empty', 0]]);
    expect(JSON.stringify(r.reels[0]!.entries)).toBe(JSON.stringify(reel().entries));
    expect(importReels([1, 2, 7], r.reels).map((x) => x.id)).toEqual([8, 9]);
    expect(replayExact(entryPlay(r.reels[0]!.entries[1]!), 0).exact).toBe(true);
    // A stored chunk reads back the same way, under its key's id.
    expect(readStoredReel(JSON.parse(JSON.stringify(reel())), 4)?.id).toBe(4);
    expect(readStoredReel({ kind: 'reel', v: 2 }, 4)).toBeNull();
  });

  it('cleans names and captions from a file', () => {
    const f = file();
    reels(f)[0]!['name'] = 'Bad\u0000\nname';
    firstEntry(f)['label'] = 'x 29';
    const r = readReelsExport(f);
    expect(r.ok && [r.reels[0]!.name, r.reels[0]!.entries[0]!.label]).toEqual(['Bad name', 'x 29']);
  });

  const bad: [string, (f: Record<string, unknown>) => unknown][] = [
    ['not an object', () => 'hello'],
    ['another kind', (f) => ({ ...f, kind: 'football-game-plays' })],
    ['another version', (f) => ({ ...f, v: 2 })],
    ['no reels', (f) => ({ ...f, reels: {} })],
    ['a reel without a name', (f) => { delete reels(f)[0]!['name']; return f; }],
    ['entries not a list', (f) => { reels(f)[0]!['entries'] = 'x'; return f; }],
    ['a label that is not text', (f) => { firstEntry(f)['label'] = { toString: 1 }; return f; }],
    ['a world with a path in it', (f) => { (firstEntry(f)['from'] as Record<string, unknown>)['world'] = '../x'; return f; }],
    ['a negative row', (f) => { (firstEntry(f)['from'] as Record<string, unknown>)['row'] = -1; return f; }],
    ['no play', (f) => { delete firstEntry(f)['play']; return f; }],
    ['two rows', (f) => { (play(f)['rows'] as Record<string, unknown>)['plays'] = 2; return f; }],
    ['a huge count (checked before anything is allocated)', (f) => { (play(f)['rows'] as Record<string, unknown>)['inputs'] = 1e9; return f; }],
    ['bytes cut short', (f) => { play(f)['plays'] = String(play(f)['plays']).slice(0, 8); return f; }],
    ['a pack version it doesn\'t read', (f) => { play(f)['v'] = 99; return f; }],
    ['a key pointing past its table', (f) => { (play(f)['dims'] as Record<string, unknown>)['programs'] = []; return f; }],
  ];
  for (const [what, spoil] of bad) {
    it(`refuses a file with ${what}`, () => {
      const r = readReelsExport(spoil(file()));
      expect(r.ok).toBe(false);
    });
  }
});
