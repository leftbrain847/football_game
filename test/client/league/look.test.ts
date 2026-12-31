/** "Look ahead" (src/league/look_ahead.ts, src/client/league/look.ts, look_page.ts): two copies of a league played on, the league itself never touched. */
import { afterEach, describe, expect, it } from 'vitest';
import type { FranchiseState } from '../../../src/franchise';
import { newDigestState } from '../../../src/league';
import { emptyDictionary } from '../../../src/league/warehouse';
import { partsSource, simVocabulary } from '../../../src/league/insight';
import { canLook, lookFrom, lookPlan, lookResult, lookSeasons, lookWords, LOOK_AHEAD, LOOK_LUCK, LOOK_NUMBERS, seasonsPlayed, type LookSeason, type LookSide } from '../../../src/league/look_ahead';
import type { TrialPicks } from '../../../src/league/rule_trial';
import { franchiseOf, leagueFor, leagueOf, worldOf } from '../../../src/league/saved';
import { applyPicks, limitsOf, sandboxOf } from '../../../src/league/sandbox';
import { withRules } from '../../../src/league/rulebook';
import { withNewDecides } from '../../../src/league/decide/settings';
import { openPool } from '../../../src/client/league/pool';
import { simSeasons } from '../../../src/client/league/sim';
import { LOOK_JOB, LOOK_NOTES, newLookJob, OtherTab, readLook, type LookEnv, type LookJob } from '../../../src/client/league/look';
import { longWait, lookPage, lookSection, lookWait, lookWordsOf, LOOK_WORDS } from '../../../src/client/league/look_page';
import { memoryChunks, openPlaysStore, type PlaysStore } from '../../../src/client/plays/store';
import { fakePage, type FakeNode } from '../fake_dom';
import { mine, standIn, TINY } from '../sim_fixtures';

const [min, max] = limitsOf('RB', 'weightLb');
const heavy: TrialPicks = { sandbox: { players: { RB: { weightLb: { median: 320, p25: 300, p75: 340, min, max } } }, physics: { gravity: 0.6 } }, book: {} };

const average = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;

/** Everything in it, all the way down, throws if anyone writes to it. */
function frozen<T>(v: T, seen = new Set<unknown>()): T {
  if (v && typeof v === 'object' && !seen.has(v)) { seen.add(v); Object.freeze(v); for (const x of Object.values(v)) frozen(x, seen); }
  return v;
}

/** A look over a tiny league in stand-in workers, its copies in memory; `mem` and `chunks` outlive a page. */
async function rig(over: Partial<LookEnv> = {}, mem = new Map<string, string>(), chunks = memoryChunks()): Promise<{ job: LookJob; store: PlaysStore; mem: Map<string, string>; chunks: ReturnType<typeof memoryChunks>; copies: Map<string, string> }> {
  const inner = await openPlaysStore({ backend: chunks, storage: null, manager: null }), copies = new Map<string, string>();
  // What each copy looked like when last saved, kept past its deletion.
  const store: PlaysStore = { ...inner, put: (k, v) => { if (k.kind === 'blobs') copies.set(k.world, JSON.stringify(v)); return inner.put(k, v); } };
  let t = 0;
  const job = newLookJob({
    now: () => (t += 1000), sim: simSeasons, store: async () => store, parts: async () => [], pool: (n) => openPool(n, standIn([])), workers: 2, config: TINY,
    storage: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v), removeItem: (k) => void mem.delete(k) }, ...over,
  });
  return { job, store, mem, chunks, copies };
}
const begin = (job: LookJob, state: FranchiseState, span: number, picks = heavy): Promise<void> =>
  job.start({ state, world: 'league-x', plan: lookPlan(state, picks), span, picks, words: lookWordsOf(state, picks) });

describe('the two copies', () => {
  it('are the league as it is, and exactly the league Apply would leave; the league itself is only read', () => {
    const f = frozen(mine()), p = lookPlan(f, { ...heavy, book: { downs: 3 } });
    expect(p.now).toBe(f);
    expect(p.after).toEqual(franchiseOf(applyPicks(worldOf(f), heavy.sandbox, { downs: 3 }), f.userTeamId));
    // Bodies come with the drafts, as in the league: nobody in it is reshaped unless the box is ticked.
    expect(p.after.players).toEqual(f.players);
    expect(sandboxOf(p.after).players?.RB).toBeDefined();
    const all = lookPlan(f, { ...heavy, bodies: 'everyone' }).after, rb = (s: FranchiseState): number => average(Object.values(s.players).filter((x) => x.position === 'RB').map((x) => x.weightLb));
    expect(rb(all)).toBeGreaterThan(rb(f) + 50);
  });

  it('the commissioner’s own picks go in on top, as Confirm puts them, and nothing else moves with them', () => {
    const f = frozen(mine()), p = lookPlan(f, { sandbox: {}, book: {}, rulebook: { downs: 3 } });
    expect(leagueOf(p.after)!.rules).toEqual(withRules(leagueFor(f).rules, { downs: 3 }));
    expect(p.after.players).toEqual(f.players);
  });
});

describe('playing them', () => {
  it('two seasons each: the league is untouched, the plain copy is the very league simming would give, and the copies are deleted', async () => {
    const f = frozen(mine()), before = JSON.stringify(f), r = await rig();
    await begin(r.job, f, 2);
    expect(r.job.view()).toMatchObject({ live: true, side: 'now', season: 1 });
    await r.job.settled();
    expect(JSON.stringify(f)).toBe(before);
    let real: FranchiseState = f;
    // A season at a time, as the copies are played: two in one go differ only in the writer's book, which gives them shorter chapters.
    for (let i = 0; i < 2; i++) await simSeasons(real, 1, () => {}, async (n) => { real = n; }, { config: TINY, workers: 0 }).done;
    const was = JSON.parse(r.copies.get('now')!) as FranchiseState;
    expect(JSON.parse(r.copies.get('now')!)).toEqual(JSON.parse(JSON.stringify({ ...real, extra: { ...real.extra } })));
    expect(seasonsPlayed(was)).toBe(2);
    const after = JSON.parse(r.copies.get('after')!) as FranchiseState;
    expect(leagueOf(after)!.history).toHaveLength(2);
    expect(leagueOf(after)!.rules).not.toEqual(leagueOf(was)!.rules);
    // New bodies came with the drafts.
    const drafted = Object.values(after.players).filter((x) => x.position === 'RB' && !f.players[x.id]);
    expect(drafted.length).toBeGreaterThan(0);
    expect(average(drafted.map((x) => x.weightLb))).toBeGreaterThan(290);
    const rec = readLook({ getItem: (k: string) => r.mem.get(k) ?? null, setItem: () => {}, removeItem: () => {} })!;
    expect(rec).toMatchObject({ state: 'done', done: { now: 2, after: 2 } });
    expect(r.mem.has(LOOK_JOB.copies)).toBe(false);
    expect(rec.result!.seasons).toEqual([f.clock.year, f.clock.year + 1]);
    expect(rec.result!.top.now.length).toBeGreaterThan(0);
    expect(rec.result!.what.seasons[0]!.a!.star).not.toBeNull();
    expect(await r.store.list()).toEqual([]);
  }, 600_000);

  it('a page closed in the middle picks up from the last finished week and gives the same two histories', async () => {
    const f = frozen(mine()), whole = await rig();
    await begin(whole.job, f, 1);
    await whole.job.settled();
    const a = await rig();
    let steps = 0;
    const died = new Promise<void>((ok) => { a.job.on((e) => { if (e.type === 'progress' && ++steps === 5) ok(); }); });
    await begin(a.job, f, 1);
    await died;
    // The page died: what it had written is what the next one finds.
    const mem = new Map(a.mem), chunks = memoryChunks();
    for (const m of await a.chunks.metas()) await chunks.write(m, (await a.chunks.read(`${m.world}/${m.kind}/${String(m.season).padStart(6, '0')}`))!);
    a.job.pause();
    await a.job.settled();
    const b = await rig({}, mem, chunks);
    expect(b.job.view()).toMatchObject({ live: false });
    b.job.opened('another-league');
    expect(b.job.view().live).toBe(false);
    b.job.opened('league-x');
    await b.job.settled();
    expect(b.job.view().record!.result).toEqual(whole.job.view().record!.result);
    expect(await b.store.list()).toEqual([]);
    // Paused, then carried on, the same.
    expect(a.job.view().record!.state).toBe('paused');
    a.job.resume();
    await new Promise((ok) => setTimeout(ok, 20));
    await a.job.settled();
    expect(a.job.view().record!.result).toEqual(whole.job.view().record!.result);
  }, 600_000);

  it('without working workers it pauses and says so: never on the page’s own thread', async () => {
    let played = 0;
    const r = await rig({ pool: () => null });
    r.job.on((e) => { if (e.type === 'progress') played++; });
    await begin(r.job, mine(), 1);
    await r.job.settled();
    expect(r.job.view().record).toMatchObject({ state: 'paused', note: LOOK_NOTES.workers });
    expect(r.job.view().record!.done).toEqual({ now: 0, after: 0 });
    expect(played).toBeLessThan(10);
    await r.job.drop();
    expect(r.job.view().record).toBeNull();
    expect(await r.store.list()).toEqual([]);
    expect(r.mem.has(LOOK_JOB.key)).toBe(false);
  }, 60_000);

  it('waits while the league’s own sim runs, and ends early with the seasons both sides have', async () => {
    const r = await rig();
    r.job.hold(true);
    await begin(r.job, mine(), 3);
    expect(r.job.view()).toMatchObject({ live: false, held: true, share: 0 });
    r.job.hold(false);
    await new Promise<void>((ok) => { r.job.on(() => { if (r.job.view().record?.result) ok(); }); });
    await r.job.finish();
    const rec = r.job.view().record!;
    expect(rec).toMatchObject({ state: 'done', note: LOOK_NOTES.early });
    expect(rec.result!.seasons).toHaveLength(1);
    expect(await r.store.list()).toEqual([]);
  }, 600_000);

  it('a season whose offseason always fails pauses instead of playing the same week for ever', async () => {
    const r = await rig({ pool: (n) => openPool(n, standIn([], 1, 'offseason')) });
    let games = 0;
    r.job.on((e) => { if (e.type === 'progress') games++; });
    await begin(r.job, mine(), 1);
    await r.job.settled();
    expect(games).toBeGreaterThan(0);
    expect(r.job.view().record).toMatchObject({ state: 'paused', note: LOOK_NOTES.workers, done: { now: 0, after: 0 } });
    await r.job.drop();
    expect(await r.store.list()).toEqual([]);
  }, 600_000);

  it('a league sim that starts while a copy is being read, and a Pause while a season is being counted, both hold', async () => {
    const r = await rig(), gate: { what: string; f: () => void } = { what: '', f: () => {} };
    const store: PlaysStore = { ...r.store, get: async (k) => { const v = await r.store.get(k); if (k.kind === gate.what) { gate.what = ''; gate.f(); } return v as never; } };
    const b = await rig({ store: async () => store }), done = (): number => b.job.view().record!.done.now + b.job.view().record!.done.after;
    gate.f = () => b.job.hold(true); gate.what = 'blobs';
    let games = 0;
    b.job.on((e) => { if (e.type === 'progress') games++; });
    await begin(b.job, mine(), 2);
    await new Promise((ok) => setTimeout(ok, 300));
    expect(games).toBe(0);
    // The first pair is counted from the store (`lines`): Pause lands in the middle of it.
    gate.f = () => b.job.pause(); gate.what = 'lines';
    b.job.hold(false);
    await b.job.settled();
    expect(b.job.view().record).toMatchObject({ state: 'paused' });
    expect(done()).toBe(2);
    expect(b.job.view().record!.result!.seasons).toHaveLength(1);
    await b.job.drop();
  }, 600_000);

  it('an offseason that takes minutes without a word is waited for, not started over; workers silent far longer are given up on', async () => {
    let t = 0, asked = 0, quiet = 200_000, look: LookJob | null = null;
    const r = await rig({ now: () => t, pool: (n) => { const p = openPool(n, standIn([]))!; return { ...p, offseason: async (j) => { asked++; t += quiet; look!.tick(); return p.offseason(j); } }; } });
    look = r.job;
    // His team on Ask me, as a new franchise is: nothing in a copy stops to ask him.
    await begin(r.job, withNewDecides(mine()), 1);
    await r.job.settled();
    expect(asked).toBe(2);
    expect(r.job.view().record!.state).toBe('done');
    asked = 0; quiet = LOOK_JOB.stallMs + 1;
    await begin(r.job, mine(), 1);
    await r.job.settled();
    expect(r.job.view().record).toMatchObject({ state: 'paused', note: LOOK_NOTES.workers });
    expect(asked).toBe(LOOK_JOB.breaks);
  }, 600_000);

  it('no room for a week in the middle: it pauses there, plays nothing on the page’s own thread, and carries on when there is', async () => {
    const r = await rig();
    let puts = 0, full = true, onPage = 0;
    const store: PlaysStore = { ...r.store, put: async (k, v) => { if (k.kind === 'blobs' && ++puts > 4 && full) throw new Error('quota'); return r.store.put(k, v); } };
    // Workers that count: with none open, a game was played here.
    let open = 0;
    const b = await rig({ store: async () => store, pool: (n) => { const p = openPool(n, standIn([]))!; open++; return { ...p, close: () => { open--; p.close(); } }; } });
    b.job.on((e) => { if (e.type === 'progress' && open <= 0) onPage++; });
    await begin(b.job, mine(), 1);
    await b.job.settled();
    expect(b.job.view().record).toMatchObject({ state: 'paused', note: LOOK_NOTES.room });
    expect(onPage).toBe(0);
    full = false;
    b.job.resume();
    await new Promise((ok) => setTimeout(ok, 20));
    await b.job.settled();
    expect(b.job.view().record).toMatchObject({ state: 'done' });
  }, 600_000);

  it('two tabs: only one plays, the other can’t start over it, and reads what it wrote', async () => {
    let held = 0;
    const lock = (): Pick<LookEnv, 'claim' | 'release'> => ({ claim: async () => { if (held) return false; held = 1; return true; }, release: () => { held = 0; } });
    const a = await rig(lock());
    await begin(a.job, mine(), 1);
    const b = await rig(lock(), a.mem, a.chunks);
    b.job.opened('league-x');
    await expect(begin(b.job, mine(), 1)).rejects.toThrow(OtherTab);
    expect(b.job.view().live).toBe(false);
    await b.job.drop();
    await a.job.settled();
    expect(a.job.view().record!.state).toBe('done');
    b.job.opened('league-x');
    expect(b.job.view().record).toEqual(a.job.view().record);
  }, 600_000);

  it('no room for the copies: it says so, and leaves none; copies a closed page left go when a franchise opens', async () => {
    const r = await rig(), full = await rig({ store: async () => ({ ...r.store, put: async (k, v) => { if (k.world === 'after') throw new Error('quota'); return r.store.put(k, v); } }) });
    await expect(begin(full.job, mine(), 1)).rejects.toThrow('quota');
    expect(await r.store.list()).toEqual([]);
    expect(full.job.view().record).toBeNull();
    await r.store.put({ world: 'now', kind: 'blobs', season: 0 }, {});
    r.mem.set(LOOK_JOB.copies, '1');
    r.job.opened('league-x');
    await new Promise((ok) => setTimeout(ok, 50));
    expect(await r.store.list()).toEqual([]);
    expect(r.mem.has(LOOK_JOB.copies)).toBe(false);
  }, 60_000);

  it('updated in the middle: it doesn’t go on under another game', async () => {
    const r = await rig();
    await begin(r.job, mine(), 1);
    r.job.pause();
    await r.job.settled();
    r.mem.set(LOOK_JOB.key, r.mem.get(LOOK_JOB.key)!.replace(/"engine":"[^"]*"/, '"engine":"older"'));
    const b = await rig({}, r.mem, r.chunks);
    b.job.opened('league-x');
    await new Promise((ok) => setTimeout(ok, 50));
    expect(b.job.view().record).toBeNull();
    expect(await b.store.list()).toEqual([]);
  }, 60_000);
});

describe('what is called a difference', () => {
  const nine = Object.fromEntries(LOOK_NUMBERS.map((n) => [n.id, 20]));
  const season = (y: number, points: number, weightLb = 220): LookSeason => ({ line: { season: y, champion: 'a', runnerUp: 'b', pointsPerGame: points, records: {}, rules: {} }, averages: { ...nine, points } as LookSeason['averages'], bodies: { RB: { weightLb, heightIn: 71 } } });
  const empty = (side: string, xs: LookSeason[]) => partsSource({ id: side, label: side, vocabulary: simVocabulary(null), rollups: [], dictionary: emptyDictionary(), seasonLines: xs.map((x) => x.line) });
  const of = (sides: Record<LookSide, LookSeason[]>) => lookResult(2030, sides, { now: empty('now', sides.now), after: empty('after', sides.after) });
  const luck = LOOK_LUCK.numbers.points.map((sd) => LOOK_AHEAD.clear * sd * Math.SQRT2), step = luck[0]!;

  it('only what is past luck is clear, and a season only one side has played is left out', () => {
    const x = of({ now: [season(2030, 20), season(2031, 99)], after: [season(2030, 20 + step * 1.05)] })!;
    expect(x.seasons).toEqual([2030]);
    expect(x.what.seasons.map((s) => s.season)).toEqual([2030]);
    expect(x.rows.filter((r) => r.clear).map((r) => r.label)).toEqual(['Points a team a game']);
    // Luck reaches further every season: the same gap is clear in the first and not in the third, and is told by its year.
    const three = (gap: number): LookSeason[] => [2030, 2031, 2032].map((y) => season(y, 20 + gap)), y = of({ now: three(0), after: three(step * 1.05) })!;
    expect(y.rows[0]).toMatchObject({ season: 2032, clear: false });
    expect(y.clear).toHaveLength(1);
    expect(y.clear[0]!.season).toBeLessThan(2032);
    expect(lookWords(y.clear[0]!)).toBe(`Points a team a game 20.0 → ${(20 + step * 1.05).toFixed(1)} in ${y.clear[0]!.season}`);
    expect(of({ now: three(0), after: three(luck[2]! * 1.05) })!.clear[0]!.season).toBe(2032);
    // Past the third luck wasn't measured: shown, never called clear.
    const four = [2030, 2031, 2032, 2033], z = of({ now: four.map((s) => season(s, 20)), after: four.map((s) => season(s, s === 2033 ? 90 : 20)) })!;
    expect(z.rows[0]).toMatchObject({ season: 2033, after: 90, luck: null, clear: false });
    expect(z.clear).toEqual([]);
    expect(of({ now: [season(2030, 20)], after: [season(2030, 20 + step * 0.9)] })!.rows.some((r) => r.clear)).toBe(false);
    expect(of({ now: [season(2030, 20)], after: [] })).toBeNull();
    expect(of({ now: [season(2030, 20)], after: [season(2030, 20, 300)] })!.bodies).toMatchObject([{ pos: 'RB', clear: true }]);
  });

  it('starts from the season being played', () => {
    const f = mine();
    expect(lookFrom(f, 3)).toEqual({ from: f.clock.year, week: 0, sims: 3 });
    expect(canLook(f)).toBe(true);
    expect(lookSeasons(f, 0)).toEqual([]);
    expect(newDigestState()).toBeDefined();
  });
});

describe('on screen', () => {
  let undo = (): void => {};
  afterEach(() => undo());

  it('says the wait, that ten is long on a phone, and that these are copies, before, during and beside the result', async () => {
    const pageOf = fakePage();
    undo = pageOf.restore;
    const f = mine(), r = await rig();
    let opened = 0;
    const offer = lookSection({ state: f, picks: heavy, job: r.job, open: () => opened++ }) as unknown as FakeNode;
    expect(offer.textContent).toContain(LOOK_WORDS.copies);
    expect(offer.textContent).toContain('Looking ahead gives them to nobody in your league');
    expect(offer.button('Look ahead 3 seasons')).toBeDefined();
    offer.button('10 seasons').click();
    expect(offer.textContent).toContain(LOOK_WORDS.ten);
    expect(lookSection({ state: f, picks: { sandbox: {}, book: {} }, job: r.job, open: () => {} })).toBeNull();
    await begin(r.job, f, 1);
    const page = lookPage({ job: r.job, world: 'league-x', back: () => {}, use: () => {} });
    (pageOf.app as unknown as { appendChild(n: unknown): void }).appendChild(page);
    const text = (): string => (page as unknown as FakeNode).textContent;
    expect(text()).toContain('Season 1 of 1');
    expect(text()).toContain(LOOK_WORDS.copies);
    await r.job.settled();
    expect(text()).toContain(LOOK_WORDS.copies);
    expect(text()).toContain('Looking ahead gives them to nobody in your league');
    expect(text()).toContain(LOOK_WORDS.numbers(f.clock.year));
    expect(text()).toContain('Champions');
    expect(text()).toContain(LOOK_WORDS.use);
  }, 600_000);

  it('names how fast each side adapts when that is what changed', () => {
    const f = mine();
    expect(lookWordsOf(f, { sandbox: { speed: { defense: 'fast' } }, book: {} }).changes).toEqual(['Defenses adapt: Normal → Fast']);
    expect(sandboxOf(lookPlan(f, { sandbox: { speed: { defense: 'fast' } }, book: {} }).after).speed).toEqual({ defense: 'fast' });
  });

  it('waits in words', () => {
    expect(longWait(20 * 60_000)).toBe('about 20 minutes');
    expect(longWait(3.1 * 3_600_000)).toBe('about 3 hours');
    expect(lookWait(3, null)).toBe('Our estimate: about 52 minutes on a fast phone or computer, about 4 hours on a slow phone.');
    expect(lookWait(3, 60_000)).toBe('About 6 minutes at this device’s pace.');
  });
});
