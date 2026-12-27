/** Lane AN: nobody slides in a live contact (contact_steps.ts), alone and over seeded plays. */
import { describe, expect, it } from 'vitest';
import { DEFAULT_CONTACT_NEXT } from '../../src/game/contact_next_config';
import { lungeIn, rootUnder, runBack } from '../../src/client/game/contact_steps';
import { DT, drawPlay, playViews } from './contact_blocks_drive';
import { beforeEv } from '../../engine/test/before_ev';

const C = DEFAULT_CONTACT_NEXT.steps, at = (x: number, z = 0) => ({ x, z, heading: 0 });

describe('steps', () => {
  it('a lunge arrives on time when it can, and is never faster than the top lunge', () => {
    const run = (gap: number, landS: number) => {
      let p = at(0), t = 0, top = 0;
      while (t < landS - 1e-9) { const q = lungeIn(p, at(gap), landS - t, DT, C); top = Math.max(top, (q.x - p.x) / DT); p = q; t += DT; }
      return { left: gap - p.x, top };
    };
    expect(run(2, 0.2).left).toBeCloseTo(0, 6);
    expect(run(2.5, 0.2).top).toBeGreaterThan(C.landMps);
    const far = run(4, 0.2);
    expect(far.top).toBeLessThanOrEqual(C.landMaxMps + 1e-6);
    expect(far.left).toBeGreaterThan(0);
  });
  it('getting up, his body stays put: the root and the fading clip cancel', () => {
    const lay = at(0), rest = at(0.9);
    for (const s of [0, 0.05, 0.1, 0.15, 0.3]) {
      const w = Math.min(1, s / 0.15), root = rootUnder(lay, rest, s, 0.15);
      expect(root.x + (1 - w) * 0.9).toBeCloseTo(0.9, 9);
    }
  });
  it('he runs back a little faster than the sim, within a man’s pace, and stops when there', () => {
    expect((runBack(at(0), at(5), 0, DT, C)!.x) / DT).toBeCloseTo(C.minMps, 6);
    expect((runBack(at(0), at(5), 6, DT, C)!.x) / DT).toBeCloseTo(8.5, 6);
    expect((runBack(at(0), at(5), 20, DT, C)!.x) / DT).toBeCloseTo(C.topMps, 6);
    expect(runBack(at(0), at(0.05), 0, DT, C)).toBeNull();
    expect(runBack(at(0), at(5), 6, 0, C)).toEqual(at(0));
    // He turns to the way the sim has him facing, a share of it a frame.
    expect(runBack(at(0), { x: 5, z: 0, heading: 1 }, 6, DT, C)!.heading).toBeCloseTo(DT / C.turnS, 6);
  });
});

describe('seeded plays', () => {
  it('a beaten tackler is never drawn faster than a man; today he is', () => {
    const kinds = ['broken', 'truck', 'shoved', 'miss'], count = { on: 0, off: 0, seen: 0 };
    for (const views of playViews(2))
      for (const on of [true, false]) {
        const last = new Map<string, { x: number; z: number }>();
        drawPlay(views, on, (f) => {
          const now = new Set(f.playing.filter((r) => kinds.includes(r.kind)).flatMap((r) => r.held));
          for (const id of f.sim.keys()) {
            const d = f.drawn.get(id)!, w = last.get(id);
            last.set(id, { x: d.x, z: d.z });
            if (!w || !now.has(id)) continue;
            if (on) count.seen++;
            if (Math.hypot(d.x - w.x, d.z - w.z) / DT > C.landMaxMps + 0.01) count[on ? 'on' : 'off']++;
          }
        }, 1);
      }
    expect(count.seen).toBeGreaterThan(500);
    expect(count.on).toBe(0);
    expect(count.off).toBeGreaterThan(20);
  }, 300_000);
  // States its config (docs/decisions/switch_on_3.md): written against the engine before carriers chose by expected points and the move and tackle physics that came with it.
  it('getting up, his root really goes under him, and he gets back to where the sim has him before long', () => beforeEv(() => {
    let ups = 0, longest = 0, moved = 0;
    for (const views of playViews(2)) {
      const back = new Map<string, number>(), first = new Map<string, { x: number; z: number; n: number }>();
      drawPlay(views, true, (f) => {
        for (const r of f.playing) {
          if (!['broken', 'truck', 'shoved', 'miss'].includes(r.kind)) continue;
          const id = r.held[0], h = id ? f.held.get(id) : undefined;
          if (!id || !h) continue;
          if (h.force?.action.startsWith('get_up')) {
            const o = first.get(id) ?? { x: h.root.x, z: h.root.z, n: 0 };
            if (++o.n === 12) { ups++; moved += Math.hypot(h.root.x - o.x, h.root.z - o.z); }
            first.set(id, o);
          } else if (!h.force) {
            const n = (back.get(id) ?? 0) + 1;
            back.set(id, n);
            longest = Math.max(longest, n * DT);
          }
        }
      }, 1);
    }
    expect(ups).toBeGreaterThan(0);
    expect(moved / ups).toBeGreaterThan(0.4);
    expect(longest).toBeGreaterThan(0.3);
    expect(longest).toBeLessThan(3.5);
  }), 300_000);
  it('a man running back from a miss can grab the carrier: one contact at a time, and no jump when it ends', () => {
    let tried = 0, held = 0;
    for (const views of playViews(4)) {
      // The tick a beaten man starts running back, from a first look at the play.
      let at: { tick: number; id: string } | null = null;
      drawPlay(views, true, (f) => {
        const r = f.playing.find((x) => ['broken', 'truck', 'miss', 'shoved'].includes(x.kind) && x.t > 0.2 && x.held[0] && f.held.get(x.held[0]) && !f.held.get(x.held[0]!)!.force);
        // Near enough in the sim that the drag holds for a while.
        const h = r && f.sim.get(r.held[0]!), b = f.view.ball.carrierId ? f.sim.get(f.view.ball.carrierId) : undefined;
        if (r && !at && f.view.phase === 'live' && h && b && Math.hypot(h.x - b.x, h.z - b.z) < 2.2) at = { tick: f.view.tick + 1, id: r.held[0]! };
      });
      const a = at as { tick: number; id: string } | null;
      if (!a) continue;
      const again = views.map((v) => (v.tick === a.tick && v.ball.carrierId ? { ...v, events: [...v.events, { type: 'wrap', tacklerId: a.id, carrierId: v.ball.carrierId, holders: 1, timeMs: v.timeMs } as never] } : v));
      const last = new Map<string, { x: number; z: number }>();
      tried++;
      drawPlay(again, true, (f) => {
        const ids = [...f.playing.flatMap((r) => r.held), ...f.dragging.map((d) => d.holderId)];
        expect(new Set(ids).size).toBe(ids.length);
        if (f.held.get(a.id)?.force?.action?.includes('drag')) held++;
        const d = f.drawn.get(a.id)!, w = last.get(a.id);
        last.set(a.id, { x: d.x, z: d.z });
        if (w && f.view.tick >= a.tick) expect(Math.hypot(d.x - w.x, d.z - w.z) / DT).toBeLessThan(20);
      }, 1);
    }
    expect(held).toBeGreaterThan(30);
    expect(tried).toBeGreaterThan(1);
  }, 300_000);
});
