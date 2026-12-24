/**
 * Draws field effects (lane FX): 3d_engine's turf (`createTurfFx`: two draws, fixed buffers) fed by the rules in
 * src/game/next/fx_field.ts from where each man is drawn. The first thing to go when frames run long (`stepFxGuard`).
 */
import type { RenderView } from '../../../../engine/src';
import { createTurfFx, type TurfFx } from '3d_engine/kits/football/turf_fx.js';
import type { FieldLook } from '../../../game/field_look';
import { FIELD_FX, newFxGuard, newFxMemory, stepFieldFx, stepFxGuard, turfColors, type FxMan, type TurfSurface } from '../../../game/next/fx_field';
import { turfMeshes, type TurfMeshes } from './turf_mesh';

/** What the field hands over once a frame is drawn: the men where they are shown, in world metres. */
export interface DrawnField {
  view: RenderView;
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
  private surface: TurfSurface = 'grass';
  /** What the turf has done since it was made, for the tests and the dev handle. */
  readonly count = { cut: 0, stride: 0, land: 0, dents: 0 };

  constructor(scene: { add(o: unknown): void }, private look: FieldLook, private readonly now: () => number = () => performance.now()) {
    this.fx = createTurfFx({ size: FIELD_FX.size });
    this.meshes = turfMeshes(this.fx);
    this.paint();
    scene.add(this.meshes.group);
  }

  /** Link its shaders now, by drawing it once (empty) with `draw`, so the first cut of a snap doesn't stall. */
  warm(draw: () => void): void {
    const parts = this.meshes.group.children as { visible: boolean }[], was = parts.map((p) => p.visible);
    for (const p of parts) p.visible = true;
    try { draw(); } finally { parts.forEach((p, i) => { p.visible = was[i]!; }); }
  }

  /** A new line-up: the men are new; the marks stay on the field. */
  newPlay(): void { this.memory = newFxMemory(); }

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
    for (const a of stepFieldFx(this.memory, d.men, { dtS: d.dtS, live: d.view.phase === 'live', tick: d.view.tick, events: d.view.events, surface: this.surface })) {
      this.fx[a.kind](a.x, a.z, a);
      this.count[a.kind]++;
      if (a.dent > 0) this.count.dents++;
    }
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

  dispose(): void { this.meshes.dispose(); }
}
