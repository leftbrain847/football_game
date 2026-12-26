import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RenderView, SimEvent } from '../../../engine/src';
import { FieldFx, type DrawnField } from '../../../src/client/game/next/field_fx';
import { FIELD_LOOK } from '../../../src/game/field_look';
import { Stage } from '../../../src/client/game/stage';
import { FieldPlay } from '../../../src/client/game/world';
import { newTeam } from '../../../src/teams';
import { DEFAULT_NEXT_SETTINGS, NEXT_FEATURES, nextHas, nextLayers } from '../../../src/game/next';

const toy = FIELD_LOOK.looks[0]!, grass = FIELD_LOOK.looks.find((l) => !l.flat)!;
function rig() {
  let ms = 0;
  const parts: any[] = [];
  const fx = new FieldFx({ add: (o) => parts.push(o) }, toy, () => ms);
  const frame = (o: { frameMs?: number; phase?: string; vel?: [number, number] } = {}) => {
    ms += o.frameMs ?? 16;
    const [vx, vz] = o.vel ?? [0, 6];
    fx.frame({ view: { phase: (o.phase ?? 'live') as RenderView['phase'] }, men: [{ id: 'o5', x: 0, z: 0, vx, vz }], dtS: 1 / 60 } satisfies DrawnField);
  };
  return { fx, frame, group: parts[0] as { children: { visible: boolean; geometry: { instanceCount: number } }[]; position: { z: number }; parent: unknown } };
}
const cut = (r: ReturnType<typeof rig>) => { for (let i = 0; i < 30; i++) r.frame(); r.frame({ vel: [6, 0] }); };

describe('field effects, drawn (FX)', () => {
  it('a cut is thrown and marked; a new line-up keeps the marks', () => {
    const r = rig();
    cut(r);
    expect(r.fx.count.cut).toBe(1);
    expect(r.group.children.every((c) => c.visible && c.geometry.instanceCount > 0)).toBe(true);
    r.fx.newPlay();
    expect(r.group.children[0]!.visible).toBe(true);
  });
  it('warming hands over both draws, and a compile that fails is no error', async () => {
    const r = rig(), seen: unknown[] = [];
    r.fx.warm((g) => { seen.push(g); return Promise.reject(new Error('context lost')); });
    await Promise.resolve();
    expect(seen).toEqual([r.group]);
    expect(r.group.children).toHaveLength(2);
  });
  it('turned off while its shaders are still linking, it leaves the field at once and is freed only after', async () => {
    const r = rig();
    let linked = (): void => {}, freed = 0;
    r.group.children.forEach((m: any) => m.material.addEventListener('dispose', () => freed++));
    const scene = new THREE.Scene();
    scene.add(r.group as any);
    r.fx.warm(() => new Promise<void>((ok) => { linked = ok; }));
    r.fx.dispose();
    expect([scene.children.length, freed]).toEqual([0, 0]);
    linked();
    await new Promise((ok) => setTimeout(ok, 0));
    expect(freed).toBe(2);
  });
  it('a tackle heard in any tick of a slow frame lands once', () => {
    const r = rig();
    for (let i = 0; i < 30; i++) r.frame();
    r.fx.hear([{ type: 'tackle', tacklerId: 'd8', carrierId: 'o5', timeMs: 0, yards: 3 }]);
    r.fx.hear([]);
    for (let i = 0; i < 40; i++) r.frame({ phase: 'resolved' });
    expect(r.fx.count.land).toBe(1);
  });
  it('slow line-ups and loading never turn effects off; slow plays do', () => {
    const r = rig();
    for (let i = 0; i < 100; i++) r.frame({ frameMs: 90, phase: 'presnap' });
    cut(r);
    expect(r.fx.quality).toBe(1);
    for (let i = 0; i < 100; i++) r.frame({ frameMs: 40 });
    expect(r.fx.quality).toBe(0);
  });
  it('the marks move with the drawing, and a look or a surface change is safe mid-play', () => {
    const r = rig();
    cut(r);
    r.fx.shift(0, -20);
    expect(r.group.position.z).toBe(-20);
    r.fx.setLook(grass);
    r.fx.setSurface('snow');
    const before = r.fx.count.cut;
    cut(r);
    expect(r.fx.count.cut).toBe(before + 1);
  });
});

describe('the field holds them (FX)', () => {
  afterEach(() => vi.unstubAllGlobals());
  const field = () => {
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => null }) });
    const kit = { name: 'fake', team: () => ({}), player: () => { const root = new THREE.Group(); return { root, animate() {}, dispose() { root.removeFromParent(); } }; }, disposeTeam() {} } as any;
    const t = newTeam(), scene = new THREE.Scene();
    return { f: new FieldPlay(scene, kit, [t, t], ['home', 'away'], { widthYds: 53, totalYds: 120 }, 1, 10), scene };
  };
  const inScene = (scene: any): number => scene.children.filter((c: any) => c.name === 'turf_fx').length;
  it('nothing is made until asked; off again and dispose take it out and free it', () => {
    const { f, scene } = field();
    expect(f.fx).toBeNull();
    expect(inScene(scene)).toBe(0);
    let freed = 0;
    const on = () => {
      f.setFx((look) => new FieldFx(scene, look));
      scene.children.find((c: any) => c.name === 'turf_fx').children.forEach((m: any) => { m.geometry.addEventListener('dispose', () => freed++); m.material.addEventListener('dispose', () => freed++); });
    };
    on();
    expect(inScene(scene)).toBe(1);
    f.setFx(null);
    expect([inScene(scene), freed]).toEqual([0, 4]);
    on();
    f.dispose();
    expect([inScene(scene), freed]).toEqual([0, 8]);
  });
  it('the endless field moves the marks the way it moves the men', () => {
    const { f, scene } = field();
    f.setFx((look) => new FieldFx(scene, look));
    const at = (y: number): number => (f as any).w({ x: 0, y }).z;
    f.shiftDrawn(20);
    expect(scene.children.find((c: any) => c.name === 'turf_fx').position.z).toBeCloseTo(at(0) - at(20));
  });
});

describe('the stage links shaders ahead (FX)', () => {
  /** A stage without its venue or WebGL: only what `compileAhead` and `dispose` touch. */
  const stage = (post: boolean) => {
    const log: string[] = [];
    let settle: { ok(): void; no(e: Error): void } = { ok() {}, no() {} }, target: unknown = null;
    const renderer = {
      getRenderTarget: () => target, setRenderTarget: (t: unknown) => { target = t; }, dispose: () => log.push('renderer gone'),
      compileAsync: () => { log.push(target ? 'for a target' : 'for the canvas'); return new Promise<void>((ok, no) => { settle = { ok, no }; }); },
    };
    const part = { dispose() {} }, s: any = Object.assign(Object.create(Stage.prototype), { renderer, post, linking: new Set(), warmTarget: null, light: part, built: { field: part, stadium: part }, composer: null });
    return { s: s as Stage, log, target: () => target, settle: () => settle };
  };
  const turn = () => new Promise((ok) => setTimeout(ok, 0));
  it('for the canvas on a phone, for the finished frame on a desktop, and puts the target back', () => {
    for (const post of [false, true]) {
      const t = stage(post);
      void t.s.compileAhead({});
      expect(t.log).toEqual([post ? 'for a target' : 'for the canvas']);
      expect(t.target()).toBeNull();
    }
  });
  it('leaving the screen mid-link keeps the renderer until the link ends, well or badly; otherwise it goes at once', async () => {
    for (const end of ['ok', 'no'] as const) {
      const t = stage(false);
      t.s.compileAhead({}).catch(() => undefined);
      t.s.dispose();
      expect(t.log).not.toContain('renderer gone');
      if (end === 'ok') t.settle().ok();
      else t.settle().no(new Error('context lost'));
      await turn();
      expect(t.log).toContain('renderer gone');
    }
    const idle = stage(false);
    idle.s.dispose();
    expect(idle.log).toEqual(['renderer gone']);
  });
});

describe('the switch (FX)', () => {
  it('is ready, on by default, off with Next gameplay off, and has its own switch', () => {
    const on = { next: { fx: { enabled: true } } }, off = { next: { fx: { enabled: false } } };
    expect(NEXT_FEATURES.find((f) => f.id === 'fx')?.ready).toBe(true);
    expect(nextHas(DEFAULT_NEXT_SETTINGS, 'fx')).toBe(true);
    expect(nextHas({ on: false, off: [] }, 'fx')).toBe(false);
    expect(nextHas({ on: true, off: [] }, 'fx')).toBe(true);
    expect(nextHas({ on: true, off: ['fx'] }, 'fx')).toBe(false);
    expect(nextLayers(DEFAULT_NEXT_SETTINGS)).toContainEqual(on);
    // Not in force, its layer switches it off (a league game's config comes with every feature on); nothing is switched on.
    for (const s of [{ on: true, off: ['fx'] }, { on: false, off: [] }]) {
      expect(nextLayers(s)).toContainEqual(off);
      expect(nextLayers(s)).not.toContainEqual(on);
    }
    expect(JSON.stringify(nextLayers({ on: false, off: [] }))).not.toContain('"enabled":true');
  });
});
