import { describe, expect, it } from 'vitest';
import { emptyDictionary, idOf, query, rollupOf, queryRollups, type Fact } from '../../src/league/warehouse';
import { factTarget, factWords, ruleChanges, ruleChangeWords, ruleEdits, simVocabulary } from '../../src/league/insight';
import { withRules } from '../../src/league/rulebook';
import { fit, fitWhole, shortForms, eraRibbon, barList } from '../../src/client/viz/charts';
import { handleScan, newScanState } from '../../src/client/insight/scan_handler';
import { queryOf, type ExploreState } from '../../src/client/insight/explore';
import { bodyStream } from '../../src/client/insight/trends';
import { delta, possessive, valueWords, weekCell } from '../../src/client/insight/words';
import { storeSource } from '../../src/client/insight/store_source';
import { memoryChunks, openPlaysStore } from '../../src/client/plays/store';
import { coachingOf, gameSeed, mergeWarehouses, newSeason, newWorld, nextWeekGames, packWarehouse, playGame, staffsOf } from '../../src/league';
import { SMALL, smallFranchise } from '../league/fixtures';

const vocab = simVocabulary(null);

describe('insight words', () => {
  it('rule changes read as the rulebook writes them', () => {
    const xfl = withRules({}, { tries: 'xfl' }), three = withRules(xfl, { downs: 3, truck: 1.5 });
    expect(ruleEdits({}, xfl)).toEqual([{ label: 'Try after a touchdown', before: 'Kick or two', after: 'XFL: 1, 2 or 3' }]);
    const e = ruleEdits(xfl, three);
    expect(e.map((x) => x.label)).toEqual(['Downs', 'Truck power']);
    expect(e[1]).toEqual({ label: 'Truck power', before: 'Standard', after: '1.5×' });
    const rc = ruleChanges([{ season: 1, rules: {} }, { season: 2, rules: xfl }, { season: 3, rules: three }]);
    expect(rc.map((c) => c.season)).toEqual([2, 3]);
    expect(ruleChangeWords(rc[1]!)).toBe('Downs: 4 → 3 · Truck power: Standard → 1.5×');
  });

  it('facts swap keys for words and keep their numbers', () => {
    const f: Fact = { influence: 'call', kind: 'tookOver', season: 2034, subject: 'nickel|poach|0', text: 'nickel|poach|0 took over in season 2034: called on 30.1% of snaps.', evidence: {} };
    expect(factWords(f, vocab)).toBe('Quarters poach (Nickel) took over in season 2034: called on 30.1% of snaps.');
    expect(factTarget(f)).toEqual({ kind: 'season', season: 2034 });
    expect(factTarget({ ...f, influence: 'family', subject: 'run:power' })).toEqual({ kind: 'family', key: 'run:power' });
    expect(factTarget({ ...f, influence: 'rules' })).toEqual({ kind: 'rule', season: 2034 });
  });

  it('a new idea names the team that ran it first, and a QB run reads as one', () => {
    const f: Fact = {
      influence: 'family', kind: 'firstAppeared', season: 2028, subject: 'run:qb_run',
      text: 'run:qb_run was first run in season 2028, by norfolk_voyagers; its best season reached 5.5% of snaps.', evidence: { team: 'norfolk_voyagers' },
    };
    const named = { ...vocab, team: (id: string) => ({ name: id === 'norfolk_voyagers' ? 'Norfolk Voyagers' : id, abbr: 'NOR' }) };
    expect(factWords(f, named)).toBe('QB run was first run in season 2028, by Norfolk Voyagers; its best season reached 5.5% of snaps.');
  });

  it('changes and column values', () => {
    expect(possessive('Louisville Gannets')).toBe("Louisville Gannets'");
    expect(possessive('Honolulu Tempest')).toBe("Honolulu Tempest's");
    expect(delta(0.39, 0.36, 'share')).toBe('−3.0 pts');
    expect(delta(209, 210, 'lb')).toBe('+1 lb');
    expect(delta(null, 1, 'epa')).toBeNull();
    const d = emptyDictionary();
    idOf(d, 'families', 'run:power');
    expect(valueWords('family', 0, d, vocab)).toBe('Power run');
    expect(valueWords('down', 3, d, vocab)).toBe('3rd');
    expect(valueWords('body', 23, d, vocab)).toBe('220–229 lb');
    expect(valueWords('type', 2, d, vocab)).toBe('Pass');
    // The log's first week is 1, and the index keeps one more than that.
    expect([0, 2, 102].map((v) => valueWords('week', v, d, vocab))).toEqual(['–', 'Week 1', 'Playoffs, round 1']);
    expect([-1, 1, 101].map(weekCell)).toEqual(['–', '1', 'Playoffs 1']);
  });

  it('chart labels are cut to fit their segment', () => {
    expect(fit('Slant · medium · quick', 400, 6.9)).toBe('Slant · medium · quick');
    expect(fit('Quarters poach (Nickel)', 70, 6.9)).toBe('Quarters…');
    expect(fit('Quarters poach (Nickel)', 20, 6.9)).toBe('');
    const c = eraRibbon([{ from: 1, to: 2, slot: 1, label: 'Quarters poach (Nickel)' }, { from: 3, to: 20, slot: 2, label: 'Cover 3' }], Array.from({ length: 20 }, (_, i) => i + 1), 360, 'Eras');
    const texts: string[] = [];
    const walk = (n: { tag: string; children?: unknown[]; text?: string }): void => { if (n.tag === 'text' && n.text) texts.push(n.text); for (const k of n.children ?? []) if (k && typeof k === 'object') walk(k as never); };
    walk(c.node as never);
    expect(texts.every((t) => t.length * 6.9 <= 360)).toBe(true);
    // Ribbon labels are whole words, never cut: a shorter form or none (the legend carries it).
    expect(texts.some((t) => t.includes('…'))).toBe(false);
  });

  it('labels shorten to whole forms, never mid-word', () => {
    expect(shortForms('Cover 3, 2 blitzing (Nickel)')).toEqual(['Cover 3, 2 blitzing (Nickel)', 'Cover 3, 2 blitzing', 'Cover 3 +2']);
    expect(shortForms('Slant · medium · quick')).toEqual(['Slant · medium · quick', 'Slant']);
    expect(fitWhole('Quarters poach (Nickel)', 110, 6.9)).toBe('Quarters poach');
    expect(fitWhole('Quarters poach (Nickel)', 40, 6.9)).toBe('');
    // Bars: labels that don't fit beside their bars go on their own line above them, whole.
    const items = [{ key: 'a', label: 'Cover 3, 2 blitzing (Nickel)', value: 0.1 }, { key: 'b', label: 'Man', value: -0.1 }];
    const texts = (w: number): string[] => { const out: string[] = []; const walk = (n: { tag: string; children?: unknown[]; text?: string; attrs?: Record<string, unknown> }): void => { if (n.tag === 'text' && n.text && String(n.attrs?.['class']).includes('label')) out.push(n.text); for (const k of n.children ?? []) if (k && typeof k === 'object') walk(k as never); }; walk(barList(items, w, { fmt: String, label: 'x', signed: true }).node as never); return out; };
    expect(texts(340)).toEqual(['Cover 3, 2 blitzing (Nickel)', 'Man']);
    expect(barList(items, 340, { fmt: String, label: 'x' }).h).toBeGreaterThan(barList(items, 900, { fmt: String, label: 'x' }).h);
  });
});

describe('the Explore scan worker', () => {
  it('keeps indexes per source and answers as the page would', async () => {
    const w = newWorld(smallFranchise(31), { adaptive: true }), s = newSeason(w.franchise, SMALL), g = nextWeekGames(s)[0]!;
    const log = playGame(w.franchise, g.home, g.away, gameSeed(w.franchise, s.year, g.id), { config: SMALL.game, staffs: staffsOf(coachingOf(w), g.home, g.away, s.tape), ep: coachingOf(w)!.ep, log: { season: s.year, week: 0 } }).log!;
    const season = s;
    const dict = emptyDictionary();
    const { buildSeasonIndex } = await import('../../src/league/warehouse');
    const idx = buildSeasonIndex(log, dict, { season: season.year });
    const st = newScanState();
    expect(handleScan(st, { type: 'put', source: 's', index: idx })).toBeNull();
    const q = { groupBy: ['down' as const], measures: ['snaps' as const, 'epaPerPlay' as const] };
    const r = handleScan(st, { type: 'ask', id: 7, source: 's', seasons: [season.year], q });
    expect(r).toMatchObject({ type: 'answer', id: 7, seasons: 1 });
    expect(r && r.type === 'answer' ? r.result : null).toEqual(query([idx], q));
    expect(handleScan(st, { type: 'ask', id: 8, source: 'other', seasons: [season.year], q })).toMatchObject({ type: 'answer', seasons: 0 });
  });
});

describe('explore questions', () => {
  const base: ExploreState = { from: null, to: null, type: null, down: null, dist: null, zone: null, off: null, def: null, family: null, call: null, body: null, group: 'family', bySeason: false, measure: 'epaPerPlay' };

  it('a state becomes a warehouse query', () => {
    expect(queryOf(base)).toEqual({ filters: [], groupBy: ['family'], measures: ['snaps', 'epaPerPlay'] });
    const q = queryOf({ ...base, from: 2030, type: 1, down: 3, body: 2, bySeason: true, measure: 'snaps' });
    expect(q.seasons).toEqual({ from: 2030, to: Infinity });
    expect(q.groupBy).toEqual(['family', 'season']);
    expect(q.measures).toEqual(['snaps']);
    // 220–239 lb: body bins 23 and 24 (weight bin + 1).
    expect(q.filters).toEqual([{ col: 'type', in: [1] }, { col: 'down', in: [3] }, { col: 'body', min: 23, max: 24 }]);
    expect(queryOf({ ...base, body: 3 }).filters).toEqual([{ col: 'body', min: 25 }]);
    // The carrier's move: a filter; counting moves: the moves table.
    expect(queryOf({ ...base, move: 5, count: 'moves', group: 'move', measure: 'successes' })).toEqual({ filters: [{ col: 'move', in: [5] }], groupBy: ['move'], measures: ['snaps', 'successes'], table: 'moves' });
  });

  it('a one-cube question gives the same answer from the rollups as from a scan', () => {
    const dict = emptyDictionary();
    const rows = 400;
    // A hand-made index: alternating runs and passes, two families.
    const f0 = idOf(dict, 'families', 'run:power'), f1 = idOf(dict, 'families', 'pass:slant/short/quick'), t = idOf(dict, 'teams', 'A'), c = idOf(dict, 'calls', 'base|cover3|0');
    idOf(dict, 'programs', 'e:slant');
    const cols = {
      week: new Uint8Array(rows).fill(1), game: new Uint16Array(rows), off: new Uint16Array(rows).fill(t), def: new Uint16Array(rows).fill(t),
      family: Uint16Array.from({ length: rows }, (_, i) => (i % 2 ? f1 : f0)), program: new Uint32Array(rows), call: new Uint16Array(rows).fill(c),
      down: Uint8Array.from({ length: rows }, (_, i) => 1 + (i % 4)), dist: Uint8Array.from({ length: rows }, (_, i) => i % 3), zone: new Uint8Array(rows).fill(2),
      outcome: new Uint8Array(rows), yards: Int8Array.from({ length: rows }, (_, i) => (i % 7) - 1), epa: Int16Array.from({ length: rows }, (_, i) => (i % 9) * 10 - 30),
      body: Uint8Array.from({ length: rows }, (_, i) => 19 + (i % 7)), success: Uint8Array.from({ length: rows }, (_, i) => i % 2), type: Uint8Array.from({ length: rows }, (_, i) => (i % 2 ? 2 : 1)),
      move: new Uint8Array(rows), moveWins: new Uint8Array(rows), grade: new Uint8Array(rows).fill(255),
    };
    const index = { season: 2040, rows, cols };
    const roll = rollupOf(index, dict);
    for (const st of [{ ...base, group: 'dist' as const, down: 3 }, { ...base, group: 'body' as const, measure: 'successRate' as const }, { ...base, group: 'season' as const, family: f1 }]) {
      const q = queryOf(st);
      const a = queryRollups([roll], dict, q), b = query([index], q);
      expect(a.rows.map((r) => [r.key, r.values.map((v) => Math.round(v * 1e6))])).toEqual(b.rows.map((r) => [r.key, r.values.map((v) => Math.round(v * 1e6))]));
    }
  });
});

describe('trends', () => {
  it('carries by body band, as shares of carries with a carrier', () => {
    const r = { season: 1, total: [10, 0, 0, 0], cubes: { body: { none: [4, 0, 0, 0], '190': [1, 0, 0, 0], '210': [2, 0, 0, 0], '230': [1, 0, 0, 0], '250': [2, 0, 0, 0] } } };
    const s = bodyStream([r as never]);
    expect(s.series.map((x) => x.values[0])).toEqual([0.167, 0.333, 0.167, 0.333]);
    expect(s.series.map((x) => x.label)).toEqual(['Under 200 lb', '200–219 lb', '220–239 lb', '240+ lb']);
  });
});

describe('the league on this device as a source', () => {
  const kv = (): Pick<Storage, 'getItem' | 'setItem'> => { const m = new Map<string, string>(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) }; };

  it('builds each season\'s rollup from its rows once, then paints from the stored rollups', async () => {
    const w = newWorld(smallFranchise(2031), { adaptive: true }), s = newSeason(w.franchise, SMALL);
    const log = mergeWarehouses(nextWeekGames(s).map((g) => playGame(w.franchise, g.home, g.away, gameSeed(w.franchise, s.year, g.id), { config: SMALL.game, staffs: staffsOf(coachingOf(w), g.home, g.away, s.tape), ep: coachingOf(w)!.ep, log: { season: s.year, week: 0 } }).log!));
    const store = await openPlaysStore({ backend: memoryChunks(), storage: kv(), manager: null, gzip: false });
    await store.put({ world: 'league-1', kind: 'rows', season: s.year }, packWarehouse(log));
    const a = await storeSource(store, 'league-1', null);
    expect(a.seasons()).toEqual([s.year]);
    expect((await store.list('league-1')).map((m) => m.kind).sort()).toEqual(['rollup', 'rows']);
    // The rows go (evicted): the stored rollup still paints, the index and film are gone.
    await store.delete({ world: 'league-1', kind: 'rows', season: s.year });
    const b = await storeSource(store, 'league-1', null);
    expect(b.rollups()).toEqual(a.rollups());
    expect(await b.index(s.year)).toBeNull();
    expect(await b.rows!(s.year)).toBeNull();
    // Names in the rollups have ids up front, so rollup questions can filter by them.
    expect(b.dictionary().families.length).toBe(Object.keys(a.rollups()[0]!.cubes.family).length);
    const idx = await a.index(s.year);
    expect(idx!.rows).toBe(log.plays.length);
  });
});
