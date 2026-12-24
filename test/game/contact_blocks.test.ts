/** Lane AN, blocks drawn as blocks: lock or drive, shed, pancake; off as today. */
import { describe, expect, it } from 'vitest';
import type { RenderView, SimEvent } from '../../engine/src';
import motionsMeta from '../../vendor/3d_engine/kits/football/assets/players/motions.json';
import { toWorld, yawOf } from '../../src/game';
import { blockModeOf, pancakes, shedSideOf } from '../../src/game/block_next';
import { DEFAULT_BLOCKS } from '../../src/game/contact_next_config';
import { withNextContacts } from '../../src/game/contact_next';
import { DEFAULT_CONTACT_PICK } from '../../src/game/motion_pick';
import { Contacts, type Held } from '../../src/client/game/contact';
import { kitContact } from '../../src/client/game/kit_contact';
import type { PlayerKit, Root2 } from '../../src/client/game/players';
import { drawPlay, playViews, DT, SIZE, YARD_M } from './contact_blocks_drive';
import { CLIP_SEC } from './move_anim_harness';

const C = DEFAULT_BLOCKS;
const kit = { name: 'blocks', contact: kitContact(motionsMeta, CLIP_SEC) } as unknown as PlayerKit;

describe('the picks', () => {
  it('drives along the block, either way, with hysteresis; locks when slow or sideways; lets go when too fast', () => {
    expect(blockModeOf('lock', 0.6, 0.6, 2.2, C)).toBe('drive');
    expect(blockModeOf('lock', -0.6, 0.6, 2.2, C)).toBe('bull');
    expect(blockModeOf('lock', 0.25, 0.25, 2.2, C)).toBe('lock');
    expect(blockModeOf('drive', 0.25, 0.25, 2.2, C)).toBe('drive');
    expect(blockModeOf('drive', 0.1, 0.1, 2.2, C)).toBe('lock');
    expect(blockModeOf('lock', 0.1, 1, 2.2, C)).toBe('lock');
    expect(blockModeOf('drive', 3, 3, 2.2, C)).toBe('loose');
  });
  it('throws the blocker away from the side the man goes', () => {
    // Facing +z (heading 0) his left is +x.
    expect(shedSideOf(0, { x: 0.3, z: 0 })).toBe('r');
    expect(shedSideOf(0, { x: -0.3, z: 0 })).toBe('l');
  });
  it('pancakes only with a reason from the sim', () => {
    const c = { ...C, pancakeShare: 1 };
    const p = { aId: 'a', bId: 'b', timeMs: 1000, ageS: 1, drivenMps: 1.5, ballYds: 9, clear: true };
    expect(pancakes(p, c)).toBe(true);
    for (const no of [{ ageS: 0.1 }, { drivenMps: 0.2 }, { drivenMps: -2 }, { ballYds: 1 }, { clear: false }]) expect(pancakes({ ...p, ...no }, c)).toBe(false);
    expect(pancakes(p, { ...C, pancakeShare: 0 })).toBe(false);
  });
});

// A blocker 'ol' and a defender 'dl', field yards, the defender `gap` downfield.
type P = { id: string; x: number; y: number; action?: string };
const view = (tick: number, ps: P[], events: object[] = [], phase: RenderView['phase'] = 'live', ball = { x: 25, y: 70 }): RenderView => ({
  tick, timeMs: tick * 50, phase, events: events as SimEvent[],
  ball: { status: phase === 'live' ? 'held' : 'dead', carrierId: null, pos: ball, height: 1 },
  players: ps.map(({ id, x, y, action = 'engaged' }) => ({ id, side: id === 'ol' ? 'offense' : 'defense', role: 'DL', pos: { x, y }, vel: { x: 0, y: 0 }, facing: id === 'ol' ? Math.PI / 2 : -Math.PI / 2, action })),
}) as unknown as RenderView;
const ENGAGE = { type: 'engage', blockerId: 'ol', rusherId: 'dl', timeMs: 50 };
const pair = (dx: number, dy: number, action = 'engaged'): P[] => [{ id: 'ol', x: 25 + dx, y: 50 + dy }, { id: 'dl', x: 25 + dx, y: 51.2 + dy, action }];

function drawer(c = new Contacts(kit, withNextContacts(true))) {
  const last = new Map<string, Root2>();
  let before: RenderView | null = null;
  return {
    c,
    draw(v: RenderView): Map<string, Held> {
      let held = new Map<string, Held>();
      for (let f = 0; f < 3; f++) {
        // Blended between the two ticks, as the screen draws them.
        const t = (f + 1) / 3, was = new Map((before ?? v).players.map((p) => [p.id, p.pos]));
        const sim = new Map(v.players.map((p) => { const a = was.get(p.id) ?? p.pos; const q = toWorld({ x: a.x + (p.pos.x - a.x) * t, y: a.y + (p.pos.y - a.y) * t }, 0, 0, SIZE, YARD_M); return [p.id, { x: q.x, z: q.z, heading: yawOf(p.facing, 0) }]; }));
        held = c.update(v, DT, new Map([...sim].map(([i, s]) => [i, last.get(i) ?? s])), sim);
        for (const [i, s] of sim) last.set(i, held.get(i)?.root ?? s);
      }
      before = v;
      return held;
    },
  };
}
/** Engaged, then moving together `stepY`/`stepX` yards a tick. */
function moving(stepX: number, stepY: number, ticks = 12) {
  const d = drawer();
  let held = d.draw(view(1, pair(0, 0), [ENGAGE]));
  for (let k = 2; k <= ticks; k++) held = d.draw(view(k, pair((k - 1) * stepX, (k - 1) * stepY)));
  return { d, held };
}
const actions = (h: Map<string, Held>) => [h.get('ol')?.force?.action, h.get('dl')?.force?.action];

describe('lock and drive', () => {
  it('stands locked when still, drives at his pace, and swaps the roles when the defender walks him back', () => {
    expect(actions(moving(0, 0).held)).toEqual(['block_lock', 'block_lock']);
    // 0.04 yd a tick is 0.73 m/s.
    const fwd = moving(0, 0.04).held;
    expect(actions(fwd)).toEqual(['bk_drive', 'bk_driven']);
    expect(fwd.get('ol')!.force!.rate).toBeCloseTo((0.04 * 20 * YARD_M) / 1.2, 1);
    expect(actions(moving(0, -0.04).held)).toEqual(['bk_driven', 'bk_drive']);
    expect(actions(moving(0.04, 0).held)).toEqual(['block_lock', 'block_lock']);
  });
});

describe('shed', () => {
  const shed = (side: -1 | 1) => {
    const d = drawer();
    d.draw(view(1, pair(0, 0), [ENGAGE]));
    for (let k = 2; k <= 10; k++) d.draw(view(k, pair(0, 0)));
    const off = (n: number): P[] => [{ id: 'ol', x: 25, y: 50 }, { id: 'dl', x: 25 + side * 0.08 * n, y: 51.2, action: 'run' }];
    const seen: (string | undefined)[][] = [];
    for (let k = 11; k <= 40; k++) seen.push(actions(d.draw(view(k, off(k - 10), k === 11 ? [{ type: 'shed', rusherId: 'dl', timeMs: 550 }] : []))));
    return { d, seen };
  };
  it('the blocker plays the losing half to one side or the other; the man who beat him is soon his own man', () => {
    const names = [-1, 1].map((s) => {
      const { seen, d } = shed(s as -1 | 1);
      const mine = seen.map((x) => x[0]).find((a) => a?.startsWith('bk_shed_'))!;
      expect(seen.some((x) => x[1] === `bk_shedder_${mine.at(-1)}`)).toBe(true);
      expect(seen.at(-1)).toEqual([undefined, undefined]);
      expect(d.c.playing()).toEqual([]);
      return mine;
    });
    expect(new Set(names)).toEqual(new Set(['bk_shed_l', 'bk_shed_r']));
  });
});

describe('the end of a shed', () => {
  const start = () => {
    const d = drawer();
    d.draw(view(1, pair(0, 0), [ENGAGE]));
    for (let k = 2; k <= 10; k++) d.draw(view(k, pair(0, 0)));
    return d;
  };
  const gone = (k: number, events: object[] = []) => view(k, [{ id: 'ol', x: 25, y: 50 }, { id: 'dl', x: 25 + 0.3 * (k - 10), y: 51.2, action: 'run' }], events);
  it('his root moves under his body, evenly, over the very time his stagger fades out', () => {
    const d = start(), slide: Held[] = [];
    for (let k = 11; k <= 40; k++) {
      const h = d.draw(gone(k, k === 11 ? [{ type: 'shed', rusherId: 'dl', timeMs: 550 }] : [])).get('ol');
      if (h?.fade !== undefined) slide.push(h);
    }
    // Drawn three frames a tick, 60 a second: 0.2 s is 4 ticks, the last of them already handed back.
    expect(slide.length).toBeGreaterThanOrEqual(3);
    for (const h of slide) expect([h.fade, h.speed, h.force]).toEqual([C.shedOutS, 0, null]);
    const steps = slide.slice(1).map((h, i) => Math.hypot(h.root.x - slide[i]!.root.x, h.root.z - slide[i]!.root.z));
    for (const s of steps) expect(s).toBeCloseTo(steps[0]!, 6);
    // The clip leaves his body about a metre off his root (3d_engine's bk_shed): all of it over the fade.
    const whole = (steps[0]! / (3 * DT)) * C.shedOutS;
    expect(whole).toBeGreaterThan(0.8);
    expect(whole).toBeLessThan(1.3);
  });
  it('a blocker who picks up another man mid-stagger is drawn blocking him, without a jump', () => {
    const d = start();
    const three = (k: number, events: object[] = []) => {
      const v = gone(k, events);
      return { ...v, players: [...v.players, { ...v.players[1]!, id: 'd2', pos: { x: 24.6, y: 51.2 }, action: k >= 16 ? 'engaged' : 'run' }] } as RenderView;
    };
    let was: Root2 | undefined, worst = 0;
    for (let k = 11; k <= 28; k++) {
      const h = d.draw(three(k, k === 11 ? [{ type: 'shed', rusherId: 'dl', timeMs: 550 }] : k === 16 ? [{ type: 'engage', blockerId: 'ol', rusherId: 'd2', timeMs: 800 }] : [])).get('ol')!;
      if (was) worst = Math.max(worst, Math.hypot(h.root.x - was.x, h.root.z - was.z));
      was = h.root;
      if (k === 28) expect(h.force?.action).toMatch(/block_lock|bk_drive|bk_driven/);
    }
    expect(d.c.playing().map((r) => [r.aId, r.bId])).toEqual([['ol', 'd2']]);
    expect(worst).toBeLessThan(0.35);
  });
});

describe('a double team', () => {
  // 'o2' comes in on the right of 'ol' at tick 4; `leaves`: the tick 'ol' goes on to the next level.
  const v = (k: number, leaves = 99): RenderView => {
    const events = k === 1 ? [ENGAGE] : k === 4 ? [{ type: 'engage', blockerId: 'o2', rusherId: 'dl', timeMs: 200 }] : [];
    const b = view(k, [{ id: 'ol', x: 25, y: 50 + Math.max(0, k - leaves) * 0.2, action: k >= leaves ? 'run' : 'engaged' }, { id: 'dl', x: 25, y: 51.2 }], events);
    return { ...b, players: [...b.players, { ...b.players[0]!, id: 'o2', pos: { x: 25.7, y: 50.3 }, action: k >= 4 ? 'engaged' : 'run' }] } as RenderView;
  };
  const run = (last: number, leaves = 99) => {
    const d = drawer();
    let held = new Map<string, Held>(), was = new Map<string, Root2>(), worst = 0;
    for (let k = 1; k <= last; k++) {
      held = d.draw(v(k, leaves));
      const now = new Map([...held].map(([id, h]) => [id, h.root]));
      for (const id of ['o2', 'dl']) { const a = was.get(id), b = now.get(id); if (a && b) worst = Math.max(worst, Math.hypot(a.x - b.x, a.z - b.z)); }
      was = now;
    }
    return { d, held, worst };
  };
  it('the second man has his hands on him too: as close as the first, round to his own side, facing him', () => {
    const { held } = run(20), dl = held.get('dl')!.root, o1 = held.get('ol')!.root, o2 = held.get('o2')!.root;
    const far = (p: Root2) => Math.hypot(p.x - dl.x, p.z - dl.z);
    expect(far(o2)).toBeCloseTo(far(o1), 2);
    expect(Math.hypot(o1.x - o2.x, o1.z - o2.z)).toBeGreaterThan(0.55);
    expect(held.get('o2')!.force!.action).toBe(held.get('ol')!.force!.action);
    // He looks along the line to the defender.
    expect(Math.cos(o2.heading - Math.atan2(dl.x - o2.x, dl.z - o2.z))).toBeGreaterThan(0.95);
  });
  it('on a bull rush he is walked back with the first man, no closer and no farther', () => {
    const d = drawer(), bull = (k: number) => { const b = v(k); return { ...b, players: b.players.map((p) => ({ ...p, pos: { x: p.pos.x, y: p.pos.y - 0.04 * k } })) } as RenderView; };
    let held = new Map<string, Held>();
    for (let k = 1; k <= 22; k++) held = d.draw(bull(k));
    expect(['ol', 'o2', 'dl'].map((id) => held.get(id)!.force!.action)).toEqual(['bk_driven', 'bk_driven', 'bk_drive']);
    const at = (id: string) => held.get(id)!.root, far = (id: string) => Math.hypot(at(id).x - at('dl').x, at(id).z - at('dl').z);
    expect(Math.abs(far('o2') - far('ol'))).toBeLessThan(0.15);
  });
  it('comes in on his own side, left or right', () => {
    const side = (x: number) => {
      const d = drawer();
      let held = new Map<string, Held>();
      for (let k = 1; k <= 20; k++) { const b = v(k); held = d.draw({ ...b, players: b.players.map((p) => (p.id === 'o2' ? { ...p, pos: { x, y: 50.3 } } : p)) } as RenderView); }
      const b = held.get('dl')!.root, o = held.get('o2')!.root;
      return Math.sin(Math.atan2(o.x - b.x, o.z - b.z) - b.heading);
    };
    expect(Math.sign(side(25.7))).toBe(-Math.sign(side(24.3)));
    expect(Math.abs(side(25.7))).toBeGreaterThan(Math.sin(C.helpRad[0]) - 0.02);
  });
  it('lets go at the whistle, when he moves on, and when a new play lines up', () => {
    const helping = (d: ReturnType<typeof drawer>) => d.c.playing().some((r) => (r as { stage?: string }).stage === 'help');
    const { d } = run(20);
    expect(helping(d)).toBe(true);
    d.draw({ ...v(21), phase: 'resolved' } as RenderView);
    expect(helping(d)).toBe(false);
    const e = run(20).d, off = v(21);
    e.draw({ ...off, players: off.players.map((p) => (p.id === 'o2' ? { ...p, action: 'run' } : p)) } as RenderView);
    expect(helping(e)).toBe(false);
    const g = run(20).d;
    g.c.reset();
    expect(g.c.playing()).toEqual([]);
  });
  it('left alone with him, neither takes his hands off for a frame', () => {
    const d = drawer();
    for (let k = 1; k <= 24; k++) {
      const h = d.draw(v(k, 14));
      if (k >= 10) for (const id of ['o2', 'dl']) expect(h.get(id)?.force?.action, `${k} ${id}`).toBeDefined();
    }
  });
  it('left alone with him, he takes the block over without a jump', () => {
    const { d, held, worst } = run(30, 14);
    expect(d.c.playing().map((r) => [r.aId, r.bId, r.held])).toEqual([['o2', 'dl', ['o2', 'dl']]]);
    expect(held.get('dl')!.force?.action).toBeDefined();
    expect(worst).toBeLessThan(0.35);
  });
  it('happens on many seeded plays', () => {
    let n = 0;
    for (const views of playViews(1).slice(0, 40)) {
      let help = false;
      drawPlay(views, true, (f) => { help ||= f.playing.some((r) => (r as { stage?: string }).stage === 'help'); });
      if (help) n++;
    }
    expect(n).toBeGreaterThan(10);
  }, 60_000);
});

describe('the whistle', () => {
  const end = (ball: { x: number; y: number }) => {
    const d = drawer(new Contacts(kit, { ...withNextContacts(true), next: { ...withNextContacts(true).next!, blocks: { ...C, pancakeShare: 1 } } }));
    d.draw(view(1, pair(0, 0), [ENGAGE]));
    for (let k = 2; k <= 16; k++) d.draw(view(k, pair(0, (k - 1) * 0.07)));
    const held = d.draw(view(17, pair(0, 15 * 0.07, 'idle'), [], 'resolved', ball));
    return { d, held };
  };
  it('a man driven back far from the ball is pancaked; near it he is not', () => {
    const far = end({ x: 45, y: 70 });
    expect(actions(far.held)).toEqual(['bk_pancake', 'bk_pancaked']);
    expect(far.d.c.endingLeftS()).toBe(0); // it never holds the next play up
    expect(actions(end({ x: 25, y: 52 }).held)).toEqual([undefined, undefined]);
  });
});

describe('seeded plays', () => {
  const plays = playViews(2);
  /** Every block man's drawn root each frame, and what goes wrong. */
  const run = () => {
    // Men let out of a block, until they are back on the sim or something else has them.
    const walking = new Set<string>();
    let dup = 0, pops = 0, frames = 0, ends = 0, cakes = 0, sheds = 0;
    const trace: number[] = [];
    for (const views of plays) {
      const prev = new Map<string, { x: number; z: number; sx: number; sz: number }>(), seen = new Map<string, string>();
      drawPlay(views, true, (f) => {
        frames++;
        const ids = f.playing.flatMap((r) => r.held);
        dup += ids.length - new Set(ids).size;
        for (const r of f.playing) if (r.kind === 'block') {
          const stage = (r as { stage?: string }).stage!, key = r.aId + r.bId;
          if (seen.get(key) !== stage) { if (stage === 'shed') sheds++; if (stage === 'pancake') cakes++; }
          seen.set(key, stage);
        }
        const blockers = new Set(f.playing.filter((r) => r.kind === 'block').flatMap((r) => r.held));
        const others = new Set([...f.playing.filter((r) => r.kind !== 'block').flatMap((r) => r.held)]);
        for (const [id, s] of f.sim) {
          const d = f.drawn.get(id)!, was = prev.get(id);
          prev.set(id, { x: d.x, z: d.z, sx: s.x, sz: s.z });
          if (!was || !(blockers.has(id) || walking.has(id))) continue;
          if (!f.held.has(id) || others.has(id)) walking.delete(id);
          if (others.has(id)) continue;
          trace.push(Math.round(d.x * 100), Math.round(d.z * 100));
          const moved = Math.hypot(d.x - was.x, d.z - was.z);
          if (moved > 0.35 && moved - Math.hypot(s.x - was.sx, s.z - was.sz) > 0.2) pops++;
        }
        for (const id of blockers) walking.add(id);
      });
      if (views.at(-1)!.playType === 'run') ends += seen.size;
    }
    return { dup, pops, frames, ends, cakes, sheds, trace };
  };
  it('nobody is placed twice or pops, pancakes are rare, sheds happen, and the same play draws the same', () => {
    const a = run(), b = run();
    expect(a.dup).toBe(0);
    expect(a.pops).toBe(0);
    expect(a.sheds).toBeGreaterThan(20);
    expect(a.cakes).toBeGreaterThan(0);
    expect(a.cakes / a.ends).toBeLessThan(0.06);
    expect(b).toEqual(a);
  }, 300000);
  it('off is as today: the same with the switch off as with no switch, and no block clip of its own', () => {
    for (const views of playViews(1).slice(0, 40)) {
      const a = new Contacts(kit), b = new Contacts(kit, { ...DEFAULT_CONTACT_PICK, next: undefined });
      const da = drawer(a), db = drawer(b);
      for (const v of views) {
        if (v.phase === 'presnap') continue;
        const x = da.draw(v);
        expect([...x]).toEqual([...db.draw(v)]);
        for (const h of x.values()) expect(h.force?.action.startsWith('bk_') ?? false).toBe(false);
      }
    }
  });
});
