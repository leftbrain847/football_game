import { describe, expect, it } from 'vitest';
import { adLayer, adMen, adRead, resolveConfig, runPlay, DEFAULT_GAME_CONFIG, type AdSnap, type DeepPartial, type DefenseCall, type LayeredConfig, type SimEvent } from '../../engine/src';
import { readsOf, type DifficultySettings } from '../../src/game/difficulty';
import { NEXT_AD } from '../../src/game/next/ad';
import { AD_WORDS, AdMemory } from '../../src/game/next/ad_plan';
import { DEFAULT_SCOUT_CONFIG, manChance, manFrom, scoutedGames, scoutReport, scoutSnapOf, SCOUT_WORDS, sideSlide, withScouted, type ScoutConfig, type ScoutGame, type ScoutSnap } from '../../src/game/scout_report';
import { newGame, nextPlay } from '../../src/game/session';
import type { FranchiseState } from '../../src/franchise/types';

const base = DEFAULT_GAME_CONFIG, ON = DEFAULT_SCOUT_CONFIG, OFF: ScoutConfig = { ...DEFAULT_SCOUT_CONFIG, enabled: false };
const cfg = resolveConfig(base, NEXT_AD.layer);
const names = { play: (id: string) => id, man: (id: string) => `Man ${id}` };
/** Learning alone, so the words at the line are the read's. */
const LEARN: DeepPartial<LayeredConfig> = { next: { ad: { enabled: true, look: { enabled: false }, men: { enabled: false }, spot: { enabled: false } } } };

/** Somebody at every spot: `o7` is the player `p-o7`. */
const MEN = Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`o${i}`, { id: `p-o${i}` }])) as never;

/** A game of real snaps as the screen plays them: lined up against the memory, then seen by it and written down. */
function play(plays: readonly string[], rate = 1, at?: DifficultySettings): { game: ScoutGame; words: (string | null)[] } {
  const m = new AdMemory(undefined, undefined, rate), snaps: ScoutSnap[] = [], words: (string | null)[] = [];
  plays.forEach((id, i) => {
    const g = newGame(4000 + i, base), up = (defense?: DefenseCall, last: readonly DeepPartial<LayeredConfig>[] = []) => nextPlay(g, base, null, null, [LEARN, ...last], false, defense ? { defense } : {});
    const np = m.lineUp(up(), (n) => n, base, up, undefined, at && readsOf(at)), events: SimEvent[] = [];
    words.push(m.words());
    const r = runPlay({ config: { ...np.config, qb: { ...np.config.qb, policy: base.qb.policy } }, setup: np.setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId: id } }, { tick: 1, input: { type: 'snap' } }], inputsAt: (s) => (events.push(...s.events), []), log: false });
    events.push(...r.state.events);
    m.saw(r.state, events, np, id);
    const s = scoutSnapOf(r.state, events, { ...np, onField: MEN }, id);
    if (s) snaps.push(s); else words.pop();
  });
  return { game: { year: 2030, week: 4, snaps }, words };
}

const runs = play(Array.from({ length: 24 }, () => 'power'));
const passes = play(Array.from({ length: 24 }, (_, i) => (i % 6 === 5 ? 'power' : 'slants')));
const seen = (g: ScoutGame): AdSnap[] => g.snaps.map((s) => s.seen);
const state = (extra: Record<string, unknown> = {}): FranchiseState => ({ extra }) as unknown as FranchiseState;

describe('the scout report on you', () => {
  it('counts the snaps you were read on exactly as the game said it at the line', () => {
    for (const { game, words } of [runs, passes]) {
      const said = words.filter((w) => w !== null && (Object.values(AD_WORDS.key) as string[]).includes(w)).length;
      expect(said).toBeGreaterThan(5);
      const call = scoutReport([game], cfg, true, names, ON)!.items.find((i) => i.id === 'call')!;
      expect(call.acts).toBe(true);
      expect(call.does).toContain(`on ${said} of those ${game.snaps.length} snaps, from about your ${words.findIndex((w) => w !== null) + 1}`);
    }
  });

  it('in a league whose defenses adapt slowly it says when they’d have had you at that speed; in one where they don’t, that they do nothing', () => {
    const slow = play(Array.from({ length: 24 }, () => 'power'), 0.5), off = play(Array.from({ length: 24 }, () => 'power'), 0);
    const first = (ws: (string | null)[]): number => ws.findIndex((w) => w !== null);
    expect(first(slow.words)).toBeGreaterThan(first(runs.words));
    const call = scoutReport([slow.game], cfg, true, names, ON, true, 0.5)!.items.find((i) => i.id === 'call')!;
    expect(call.does).toContain(`from about your ${first(slow.words) + 1}`);
    expect(off.words.every((w) => w === null)).toBe(true);
    const r = scoutReport([off.game], cfg, true, names, ON, true, 0)!;
    expect(r.items.some((i) => i.acts)).toBe(false);
    expect(r.notes).toEqual([SCOUT_WORDS.still]);
    // Smarter defense switched off is still said as that.
    expect(scoutReport([off.game], cfg, false, names, ON, true, 0)!.notes).toEqual([SCOUT_WORDS.off]);
  });

  it('counts at the levels you have set, and claims no more than the game said at any of them', () => {
    const RUNS = Array.from({ length: 24 }, () => 'power'), SLANTS = Array.from({ length: 24 }, () => 'slants');
    const said = (words: (string | null)[]): number => words.filter((w) => w !== null && (Object.values(AD_WORDS.key) as string[]).includes(w)).length;
    const report = (g: ScoutGame, at: DifficultySettings) => scoutReport([g], cfg, true, names, ON, undefined, undefined, { names: at, reads: readsOf(at) })!;
    const counted = (g: ScoutGame, at: DifficultySettings): number => Number(/on (\d+) of those/.exec(report(g, at).items.find((i) => i.id === 'call')!.does)?.[1] ?? 0);
    for (const [plays, at] of [[RUNS, { run: 'pro', pass: 'hallOfFame' }], [SLANTS, { run: 'rookie', pass: 'pro' }], [SLANTS, { run: 'rookie', pass: 'legend' }], [RUNS, { run: 'rookie', pass: 'legend' }], [SLANTS, { run: 'legend', pass: 'rookie' }]] as [string[], DifficultySettings][]) {
      const { game, words } = play(plays, 1, at), n = said(words);
      expect(counted(game, at), JSON.stringify(at)).toBe(n);
      expect(n > 0).toBe(at[plays === RUNS ? 'run' : 'pass'] !== 'rookie');
      const r = report(game, at);
      expect(r.level).toContain(`Your runs, at ${at.run}`);
      expect(r.level).toContain(`Your passes and who you throw to, at ${at.pass}`);
      if (n === 0) expect(r.items.find((i) => i.id === 'call')).toMatchObject({ price: null, does: expect.stringMatching(/^At your level they’re hardly ever sure enough/) });
    }
  });

  it('names the habit All-Pro would have caught, not the play called most, when your level lets it go', () => {
    const snaps = play(Array.from({ length: 28 }, (_, i) => ['power', 'paBoot', 'slants'][i % 3]!)).game;
    const at: DifficultySettings = { run: 'rookie', pass: 'rookie' }, r = scoutReport([snaps], cfg, true, names, ON, undefined, undefined, { names: at, reads: readsOf(at) })!, full = scoutReport([snaps], cfg, true, names, ON)!;
    const call = (x: typeof r) => x.items.find((i) => i.id === 'call')!;
    expect(call(full).does).toMatch(/^They’d have had this read/);
    expect(call(r).does).toMatch(/^At your level/);
    expect(call(r).habit).toBe(call(full).habit);
  });

  it('counts your calls and throws from the snaps', () => {
    const r = scoutReport([passes.game], cfg, true, names, ON)!, s = passes.game.snaps;
    expect(r.snaps).toBe(s.length);
    expect(r.downs.reduce((a, d) => a + d.run, 0)).toBe(s.filter((x) => x.seen.kind === 'run').length);
    expect(r.downs.reduce((a, d) => a + d.run + d.pass, 0)).toBe(s.length);
    const throws = s.filter((x) => x.seen.to !== null);
    expect(throws.length).toBeGreaterThan(ON.minThrows);
    expect(throws.every((x) => x.man !== null && x.heldMs! > 0)).toBe(true);
    expect(r.items.find((i) => i.id === 'man')!.habit).toMatch(new RegExp(`of your ${throws.length} throws .*Man p-o`));
  });

  it('sends the man as often as the engine does, on the calls the report says', () => {
    const want = manChance(seen(passes.game), cfg)!;
    expect(want.chance).toBeGreaterThan(0.1);
    const M = cfg.next.ad.men, twoDeep = ['zone', 'sink', 'trap', 'tampa'] as const, moreDeep = ['cover3', 'quarters', 'poach'] as const;
    for (const slot of ['X', 'Z', 'H', 'Y', 'RB'] as const) {
      // Ten throws, seven of them to him.
      const film = Array.from({ length: 10 }, (_, i): AdSnap => ({ band: 'medium', kind: 'short', concept: 'slants', side: 1, to: i % 3 === 2 ? (slot === 'H' ? 'Y' : 'H') : slot, yards: 5 })), is = manChance(film, cfg)!;
      expect(is.slot).toBe(slot);
      expect(is.chance).toBeGreaterThan(0.2);
      expect(is.chance).toBeLessThanOrEqual(M.maxChance);
      for (const coverage of [...twoDeep, ...moreDeep]) {
        let sent = 0;
        for (let seed = 1; seed <= 300; seed++) {
          const np = nextPlay(newGame(seed, base), base, null, null, [NEXT_AD.layer], false, { defense: { packageId: 'nickel', coverage, blitzers: 0 } });
          expect(np.call!.coverage).toBe(coverage);
          if (adMen(film, np.config, np.setup)) sent++;
        }
        const never = (slot === 'X' || slot === 'Z') && (moreDeep as readonly string[]).includes(coverage);
        expect(Math.abs(sent / 300 - (never ? 0 : is.chance)), `${slot} ${coverage}`).toBeLessThan(never ? 1e-9 : 0.09);
      }
    }
  });

  it('says from what share of your throws they start, as the engine works it out', () => {
    const M = cfg.next.ad.men, at = manFrom(cfg);
    // A long film with one spot getting just under and just over that share, the rest spread, every snap a throw.
    const film = (share: number): AdSnap[] => { let had = 0; return Array.from({ length: 200 }, (_, i): AdSnap => { const his = had < share * (i + 1); if (his) had++; return { band: 'medium', kind: 'short', concept: 'slants', side: 1, to: his ? 'Y' : (['X', 'Z', 'H', 'RB'] as const)[i % 4]!, yards: 5 }; }); };
    const chance = (share: number): number => { const f = film(share); let sum = 0; for (let k = 100; k < 200; k++) { const m = manChance(f.slice(0, k), cfg); sum += m?.slot === 'Y' ? m.chance : 0; } return sum / 100 / M.maxChance; };
    expect(at).toBeGreaterThan(M.from);
    expect(chance(at - 0.06)).toBeLessThan(0.05);
    expect(chance(at + 0.06)).toBeGreaterThan(0.15);
  });

  it('slides as far as the engine does', () => {
    const np = nextPlay(newGame(9, base), base, null, null, [NEXT_AD.layer], false, { defense: { packageId: 'nickel', coverage: 'cover3', blitzers: 0 } });
    const read = adRead(seen(runs.game), np.setup, base, cfg.next.ad.learn);
    for (const side of [0, 0.1, 0.3, 0.5, 0.9, -0.4]) {
      const yds = adLayer({ ...read, side }, np.config, np.setup)?.defense?.shade?.yds ?? np.config.defense.shade.yds;
      expect(Math.abs(yds - np.config.defense.shade.yds)).toBeCloseTo(Math.abs(sideSlide(side, cfg)), 2);
    }
  });

  it('promises nothing they don’t do', () => {
    const r = scoutReport([passes.game], cfg, true, names, ON, false)!;
    expect(r.items.find((i) => i.id === 'hold')).toMatchObject({ acts: false, does: 'Their defense does nothing about it.' });
    // Once they practice between drives (`DEFAULT_AD_IDEAS.enabled`) the time you throw is read, and the report says so.
    expect(scoutReport([passes.game], cfg, true, names, ON, true)!.items.find((i) => i.id === 'hold')).toMatchObject({ acts: true, does: SCOUT_WORDS.practiced });
    // Two throws a game are never run back, so it says that.
    const two: ScoutGame = { ...passes.game, snaps: [...passes.game.snaps.filter((s) => s.heldMs !== null).slice(0, 2), ...runs.game.snaps.slice(0, 10)] };
    expect(scoutReport([two, two, two], cfg, true, names, ON, true)!.items.find((i) => i.id === 'hold')).toMatchObject({ acts: false, does: SCOUT_WORDS.tooFew });
    expect(r.notes[0]).toBe(SCOUT_WORDS.fresh);
    // Smarter defense off, in your settings or in the game: habits still counted, nothing done about any.
    for (const x of [scoutReport([passes.game], cfg, false, names, ON)!, scoutReport([passes.game], resolveConfig(base), true, names, ON)!]) {
      expect(x.items.some((i) => i.acts || i.price)).toBe(false);
      expect(x.items.map((i) => i.habit.length > 0)).not.toContain(false);
      expect(x.notes).toEqual([SCOUT_WORDS.off]);
    }
  });

  it('a mixed game says they still lean, not that they do nothing', () => {
    const kinds = ['run', 'short', 'run', 'medium', 'short', 'run', 'medium', 'run', 'deep', 'short'] as const;
    const mixed: ScoutGame = { year: 1, week: 1, snaps: Array.from({ length: 30 }, (_, i) => ({ down: 1, distance: 10, seen: { band: 'long', kind: kinds[i % 10]!, concept: `play ${i % 10}`, side: 0, to: null, yards: 4 }, man: null, heldMs: null })) };
    const film = seen(mixed), reads = mixed.snaps.map((s, i) => adRead(film.slice(0, i), s, base, cfg.next.ad.learn));
    expect(Math.max(...reads.map((r) => r.keyBy))).toBeLessThan(AD_WORDS.from);
    const swap = Math.round((100 * reads.reduce((a, r) => a + r.sure * cfg.next.ad.learn.maxSwap, 0)) / reads.length), call = scoutReport([mixed], cfg, true, names, ON)!.items[0]!;
    expect(swap).toBeGreaterThan(0);
    expect(call).toMatchObject({ id: 'call', acts: true, price: null });
    expect(call.does).toContain(`still lean a little to whatever you’ve called most, and ${swap} times in 100`);
  });

  it('each game is read from nothing, and too few snaps say nothing', () => {
    const half: ScoutGame = { ...runs.game, snaps: runs.game.snaps.slice(0, 8) };
    expect(scoutReport([half], cfg, true, names, ON)).toBeNull();
    const reads = (g: ScoutGame[]): number => Number(/on (\d+) of those/.exec(scoutReport(g, cfg, true, names, ON)!.items.find((i) => i.id === 'call')!.does)?.[1] ?? 0);
    expect(reads([runs.game, runs.game])).toBe(2 * reads([runs.game]));
  });

  it('off, a franchise is handed back untouched; on, the newest games come back as they were', () => {
    const f = state({ watch: ['a'] });
    expect(DEFAULT_SCOUT_CONFIG.enabled).toBe(true);
    expect(withScouted(f, runs.game, OFF)).toBe(f);
    let g = f;
    for (let week = 1; week <= 5; week++) g = withScouted(g, { ...(week % 2 ? runs : passes).game, week }, ON);
    const back = scoutedGames(JSON.parse(JSON.stringify(g)) as FranchiseState, ON);
    expect(back.map((x) => x.week)).toEqual([3, 4, 5]);
    expect(back[2]!.snaps).toEqual(runs.game.snaps);
    expect(back[1]!.snaps).toEqual(passes.game.snaps);
    expect(g.extra!['watch']).toEqual(['a']);
    expect(scoutedGames(g, OFF)).toEqual([]);
    expect(scoutedGames(f, ON)).toEqual([]);
    expect(scoutedGames(state({ [ON.key]: { v: 1, games: [{ rows: 3 }, null, { year: 1, week: 1, names: [5], rows: [] }] } }), ON)).toEqual([]);
    for (const rows of [[null], [[1, 2]], [Array(10).fill('x')]]) expect(scoutedGames(state({ [ON.key]: { v: 1, games: [{ year: 1, week: 1, names: [], rows }] } }), ON)).toEqual([]);
    expect(withScouted(f, { year: 1, week: 1, snaps: [] }, ON)).toBe(f);
  });
});
