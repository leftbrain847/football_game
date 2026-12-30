import { describe, expect, it, vi } from 'vitest';
import type { FranchiseState } from '../../src/franchise';
import { emptyTape, handleSim, newSimWorker, type SimRequest } from '../../src/league';
import { AHEAD, dropAhead, learnAhead, learnRulesOnce } from '../../src/client/league/learn';
import { contextPatch, openPool, poolSize } from '../../src/client/league/pool';
import { simSeasons, type SimOptions, type SimProgress } from '../../src/client/league/sim';
import { DEFAULT_ONE_EP } from '../../src/league/adapt/ep_table';
import { bootToPlay, seasonBooting } from '../../src/league/ep_bootstrap';
import { leagueFor, leagueOf, withLeague } from '../../src/league/saved';
import { physicsLayer } from '../../src/league/sandbox/physics';
import { deepMerge, type CustomRule, type DeepPartial, type GameConfig } from '../../engine/src';
import { mine, standIn, TINY } from './sim_fixtures';

const run = async (o: SimOptions, seasons = 1): Promise<{ saved: FranchiseState[]; result: Awaited<ReturnType<typeof simSeasons>['done']> }> => {
  const saved: FranchiseState[] = [];
  const r = simSeasons(mine(), seasons, () => {}, async (f) => { saved.push(f); }, { config: TINY, ...o });
  return { saved, result: await r.done };
};

/** TINY with a few practice games to learn from, so there is something to deal out and an order to fold. */
const PRACTICE = 5;
const LEARN = { ...TINY, game: { ...TINY.game, oneEp: { ...(TINY.game.oneEp ?? DEFAULT_ONE_EP), bootstrap: { games: PRACTICE, untilSnaps: 500 } } } };
const STEPS = Array.from({ length: PRACTICE + 1 }, (_, done) => ({ done, games: PRACTICE }));

/** The league sim up to its learned start (stopped there): what it saved, what it said, how it ended. */
const learnOnly = async (o: SimOptions, state = mine()) => {
  const steps: SimProgress['learning'][] = [], saved: FranchiseState[] = [];
  const r = simSeasons(state, 1, (p) => { steps.push(p.learning); }, async () => {}, { config: LEARN, onLearned: async (f) => { saved.push(f); r.stop(); }, ...o });
  return { steps, saved, result: await r.done };
};

describe('a job that throws in its worker', () => {
  it('is told so when it is the only one waiting, and the pool takes no more', async () => {
    const throwing = () => {
      const w: ReturnType<ReturnType<typeof standIn>> = {
        onmessage: null, onerror: null, terminate() {},
        postMessage(m) { if ('id' in m) setTimeout(() => w.onmessage?.({ data: { type: 'error', id: m.id, message: 'no such game' } } as MessageEvent), 0); },
      };
      return w;
    };
    const pool = openPool(1, throwing)!;
    await expect(pool.play(1, [{} as Parameters<typeof pool.play>[1][number]])).rejects.toThrow('no such game');
    await expect(pool.play(1, [{} as Parameters<typeof pool.play>[1][number]])).rejects.toThrow('no such game');
  }, 5_000);
});

describe('the practice games in workers', () => {
  it('the same saved file as the main thread, bit for bit, the games dealt to the workers', async () => {
    const log: SimRequest['type'][] = [];
    const main = await learnOnly({ workers: 0 });
    const pooled = await learnOnly({ workers: 3, pool: (n) => openPool(n, standIn(log)) });
    expect(main.saved).toHaveLength(1);
    expect(Object.keys(leagueOf(main.saved[0]!)!.ep!.boot).length).toBeGreaterThan(0);
    expect(JSON.stringify(pooled.saved)).toBe(JSON.stringify(main.saved));
    expect(log.filter((t) => t === 'bootstrap').length).toBe(PRACTICE);
    expect(log.filter((t) => t === 'context').length).toBe(3);
    expect(main.steps).toEqual(STEPS);
    expect(pooled.steps).toEqual(STEPS);
  }, 300_000);

  it('a worker that fails mid-learning: the games start over on the main thread, same file', async () => {
    const main = await learnOnly({ workers: 0 });
    const log: SimRequest['type'][] = [];
    const broken = await learnOnly({ workers: 2, pool: (n) => openPool(n, standIn(log, 3, 'bootstrap')) });
    expect(JSON.stringify(broken.saved)).toBe(JSON.stringify(main.saved));
    // Two games came back before the third failed; all five were then played here, none sent again.
    expect(broken.steps).toEqual([...STEPS.slice(0, 3), ...STEPS]);
    expect(log.filter((t) => t === 'bootstrap').length).toBeLessThanOrEqual(PRACTICE);
  }, 300_000);

  it('stop mid-learning: the run ends at once, nothing half-learned is kept', async () => {
    const saved: FranchiseState[] = [], steps: number[] = [];
    const r = simSeasons(mine(), 1, (p) => { steps.push(p.learning!.done); if (p.learning!.done === 1) r.stop(); }, async (f) => { saved.push(f); }, { config: LEARN, workers: 2, pool: (n) => openPool(n, standIn([])), onLearned: async (f) => { saved.push(f); }, onWeek: async (f) => { saved.push(f); } });
    expect(await r.done).toEqual({ seasons: 0, stopped: true });
    expect(saved).toEqual([]);
    expect(steps).toEqual([0, 1]);
  }, 300_000);

  it('games the host played stand for the sim: none played again, and then in hand', () => {
    const from = mine(), played = {};
    expect(bootToPlay(from, null, LEARN.game)).toEqual({ seed: expect.any(Number), games: PRACTICE });
    // Handed over, it takes them as they are: no game of its own (no step yielded).
    const run = seasonBooting(from, null, LEARN.game, undefined, played).next();
    expect(run.done).toBe(true);
    expect((run.value as { boot: unknown }).boot).toBe(played);
    expect(bootToPlay(from, null, LEARN.game)).toBeNull();
  });
});

/** TINY under a house rule and a physics change, its teams practicing each on a few snaps, a few a game. */
const DRILL = { ...LEARN, traits: { ...LEARN.traits, enabled: true, firstSnaps: 24, snaps: 12, maxSnaps: 40, minPaid: 4, lookEvery: 12, snapsPerGame: 5 } };
const PHYSICS = physicsLayer({ topSpeed: 1.5 });
const pays = (id: 'moveBeat' | 'touchdown', n: number): CustomRule => ({ when: [id === 'moveBeat' ? { id, n: 3 } : { id }], then: { id: 'offensePoints', n } }) as CustomRule;
const under = (rules: DeepPartial<GameConfig>): FranchiseState => { const f = mine(); return withLeague(f, { ...leagueFor(f), rules }); };

describe('the teams\' practice in workers', () => {
  const learn = async (state: FranchiseState, o: SimOptions) => {
    const steps: SimProgress['learning'][] = [], saved: FranchiseState[] = [];
    const r = simSeasons(state, 1, (p) => { steps.push(p.learning); }, async () => {}, { config: DRILL, onLearned: async (f) => { saved.push(f); r.stop(); }, ...o });
    return { steps, saved, result: await r.done };
  };
  it.each([
    ['a rule that pays often, and a physics change', deepMerge(PHYSICS as GameConfig, { customRules: { list: [pays('touchdown', 3)] } }) as DeepPartial<GameConfig>, ['traits', 'physicsTraits']],
    ['a rule that all but never pays', { customRules: { list: [pays('moveBeat', 3)] } } as DeepPartial<GameConfig>, ['traits']],
  ] as const)('%s: the same saved file as the main thread, bit for bit', async (_, rules, kept) => {
    const log: SimRequest['type'][] = [];
    const main = await learn(under(rules), { workers: 0 });
    const pooled = await learn(under(rules), { workers: 3, pool: (n) => openPool(n, standIn(log)) });
    expect(main.saved).toHaveLength(1);
    for (const k of kept) expect(leagueOf(main.saved[0]!)![k]!.snaps).toBeGreaterThan(0);
    expect(JSON.stringify(pooled.saved)).toBe(JSON.stringify(main.saved));
    expect(pooled.steps).toEqual(main.steps);
    expect(log.filter((t) => t === 'teamPractice').length).toBeGreaterThan(3);
  }, 300_000);

  it('and the whole season after it, whatever was dealt ahead and never asked for', async () => {
    // A rule that all but never pays is given up on early: the games dealt ahead for it are still out then.
    const rules = { customRules: { list: [pays('moveBeat', 3)] } } as DeepPartial<GameConfig>;
    const season = async (o: SimOptions) => { const saved: FranchiseState[] = []; const r = await simSeasons(under(rules), 1, () => {}, async (f) => { saved.push(f); }, { config: DRILL, ...o }).done; return { r, saved: JSON.stringify(saved) }; };
    const log: SimRequest['type'][] = [], warned = vi.spyOn(console, 'warn');
    const main = await season({ workers: 0 }), pooled = await season({ workers: 4, pool: (n) => openPool(n, standIn(log)) });
    expect(pooled).toEqual(main);
    expect(main.r).toEqual({ seasons: 1, stopped: false });
    // The workers played it to the end: no fallback to the main thread hid a context sent too soon.
    expect(warned).not.toHaveBeenCalled();
    warned.mockRestore();
    expect(log).toContain('offseason');
  }, 300_000);

  it('a worker that fails mid-practice: learned again on the main thread, same file', async () => {
    const state = under(PHYSICS), main = await learn(state, { workers: 0 });
    const broken = await learn(state, { workers: 2, pool: (n) => openPool(n, standIn([], 4, 'teamPractice')) });
    expect(JSON.stringify(broken.saved)).toBe(JSON.stringify(main.saved));
  }, 300_000);

  it('stop mid-practice: the run ends, nothing half-learned is kept', async () => {
    const saved: FranchiseState[] = [], log: SimRequest['type'][] = [];
    const r = simSeasons(under(PHYSICS), 1, (p) => { if (p.learning?.traits && p.learning.done > 0) r.stop(); }, async (f) => { saved.push(f); }, { config: DRILL, workers: 2, pool: (n) => openPool(n, standIn(log)), onLearned: async (f) => { saved.push(f); } });
    expect(await r.done).toEqual({ seasons: 0, stopped: true });
    expect(saved).toEqual([]);
    expect(log).toContain('teamPractice');
  }, 300_000);
});

describe('learning before a game you start yourself, in workers of its own', () => {
  const once = async (open: Parameters<typeof learnRulesOnce>[4], stopped: () => boolean = () => false) => {
    const steps: number[] = [], state = mine();
    return { state, steps, learned: await learnRulesOnce(state, LEARN, (l) => steps.push(l.done), stopped, open) };
  };
  it('the same file with workers, without, and when one fails; the workers are closed after', async () => {
    const log: SimRequest['type'][] = [], closed: number[] = [];
    const counted = (n: number, make: ReturnType<typeof standIn>) => () => openPool(n, () => { const w = make(); return Object.assign(w, { terminate: () => { closed.push(1); } }); });
    const here = await once(() => null), pooled = await once(counted(2, standIn(log))), broken = await once(counted(2, standIn([], 2, 'bootstrap')));
    expect(leagueOf(here.learned)!.ep).toBeDefined();
    expect(JSON.stringify(pooled.learned)).toBe(JSON.stringify(here.learned));
    expect(JSON.stringify(broken.learned)).toBe(JSON.stringify(here.learned));
    expect(log.filter((t) => t === 'bootstrap').length).toBe(PRACTICE);
    expect(closed).toHaveLength(4);
  }, 300_000);

  it('stopped part way: the file comes back as it was, the rest of the games are dropped', async () => {
    const log: SimRequest['type'][] = [];
    let asked = 0;
    // The league sim takes the file once the first game is in (asked before the first, then after each).
    const r = await once(() => openPool(1, standIn(log)), () => ++asked > 1);
    expect(r.learned).toBe(r.state);
    expect(log.filter((t) => t === 'bootstrap').length).toBeLessThan(PRACTICE);
  }, 300_000);

  it('nothing to learn: no workers are opened', async () => {
    let opened = 0;
    const s = mine(), off = { ...LEARN, game: { ...LEARN.game, oneEp: { ...DEFAULT_ONE_EP, enabled: false } } };
    expect(await learnRulesOnce(s, off, () => {}, () => false, () => { opened++; return null; })).toBe(s);
    expect(opened).toBe(0);
  });
});

describe('league sim workers', () => {
  it('pool size: cores less one for the page, 1 to 4', () => {
    expect([poolSize(1), poolSize(2), poolSize(4), poolSize(16), poolSize(undefined)]).toEqual([1, 1, 3, 4, 1]);
  });

  it('a season in a pool of workers saves the same franchise as the main thread, bit for bit', async () => {
    const log: SimRequest['type'][] = [];
    const main = await run({ workers: 0 });
    const pooled = await run({ workers: 3, pool: (n) => openPool(n, standIn(log)) });
    expect(pooled.result).toEqual({ seasons: 1, stopped: false });
    expect(JSON.stringify(pooled.saved)).toBe(JSON.stringify(main.saved));
    // Every worker gets each context: one per week of film in an adaptive league, one a year otherwise.
    const contexts = log.filter((t) => t === 'context').length;
    expect(contexts % 3).toBe(0);
    expect(contexts).toBeGreaterThanOrEqual(3);
    expect(log).toContain('offseason');
    expect(log).toContain('bootstrap');
    // After the year's first context only the week's film and records go out; the staffs' practice is split among the workers.
    expect(log.filter((t) => t === 'contextPatch').length).toBeGreaterThan(0);
    expect(log.filter((t) => t === 'practice').length).toBe(3);
  }, 300_000);

  it('a context patch: only the fields that changed, none when the franchise did', () => {
    const franchise = mine(), game = TINY.game, film = emptyTape(), film2 = emptyTape();
    expect(contextPatch({ franchise, game, film }, { franchise, game, film: film2 })).toEqual({ film: film2 });
    expect(contextPatch({ franchise, game, film }, { franchise: { ...franchise }, game, film })).toBeNull();
    expect(contextPatch({ franchise, game }, { franchise, game, film })).toBeNull();
  });

  it('a patch on a context the worker never had leaves it with none: its next game is refused', () => {
    const st = handleSim(newSimWorker(), { type: 'contextPatch', key: 2, from: 1, patch: {} }).state;
    expect(st.context).toBeNull();
  });

  it('a worker that fails mid-season: the year goes on on the main thread, same result', async () => {
    const main = await run({ workers: 0 });
    const broken = await run({ workers: 2, pool: (n) => openPool(n, standIn([], 5)) });
    expect(broken.result).toEqual({ seasons: 1, stopped: false });
    expect(JSON.stringify(broken.saved)).toBe(JSON.stringify(main.saved));
  }, 300_000);

  it('no workers at all (openPool gives null): the main thread plays it', async () => {
    const r = await run({ workers: 2, pool: () => null });
    expect(r.result).toEqual({ seasons: 1, stopped: false });
  }, 300_000);

  it('stop: the workers are dropped at once and nothing of the season in progress is kept', async () => {
    const saved: FranchiseState[] = [];
    const r = simSeasons(mine(), 2, () => {}, async (f) => { saved.push(f); }, { config: TINY, workers: 2, pool: (n) => openPool(n, standIn([])) });
    r.stop();
    expect(await r.done).toEqual({ seasons: 0, stopped: true });
    expect(saved).toEqual([]);
  });
});

describe('learning started as the franchise opens', () => {
  const settle = () => new Promise((ok) => setTimeout(ok, 0));
  const later = (state: FranchiseState, open: Parameters<typeof learnRulesOnce>[4], steps: number[] = []) => learnRulesOnce(state, LEARN, (l) => steps.push(l.done), () => false, open);

  it('the game that needs it takes it over: the same file, no practice game played twice, and a change made meanwhile kept', async () => {
    const here = await later(mine(), () => null), log: SimRequest['type'][] = [], state = mine();
    let own = 0;
    learnAhead(state, LEARN, () => openPool(2, standIn(log)));
    // Opened again (back to the list and in): the same run goes on.
    learnAhead(state, LEARN, () => { own++; return null; });
    await settle();
    const edited: FranchiseState = { ...state, extra: { ...state.extra, watch: ['x'] } }, steps: number[] = [];
    const learned = await later(edited, () => { own++; return null; }, steps);
    expect(leagueOf(learned)!.ep).toEqual(leagueOf(here)!.ep);
    expect(learned.extra?.['watch']).toEqual(['x']);
    expect(log.filter((t) => t === 'bootstrap').length).toBe(PRACTICE);
    expect(own).toBe(0);
    // Taken over once: it isn't kept for a later file.
    await later(mine(), () => { own++; return null; });
    expect(own).toBe(1);
  }, 300_000);

  it('the league sim takes it over too, saving once', async () => {
    const main = await learnOnly({ workers: 0 }), log: SimRequest['type'][] = [], sims: SimRequest['type'][] = [];
    const state = mine();
    learnAhead(state, LEARN, () => openPool(2, standIn(log)));
    const joined = await learnOnly({ workers: 2, pool: (n) => openPool(n, standIn(sims)) }, state);
    expect(JSON.stringify(joined.saved)).toBe(JSON.stringify(main.saved));
    expect(sims).not.toContain('bootstrap');
  }, 300_000);

  it('without workers it never starts; one that fails is learned again when it is needed', async () => {
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const here = await later(mine(), () => null), state = mine();
    let own = 0;
    const none = (): null => { own++; return null; };
    learnAhead(state, LEARN, () => null);
    expect(JSON.stringify(await later(state, none))).toBe(JSON.stringify(here));
    learnAhead(state, LEARN, () => openPool(2, standIn([], 2, 'bootstrap')));
    expect(JSON.stringify(await later(state, none))).toBe(JSON.stringify(here));
    expect(warned).toHaveBeenCalledTimes(1);
    expect(own).toBe(2);
    warned.mockRestore();
  }, 300_000);

  it('learned from another file than the one that needs it: not used', async () => {
    const state = mine(), [a, b] = state.league.teams.map((t) => t.id) as [string, string];
    const cut = Object.values(state.rosters[a]!.active)[0]!;
    const files: Record<string, FranchiseState> = {
      'a rule changed': withLeague(state, { ...leagueFor(state), rules: { sport: { scoring: { touchdown: 9 } } } }),
      'a man moved': { ...state, rosters: { ...state.rosters, [a]: { ...state.rosters[a]!, active: state.rosters[a]!.active.filter((id) => id !== cut) }, [b]: { ...state.rosters[b]!, active: [...state.rosters[b]!.active, cut] } } },
      'the practice setting changed': { ...state, extra: { ...state.extra, sandbox: { practiceSnaps: 100 } } },
      'a man pinned on the depth chart': { ...state, extra: { ...state.extra, depth: { pins: { [cut]: true } } } },
      'another save of the same league': JSON.parse(JSON.stringify(state)) as FranchiseState,
    };
    for (const [what, file] of Object.entries(files)) {
      let own = 0;
      learnAhead(state, LEARN, () => openPool(2, standIn([])));
      await later(file, () => { own++; return null; });
      expect(own, what).toBe(1);
    }
  }, 300_000);

  it('workers gone without a word: given up on, and learned here', async () => {
    const was = AHEAD.quietMs, state = mine(), here = await later(mine(), () => null);
    AHEAD.quietMs = 1500;
    try {
      let closed = 0;
      learnAhead(state, LEARN, () => openPool(1, () => ({ onmessage: null, onerror: null, postMessage() {}, terminate() { closed++; } })));
      expect(JSON.stringify(await later(state, () => null))).toBe(JSON.stringify(here));
      expect(closed).toBeGreaterThan(0);
      // A sim that keeps starting its wait over (../../src/client/league/job.ts) gives up on them as soon.
      learnAhead(state, LEARN, () => openPool(1, () => ({ onmessage: null, onerror: null, postMessage() {}, terminate() { closed += 100; } })));
      for (let leg = 0; leg < 6 && closed < 100; leg++) {
        const until = Date.now() + 700;
        await learnRulesOnce(state, LEARN, () => {}, () => Date.now() > until, () => null);
      }
      expect(closed).toBeGreaterThanOrEqual(100);
    } finally { AHEAD.quietMs = was; }
  }, 300_000);

  it('leaving the franchise drops it, unless a game waits on it; a wait that is stopped leaves it for the next', async () => {
    const state = mine(), log: SimRequest['type'][] = [];
    let own = 0;
    const none = (): null => { own++; return null; };
    learnAhead(state, LEARN, () => openPool(2, standIn(log)));
    expect(await learnRulesOnce(state, LEARN, () => {}, () => true, none)).toBe(state);
    const waiting = later(state, none);
    dropAhead();
    expect(leagueOf(await waiting)!.ep).toBeDefined();
    expect(own).toBe(0);
    expect(log.filter((t) => t === 'bootstrap').length).toBe(PRACTICE);
    // Two wait, one gives way: it still isn't dropped under the other.
    let gone = false;
    learnAhead(state, LEARN, () => openPool(2, standIn([])));
    const first = learnRulesOnce(state, LEARN, () => {}, () => gone, none), second = later(state, none);
    gone = true;
    expect(await first).toBe(state);
    dropAhead();
    expect(leagueOf(await second)!.ep).toBeDefined();
    expect(own).toBe(0);
    learnAhead(state, LEARN, () => openPool(2, standIn([])));
    dropAhead();
    await later(state, none);
    expect(own).toBe(1);
  }, 300_000);
});
