import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, runPlay, type AdSnap, type DeepPartial, type DefenseCall, type LayeredConfig, type PlayerInput, type SimEvent } from '../../../engine/src';
import { applyHumanInputs, applyPresnapInputs, createPlay, step, type PlayState } from '../../../engine/src';
import { COL, PLAY_KINDS, replayPlay, snapOf, startJob, stateCheck } from '../../../src/league';
import { FLIP_PLAY } from '../../../src/game/flip';
import { isRefused, LeagueGame, TakenInputs, type LayersFor, type YourLineup } from '../../../src/game/league_game';
import { NEXT_AD } from '../../../src/game/next/ad';
import { AD_WORDS, AdMemory, adWords } from '../../../src/game/next/ad_plan';
import { newGame, nextPlay, type GameState, type NextPlay } from '../../../src/game/session';
import { parityGames } from '../../league/stepper_fixtures';

const base = DEFAULT_GAME_CONFIG;
/** Learning alone: no disguise, so a layer is a key. */
const LEARN: DeepPartial<LayeredConfig> = { next: { ad: { enabled: true, look: { enabled: false }, men: { enabled: false }, spot: { enabled: false } } } };
const game = (seed: number): GameState => newGame(seed, base);

/** The own loop's snap, as screen.ts `newSnap` builds it. */
const own = (g: GameState, layers: readonly DeepPartial<LayeredConfig>[], m: AdMemory, design: DeepPartial<LayeredConfig>[] = []): NextPlay => {
  const up = (defense?: DefenseCall, last: readonly DeepPartial<LayeredConfig>[] = []) => nextPlay(g, base, null, null, [...design, ...layers, ...last], false, defense ? { defense } : {});
  return m.lineUp(up(), (n) => n, base, up);
};

/** Run a snap to the whistle and show it to the memory. */
const played = (np: NextPlay, playId: string, m: AdMemory): PlayState => {
  const events: SimEvent[] = [];
  const cfg = { ...np.config, qb: { ...np.config.qb, policy: base.qb.policy } } as typeof np.config;
  const r = runPlay({ config: cfg, setup: np.setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId } }, { tick: 1, input: { type: 'snap' } }], inputsAt: (s) => (events.push(...s.events), []), log: false });
  events.push(...r.state.events);
  m.saw(r.state, events, np, playId);
  return r.state;
};

/** A memory that has watched `n` snaps of a play. */
const watched = (playId: string, n: number): AdMemory => {
  const m = new AdMemory();
  for (let i = 0; i < n; i++) played(nextPlay(game(900 + i), base, null, null, [LEARN]), playId, m);
  return m;
};

describe('smarter defense on the game screen', () => {
  it('switched off, the snap is the one it was given, whatever is on film', () => {
    const m = watched('power', 14);
    expect(m.seen.length).toBeGreaterThan(8);
    for (let s = 1; s <= 20; s++) expect(own(game(s), [], m)).toEqual(nextPlay(game(s), base));
    expect(m.words()).toBeNull();
  });

  it('switched on with no film, the call and layers are the ones it was given', () => {
    for (let s = 1; s <= 20; s++) expect(own(game(s), [LEARN], new AdMemory())).toEqual(nextPlay(game(s), base, null, null, [LEARN]));
  });

  it('with film it plays you, and logs the layers it plays with', () => {
    const m = watched('power', 14);
    const np = own(game(3), [LEARN], m);
    expect(m.words()).toBe(AD_WORDS.key.run);
    expect(np.layers!.length).toBe(3); // you as the passer, the switch, the key
    expect(np.config.plays.biteMs).toBeGreaterThan(base.plays.biteMs);
    expect(np.config.defense.coverage).toBe(np.call!.coverage);
  });

  it('never reads the play you called: the same call and keys whatever you line up from the same formation', () => {
    const m = watched('slants', 14), T = 'zz', plays = base.plays.entries;
    for (let s = 1; s <= 30; s++) {
      // A designed play's layer replaces the book with itself, as `compileProgram` does.
      const each = plays.map((p) => own(game(s), [LEARN], m, [{ plays: { entries: [{ ...p, id: T }] } }]));
      for (const n of each) {
        expect(n.call).toEqual(each[0]!.call);
        expect(n.layers!.at(-1)).toEqual(each[0]!.layers!.at(-1));
      }
    }
  });

  it('tells what your calls changed: nothing off or with no film, its call when it is not the one given, and the key it said', () => {
    const none = new AdMemory();
    own(game(1), [], watched('power', 14));
    own(game(1), [], none);
    expect(none.answered()).toBeNull();
    for (let s = 1; s <= 20; s++) { own(game(s), [LEARN], none); expect(none.answered()).toEqual({ swapped: false, did: null }); }
    const m = watched('power', 14);
    let swapped = 0;
    for (let s = 1; s <= 40; s++) {
      const given = nextPlay(game(s), base, null, null, [LEARN]).call!, np = own(game(s), [LEARN], m), a = m.answered()!;
      const differs = np.call!.coverage !== given.coverage || np.call!.blitzers !== given.blitzers;
      expect(a.swapped).toBe(differs);
      expect(a.did).toBe('run');
      if (differs) swapped++;
    }
    expect(swapped).toBeGreaterThan(0);
    m.unread();
    expect(m.answered()).toBeNull();
  });

  it('a spot anyone would play is not your doing', () => {
    const m = watched('power', 14), g = game(3), goal: GameState = { ...g, series: { ...g.series, drive: { ...g.series.drive, down: 1, distance: 2, yardsToGoal: 2 } } };
    const SPOT: DeepPartial<LayeredConfig> = { next: { ad: { enabled: true, look: { enabled: false }, men: { enabled: false } } } };
    let spots = 0;
    for (let s = 1; s <= 20; s++) {
      own({ ...goal, seed: s }, [SPOT], m);
      if (m.words() !== AD_WORDS.spot.goal) continue;
      spots++;
      expect(m.answered()).toEqual({ swapped: false, did: null });
    }
    expect(spots).toBeGreaterThan(0);
  });

  it('a call that is refused leaves the words of the snap that stands', () => {
    const m = watched('power', 14);
    own(game(3), [LEARN], m);
    const words = m.words();
    expect(words).not.toBeNull();
    expect(m.lineUp<null>(null, (x) => x, base, () => null)).toBeNull();
    expect(m.words()).toBe(words);
  });

  it('their ball is none of its business', () => {
    const g = game(5), theirs: GameState = { ...g, series: { ...g.series, drive: { ...g.series.drive, offense: 1 } } };
    const m = watched('power', 14);
    expect(own(theirs, [LEARN], m)).toEqual(nextPlay(theirs, base, null, null, [LEARN]));
  });

  it('a new game starts with no film', () => {
    const m = watched('power', 6);
    m.clear();
    expect(m.seen).toEqual([] satisfies AdSnap[]);
  });

  it('says nothing until it is sure', () => {
    expect(adWords(null)).toBeNull();
    expect(adWords({ snaps: 3, share: {} as never, usual: {} as never, sure: 0.2, key: 'run', keyBy: 0.2, side: 0.1, pet: null })).toBeNull();
    expect(adWords({ snaps: 9, share: {} as never, usual: {} as never, sure: 0.2, key: null, keyBy: 0, side: -0.7, pet: null })).toBe(AD_WORDS.side.weak);
  });

  it('reads a flipped snap from your side of the formation', () => {
    const m = watched('power', 14), yds = (flip: boolean) => own(game(7), [LEARN], m, flip ? [FLIP_PLAY] : []).config.defense.shade.yds;
    expect(Math.abs(yds(false))).toBeGreaterThan(0);
    expect(yds(true)).toBeCloseTo(-yds(false));
  });

  it('disguises, on the call it plays, whatever play you line up from the same formation', () => {
    const m = watched('slants', 12);
    let looks = 0;
    for (let s = 1; s <= 60; s++) {
      const g = game(s), n = own(g, [NEXT_AD.layer], m), plain = own(g, [LEARN], m);
      expect(n.call).toEqual(plain.call);
      if (n.config.formation.defenseSpots === null) continue;
      looks++;
      expect(own(g, [NEXT_AD.layer], m)).toEqual(n);
      const other = own(g, [NEXT_AD.layer], m, [{ plays: { entries: [{ ...base.plays.entries[0]!, id: 'zz' }] } }]);
      expect(other.layers!.at(-1)).toEqual(n.layers!.at(-1));
      const state = played(n, 'slants', new AdMemory());
      expect(state.result).not.toBeNull();
    }
    expect(looks).toBeGreaterThan(5);
    expect(looks).toBeLessThan(45);
  });
});

describe('smarter defense: a man for your favourite', () => {
  it('goes on the snap last, is said at the line, and is the same whatever play you line up', () => {
    const m = new AdMemory();
    (m as unknown as { film: AdSnap[] }).film = Array.from({ length: 12 }, () => ({ band: 'medium', kind: 'medium', concept: 'mesh', side: 0, to: 'H', yards: 9 }));
    let on = 0;
    for (let s = 1; s <= 60; s++) {
      const n = own(game(s), [NEXT_AD.layer], m);
      if (m.words() !== AD_WORDS.on.H) continue;
      on++;
      expect(Object.values(n.config.defense.duties)).toEqual([{ kind: 'guard', targetId: expect.any(String) }]);
      expect(n.config.formation.defenseSpots).toBeNull();
      const other = own(game(s), [NEXT_AD.layer], m, [{ plays: { entries: [{ ...base.plays.entries[0]!, id: 'zz' }] } }]);
      expect(other.layers!.at(-1)).toEqual(n.layers!.at(-1));
      expect(played(n, 'mesh', new AdMemory()).result).not.toBeNull();
    }
    expect(on).toBeGreaterThan(5);
  });
});

describe('smarter defense: it knows the spot', () => {
  const at = (s: number, over: Partial<GameState['series']['drive']>, board?: { secondsLeft: number | null; lead: number }) => {
    const g = game(s), h: GameState = { ...g, series: { ...g.series, drive: { ...g.series.drive, ...over } } }, m = new AdMemory();
    const up = (defense?: DefenseCall, last: readonly DeepPartial<LayeredConfig>[] = []) => nextPlay(h, base, null, null, [NEXT_AD.layer, ...last], false, defense ? { defense } : {});
    return { n: m.lineUp(up(), (n) => n, base, up, board), words: m.words() };
  };
  it('third and long: the zones drop to the sticks, and the line says so', () => {
    const got = Array.from({ length: 40 }, (_, s) => at(s + 1, { down: 3, distance: 11, yardsToGoal: 60 })).filter((x) => x.words === AD_WORDS.spot.sticks);
    expect(got.length).toBeGreaterThan(12);
    expect(got.length).toBeLessThan(36);
    for (const { n } of got) expect(n.config.defense.zone.underneathDepthYds).toBeGreaterThan(base.defense.zone.underneathDepthYds);
  });
  it('the scoreboard decides: behind late it gives you the short ones, ahead late it expects a run, else neither', () => {
    const said = (board: { secondsLeft: number | null; lead: number }) => new Set(Array.from({ length: 40 }, (_, s) => at(s + 1, { down: 1, distance: 10, yardsToGoal: 60 }, board).words));
    expect(said({ secondsLeft: 60, lead: -4 })).toContain(AD_WORDS.spot.prevent);
    expect(said({ secondsLeft: 60, lead: 4 })).toContain(AD_WORDS.spot.killClock);
    for (const b of [{ secondsLeft: null, lead: -4 }, { secondsLeft: 900, lead: -4 }, { secondsLeft: 60, lead: 0 }, { secondsLeft: 60, lead: 30 }]) expect([...said(b)]).toEqual([null]);
  });
});

describe('smarter defense in a league game', () => {
  const layersFor: LayersFor = () => [NEXT_AD.layer];
  const run = (l: YourLineup) => {
    const cfg = l.snap.config, taken = new TakenInputs(), call: PlayerInput = { type: 'callPlay', playId: l.snap.playId };
    taken.begin();
    let curr = applyPresnapInputs(createPlay(cfg, l.snap.setup), [call], cfg).state, pending: PlayerInput[] = [call];
    const events: SimEvent[] = [], script: Record<number, PlayerInput[]> = { 9: [{ type: 'snap' }], 20: [{ type: 'steer', x: 0.3, y: 1 }], 60: [{ type: 'throwAway' }] };
    for (let i = 0; curr.phase !== 'resolved' && i < 5000; i++) {
      pending.push(...(script[curr.tick] ?? []));
      taken.add(curr.tick, pending);
      curr = step(applyHumanInputs(curr, [], cfg), pending, cfg);
      pending = [];
      events.push(...curr.events);
    }
    return { state: curr, events, taken };
  };

  for (const name of ['standard 3', 'adaptive 2']) {
    it(`${name}: its call and keys are the row's, filmed as played, and the row replays bit for bit`, () => {
      const g = parityGames().find((x) => x.name === name)!, lg = new LeagueGame(startJob(g.ctx, g.job)), base = lg.view().base, m = new AdMemory();
      let yours = 0, keyed = 0, swapped = 0, looks = 0, men = 0;
      const rows: { row: number; call: DefenseCall; layer: string | null }[] = [];
      for (let i = 0; i < 400 && !lg.done && yours < 34; i++) {
        const pre = lg.upcoming();
        if (!pre || pre.kind !== 'snap' || pre.snap.offense !== 0) { lg.step(); continue; }
        // Power for a while, then with a favourite on film, so both the keys and the man are played.
        if (yours === 8) (m as unknown as { film: AdSnap[] }).film = Array.from({ length: 16 }, () => ({ band: 'medium', kind: 'medium', concept: 'mesh', side: 0, to: 'H', yards: 9 }));
        // The scoreboard takes turns, so the row has each spot's call and layer too.
        const board = [undefined, { secondsLeft: 60, lead: -7 }, undefined, { secondsLeft: 60, lead: 7 }][yours % 4];
        const first = lg.lineUp({ play: 'power' }, layersFor);
        const l = m.lineUp(first, (x) => (x && 'ov' in x ? x.next : null), base, (against, last) => lg.lineUp({ play: 'power', against, last }, layersFor), board);
        if (!l || isRefused(l) || !('ov' in l)) { lg.step(); continue; }
        if (l.ov.against && first && 'ov' in first && JSON.stringify(first.next.call) !== JSON.stringify(l.next.call)) swapped++;
        const r = run(l);
        const last = l.ov.layers!.at(-1) as DeepPartial<LayeredConfig>;
        const done = lg.playYours(l, r.taken.all, r.state, lg.yourTouchdown(l, r.state, r.events) ? lg.tryOf(1) : undefined);
        if (isRefused(done)) throw new Error(done.refused);
        expect(done.matched).toBe(true);
        if (l.ov.against) expect(done.step.override!.applied).toContain('against');
        if (l.ov.layers!.some((x) => (x as DeepPartial<LayeredConfig>).run?.secondaryReadMs !== undefined)) keyed++;
        if (l.next.config.formation.defenseSpots !== null) looks++;
        if (Object.values(l.next.config.defense.duties).some((d) => d.kind === 'guard')) men++;
        rows.push({ row: done.row!, call: l.next.call!, layer: last === (NEXT_AD.layer as unknown) ? null : JSON.stringify(last) });
        m.saw(r.state, r.events, l.next, l.snap.playId);
        yours++;
      }
      expect(yours).toBeGreaterThan(10);
      expect(keyed).toBeGreaterThan(5);
      expect(swapped).toBeGreaterThan(0);
      expect(looks).toBeGreaterThan(0);
      expect(men).toBeGreaterThan(0);
      const wh = lg.view().log!;
      for (const r of rows) {
        expect(PLAY_KINDS[wh.plays[r.row]![COL.kind]!]).toBe('scrimmage');
        const re = replayPlay(wh, r.row);
        expect(stateCheck(re.state)).toBe(wh.plays[r.row]![COL.check]);
        expect(snapOf(wh, r.row).config.defense.coverage).toBe(r.call.coverage);
        if (r.layer) expect(wh.layers[wh.plays[r.row]![COL.layer]!]).toContain(r.layer);
      }
    });
  }
});
