import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, createPlay, deepMerge, defenseLayer, resolveConfig, step, type DeepPartial, type GameConfig, type PlayState } from '../../src';
import { answerChance } from '../../src/sim/next/mq_spy';

const cfgOf = (answer: Partial<GameConfig['next']['mq']['answer']>, coverage: 'zone' | 'man' | 'cover3' | 'quarters' = 'zone', over: DeepPartial<GameConfig> = {}) =>
  resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, { next: { mq: { enabled: true, answer } } }, over), defenseLayer({ packageId: 'nickel', coverage, blitzers: 0 }));
const PLAYS = ['fourVerticals', 'curlFlat', 'mesh', 'smash', 'drive', 'slants', 'stick', 'paBoot'];
const SHELLS = ['zone', 'cover3', 'quarters'] as const;
const ALWAYS = { chance: 1, maxChance: 1 };
function snapOf(cfg: ReturnType<typeof cfgOf>, seed: number, speed = 90): PlayState {
  let s = createPlay(cfg, { seed, down: 1, distance: 10, yardsToGoal: 60 });
  s = { ...s, disks: s.disks.map((d) => (d.role === 'QB' ? { ...d, ratings: { ...d.ratings, speed, elusiveness: speed } } : d)) };
  return step(s, [{ type: 'callPlay', playId: PLAYS[seed % 8]! }, { type: 'snap' }], cfg);
}
const until = (s: PlayState, ms: number, cfg: ReturnType<typeof cfgOf>): PlayState => { while (s.phase === 'live' && s.timeMs < ms) s = step(s, [], cfg); return s; };
const PERSON: DeepPartial<GameConfig> = { qb: { policy: 'player' }, sim: { pocketTimerMs: 10000, maxPlayDurationMs: 10000 } };

describe('a spy on a running quarterback (next.mq.answer)', () => {
  it('more often for a faster passer, never for a slow one', () => {
    const cfg = cfgOf({}), qb = snapOf(cfg, 1).disks.find((d) => d.role === 'QB')!;
    const at = (speed: number) => answerChance({ ...qb, ratings: { ...qb.ratings, speed } }, cfg);
    expect(at(20)).toBe(0);
    expect(at(90)).toBeGreaterThan(at(60));
    expect(at(100)).toBeLessThanOrEqual(cfg.next.mq.answer.maxChance);
  });

  it('is an underneath linebacker, and nobody in straight man', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const cfg = cfgOf(ALWAYS), s = until(snapOf(cfg, seed), 500, cfg), a = s.defense.assignments![s.mqAnswer!.spyId!]!;
      expect(s.disks.find((d) => d.id === s.mqAnswer!.spyId)!.role).toBe('LB');
      expect(a.type === 'zone' && !a.deep).toBe(true);
      const man = cfgOf(ALWAYS, 'man'), m = until(snapOf(man, seed), 500, man), id = m.mqAnswer!.spyId;
      if (id) expect(m.defense.assignments![id]!.type).toBe('zone');
    }
  });

  it('a defense a person plays keeps its call', () => {
    const cfg = cfgOf(ALWAYS);
    let s = createPlay(cfg, { seed: 4, down: 1, distance: 10, yardsToGoal: 60 });
    s = step(s, [{ type: 'controlDefender', defenderId: 'd4' }, { type: 'callPlay', playId: 'curlFlat' }, { type: 'snap' }], cfg);
    expect(until(s, 500, cfg).mqAnswer).toEqual({ spyId: null });
  });

  it('mirrors him across the line, then comes for him when he steps up, and can sack him', () => {
    const cfg = cfgOf(ALWAYS, 'zone', PERSON);
    let mirrored = 0, rushed = 0, sacks = 0, n = 0, up = 0;
    for (let seed = 1; seed <= 80; seed++) {
      // (Not the boot, where he leaves by design.)
      if (PLAYS[seed % 8] === 'paBoot') continue;
      let s = until(snapOf(cfg, seed), 2000, cfg);
      if (s.phase !== 'live') continue;
      n++;
      const id = s.mqAnswer!.spyId!, x = (role: string | null) => s.disks.find((d) => (role ? d.role === role : d.id === id))!.pos.x;
      expect(s.line!.rushers).not.toContain(id);
      if (Math.abs(x(null) - x('QB')) < 2) mirrored++;
      // He steps up to two yards behind the line and holds it there.
      s = step(s, [{ type: 'qbMove', x: 0, y: 1 }], cfg);
      while (s.phase === 'live' && s.disks.find((d) => d.role === 'QB')!.pos.y < s.losY - 2) s = step(s, [], cfg);
      // (Sacked on the way up: nothing for the spy to see.)
      if (s.phase !== 'live') continue;
      up++;
      s = step(s, [{ type: 'qbMove', x: 0, y: 0 }], cfg);
      s = until(s, 6000, cfg);
      if (s.line?.rushers.includes(id)) rushed++;
      if (s.result?.reason === 'sack' && 'tacklerId' in s.result && s.result.tacklerId === id) sacks++;
    }
    expect(mirrored).toBeGreaterThan(n * 0.6);
    expect(up).toBeGreaterThan(10);
    expect(rushed).toBeGreaterThan(up * 0.6);
    expect(sacks).toBeGreaterThan(3);
  });

  it('stays home for a passer who only drops, wherever he lines up', () => {
    for (const qbDepthYds of [1.5, 3, 5]) {
      const cfg = cfgOf(ALWAYS, 'zone', { ...PERSON, formation: { qbDepthYds } });
      for (let seed = 1; seed <= 6; seed++) {
        const s = until(snapOf(cfg, seed), 1200, cfg);
        expect(s.line!.rushers).not.toContain(s.mqAnswer!.spyId);
      }
    }
  });

  it('replays bit for bit', () => {
    const go = (seed: number) => { const cfg = cfgOf(ALWAYS); return JSON.stringify(until(snapOf(cfg, seed), 20000, cfg)); };
    for (let seed = 1; seed <= 8; seed++) expect(go(seed)).toBe(go(seed));
  });

  it('cuts his runs, and off he is never set', () => {
    const OL = { next: { ol: { enabled: true } } };
    const runs = (answer: Parameters<typeof cfgOf>[0]) => {
      let n = 0;
      for (let seed = 1; seed <= 500; seed++) {
        const cfg = cfgOf(answer, SHELLS[seed % 3], OL);
        let s = snapOf(cfg, seed);
        while (s.phase === 'live') s = step(s, [], cfg);
        if (s.mq && s.mq.lane !== null) n++;
        if (answer.enabled === false) expect(s.mqAnswer).toBeUndefined();
      }
      return n;
    };
    const free = runs({ enabled: false });
    expect(free).toBeGreaterThan(30);
    expect(runs(ALWAYS)).toBeLessThan(free * 0.8);
  });
});
