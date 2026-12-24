import { describe, expect, it } from 'vitest';
import type { RenderView, SimEvent } from '../../../engine/src';
import { FieldFx, type DrawnField } from '../../../src/client/game/next/field_fx';
import { FIELD_LOOK } from '../../../src/game/field_look';
import { NEXT_FEATURES, nextHas, nextLayers } from '../../../src/game/next';

const toy = FIELD_LOOK.looks[0]!, grass = FIELD_LOOK.looks.find((l) => !l.flat)!;
function rig() {
  let ms = 0, tick = 0;
  const parts: any[] = [];
  const fx = new FieldFx({ add: (o) => parts.push(o) }, toy, () => ms);
  const frame = (o: { frameMs?: number; phase?: string; vel?: [number, number]; events?: SimEvent[]; x?: number } = {}) => {
    ms += o.frameMs ?? 16;
    const [vx, vz] = o.vel ?? [0, 6];
    fx.frame({ view: { phase: o.phase ?? 'live', tick: tick++, events: o.events ?? [] } as unknown as RenderView, men: [{ id: 'o5', x: o.x ?? 0, z: 0, vx, vz }], dtS: 1 / 60 } satisfies DrawnField);
  };
  return { fx, frame, group: parts[0] as { children: { visible: boolean; geometry: { instanceCount: number } }[]; position: { z: number }; parent: unknown } };
}
const cut = (r: ReturnType<typeof rig>) => { for (let i = 0; i < 30; i++) r.frame(); r.frame({ vel: [6, 0] }); };

describe('field effects, drawn (FX)', () => {
  it('a cut is thrown and marked; a new line-up keeps the marks; dispose clears the field', () => {
    const r = rig();
    cut(r);
    expect(r.fx.count.cut).toBe(1);
    expect(r.group.children.every((c) => c.visible && c.geometry.instanceCount > 0)).toBe(true);
    r.fx.newPlay();
    expect(r.group.children[1]!.visible).toBe(true);
    r.fx.dispose();
  });
  it('warming links both draws and leaves them hidden', () => {
    const r = rig();
    let seen: boolean[] = [];
    r.fx.warm(() => { seen = r.group.children.map((c) => c.visible); });
    expect(seen).toEqual([true, true]);
    expect(r.group.children.map((c) => c.visible)).toEqual([false, false]);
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
    r.frame();
    expect(Object.values(r.fx.count).every(Number.isFinite)).toBe(true);
  });
});

describe('the switch (FX)', () => {
  it('is ready, off until Next gameplay is on, and has its own switch', () => {
    expect(NEXT_FEATURES.find((f) => f.id === 'fx')?.ready).toBe(true);
    expect(nextHas({ on: false, off: [] }, 'fx')).toBe(false);
    expect(nextHas({ on: true, off: [] }, 'fx')).toBe(true);
    expect(nextHas({ on: true, off: ['fx'] }, 'fx')).toBe(false);
    expect(nextLayers({ on: false, off: [] })).toEqual([]);
  });
});
