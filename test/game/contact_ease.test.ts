/**
 * Lane AN, with every Next gameplay feature on in the sim (2026-12-26): the drawing holds when the sim moves a man at
 * once. A block pair turns to its new line over a few frames (`BlocksConfig.slewMps`), and a beaten man the sim has back
 * at the carrier's heels is let out of his clip early (`StepsConfig.nearLeashM`), so a tackle a moment later is a lunge.
 */
import { describe, expect, it } from 'vitest';
import type { RenderView, SimEvent } from '../../engine/src';
import motionsMeta from '../../vendor/3d_engine/kits/football/assets/players/motions.json';
import { toWorld, yawOf } from '../../src/game';
import { DEFAULT_CONTACT_NEXT } from '../../src/game/contact_next_config';
import { withNextContacts } from '../../src/game/contact_next';
import { Contacts, type Held } from '../../src/client/game/contact';
import { slewTo } from '../../src/client/game/contact_blocks';
import { kitContact } from '../../src/client/game/kit_contact';
import type { PlayerKit, Root2 } from '../../src/client/game/players';
import { DT, SIZE, YARD_M } from './contact_blocks_drive';
import { CLIP_SEC } from './move_anim_harness';

const B = DEFAULT_CONTACT_NEXT.blocks, S = DEFAULT_CONTACT_NEXT.steps;
const kit = { name: 'ease', contact: kitContact(motionsMeta, CLIP_SEC) } as unknown as PlayerKit;
type P = { id: string; side: 'offense' | 'defense'; x: number; y: number; facing: number; action: string; vy?: number };
const view = (tick: number, ps: P[], events: object[] = [], carrierId: string | null = null): RenderView => ({
  tick, timeMs: tick * 50, phase: 'live', events: events as SimEvent[],
  ball: { status: 'held', carrierId, pos: { x: 25, y: 70 }, height: 1 },
  players: ps.map(({ id, side, x, y, facing, action, vy = 0 }) => ({ id, side, role: side === 'offense' ? 'RB' : 'DL', pos: { x, y }, vel: { x: 0, y: vy }, facing, action })),
}) as unknown as RenderView;

/** Each view drawn three frames a tick, blended as the screen blends them; `each` sees every frame. */
function draw(views: RenderView[], pick = withNextContacts(true), each: (f: { view: RenderView; sim: Map<string, Root2>; drawn: Map<string, Root2>; was: Map<string, Root2>; simWas: Map<string, Root2>; held: Map<string, Held>; c: Contacts }) => void = () => {}) {
  const c = new Contacts(kit, pick), last = new Map<string, Root2>();
  let before: RenderView | null = null, simWas = new Map<string, Root2>();
  for (const v of views) {
    for (let f = 0; f < 3; f++) {
      const t = (f + 1) / 3, from = new Map((before ?? v).players.map((p) => [p.id, p.pos]));
      const sim = new Map(v.players.map((p) => { const a = from.get(p.id) ?? p.pos; const q = toWorld({ x: a.x + (p.pos.x - a.x) * t, y: a.y + (p.pos.y - a.y) * t }, 0, 0, SIZE, YARD_M); return [p.id, { x: q.x, z: q.z, heading: yawOf(p.facing, 0) }]; }));
      const was = new Map([...sim].map(([i, s]) => [i, last.get(i) ?? s]));
      const held = c.update(v, DT, was, sim);
      for (const [i, s] of sim) last.set(i, held.get(i)?.root ?? s);
      each({ view: v, sim, drawn: last, was, simWas: simWas.size ? simWas : sim, held, c });
      simWas = sim;
    }
    before = v;
  }
}
const far = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

describe('a block man eased to his place', () => {
  const at = (x: number, z = 0, heading = 0): Root2 => ({ x, z, heading });
  it('goes straight there when it is near; a jump is closed at the sim’s step and a bit a frame, turning as he goes', () => {
    expect(slewTo(at(0), at(0.1, 0, 1), 0, DT, B.slewMps)).toEqual(at(0.1, 0, 1));
    const step = slewTo(at(0), at(1, 0, 1), 0.05, DT, B.slewMps);
    expect(step.x).toBeCloseTo(0.05 + B.slewMps * DT, 9);
    expect(step.heading).toBeCloseTo(step.x, 9);
    // A frame with no time in it: he stays where he is drawn.
    expect(slewTo(at(0), at(1), 0, 0, B.slewMps)).toEqual(at(0));
    // The lock's own ease-in is never held up by it.
    expect(B.slewMps).toBeGreaterThan(1.5 * B.easeInMps);
  });

  // A blocker and his man locked up close and still, then the sim shoves the defender 0.92 yd sideways in one tick (a stiff-arm).
  const shoved = (slewMps: number) => {
    const men = (dx: number): P[] => [{ id: 'ol', side: 'offense', x: 25, y: 50, facing: Math.PI / 2, action: 'engaged' }, { id: 'dl', side: 'defense', x: 25 + dx, y: 50.4, facing: -Math.PI / 2, action: 'engaged' }];
    const views = [view(1, men(0), [{ type: 'engage', blockerId: 'ol', rusherId: 'dl', timeMs: 50 }])];
    for (let k = 2; k <= 30; k++) views.push(view(k, men(k < 12 ? 0 : 0.92)));
    const base = withNextContacts(true), pick = { ...base, next: { ...base.next!, blocks: { ...base.next!.blocks, slewMps } } };
    let worst = 0, end = { ol: 0, dl: 0 }, blocked = 0;
    draw(views, pick, (f) => {
      for (const id of ['ol', 'dl'] as const) {
        worst = Math.max(worst, far(f.drawn.get(id)!, f.was.get(id)!) - far(f.sim.get(id)!, f.simWas.get(id)!));
        end[id] = far(f.drawn.get(id)!, f.sim.get(id)!);
      }
      if (f.c.playing().some((r) => r.kind === 'block')) blocked++;
    });
    return { worst, end, blocked };
  };
  it('a pair whose man the sim shoves aside in one tick turns to its new line, nobody swung there in a frame', () => {
    const now = shoved(B.slewMps), before = shoved(Infinity);
    expect(now.blocked).toBe(90);
    // No faster than the sim moved him, plus the slew.
    expect(now.worst).toBeLessThanOrEqual(B.slewMps * DT + 1e-9);
    expect(before.worst).toBeGreaterThan(1.5 * B.slewMps * DT);
    // …and they end squared up where they would have without it.
    expect(now.end.ol).toBeCloseTo(before.end.ol, 6);
    expect(now.end.dl).toBeCloseTo(before.end.dl, 6);
  });
});

describe('a beaten man back at the carrier’s heels', () => {
  // A broken tackle at tick 1 on a man 1.8 yd behind the carrier. The carrier goes on at `rbStep` yd a tick; the sim has the man stood for 8 ticks (stunned), then after him at `dStep`.
  const play = (rbStep: number, dStep: number, nearLeashM = S.nearLeashM) => {
    const views: RenderView[] = [];
    for (let k = 1; k <= 30; k++) {
      const dy = 48.2 + dStep * Math.max(0, k - 8), moving = k > 8 ? dStep * 20 : 0;
      const men: P[] = [{ id: 'rb', side: 'offense', x: 25, y: 50 + rbStep * k, facing: Math.PI / 2, action: 'run', vy: rbStep * 20 }, { id: 'd', side: 'defense', x: 25, y: dy, facing: Math.PI / 2, action: 'run', vy: moving }];
      views.push(view(k, men, k === 1 ? [{ type: 'brokenTackle', defenderId: 'd', timeMs: 50 }] : [], 'rb'));
    }
    const base = withNextContacts(true), pick = { ...base, next: { ...base.next!, steps: { ...base.next!.steps, nearLeashM } } };
    let off = 0, clipS = 0, fastest = 0, end = 0, late = 0;
    draw(views, pick, (f) => {
      const run = f.c.playing().find((r) => r.kind === 'broken');
      end = far(f.drawn.get('d')!, f.sim.get('d')!);
      if (f.view.tick >= 20) late = Math.max(late, end);
      if (!run) return;
      if (f.held.get('d')?.force) clipS = run.t;
      if (run.t >= S.nearFromS) off = Math.max(off, end);
      fastest = Math.max(fastest, far(f.drawn.get('d')!, f.was.get('d')!) / DT);
    });
    return { off, clipS, fastest, end, late };
  };
  it('is let out of his miss and runs back at a man’s pace, so the sim never has him tackle from far off where he is drawn', () => {
    // The carrier slowed to 1.8 m/s (a stumble), the man after him at 5.5: with the leash at `leashM` only, he lies there.
    const now = play(0.1, 0.3), before = play(0.1, 0.3, Infinity);
    expect(before.off).toBeGreaterThan(2);
    expect(before.clipS).toBeGreaterThan(0.9);
    // A second after the miss (the sim could have him tackle by now): beside his sim spot, not 2 m and more from it.
    expect(before.late).toBeGreaterThan(2);
    expect(now.late).toBeLessThan(0.1);
    expect(now.clipS).toBeLessThan(S.nearFromS + DT);
    expect(now.end).toBeLessThan(0.1);
    expect(now.fastest).toBeLessThanOrEqual(S.landMaxMps + 0.01);
  });
  it('left behind, he plays his miss out as before', () => {
    // The carrier gone at 9 m/s: the man is soon out of reach of him.
    expect(play(0.5, 0.3)).toEqual(play(0.5, 0.3, Infinity));
  });
});
