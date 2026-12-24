import { describe, expect, it } from 'vitest';
import { feltWithin, isEdge, nobodyHas } from '../src/sim/next/ol_pocket';
import { DEFAULT_GAME_CONFIG, createPlay, deepMerge, defenseLayer, resolveConfig, step, type PlayState } from '../src';

// The rush's own late blitzes and stunts (`next.ol.rush`) are off here: they come unblocked by design, and have their own tests.
const cfgOf = (pickup: boolean, blitzers = 0) =>
  resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, { next: { ol: { enabled: true, pickup: { enabled: pickup }, rush: { enabled: false } } } }), defenseLayer({ packageId: 'nickel', coverage: 'zone', blitzers }));
const PLAYS = ['curlFlat', 'fourVerticals', 'smash', 'drive'];

/** The person steers `id` straight at the passer from the snap (until `untilMs`, then lets go); `awareness` for every blocker. */
function blitz(cfg: ReturnType<typeof cfgOf>, seed: number, id: string | null, untilMs = 1e9, awareness?: number): { s: PlayState; blockedBy: string[]; seenMs: number | null } {
  let s = createPlay(cfg, { seed, down: 1, distance: 10, yardsToGoal: 60 });
  if (awareness !== undefined) s = { ...s, disks: s.disks.map((d) => (d.side === 'offense' ? { ...d, ratings: { ...d.ratings, awareness } } : d)) };
  s = step(s, [{ type: 'callPlay', playId: PLAYS[seed % PLAYS.length]! }, ...(id ? [{ type: 'controlDefender' as const, defenderId: id }] : []), { type: 'snap' }], cfg);
  const blockedBy: string[] = [];
  let seenMs: number | null = null;
  while (s.phase === 'live') {
    const me = s.disks.find((d) => d.id === id), qb = s.disks.find((d) => d.id === 'o0')!;
    const steer = me && s.ball.status === 'held' ? (s.timeMs < untilMs ? { x: qb.pos.x - me.pos.x, y: qb.pos.y - me.pos.y } : { x: 0, y: 0 }) : null;
    s = step(s, steer ? [{ type: 'defSteer', ...steer }] : [], cfg);
    for (const e of s.events) if (e.type === 'engage' && e.rusherId === id) blockedBy.push(e.blockerId);
    if (seenMs === null && id && s.line?.coming?.[id]?.by) seenMs = s.timeMs;
  }
  return { s, blockedBy, seenMs };
}
const homeRate = (on: boolean, id: string): number => {
  const cfg = cfgOf(on);
  let n = 0;
  for (let seed = 1; seed <= 100; seed++) if (blitz(cfg, seed, id).s.events.some((e) => e.type === 'sack' && e.rusherId === id)) n++;
  return n / 100;
};

describe('blitz pickup (next.ol.pickup)', () => {
  it('a linebacker steered straight at the passer is picked up, where he used to run in free', () => {
    const cfg = cfgOf(true);
    let blocked = 0;
    for (let seed = 1; seed <= 40; seed++) if (blitz(cfg, seed, 'd5').blockedBy.length) blocked++;
    expect(blocked).toBeGreaterThan(32);
    expect(homeRate(true, 'd5')).toBeLessThan(homeRate(false, 'd5') / 2);
  });

  it('nobody has two men, and the man who leaves a double team leaves one behind', () => {
    const cfg = cfgOf(true);
    for (let seed = 1; seed <= 25; seed++) {
      let s = step(createPlay(cfg, { seed, down: 1, distance: 10, yardsToGoal: 60 }), [{ type: 'callPlay', playId: 'fourVerticals' }, { type: 'controlDefender', defenderId: 'd4' }, { type: 'snap' }], cfg);
      while (s.phase === 'live' && s.ball.status === 'held') {
        const me = s.disks.find((d) => d.id === 'd4')!, qb = s.disks.find((d) => d.id === 'o0')!;
        s = step(s, [{ type: 'defSteer', x: qb.pos.x - me.pos.x, y: qb.pos.y - me.pos.y }], cfg);
        const blockers = s.line?.engagements.flatMap((e) => e.blockerIds) ?? [];
        expect(new Set(blockers).size).toBe(blockers.length);
        expect(s.line?.engagements.every((e) => e.blockerIds.length > 0) ?? true).toBe(true);
      }
    }
  });

  it('a man who pulls out is let go, and nobody is called coming on a plain snap', () => {
    const cfg = cfgOf(true);
    for (let seed = 1; seed <= 12; seed++) {
      expect(blitz(cfg, seed, 'd5', 300).blockedBy).toEqual([]);
      expect(blitz(cfg, seed, null).s.line?.coming).toBeUndefined();
    }
  });

  it('a fake costs you nothing but a step: let go once a blocker has you and he stops, and a back runs his route', () => {
    // [extra blitzers at the snap, the man steered]: a spare lineman takes d5; with five coming the back takes d7.
    for (const [blitzers, id, from] of [[0, 'd5', 1], [1, 'd7', 0]] as const) {
      const cfg = cfgOf(true, blitzers);
      let taken = 0, backs = 0;
      for (let seed = 1; seed <= 40; seed++) {
        let s = step(createPlay(cfg, { seed, down: 1, distance: 10, yardsToGoal: 60 }), [{ type: 'callPlay', playId: 'fourVerticals' }, { type: 'controlDefender', defenderId: id }, { type: 'snap' }], cfg);
        let by: string | null = null, letGoMs = 0;
        while (s.phase === 'live' && s.ball.status === 'held' && !s.yac) {
          const me = s.disks.find((d) => d.id === id)!, qb = s.disks.find((d) => d.id === 'o0')!;
          if (!by && s.line?.coming?.[id]?.by && me.pos.y > s.losY + from) { by = s.line.coming[id]!.by; letGoMs = s.timeMs; taken++; if (by === 'o5') backs++; }
          // Then he runs the other way.
          s = step(s, [{ type: 'defSteer', x: by ? me.pos.x - qb.pos.x : qb.pos.x - me.pos.x, y: by ? me.pos.y - qb.pos.y : qb.pos.y - me.pos.y }], cfg);
          if (by && s.timeMs > letGoMs + 1000 && s.line) {
            expect(s.line.coming?.[id], `seed ${seed}`).toBeUndefined();
            if (s.disks.find((d) => d.id === id)!.pos.y > s.losY + 1) expect(s.line.rushers).not.toContain(id);
            // The back's route starts later by the time he gave up.
            if (by === 'o5') expect(s.disks.find((d) => d.id === by)!.path!.startMs).toBeGreaterThan(s.snapTimeMs! + 250);
            if (by !== 'o5') expect(s.disks.find((d) => d.id === by)!.pos.y).toBeLessThan(s.losY + 1);
          }
        }
      }
      expect(taken).toBeGreaterThan(5);
      if (blitzers) expect(backs).toBe(taken);
    }
  });

  it('a man who beats his block and then backs off is not chased downfield', () => {
    const cfg = cfgOf(true);
    let backedOff = 0;
    for (let seed = 1; seed <= 60; seed++) {
      let s = step(createPlay(cfg, { seed, down: 1, distance: 10, yardsToGoal: 60 }), [{ type: 'callPlay', playId: 'fourVerticals' }, { type: 'controlDefender', defenderId: 'd4' }, { type: 'snap' }], cfg);
      let by: string | null = null, beat = false, outMs = 0;
      while (s.phase === 'live' && s.ball.status === 'held' && !s.yac) {
        const me = s.disks.find((d) => d.id === 'd4')!, qb = s.disks.find((d) => d.id === 'o0')!;
        const e = s.line?.engagements.find((x) => x.rusherId === 'd4');
        if (e) by = e.blockerIds[0]!;
        else if (by) beat = true;
        const way = beat ? -1 : 1;
        s = step(s, [{ type: 'defSteer', x: way * (qb.pos.x - me.pos.x), y: way * (qb.pos.y - me.pos.y) }, ...(e && !beat ? [{ type: 'defAction' as const }] : [])], cfg);
        if (beat && s.disks.find((d) => d.id === 'd4')!.pos.y > s.losY + 1) outMs += cfg.sim.tickMs;
        if (outMs > 500 && s.line) {
          expect(s.line.rushers, `seed ${seed}`).not.toContain('d4');
          if (outMs === 550) backedOff++;
        }
      }
    }
    expect(backedOff).toBeGreaterThan(3);
  });

  it('with no spare lineman, a back who would be late stays the outlet', () => {
    const cfg = cfgOf(true, 1);
    for (let seed = 1; seed <= 25; seed++) expect(blitz(cfg, seed, 'd5').seenMs, `seed ${seed}`).toBeNull();
  });

  it('six come and five block: the back takes the sixth man, and nobody gets home untouched', () => {
    for (const on of [true, false]) {
      // Without help: no pickup and no chip (a chip alone also slows the free man).
      const cfg = on ? cfgOf(true, 2) : resolveConfig(cfgOf(false, 2), { next: { ol: { chip: { enabled: false } } } });
      let untouched = 0, took = 0;
      for (let seed = 1; seed <= 80; seed++) {
        let s = step(createPlay(cfg, { seed, down: 1, distance: 10, yardsToGoal: 60 }), [{ type: 'callPlay', playId: PLAYS[seed % PLAYS.length]! }, { type: 'snap' }], cfg);
        expect(s.line!.rushers).toHaveLength(6);
        // The back is needed for the sixth man; a tight end may still chip him.
        if (on) expect(Object.keys(s.line!.chips ?? {})).not.toContain('o5');
        const met = new Set<string>();
        while (s.phase === 'live') {
          s = step(s, [], cfg);
          for (const e of s.events) if (e.type === 'engage') { met.add(e.rusherId); if (e.blockerId === 'o5') took++; }
        }
        for (const e of s.events) if (e.type === 'sack' && !met.has(e.rusherId)) untouched++;
      }
      if (on) {
        expect(untouched).toBeLessThan(4);
        expect(took).toBeGreaterThan(60);
      } else {
        expect(untouched).toBeGreaterThan(8);
        expect(took).toBe(0);
      }
    }
  });

  it('a called blitzer you turn back is let go too, and the back does not follow him', () => {
    const cfg = cfgOf(true, 2);
    let turned = 0;
    for (let seed = 1; seed <= 20; seed++) {
      let s = step(createPlay(cfg, { seed, down: 1, distance: 10, yardsToGoal: 60 }), [{ type: 'callPlay', playId: 'fourVerticals' }, { type: 'controlDefender', defenderId: 'd5' }, { type: 'snap' }], cfg);
      expect(s.line!.rushers).toContain('d5');
      while (s.phase === 'live' && s.ball.status === 'held' && !s.yac) {
        const me = s.disks.find((d) => d.id === 'd5')!, qb = s.disks.find((d) => d.id === 'o0')!, way = s.timeMs < 400 ? 1 : -1;
        s = step(s, [{ type: 'defSteer', x: way * (qb.pos.x - me.pos.x), y: way * (qb.pos.y - me.pos.y) }], cfg);
        if (s.timeMs > 1500 && s.line) {
          turned++;
          expect(s.line.rushers, `seed ${seed}`).not.toContain('d5');
          expect(s.line.coming?.['d5'], `seed ${seed}`).toBeUndefined();
        }
      }
    }
    expect(turned).toBeGreaterThan(20);
  });

  it('seven come: the back takes the unblocked man nearest the passer', () => {
    const cfg = cfgOf(true, 3);
    const base = resolveConfig(cfg, defenseLayer({ packageId: 'base43', coverage: 'man', blitzers: 3 }));
    for (let seed = 1; seed <= 10; seed++) {
      let s = step(createPlay(base, { seed, down: 1, distance: 10, yardsToGoal: 60 }), [{ type: 'callPlay', playId: 'fourVerticals' }, { type: 'snap' }], base);
      const open = s.line!.rushers.filter((id) => !Object.values(s.line!.assignments).includes(id));
      expect(open.length).toBe(2);
      while (s.phase === 'live' && !Object.values(s.line?.coming ?? {}).some((c) => c.by)) s = step(s, [], base);
      const qb = s.disks.find((d) => d.id === 'o0')!;
      const far = (id: string) => { const d = s.disks.find((x) => x.id === id)!; return Math.hypot(d.pos.x - qb.pos.x, d.pos.y - qb.pos.y); };
      const taken = Object.keys(s.line!.coming!).find((id) => s.line!.coming![id]!.by)!;
      expect(far(taken)).toBeLessThanOrEqual(Math.min(...open.map(far)) + 0.3);
    }
  });

  it("the engine's passer sees a man nobody has from the full distance, not only at his shoulder", () => {
    const six = cfgOf(true, 2), s = step(createPlay(six, { seed: 1, down: 1, distance: 10, yardsToGoal: 60 }), [{ type: 'callPlay', playId: 'curlFlat' }, { type: 'snap' }], six);
    const open = s.disks.find((d) => s.line!.rushers.includes(d.id) && nobodyHas(d, s.line!))!;
    const edge = s.disks.find((d) => isEdge(d, s) && !nobodyHas(d, s.line!))!;
    expect(feltWithin(open, 4.5, s, six)).toBe(4.5);
    expect(feltWithin(edge, 4.5, s, six)).toBe(six.next.ol.pocket.edge.feelYds);
  });

  it('never takes the back off a draw', () => {
    const cfg = resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, { next: { ol: { enabled: true } }, run: { plays: DEFAULT_GAME_CONFIG.run.plays.map((p) => (p.id === 'draw' ? { ...p, handoffAfterMs: 1200 } : p)) } }), defenseLayer({ packageId: 'nickel', coverage: 'zone', blitzers: 1 }));
    for (let seed = 1; seed <= 15; seed++) {
      let s = step(createPlay(cfg, { seed, down: 1, distance: 10, yardsToGoal: 60 }), [{ type: 'setRun', runId: 'draw', dir: 1 }, { type: 'controlDefender', defenderId: 'd7' }, { type: 'snap' }], cfg);
      expect(s.line?.mode).toBe('pass');
      while (s.phase === 'live' && !s.yac) {
        const me = s.disks.find((d) => d.id === 'd7')!, qb = s.disks.find((d) => d.id === 'o0')!;
        s = step(s, [{ type: 'defSteer', x: qb.pos.x - me.pos.x, y: qb.pos.y - me.pos.y }], cfg);
        expect(s.line?.coming).toBeUndefined();
      }
    }
  });

  it('replays bit for bit with a chip and a pickup in it, through JSON on every tick', () => {
    const cfg = cfgOf(true);
    const go = (json: boolean) => {
      let s = createPlay(cfg, { seed: 4, down: 1, distance: 10, yardsToGoal: 60 });
      s = { ...s, disks: s.disks.map((d) => (d.id === 'd3' ? { ...d, ratings: { passRush: 95, strength: 95, speed: 95 } } : d)) };
      s = step(s, [{ type: 'callPlay', playId: 'fourVerticals' }, { type: 'controlDefender', defenderId: 'd4' }, { type: 'snap' }], cfg);
      const seen = new Set<string>();
      while (s.phase === 'live') {
        s = step(s, s.ball.status === 'held' ? [{ type: 'defSteer', x: 0.4, y: -1 }] : [], cfg);
        if (json) s = JSON.parse(JSON.stringify(s)) as PlayState;
        for (const e of s.events) seen.add(e.type);
        if (s.line?.coming?.['d4']?.by) seen.add('pickup');
      }
      return { end: JSON.stringify(s), seen };
    };
    const a = go(false), b = go(true);
    expect(a.seen.has('chip') && a.seen.has('pickup')).toBe(true);
    expect(b.end).toBe(a.end);
  });

  it('a sharper line sees him sooner', () => {
    const cfg = cfgOf(true);
    const seen = (awareness: number) => blitz(cfg, 3, 'd4', 1e9, awareness).seenMs;
    expect(seen(100)!).toBeLessThan(seen(0)!);
  });
});
