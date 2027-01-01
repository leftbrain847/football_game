/** The held ball on the drawn field (`World.placeBall`), whole plays through the engine, the real kit and `FieldPlay`: handed off, slid with, over the line, thrown away. */
import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createPlay, DEFAULT_GAME_CONFIG, deepMerge, renderView, resolveConfig, step, type PlayerInput, type PlayState, type RenderView } from '../../engine/src';
import { loadEngineKit } from '../../src/client/game/engine_kit';
import type { PlayerKit } from '../../src/client/game/players';
import { FieldPlay } from '../../src/client/game/world';
import { newTeam } from '../../src/teams';

const cfg = resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, { yac: { carrier: { control: 'player' } } }));
let kit: PlayerKit;
beforeAll(async () => {
  vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }));
  const paint: unknown = new Proxy({}, { get: (_t, k) => (k === 'getImageData' || k === 'createImageData' ? (_x: number, _y: number, w = 1, h = 1) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => new Proxy({}, { get: () => () => {} })), set: () => true });
  vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => paint }) });
  kit = await loadEngineKit();
}, 60000);
afterAll(() => { vi.unstubAllGlobals(); });

/** A play's views from the line to its end. */
function views(playId: string, seed: number, press: (s: PlayState) => PlayerInput[], yardsToGoal = 60, c = cfg): RenderView[] {
  let s = step(createPlay(c, { seed, down: 1, distance: 10, yardsToGoal }), [{ type: 'callPlay', playId }], c);
  const out = [renderView(s, c)];
  s = step(s, [{ type: 'snap' }], c);
  for (let k = 0; k < 400; k++) {
    out.push(renderView(s, c));
    if (s.phase === 'resolved') break;
    s = step(s, press(s), c);
  }
  return out;
}

interface Drawn { v: RenderView; ball: any; chest: Map<string, any>; held: Map<string, number> }
/** Drawn at 60 frames a second, and `afterS` past the end. */
function draw(vs: RenderView[], afterS = 1.2): Drawn[] {
  const a = newTeam();
  const f: any = new FieldPlay({ add() {} } as any, kit, [a, { ...a, seed: a.seed + 1 }] as any, ['home', 'away'], { widthYds: 53.3, totalYds: 120 } as any, 0.9144, 10);
  f.setMovement(true);
  f.setPlay(vs[0]!, 0);
  const o = { routes: [], snapMs: vs[1]!.timeMs, dots: [], snappedId: null, aim: null, landing: null, tints: {}, selectedId: null, showTints: false, carrierId: null, camera: { x: 0, y: 5, z: 0 }, lens: { fovDeg: 14, device: 'phone' } };
  const chestOf = new Map<string, any>();
  for (const [id, x] of f.figures) x.fig.root.traverse((b: any) => { if (b.isBone && b.name === 'Spine1') chestOf.set(id, b); });
  const out: Drawn[] = [];
  const frame = (p: RenderView, c: RenderView, al: number): void => {
    f.frame(p, c, al, 1 / 60, o);
    const b = f.ballWorld();
    out.push({ v: c, ball: new THREE.Vector3(b.x, b.y, b.z), chest: new Map([...chestOf].map(([id, bone]) => [id, bone.getWorldPosition(new THREE.Vector3())])), held: new Map([...f.figures].map(([id, x]: any) => [id, x.fig.held?.()?.share ?? 0])) });
  };
  for (let i = 1; i < vs.length; i++) for (const al of [1 / 3, 2 / 3, 1]) frame(vs[i - 1]!, vs[i]!, al);
  const last = vs.at(-1)!;
  for (let k = 0; k < afterS * 60; k++) frame(last, last, 1);
  return out;
}
/** How far the ball moves between frames past what `id`'s chest does, at most (m). */
const hop = (fs: Drawn[], id: string): number => Math.max(0, ...fs.slice(1).map((f, i) => f.ball.clone().sub(fs[i]!.ball).sub(f.chest.get(id).clone().sub(fs[i]!.chest.get(id))).length()));
const lastCarrier = (vs: RenderView[]): string => vs.filter((v) => v.ball.status === 'held').at(-1)!.ball.carrierId!;

describe('the held ball on the field', () => {
  it('a slide: in his arm all the way down and after the whistle', () => {
    let slid = false;
    const vs = views('insideZone', 3, (s) => (s.yac && !slid && s.timeMs > 700 ? ((slid = true), [{ type: 'move', move: 'slide' }]) : []));
    const id = lastCarrier(vs), end = vs.at(-1)!;
    expect(end.phase).toBe('resolved');
    expect(end.ball.carrierId).toBeNull();
    const at = vs.findIndex((v) => v.events.some((e) => e.type === 'move'));
    expect(at).toBeGreaterThan(0);
    const fs = draw(vs).filter((f) => f.v.timeMs >= vs[at]!.timeMs);
    for (const f of fs) expect(f.ball.distanceTo(f.chest.get(id)), `${f.v.timeMs}`).toBeLessThan(0.45);
    expect(hop(fs, id)).toBeLessThan(0.08);
  }, 60000);

  it('over the line untouched: it stays in his arm as he slows down', () => {
    let vs: RenderView[] = [];
    for (let seed = 1; seed < 60; seed++) {
      vs = views('outsideZone', seed, () => [], 4);
      if (vs.at(-1)!.events.some((e) => e.type === 'touchdown') && !vs.at(-1)!.events.some((e) => e.type === 'tackle')) break;
    }
    expect(vs.at(-1)!.events.some((e) => e.type === 'touchdown')).toBe(true);
    const id = lastCarrier(vs), fs = draw(vs).filter((f) => f.v.phase === 'resolved');
    expect(fs.length).toBeGreaterThan(30);
    for (const f of fs) expect(f.ball.distanceTo(f.chest.get(id))).toBeLessThan(0.45);
  }, 60000);

  it('a handoff: it leaves from where he held it and crosses with no jump in it', () => {
    for (const [play, seed] of [['outsideZone', 3], ['outsideZone', 8], ['insideZone', 3]] as const) {
      const vs = views(play, seed, () => []), k = vs.findIndex((v) => v.events.some((e) => e.type === 'handoff'));
      expect(k).toBeGreaterThan(0);
      const fs = draw(vs, 0).filter((f) => f.v.timeMs >= vs[k - 1]!.timeMs && f.v.timeMs <= vs[k + 5]!.timeMs);
      // The snap comes back at about 0.25 m a frame and a wide handoff crosses as fast; nothing goes faster than that.
      fs.slice(1).forEach((f, i) => expect(f.ball.distanceTo(fs[i]!.ball), `${play} ${seed}, ${f.v.timeMs - vs[k]!.timeMs} ms`).toBeLessThan(0.3));
    }
  }, 60000);

  it('an incomplete pass leaves nobody holding it', () => {
    let vs: RenderView[] = [];
    for (let seed = 1; seed < 80; seed++) {
      vs = views('fourVerticals', seed, () => []);
      if (vs.at(-1)!.events.some((e) => e.type === 'incomplete')) break;
    }
    expect(vs.at(-1)!.events.some((e) => e.type === 'incomplete')).toBe(true);
    const end = draw(vs).at(-1)!;
    expect([...end.held.values()].every((h) => h === 0)).toBe(true);
    expect(end.ball.y).toBeLessThan(0.2);
  }, 60000);

  const yours = resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, { qb: { policy: 'player' } } as never));
  it('thrown away, straight from his hands to dead: not left in his arm', () => {
    const vs = views('fourVerticals', 3, (s) => (s.timeMs > 1200 ? [{ type: 'throwAway' }] : []), 60, yours);
    expect(vs.at(-1)!.events.some((e) => e.type === 'incomplete')).toBe(true);
    expect(draw(vs).at(-1)!.ball.y).toBeLessThan(0.2);
  }, 60000);

  it('caught or picked as the play ends: he has it, it does not fall to the turf', () => {
    for (const kind of ['touchdown', 'interception'] as const) {
      let vs: RenderView[] = [], id = '';
      for (let seed = 1; seed < 400 && !id; seed++) {
        vs = views('slants', seed, () => [], 6);
        // The view goes from in the air to dead, with nobody seen to have it.
        const e = vs.at(-1)!.events.find((x) => x.type === kind);
        if (e && vs.at(-2)!.ball.status === 'inFlight') id = e.type === 'touchdown' ? e.scorerId : e.type === 'interception' ? e.defenderId : '';
      }
      expect(id, kind).not.toBe('');
      const end = draw(vs).at(-1)!;
      expect(end.ball.distanceTo(end.chest.get(id)), kind).toBeLessThan(0.6);
    }
  }, 60000);

  it('a fumble lost on the spot is with the man who got it', () => {
    const vs = views('insideZone', 3, () => []), end = vs.at(-1)!, had = lastCarrier(vs), near = end.players.filter((p) => p.side === 'defense').sort((a, b) => Math.hypot(a.pos.x - end.ball.pos.x, a.pos.y - end.ball.pos.y) - Math.hypot(b.pos.x - end.ball.pos.x, b.pos.y - end.ball.pos.y))[0]!;
    vs[vs.length - 1] = { ...end, events: [...end.events.filter((e) => e.type !== 'tackle'), { type: 'fumble', carrierId: had, recoveredById: near.id, timeMs: end.timeMs }] };
    const last = draw(vs).at(-1)!;
    expect(last.held.get(near.id)).toBe(1);
    expect(last.held.get(had)).toBe(0);
  }, 60000);
});
