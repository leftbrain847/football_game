import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, createPlay, deepMerge, defenseLayer, resolveConfig, step, type DeepPartial, type GameConfig, type PlayState } from '../src';
import { batChance, handsAreUp } from '../src/sim/next/ol_hands';

type Hands = DeepPartial<GameConfig['next']['ol']['hands']>;
const cfgOf = (hands: Hands = {}, over: DeepPartial<GameConfig> = {}) =>
  resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, { next: { ol: { enabled: true, rush: { stunts: { chance: 0 }, delay: { chance: 0 } }, hands } } }, over), defenseLayer({ packageId: 'nickel', coverage: 'zone', blitzers: 0 }));
const LONG: DeepPartial<GameConfig> = { qb: { policy: 'player' }, sim: { pocketTimerMs: 10000, maxPlayDurationMs: 10000 } };
type Cfg = ReturnType<typeof cfgOf>;
const snapOf = (cfg: Cfg, seed: number): PlayState =>
  step(createPlay(cfg, { seed, down: 1, distance: 10, yardsToGoal: 60 }), [{ type: 'callPlay', playId: 'curlFlat' }, { type: 'snap' }], cfg);
const at = (s: PlayState, id: string) => s.disks.find((d) => d.id === id)!;
const up = (s: PlayState) => (s.line?.rushers ?? []).filter((id) => handsAreUp(s, id));

/** Plays to the first tick from 1.5 s on that `when` holds; `null` if it never does. */
function until(cfg: Cfg, seed: number, when: (s: PlayState) => boolean): PlayState | null {
  let s = snapOf(cfg, seed);
  while (s.phase === 'live' && s.timeMs - s.snapTimeMs! < 4500) {
    if (s.timeMs - s.snapTimeMs! >= 1500 && when(s)) return s;
    s = step(s, [], cfg);
  }
  return null;
}

describe('hands up at the line (next.ol.hands)', () => {
  it('off means off, and nobody raises them', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const go = (cfg: Cfg) => { let s = snapOf(cfg, seed); const seen: string[] = []; while (s.phase === 'live') { s = step(s, [], cfg); seen.push(...s.events.map((e) => e.type)); } return { s, seen }; };
      const off = go(cfgOf({ enabled: false }));
      expect(off).toEqual(go(cfgOf({ enabled: false, upMs: 5000, bat: { chance: 1 } })));
      expect(off.seen).not.toContain('handsUp');
      expect(off.s.line?.hands).toBeUndefined();
    }
  });

  it('only a blocked man near the passer raises them; they come down again, and go back up', () => {
    const cfg = cfgOf({}, LONG), H = cfg.next.ol.hands;
    let raised = 0, down = 0, again = 0;
    for (let seed = 1; seed <= 30; seed++) {
      let s = snapOf(cfg, seed);
      const count: Record<string, number> = {};
      while (s.phase === 'live' && s.timeMs - s.snapTimeMs! < 4500) {
        const was = s;
        s = step(s, [], cfg);
        for (const e of s.events) if (e.type === 'handsUp') {
          raised++;
          if ((count[e.defenderId] = (count[e.defenderId] ?? 0) + 1) > 1) again++;
          expect(was.line!.engagements.some((x) => x.rusherId === e.defenderId)).toBe(true);
          const d = at(was, e.defenderId), qb = at(was, 'o0');
          expect(Math.hypot(d.pos.x - qb.pos.x, d.pos.y - qb.pos.y)).toBeLessThan(H.reachYds + 1);
        }
        if (s.phase === 'live') for (const id of up(was)) if (!up(s).includes(id)) down++;
      }
    }
    expect(raised).toBeGreaterThan(30);
    expect(down).toBeGreaterThan(20);
    expect(again).toBeGreaterThan(5);
  });

  it('a throw past raised hands can be batted down; once they are down it cannot', () => {
    const cfg = cfgOf({ bat: { chance: 1, maxChance: 1, laneDeg: 40, overYds: 200 } }, LONG);
    const bats = (when: (s: PlayState) => boolean) => {
      let n = 0, thrown = 0;
      for (let seed = 1; seed <= 90; seed++) {
        const s = until(cfg, seed, when);
        if (!s) continue;
        thrown++;
        // Straight past the first blocked man inside.
        const e = s.line!.engagements.find((x) => (up(s).length ? up(s).includes(x.rusherId) : true))!;
        const d = at(s, e.rusherId), qb = at(s, 'o0'), k = 12 / Math.hypot(d.pos.x - qb.pos.x, d.pos.y - qb.pos.y);
        const t = step(s, [{ type: 'throwAt', x: qb.pos.x + (d.pos.x - qb.pos.x) * k, y: qb.pos.y + (d.pos.y - qb.pos.y) * k }], cfg);
        if (t.events.some((x) => x.type === 'bat')) { n++; expect(t.result?.outcome === 'interception').toBe(false); expect(t.phase).toBe('resolved'); }
      }
      return { n, thrown };
    };
    const raised = bats((s) => up(s).some((id) => s.line!.hands![id]!.fromMs <= s.timeMs)), lowered = bats((s) => !!s.line?.hands && !!s.line.engagements.length && up(s).length === 0);
    expect(raised.thrown).toBeGreaterThan(20);
    expect(raised.n).toBeGreaterThan(raised.thrown * 0.5);
    expect(lowered.thrown).toBeGreaterThan(20);
    expect(lowered.n).toBe(0);
  });

  it('the answers: a clear lane, a deep ball, a soft ball; a taller man reaches more', () => {
    const cfg = cfgOf();
    const s = snapOf(cfg, 1), qb = at(s, 'o0');
    const d = { ...at(s, 'd1'), pos: { x: qb.pos.x, y: qb.pos.y + 5 } };
    const past = (deg: number, yds: number) => ({ x: qb.pos.x + yds * Math.sin((deg * Math.PI) / 180), y: qb.pos.y + yds * Math.cos((deg * Math.PI) / 180) });
    const low = batChance(d, qb, past(0, 10), 1, cfg);
    expect(low).toBeGreaterThan(0.3);
    expect(batChance(d, qb, past(cfg.next.ol.hands.bat.laneDeg + 1, 10), 1, cfg)).toBe(0);
    expect(batChance(d, qb, past(0, 45), 1, cfg)).toBe(0);
    expect(batChance(d, qb, past(0, 10), 0.6, cfg)).toBeLessThan(low * 0.5);
    const tall = { ...d, body: { heightIn: cfg.body.neutral[d.role].heightIn + 5, weightLb: 300 } }, short = { ...d, body: { heightIn: cfg.body.neutral[d.role].heightIn - 5, weightLb: 300 } };
    expect(batChance(tall, qb, past(0, 10), 1, cfg)).toBeGreaterThan(batChance(short, qb, past(0, 10), 1, cfg));
  });

  it('with his hands up he is not rushing', () => {
    const sheds = (shedFactor: number) => {
      const cfg = cfgOf({ shedFactor }, LONG);
      let n = 0;
      for (let seed = 1; seed <= 150; seed++) { let s = snapOf(cfg, seed); while (s.phase === 'live' && s.timeMs - s.snapTimeMs! < 4000) { s = step(s, [], cfg); n += s.events.filter((e) => e.type === 'shed').length; } }
      return n;
    };
    expect(sheds(0)).toBeLessThan(sheds(3));
  });

  it('a man beside the passer keeps rushing, and yours are your own', () => {
    const cfg = cfgOf({}, LONG), front = cfg.next.ol.hands.frontYds;
    for (let seed = 1; seed <= 40; seed++) {
      let s = createPlay(cfg, { seed, down: 1, distance: 10, yardsToGoal: 60 });
      s = step(s, [{ type: 'controlDefender', defenderId: 'd1' }, { type: 'callPlay', playId: 'curlFlat' }, { type: 'snap' }], cfg);
      while (s.phase === 'live' && s.timeMs - s.snapTimeMs! < 4500) {
        const was = s;
        s = step(s, [], cfg);
        for (const e of s.events) if (e.type === 'handsUp') {
          expect(e.defenderId).not.toBe('d1');
          expect(at(was, e.defenderId).pos.y - at(was, 'o0').pos.y).toBeGreaterThan(front - 1);
        }
        // Off his block, he has his hands back.
        for (const id of Object.keys(s.line?.hands ?? {})) if (s.phase === 'live' && was.line!.hands?.[id]) expect(was.line!.engagements.some((e) => e.rusherId === id)).toBe(true);
      }
    }
  });

  it('only while they are overhead, only from a block, and the ball is dead where it was batted', () => {
    const cfg = cfgOf({ bat: { chance: 1, maxChance: 1, laneDeg: 60, overYds: 1e6 } }, LONG);
    let live = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const s = until(cfg, seed, (x) => up(x).some((id) => x.line!.hands![id]!.fromMs <= x.timeMs));
      if (!s) continue;
      const id = up(s)[0]!, d = at(s, id), qb = at(s, 'o0'), k = 12 / Math.hypot(d.pos.x - qb.pos.x, d.pos.y - qb.pos.y);
      const throwAt = (x: PlayState, speedYdsPerS?: number) => step(x, [{ type: 'throwAt', x: qb.pos.x + (d.pos.x - qb.pos.x) * k, y: qb.pos.y + (d.pos.y - qb.pos.y) * k, ...(speedYdsPerS ? { speedYdsPerS } : {}) }], cfg);
      const only = (x: PlayState, over: Partial<NonNullable<NonNullable<PlayState['line']>['hands']>[string]>, engaged = true): PlayState => ({ ...x, line: { ...x.line!, hands: { [id]: { ...x.line!.hands![id]!, ...over } }, engagements: engaged ? x.line!.engagements : x.line!.engagements.filter((e) => e.rusherId !== id) } });
      const batted = (x: PlayState) => x.events.some((e) => e.type === 'bat' && e.defenderId === id);
      const t = throwAt(only(s, {}));
      if (!batted(t)) continue;
      live++;
      expect(t.ball.status === 'dead' && Math.hypot(t.ball.pos.x - d.pos.x, t.ball.pos.y - d.pos.y)).toBeLessThan(1);
      expect(batted(throwAt(only(s, { fromMs: s.timeMs + 100 })))).toBe(false);
      expect(batted(throwAt(only(s, {}, false)))).toBe(false);
    }
    expect(live).toBeGreaterThan(15);
  });

  it('a soft ball from your own hand goes over more often', () => {
    const cfg = cfgOf({ bat: { chance: 0.9, maxChance: 0.9, overYds: 200 } }, LONG);
    const bats = (speedYdsPerS: number) => {
      let n = 0;
      for (let seed = 1; seed <= 120; seed++) {
        const s = until(cfg, seed, (x) => up(x).some((id) => x.line!.hands![id]!.fromMs <= x.timeMs));
        if (!s) continue;
        const d = at(s, up(s)[0]!), qb = at(s, 'o0'), k = 12 / Math.hypot(d.pos.x - qb.pos.x, d.pos.y - qb.pos.y);
        if (step(s, [{ type: 'throwAt', x: qb.pos.x + (d.pos.x - qb.pos.x) * k, y: qb.pos.y + (d.pos.y - qb.pos.y) * k, speedYdsPerS }], cfg).events.some((e) => e.type === 'bat')) n++;
      }
      return n;
    };
    expect(bats(12)).toBeLessThan(bats(cfg.qb.ballSpeed) * 0.6);
  });

  it('replays bit for bit', () => {
    const go = () => { const cfg = cfgOf(); let s = snapOf(cfg, 9); while (s.phase === 'live') s = step(s, [], cfg); return JSON.stringify(s); };
    expect(go()).toBe(go());
  });
});
