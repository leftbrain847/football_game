/**
 * Make again on a season changed part-way through (J, 2026-12-11: any change "just impacts going forward - never
 * history"). Make again plays a season from its start snapshot under one world, so a season with a rule change, a depth
 * chart edit or a trade mid-season would come out as other games than the ones on record. It refuses those (nothing is
 * stored) and still makes an unchanged season again exactly. It decides by the season's stamp (`changedWhilePlayed`,
 * set at the year's end), not by results: an edit whose results happen to match is still refused.
 */
import { describe, expect, it } from 'vitest';
import { emptyBox, setDepthSlot, toggleFollow, type FranchiseState } from '../../src/franchise';
import { leagueOf, type LeagueSave, type SeasonSummary } from '../../src/league';
import { withLeague } from '../../src/league/saved';
import { withRules } from '../../src/league/rulebook';
import { worldKey } from '../../src/league/store/chunks';
import { memoryChunks, openPlaysStore, type ChunkBackend } from '../../src/client/plays/store';
import { chunkId, type ChunkMeta } from '../../src/league/store/chunks';
import { playsSink } from '../../src/client/plays/seasons';
import { simSeasons, type SimOptions } from '../../src/client/league/sim';
import { remakeSeason, REMAKE_WORDS } from '../../src/client/plays/rewind';
import { seasonView, withPlayed, type SeasonStop } from '../../src/league/myseason';
import { playedGameOf } from '../../src/client/franchise/season';
import { mine, TINY } from './sim_fixtures';

const kv = (): Pick<Storage, 'getItem' | 'setItem'> => { const m = new Map<string, string>(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) }; };
/** A leg of the sim: to `at` (a week's start, or the draft room's pause after the last game; null: the season through). */
async function leg(state: FranchiseState, at: number | 'draft' | null, o: SimOptions = {}, seasons = 1): Promise<FranchiseState> {
  let cur = state;
  const base = { year: state.clock.year, team: state.userTeamId! };
  const stop: SeasonStop | undefined = at === null ? undefined : at === 'draft' ? { ...base, draft: true } : { ...base, week: at };
  await simSeasons(state, seasons, () => {}, async (f) => { cur = f; }, { config: TINY, workers: 0, onWeek: async (f) => { cur = f; }, ...(stop ? { stop } : {}), ...o }).done;
  return cur;
}
const ruleEdit = (s: FranchiseState): FranchiseState => { const l = leagueOf(s)!; return withLeague(s, { ...l, rules: withRules(l.rules, { downs: 3 }) }); };
function depthEdit(s: FranchiseState, team = s.userTeamId!): FranchiseState {
  const slots = s.depthCharts[team]!.slots as Record<string, string[]>;
  const slot = Object.keys(slots).find((k) => (slots[k]?.length ?? 0) > 1)!;
  return setDepthSlot(s, team, slot as Parameters<typeof setDepthSlot>[2], [...slots[slot]!].reverse());
}

/** The smallest depth chart edit: the last two men of the deepest slot swapped (a backup nobody calls on, in TINY). */
function tinyEdit(s: FranchiseState, team = s.userTeamId!): FranchiseState {
  const slots = s.depthCharts[team]!.slots as Record<string, string[]>;
  const slot = Object.keys(slots).reduce((a, k) => ((slots[k]?.length ?? 0) > (slots[a]?.length ?? 0) ? k : a));
  const men = [...slots[slot]!];
  [men[men.length - 1], men[men.length - 2]] = [men[men.length - 2]!, men[men.length - 1]!];
  return setDepthSlot(s, team, slot as Parameters<typeof setDepthSlot>[2], men);
}
const historyOf = (s: FranchiseState): SeasonSummary[] => (s.extra?.['league'] as LeagueSave).history;
const summaryOf = (s: FranchiseState, year: number): SeasonSummary => historyOf(s).find((h) => h.year === year)!;
const results = (h: SeasonSummary): string => JSON.stringify([h.champion, h.runnerUp, h.records, h.playoffs, h.averages]);

type Chunks = [ChunkMeta, Uint8Array][];
const chunksOf = async (b: ChunkBackend): Promise<Chunks> => Promise.all((await b.metas()).map(async (m): Promise<[ChunkMeta, Uint8Array]> => [{ ...m }, (await b.read(chunkId(m)))!.slice()]));
/** A new store holding a copy of `chunks`: a test deletes from and writes to its own. */
async function storeOf(chunks: Chunks = []) {
  const backend = memoryChunks();
  for (const [m, d] of chunks) await backend.write({ ...m }, d.slice());
  return { backend, st: await openPlaysStore({ backend, storage: kv(), manager: null }) };
}
/** `f` once per key. */
function once<K, V>(f: (k: K) => Promise<V>): (k: K) => Promise<V> {
  const made = new Map<K, Promise<V>>();
  return (k) => made.get(k) ?? made.set(k, f(k)).get(k)!;
}

/** The first season through, and the store after it: the same start for every test below. */
const started = once(async (_: 'y2') => {
  const f = mine(), world = worldKey(f), { backend, st } = await storeOf();
  const y2 = await leg(f, null, { sink: playsSink(st, world) });
  return { world, y2, chunks: await chunksOf(backend) };
});
/** The second season played to `at`, and the store then. */
const pausedAt = once(async (at: number | 'draft') => {
  const { world, y2, chunks } = await started('y2'), { backend, st } = await storeOf(chunks);
  const paused = await leg(y2, at, { sink: playsSink(st, world) });
  return { world, paused, chunks: await chunksOf(backend) };
});

// Two edits more than one test makes; a named one is played out once.
const unedited = (s: FranchiseState): FranchiseState => s;
const depthReversed = (s: FranchiseState): FranchiseState => depthEdit(s);

describe('Make again on a season changed part-way through', () => {
  /** The second season played to `at`, changed by `edit`, then played out. */
  const playedOut = once(async (edit: (s: FranchiseState) => FranchiseState) => once(async (at: number | 'draft') => {
    const { world, paused, chunks } = await pausedAt(at), { backend, st } = await storeOf(chunks), year = paused.clock.year;
    const end = await leg(edit(paused), null, { sink: playsSink(st, world) });
    return { world, year, end, chunks: await chunksOf(backend) };
  }));
  /** A league whose second season was played to `at` (week 3's start), changed by `edit`, then played out; its rows dropped. */
  async function edited(edit: (s: FranchiseState) => FranchiseState, at: number | 'draft' = 3) {
    const { world, year, end, chunks } = await (await playedOut(edit))(at), { st } = await storeOf(chunks);
    const rows = JSON.stringify(await st.get({ world, kind: 'rows', season: year }));
    await st.delete({ world, kind: 'rows', season: year });
    await st.delete({ world, kind: 'weeks', season: year });
    return { st, world, year, end, rows };
  }
  const gone = async (x: Awaited<ReturnType<typeof edited>>): Promise<void> => {
    expect(await x.st.get({ world: x.world, kind: 'rows', season: x.year })).toBeNull();
    expect(await x.st.get({ world: x.world, kind: 'weeks', season: x.year })).toBeNull();
  };

  it('a rule changed from week 3: refused before any sim, with the week, and nothing stored', async () => {
    const x = await edited(ruleEdit);
    await expect(remakeSeason(x.st, x.end, x.year, { sim: { workers: 0 } })).rejects.toThrow(REMAKE_WORDS.rules(x.year, 3));
    await gone(x);
  }, 900_000);

  it('the person\'s depth chart changed from week 3: refused before any sim by the season\'s stamp, and nothing stored', async () => {
    const x = await edited(depthReversed);
    await expect(remakeSeason(x.st, x.end, x.year, { sim: { workers: 0 } })).rejects.toThrow(REMAKE_WORDS.changed(x.year));
    await gone(x);
  }, 900_000);

  it('a season paused at week 3 and played on unchanged is made again exactly', async () => {
    const x = await edited(unedited);
    await remakeSeason(x.st, x.end, x.year, { sim: { workers: 0 } });
    expect(JSON.stringify(await x.st.get({ world: x.world, kind: 'rows', season: x.year }))).toBe(x.rows);
    expect(summaryOf(x.end, x.year)).toMatchObject({ changedWhilePlayed: false, changedAfterGames: false });
  }, 900_000);

  it('following a player mid-season changes no game: the season is stamped unchanged and made again exactly', async () => {
    const x = await edited((s) => {
      const next = toggleFollow(s, Object.keys(s.players)[0]!);
      expect(next).not.toBe(s);
      return next;
    });
    expect(summaryOf(x.end, x.year)).toMatchObject({ changedWhilePlayed: false, changedAfterGames: false });
    await remakeSeason(x.st, x.end, x.year, { sim: { workers: 0 } });
    expect(JSON.stringify(await x.st.get({ world: x.world, kind: 'rows', season: x.year }))).toBe(x.rows);
  }, 900_000);

  it('a depth chart edit at the draft room\'s pause, after every game: the season\'s games are unchanged and made again exactly', async () => {
    const x = await edited(depthReversed, 'draft');
    expect(summaryOf(x.end, x.year)).toMatchObject({ changedWhilePlayed: false, changedAfterGames: true });
    await remakeSeason(x.st, x.end, x.year, { sim: { workers: 0 } });
    expect(JSON.stringify(await x.st.get({ world: x.world, kind: 'rows', season: x.year }))).toBe(x.rows);
  }, 900_000);

  it('the next season, reached only by simming on through that changed offseason: refused before any sim, and nothing stored', async () => {
    const { world, paused, chunks } = await pausedAt('draft'), { st } = await storeOf(chunks);
    const sink = playsSink(st, world), year = paused.clock.year;
    // The rest of that year and all of the next, with no snapshot at the next one's start.
    const end = await leg(depthEdit(paused), null, { sink, policy: { snapshotEvery: 99 } }, 2);
    expect(end.clock.year).toBe(year + 2);
    await st.delete({ world, kind: 'rows', season: year + 1 });
    await expect(remakeSeason(st, end, year + 1, { sim: { workers: 0 } })).rejects.toThrow(REMAKE_WORDS.offseason(year, year + 1));
    expect(await st.get({ world, kind: 'rows', season: year + 1 })).toBeNull();
  }, 900_000);

  it('a tiny depth chart edit whose results match the unchanged season\'s is still refused (the stamp, not the results, decides)', async () => {
    const x = await edited((s) => tinyEdit(s)), same = await edited(unedited);
    // The results check alone would let it through: the season's results are those of the season never edited.
    expect(results(summaryOf(x.end, x.year))).toBe(results(summaryOf(same.end, same.year)));
    expect(summaryOf(x.end, x.year).changedWhilePlayed).toBe(true);
    await expect(remakeSeason(x.st, x.end, x.year, { sim: { workers: 0 } })).rejects.toThrow(REMAKE_WORDS.changed(x.year));
    await gone(x);
  }, 900_000);

  it('a season with a game the person played on the field is refused before any sim, and nothing stored', async () => {
    const x = await edited((s) => {
      const me = s.userTeamId!, job = seasonView(s, me, TINY).mine;
      expect(job).toBeTruthy();
      return withPlayed(s, playedGameOf(s, job!, me, [24, 17], emptyBox(), 0));
    });
    expect(summaryOf(x.end, x.year).changedWhilePlayed).toBe(true);
    await expect(remakeSeason(x.st, x.end, x.year, { sim: { workers: 0 } })).rejects.toThrow(REMAKE_WORDS.changed(x.year));
    await gone(x);
  }, 900_000);

  /** The file as a save from before the stamp has it: no season stamped. */
  const unstamped = (s: FranchiseState): FranchiseState => {
    const l = s.extra!['league'] as LeagueSave;
    return { ...s, extra: { ...s.extra, league: { ...l, history: l.history.map(({ changedWhilePlayed: _c, changedAfterGames: _a, ...h }) => h) } } };
  };

  it('a season from a save before the stamp falls back to the results check: unchanged, it is made again exactly (J, 2026-12-13)', async () => {
    const x = await edited(unedited);
    await remakeSeason(x.st, unstamped(x.end), x.year, { sim: { workers: 0 } });
    expect(JSON.stringify(await x.st.get({ world: x.world, kind: 'rows', season: x.year }))).toBe(x.rows);
  }, 900_000);

  it('a season from a save before the stamp, changed from week 3: its results don\'t match, so it is refused and nothing stored', async () => {
    const x = await edited(depthReversed);
    await expect(remakeSeason(x.st, unstamped(x.end), x.year, { sim: { workers: 0 } })).rejects.toThrow(REMAKE_WORDS.mismatch(x.year, x.year));
    await gone(x);
  }, 900_000);
});
