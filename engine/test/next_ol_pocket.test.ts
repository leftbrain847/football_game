import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, createPlay, deepMerge, defenseLayer, resolveConfig, runPlay, step, type DeepPartial, type GameConfig, type PlayState, type Stone } from '../src';
import { dodgeFactor, slideProtection } from '../src/sim/next/ol_pocket';

const cfgOf = (on: boolean, blitzers = 0, over: DeepPartial<GameConfig> = {}) =>
  resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, { next: { ol: { enabled: on } } }, over), defenseLayer({ packageId: 'nickel', coverage: 'zone', blitzers }));
const LONG: DeepPartial<GameConfig> = { qb: { policy: 'player' }, sim: { pocketTimerMs: 10000, maxPlayDurationMs: 10000 } };
const snapOf = (cfg: ReturnType<typeof cfgOf>, seed: number, playId = 'fourVerticals'): PlayState =>
  step(createPlay(cfg, { seed, down: 1, distance: 10, yardsToGoal: 60 }), [{ type: 'callPlay', playId }, { type: 'snap' }], cfg);
const depth = (s: PlayState, id: string) => s.losY - s.disks.find((d) => d.id === id)!.pos.y;

/** Share of 300 snaps the passer is down by `byMs`, going to `toDepth` from 1.9 s (`null`: he stays put). */
function sackedBy(byMs: number, toDepth: number | null, on = true): number {
  const cfg = cfgOf(on, 0, LONG);
  let down = 0;
  for (let seed = 1; seed <= 300; seed++) {
    let s = snapOf(cfg, seed), moving = false, set = false;
    while (s.phase === 'live' && s.timeMs < byMs) {
      const at = depth(s, 'o0');
      if (toDepth !== null && !moving && s.timeMs >= 1900) { moving = true; s = step(s, [{ type: 'qbMove', x: 0, y: toDepth < at ? 1 : -1 }], cfg); continue; }
      if (moving && !set && Math.abs(at - toDepth!) < 0.3) { set = true; s = step(s, [{ type: 'qbMove', x: 0, y: 0 }], cfg); continue; }
      s = step(s, [], cfg);
    }
    if (s.result?.reason === 'sack') down++;
  }
  return down / 300;
}

describe('a pocket with a shape (next.ol)', () => {
  it('off means off: its numbers are never read', () => {
    const wild: DeepPartial<GameConfig> = { next: { ol: { enabled: false, pocket: { arc: { baseYdsPerS: 9 }, inside: { pushFactor: 4 }, edge: { feelYds: 0 }, edgeShedFactor: 50 }, chip: { fromMatchup: -9, keepReads: 0 }, pickup: { seeMs: 0, watchS: 9, straightCos: -1, closingYdsPerS: 0 } } } };
    for (let seed = 1; seed <= 25; seed++) {
      const go = (config: ReturnType<typeof cfgOf>) => runPlay({ config, setup: { seed, down: 1, distance: 10, yardsToGoal: 60 }, inputs: [{ tick: 0, input: { type: 'callPlay', playId: seed % 2 ? 'curlFlat' : 'fourVerticals' } }, { tick: 1, input: { type: 'snap' } }], log: false }).state;
      expect(go(cfgOf(false, seed % 2, wild))).toEqual(go(cfgOf(false, seed % 2)));
    }
  });

  it('replays bit for bit while it is on', () => {
    const go = () => { const cfg = cfgOf(true, 1); let s = snapOf(cfg, 11); for (let i = 0; i < 80 && s.phase === 'live'; i++) s = step(s, [], cfg); return s; };
    expect(JSON.stringify(go())).toBe(JSON.stringify(go()));
  });

  it('is a horseshoe: tackles kick out and deepen while the inside holds', () => {
    const cfg = cfgOf(true, 0, LONG);
    let n = 0, tackle = 0, inside = 0, wide = 0;
    for (let seed = 1; seed <= 40; seed++) {
      let s = snapOf(cfg, seed);
      while (s.phase === 'live' && s.timeMs < 2000) s = step(s, [], cfg);
      if (s.phase !== 'live') continue;
      n++;
      tackle += (depth(s, 'o6') + depth(s, 'o10')) / 2;
      inside += (depth(s, 'o7') + depth(s, 'o8') + depth(s, 'o9')) / 3;
      const x = (id: string) => s.disks.find((d) => d.id === id)!.pos.x;
      wide += x('o10') - x('o6');
    }
    expect(n).toBeGreaterThan(30);
    expect(tackle / n).toBeGreaterThan(inside / n + 2);
    // Lined up 6.4 yd apart.
    expect(wide / n).toBeGreaterThan(6.4);
  });

  it('stepping up beats standing still, and drifting back is worst (today it is the other way round)', () => {
    const up = sackedBy(4000, 5.6), stay = sackedBy(4000, null), back = sackedBy(4000, 10);
    expect(up).toBeLessThan(stay);
    expect(back).toBeGreaterThan(stay + 0.08);
    expect(sackedBy(4000, 10, false)).toBeLessThan(sackedBy(4000, 5.6, false));
  });

  it('an end at his shoulder mostly misses a passer stepping up, and nobody else does', () => {
    const cfg = cfgOf(true, 0, LONG), D = cfg.next.ol.pocket.dodge;
    const s = snapOf(cfg, 1), qb = s.disks.find((d) => d.id === 'o0')!;
    const up = { ...qb, vel: { x: 0, y: D.fromYdsPerS } }, at = (id: string, ahead: number) => ({ ...s.disks.find((d) => d.id === id)!, pos: { x: qb.pos.x + 1, y: qb.pos.y + ahead } });
    expect(dodgeFactor(at('d3', 0), up, s, cfg)).toBe(D.factor);
    expect(dodgeFactor(at('d3', -1), up, s, cfg)).toBe(D.factor);
    expect(dodgeFactor(at('d3', D.levelYds + 0.1), up, s, cfg)).toBe(1); // coming from in front
    expect(dodgeFactor(at('d2', 0), up, s, cfg)).toBe(1); // an inside man
    expect(dodgeFactor(at('d3', 0), qb, s, cfg)).toBe(1); // standing still
    expect(dodgeFactor(at('d3', 0), { ...qb, vel: { x: 0, y: -3 } }, s, cfg)).toBe(1); // drifting back
    expect(dodgeFactor(at('d3', 0), { ...up, pos: { x: s.spotX + 9, y: qb.pos.y } }, s, cfg)).toBe(1); // out of the pocket
  });

  it('played through: a free end beside a passer on his way up gets him far less often in that moment', () => {
    const caught = (factor: number): number => {
      const cfg = cfgOf(true, 0, { ...LONG, next: { ol: { pocket: { dodge: { factor } } } } });
      let n = 0;
      for (let seed = 1; seed <= 120; seed++) {
        let s = snapOf(cfg, seed);
        while (s.phase === 'live' && s.timeMs < 1500) s = step(s, [], cfg);
        if (s.phase !== 'live' || !s.line) continue;
        // The end is off his block, at the shoulder of a passer already climbing.
        const qb = s.disks.find((d) => d.id === 'o0')!;
        s = { ...s, qb: { ...s.qb, move: { x: 0, y: 1 } }, line: { ...s.line, engagements: s.line.engagements.filter((e) => e.rusherId !== 'd3'), freeUntil: { ...s.line.freeUntil, d3: s.timeMs + 5000 } },
          disks: s.disks.map((d) => (d.id === 'o0' ? { ...d, vel: { x: 0, y: 3 } } : d.id === 'd3' ? { ...d, pos: { x: qb.pos.x + 1.1, y: qb.pos.y }, vel: { x: 0, y: 0 }, stunUntilMs: null } : d)) };
        s = step(s, [], cfg);
        if (s.events.some((e) => e.type === 'sack' && e.rusherId === 'd3')) n++;
      }
      return n;
    };
    const plain = caught(1);
    expect(plain).toBeGreaterThan(40);
    expect(caught(0.25)).toBeLessThan(plain / 2);
  });

  it('slides to a man outside the end: the tackle takes him, nobody crosses, and extra rushers come free from outside', () => {
    const man = (id: string, x: number, side: 'offense' | 'defense') => ({ id, side, home: { x, y: 0 } }) as unknown as Stone;
    const line = [-3.2, -1.6, 0, 1.6, 3.2].map((x, i) => man(`b${i}`, x, 'offense'));
    const front = [-4.1, -1.4, 1.4, 4.1].map((x, i) => man(`r${i}`, x, 'defense'));
    expect(slideProtection([...front, man('lb', -5, 'defense')], line, 0)).toEqual({ b0: 'lb', b1: 'r0', b2: 'r1', b3: 'r2', b4: 'r3' });
    const four = slideProtection(front, line, 0);
    expect(four).toEqual({ b0: 'r0', b1: 'r1', b2: null, b3: 'r2', b4: 'r3' });
    const six = Object.values(slideProtection([...front, man('lb', -5, 'defense'), man('s', 7, 'defense')], line, 0));
    expect(six).not.toContain('s');
    expect(new Set(six).size).toBe(5);
  });

  it('a tackle slides back facing his man', () => {
    const cfg = cfgOf(true, 0, LONG);
    let s = snapOf(cfg, 5);
    while (s.timeMs < 500) s = step(s, [], cfg);
    for (const [b, r] of [['o6', 'd0'], ['o10', 'd3']] as const) {
      const t = s.disks.find((d) => d.id === b)!, m = s.disks.find((d) => d.id === r)!;
      expect(t.vel.y).toBeLessThan(-0.5);
      expect(Math.abs(t.facing - Math.atan2(m.pos.y - t.pos.y, m.pos.x - t.pos.x))).toBeLessThan(1e-6);
    }
  });

  it('a man you send late yourself leaves your end his corner', () => {
    const cfg = cfgOf(true, 0, LONG);
    let joined = 0;
    for (let seed = 1; seed <= 10; seed++) {
      let s = step(snapOf(cfg, seed), [{ type: 'controlDefender', defenderId: 'd10' }], cfg);
      const edges = s.line!.edges;
      expect(edges).toEqual(['d0', 'd3']);
      while (s.phase === 'live' && s.timeMs < 4000 && s.line && !s.line.rushers.includes('d10')) {
        const me = s.disks.find((d) => d.id === 'd10')!, qb = s.disks.find((d) => d.id === 'o0')!;
        s = step(s, [{ type: 'defSteer', x: qb.pos.x - me.pos.x, y: qb.pos.y - me.pos.y }], cfg);
      }
      if (s.line?.rushers.includes('d10')) joined++;
      expect(s.line?.edges).toEqual(edges);
    }
    expect(joined).toBeGreaterThan(5);
  });

  /**
   * Ways to steer a rusher, by ms since the snap: yards outside where he lined up to run to (`null`: at the passer), or `off`,
   * the stick let go. The first fixes each met one of these and let another run free, so they are tried together.
   */
  const WAYS: Record<string, { stick: (ms: number) => number | null | 'off'; getOffMs?: number }> = {
    straight: { stick: () => null },
    'straight, off the ball late': { stick: () => null, getOffMs: 400 },
    'one yard wide': { stick: () => 1 },
    'three yards wide': { stick: () => 3 },
    'in, then wide': { stick: (ms) => (ms < 400 ? null : 2) },
    'in for longer, then wide': { stick: (ms) => (ms < 800 ? null : 1) },
    'wide, then in': { stick: (ms) => (ms < 700 ? 2 : null) },
    'waits, comes in, goes wide': { stick: (ms) => (ms < 500 ? 'off' : ms < 900 ? null : 1) },
    'stick on and off': { stick: (ms) => (Math.floor(ms / 400) % 2 ? 'off' : null) },
  };
  it.each((['LB', 'DL'] as const).flatMap((role) => ([-1, 1] as const).map((side) => [role, side] as const)))('a %s you steer (side %i) meets his blocker, whichever way he goes', (role, side) => {
    const cfg = cfgOf(true, 0, { next: { ps: { enabled: true }, du: { enabled: true } } }), out: string[] = [];
    for (const [name, way] of Object.entries(WAYS)) {
      const at = { met: 0, sacks: 0, n: 0 };
      for (let seed = 1; seed <= 40; seed++) {
        let s = step(createPlay(cfg, { seed, down: 1, distance: 10, yardsToGoal: 60 }), [{ type: 'callPlay', playId: 'fourVerticals' }], cfg);
        const off = (d: Stone): number => Math.abs(d.pos.x - s.spotX) * (role === 'LB' ? 1 : -1);
        const me = s.disks.filter((d) => d.role === role && d.side === 'defense' && (d.pos.x - s.spotX) * side > 0).sort((a, b) => off(a) - off(b))[0]!;
        s = step(s, [{ type: 'controlDefender', defenderId: me.id }, ...(role === 'LB' ? [{ type: 'lineCall' as const, call: 'job' as const, id: `${me.id}|blitz`, dir: 0 as const }] : [])], cfg);
        s = step(s, [{ type: 'snap' }], cfg);
        if (!s.line?.edges?.includes(me.id)) continue;
        at.n++;
        let met = false, gone = way.getOffMs === undefined;
        while (s.phase === 'live' && s.ball.status === 'held' && !s.yac) {
          const m = s.disks.find((d) => d.id === me.id)!, qb = s.disks.find((d) => d.role === 'QB')!, ms = s.timeMs - s.snapTimeMs!, w = way.stick(ms);
          const round = typeof w === 'number' && m.pos.y > qb.pos.y + 1.5;
          const dx = (round ? me.home.x + side * w : qb.pos.x) - m.pos.x, dy = (round ? qb.pos.y + 1 : qb.pos.y) - m.pos.y, d = Math.hypot(dx, dy) || 1;
          const go: boolean = !gone && ms >= way.getOffMs!;
          gone ||= go;
          s = step(s, [w === 'off' ? { type: 'defSteer', x: 0, y: 0 } : { type: 'defSteer', x: dx / d, y: dy / d }, ...(go ? [{ type: 'defMove' as const, move: 'getOff' as const }] : [])], cfg);
          met ||= !!s.line?.engagements.some((e) => e.rusherId === me.id);
        }
        if (met) at.met++;
        if (s.result?.reason === 'sack' && s.result.tacklerId === me.id) at.sacks++;
      }
      expect(at.n, name).toBeGreaterThan(30);
      if (at.sacks / at.n > 0.2 || at.met / at.n < 0.6) out.push(`${name}: met ${at.met}, his sacks ${at.sacks}, of ${at.n}`);
    }
    expect(out).toEqual([]);
  });

  it("the engine's passer sets his feet to throw", () => {
    const cfg = cfgOf(true);
    let throws = 0;
    for (let seed = 1; seed <= 60; seed++) {
      let s = snapOf(cfg, seed);
      while (s.phase === 'live' && s.ball.status === 'held') {
        s = step(s, [], cfg);
        if (s.phase === 'live' && s.qb.windup) { throws++; expect(s.qb.move?.y ?? 0).toBe(0); }
      }
    }
    expect(throws).toBeGreaterThan(50);
  });

  it("the engine's passer climbs from an edge at his shoulder; a person's never moves by himself", () => {
    const climbed = (policy: 'pocketExpiry' | 'player') => {
      const cfg = cfgOf(true, 0, { ...LONG, qb: { policy } });
      let n = 0;
      for (let seed = 1; seed <= 40; seed++) {
        let s = snapOf(cfg, seed);
        while (s.phase === 'live' && s.timeMs < 4000) { s = step(s, [], cfg); if (s.qb.move) { n++; break; } }
      }
      return n;
    };
    expect(climbed('pocketExpiry')).toBeGreaterThan(10);
    expect(climbed('player')).toBe(0);
  });
});
