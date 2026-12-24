/**
 * Draws field effects (lane FX): 3d_engine's turf (`createTurfFx`: two draws, fixed buffers) fed by the rules in
 * src/game/next/fx_field.ts from where each man is drawn. The first thing to go when frames run long (`stepFxGuard`).
 */
import type { RenderView, SimEvent } from '../../../../engine/src';
import { createTurfFx, type TurfFx } from '3d_engine/kits/football/turf_fx.js';
import type { FieldLook } from '../../../game/field_look';
import { FIELD_FX, newFxGuard, newFxMemory, stepFieldFx, stepFxGuard, turfColors, type FxMan, type TurfSurface } from '../../../game/next/fx_field';
import { turfMeshes, type TurfMeshes } from './turf_mesh';

/** What the field hands over once a frame is drawn: the men where they are shown, in world metres. */
export interface DrawnField {
  view: Pick<RenderView, 'phase'>;
  men: readonly FxMan[];
  /** Seconds of the drawn play this frame (slowed with it). */
  dtS: number;
}

export class FieldFx {
  private readonly fx: TurfFx;
  private readonly meshes: TurfMeshes;
  private memory = newFxMemory();
  private readonly guard = newFxGuard();
  private lastMs: number | null = null;
  private heard: SimEvent[] = [];
  private linking: Promise<unknown> | null = null;
  private surface: TurfSurface = 'grass';
  /** What the turf has done since it was made, for the tests and the dev handle. */
  readonly count = { cut: 0, stride: 0, land: 0, dents: 0 };

  constructor(scene: { add(o: unknown): void }, private look: FieldLook, private readonly now: () => number = () => performance.now()) {
    this.fx = createTurfFx({ size: FIELD_FX.size });
    this.meshes = turfMeshes(this.fx);
    this.paint();
    scene.add(this.meshes.group);
  }

  /** Link its shaders ahead with `compile` (the renderer's `compileAsync`, for the canvas it will draw to), so the first cut of a snap doesn't stall. A failure only means they link when first drawn. */
  warm(compile: (group: unknown) => Promise<unknown>): void {
    const done = compile(this.meshes.group).catch(() => undefined).then(() => { if (this.linking === done) this.linking = null; });
    this.linking = done;
  }

  /** The engine's events, tick by tick: a slow frame draws several ticks at once, and a tackle can be in any of them. */
  hear(events: readonly SimEvent[]): void {
    if (events.length) this.heard.push(...events);
  }

  /** A new line-up: the men are new; the marks stay on the field. */
  newPlay(): void {
    this.memory = newFxMemory();
    this.heard = [];
  }

  setLook(look: FieldLook): void { this.look = look; this.paint(); }
  setSurface(s: TurfSurface): void {
    if (s === this.surface) return;
    this.surface = s;
    this.paint();
  }
  private paint(): void { this.fx.setSurface(this.surface, turfColors(this.look)); }

  frame(d: DrawnField): void {
    // Only frames of a play count: loading and line-ups are slow for other reasons, with nothing here to save.
    const now = this.now(), playing = d.view.phase !== 'presnap';
    if (playing && this.lastMs !== null) this.fx.setQuality(stepFxGuard(this.guard, now - this.lastMs));
    this.lastMs = playing ? now : null;
    for (const a of stepFieldFx(this.memory, d.men, { dtS: d.dtS, live: d.view.phase === 'live', events: this.heard, surface: this.surface })) {
      this.fx[a.kind](a.x, a.z, a);
      this.count[a.kind]++;
      if (a.dent > 0) this.count.dents++;
    }
    if (d.dtS > 0 && this.heard.length) this.heard = [];
    this.fx.update(d.dtS);
    this.meshes.sync();
  }

  /** The drawing moved (Oklahoma Run's endless field): the marks go with it. */
  shift(dx: number, dz: number): void {
    this.fx.shift(dx, dz);
    this.meshes.sync();
    for (const t of this.memory.men.values()) { t.x += dx; t.z += dz; }
  }

  /** The share of effects drawn now (the frame guard's). */
  get quality(): number { return this.fx.quality; }

  /** Out of the scene now; freed once its shaders have finished linking (three.js keeps polling a material it is linking, and throws if it is gone). */
  dispose(): void {
    this.meshes.group.removeFromParent();
    if (this.linking) void this.linking.then(() => this.meshes.dispose());
    else this.meshes.dispose();
  }
}
