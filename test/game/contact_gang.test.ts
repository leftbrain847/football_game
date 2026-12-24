/** Lane AN, the placing: `Contacts` with the game's own adapter over a fake kit that has drag, join and pile clips. */
import { describe, expect, it } from 'vitest';
import { renderView, type PlayState, type RenderView, type ResolvedConfig, type SimEvent } from '../../engine/src';
import * as kitModule from '3d_engine/kits/football/contact.js';
import motionsMeta from '../../vendor/3d_engine/kits/football/assets/players/motions.json';
import { toWorld, yawOf } from '../../src/game';
import { DEFAULT_CONTACT_PICK } from '../../src/game/motion_pick';
import { withNextContacts } from '../../src/game/contact_next';
import { isKickRow, replayPlay } from '../../src/league';
import { Contacts, type Held } from '../../src/client/game/contact';
import { kitContact, type NextContactApi } from '../../src/client/game/kit_contact';
import type { ContactExtra, PlayerKit, Root2 } from '../../src/client/game/players';
import { CLIP_SEC } from './move_anim_harness';
import { loggedGames } from './run_precision_measure';

const SIZE = { widthYds: 53.3, totalYds: 120 }, YARD_M = 0.9144, DT = 1 / 60;
const extra = (primary: unknown, side: number): ContactExtra => {
  const b = (primary as { b: Root2 }).b, to = { x: b.x + side, z: b.z + 0.3, heading: b.heading };
  return {
    action: 'join_clip', duration: 1, delay: 0.1, contactAt: 0.3, rest: () => to,
    place: (t, from) => { const k = Math.min(1, t / 0.4); return { x: from.x + (to.x - from.x) * k, z: from.z + (to.z - from.z) * k, heading: to.heading }; },
  };
};
const FAKE: NextContactApi = {
  joinContact: (pc) => extra(pc, 0.6),
  pileContact: (pc) => extra(pc, -0.6),
  pairedContact: ((kind: string, a: Root2, b: Root2, o: object) =>
    kind === 'drag'
      ? { loop: true, duration: 1, contactAt: 0, align: { x: 0, z: -0.8, yaw: 0 }, a: { action: 'drag_a', delay: 0 }, b: { action: 'drag_b', delay: 0 } }
      : kitModule.pairedContact(kind as 'tackle', a, b, o)) as NonNullable<NextContactApi['pairedContact']>,
};
const kit = (api?: NextContactApi) => ({ name: 'fake', contact: kitContact(motionsMeta, CLIP_SEC, api) }) as unknown as PlayerKit;
const on = (api: NextContactApi | undefined = FAKE) => new Contacts(kit(api), withNextContacts(true));

type P = [id: string, x: number, y: number, vx?: number, vy?: number];
const view = (tick: number, ps: P[], events: object[] = [], phase: RenderView['phase'] = 'live'): RenderView => ({
  tick, timeMs: tick * 50, phase, events: events as SimEvent[],
  ball: { status: phase === 'live' ? 'held' : 'dead', carrierId: phase === 'live' ? 'rb' : null, pos: { x: 25, y: 50 }, height: 1 },
  players: ps.map(([id, x, y, vx = 0, vy = 0]) => ({ id, side: id === 'rb' ? 'offense' : 'defense', role: 'LB', pos: { x, y }, vel: { x: vx, y: vy }, facing: Math.PI / 2, action: 'run' })),
}) as unknown as RenderView;

/** Draws views as the world does: three frames a tick, each body shown where it was last drawn. */
function drawer(c: Contacts) {
  const last = new Map<string, Root2>();
  let worst = 0;
  const draw = (v: RenderView, frames = 3) => {
    const out: Map<string, Held>[] = [];
    for (let f = 0; f < frames; f++) {
      const sim = new Map(v.players.map((p) => { const q = toWorld(p.pos, 0, 0, SIZE, YARD_M); return [p.id, { x: q.x, z: q.z, heading: yawOf(p.facing, 0) }]; }));
      const held = c.update(v, DT, new Map([...sim].map(([id, s]) => [id, last.get(id) ?? s])), sim);
      for (const [id, s] of sim) {
        const r = held.get(id)?.root ?? s, was = last.get(id);
        if (was) worst = Math.max(worst, Math.hypot(r.x - was.x, r.z - was.z));
        last.set(id, r);
      }
      const ids = [...c.playing().flatMap((r) => r.held), ...c.dragging().flatMap((d) => [d.holderId, d.carrierId])];
      expect(new Set(ids).size).toBe(ids.length);
      out.push(held);
    }
    return out;
  };
  return { draw, last, worst: () => worst };
}

const wrapEv = { type: 'wrap', tacklerId: 'lb', carrierId: 'rb', holders: 1, timeMs: 50 };
const tackleEv = { type: 'tackle', tacklerId: 'lb', carrierId: 'rb', timeMs: 1000, yards: 3 };
const at = (y: number): P[] => [['rb', 25, y, 0, 3], ['lb', 25.3, y - 1.2, 0, 3], ['s', 26.3, y, -4, 0], ['p', 22.4, y, 6, 0]];

describe('drag', () => {
  const run = (c: Contacts) => {
    const d = drawer(c);
    d.draw(view(1, at(50)));
    let held: Map<string, Held>[] = [];
    for (let k = 2; k < 12; k++) held = d.draw(view(k, at(50 + k * 0.15), k === 2 ? [wrapEv] : []));
    return { d, held };
  };
  it('the holder hangs on by the pair while the carrier stays on the sim', () => {
    const c = on(), { d, held } = run(c);
    expect(c.dragging().map((x) => x.holderId)).toEqual(['lb']);
    const h = held.at(-1)!, car = toWorld({ x: 25, y: 50 + 11 * 0.15 }, 0, 0, SIZE, YARD_M);
    expect(h.get('rb')!.root.x).toBeCloseTo(car.x, 9);
    expect(h.get('rb')!.root.z).toBeCloseTo(car.z, 9);
    expect(h.get('rb')!.force!.action).toBe('drag_b');
    expect(h.get('lb')!.force!.action).toBe('drag_a');
    const r = h.get('lb')!.root;
    expect(Math.hypot(r.x - car.x, r.z - car.z)).toBeCloseTo(0.8, 6);
    expect(d.worst()).toBeLessThan(0.35);
  });
  it('ends at the tackle from where he is drawn, at a broken tackle, and at a bare whistle, with no pop', () => {
    for (const [ev, phase] of [[tackleEv, 'resolved'], [{ type: 'brokenTackle', defenderId: 'lb', timeMs: 600 }, 'live'], [null, 'resolved']] as const) {
      const c = on(), { d } = run(c);
      for (let k = 12; k < 30; k++) d.draw(view(k, at(51.8), k === 12 && ev ? [ev] : [], phase));
      expect(c.dragging()).toEqual([]);
      expect(d.worst()).toBeLessThan(0.35);
    }
  });
  it('a kit with no drag pair draws him as today', () => {
    const none: NextContactApi = { pairedContact: ((kind: string, a: Root2, b: Root2, o: object) => { if (kind === 'drag') throw new Error('no contact pair'); return kitModule.pairedContact(kind as 'tackle', a, b, o); }) as NonNullable<NextContactApi['pairedContact']> };
    const c = on(none), { held } = run(c);
    expect(c.dragging()).toEqual([]);
    expect(held.at(-1)!.get('rb')).toBeUndefined();
  });
});

describe('gang', () => {
  const run = (c: Contacts) => {
    const d = drawer(c);
    d.draw(view(1, at(50)));
    const frames: Map<string, Held>[] = [];
    frames.push(...d.draw(view(2, at(50), [tackleEv], 'resolved'), 150));
    return { d, frames };
  };
  it('a joiner and a pile man are placed by their clips, once each, with no pop, and hold the last frame', () => {
    const c = on(), { d, frames } = run(c);
    expect(c.playing()).toHaveLength(1);
    expect(c.playing()[0]!.held.sort()).toEqual(['lb', 'p', 'rb', 's']);
    expect(frames.at(-1)!.get('s')!.force!.action).toBe('join_clip');
    expect(frames.at(-1)!.get('s')!.root).toEqual(frames.at(-30)!.get('s')!.root);
    expect(d.worst()).toBeLessThan(0.35);
    expect(run(on()).frames).toEqual(frames);
  });
  it('a kit with no join or pile clips keeps them out of the pair', () => {
    const c = on({});
    run(c);
    expect(c.playing()[0]!.held.sort()).toEqual(['lb', 'rb']);
  });
});

describe('off is exactly today, over seeded plays', () => {
  it('a kit with the new clips draws the same frames as one without, wraps and all', () => {
    const wh = loggedGames(1)[0]!;
    let frames = 0;
    for (let i = 0; i < wh.plays.length && i < 60; i++) {
      if (isKickRow(wh.plays[i]!)) continue;
      const st: PlayState[] = [];
      let cfg: ResolvedConfig | null = null;
      replayPlay(wh, i, { each: (s, c) => { st.push(s); cfg = c; } });
      const today = drawer(new Contacts(kit())), off = drawer(new Contacts(kit(FAKE), withNextContacts(false))), dflt = drawer(new Contacts(kit(FAKE), DEFAULT_CONTACT_PICK));
      for (const s of st) {
        const v = renderView(s, cfg!), a = today.draw(v);
        expect(off.draw(v)).toEqual(a);
        expect(dflt.draw(v)).toEqual(a);
        frames += a.length;
      }
    }
    expect(frames).toBeGreaterThan(1000);
  }, 120_000);
});
