/**
 * The bars over tired men (src/game/next/energy_bar.ts has the rules), drawn in the field's scene: the game, the quick
 * replay and Watch in 3D share them, and the controls, drawn on the page above the field, always lie over them.
 */
import * as THREE from 'three';
import { ENERGY_BAR, placeBars, type BarAt, type EnergyBarConfig, type EnergyShown, type KeepClear } from '../../../game/next/energy_bar';

interface Bar { root: any; fill: any }

export class EnergyBars {
  private readonly geo = new THREE.PlaneGeometry(1, 1);
  private readonly mats: { back: any; track: any; tired: any; low: any };
  private readonly bars: Bar[] = [];
  private readonly at = new THREE.Vector3();

  constructor(private readonly parent: any, private readonly yardM: number, private readonly cfg: EnergyBarConfig = ENERGY_BAR) {
    // Over the men and unlit, so a bar reads the same in any light and is never cut by a shoulder.
    const mat = (color: string) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color), transparent: true, opacity: cfg.opacity, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
    this.mats = { back: mat(cfg.colors.back), track: mat(cfg.colors.track), tired: mat(cfg.colors.tired), low: mat(cfg.colors.low) };
  }

  /** `manAt`: where he is drawn (scene metres) and how tall against an ordinary man; null: not on the field. */
  draw(camera: any, energy: EnergyShown, manAt: (id: string) => { x: number; z: number; tall: number } | null, ball: { x: number; y: number; z: number } | null, w: number, h: number, controls: readonly KeepClear[] = [], opacity = this.cfg.opacity): void {
    const C = this.cfg, v = this.at, want: BarAt[] = [], depth = new Map<string, number>();
    for (const m of Object.values(this.mats)) m.opacity = opacity;
    camera.updateMatrixWorld();
    const toScreen = (): { x: number; y: number } | null => {
      v.project(camera);
      return v.z > 1 ? null : { x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h };
    };
    for (const id in energy) {
      const m = manAt(id);
      if (!m) continue;
      v.set(m.x, C.aboveYds * this.yardM * m.tall, m.z);
      const p = toScreen();
      if (!p) continue;
      depth.set(id, v.z);
      want.push({ id, ...p, energy: energy[id]! });
    }
    const keep = [...controls];
    if (want.length && ball) {
      v.set(ball.x, ball.y, ball.z);
      const p = toScreen();
      if (p) keep.push({ ...p, r: C.ballPx });
    }
    const placed = placeBars(want, keep, C);
    placed.forEach((b, i) => {
      const bar = (this.bars[i] ??= this.make());
      // Back from the screen to the depth he stands at, sized there to so many px.
      bar.root.position.set((b.x / w) * 2 - 1, 1 - (b.y / h) * 2, depth.get(b.id)!).unproject(camera);
      bar.root.quaternion.copy(camera.quaternion);
      v.copy(bar.root.position).applyMatrix4(camera.matrixWorldInverse);
      bar.root.scale.setScalar((2 * -v.z * Math.tan((camera.fov * Math.PI) / 360)) / h);
      const inner = C.widthPx - 2 * C.edgePx, share = Math.min(1, Math.max(0, b.energy));
      bar.fill.visible = share > 0;
      bar.fill.scale.set(Math.max(1e-3, inner * share), C.heightPx - 2 * C.edgePx, 1);
      bar.fill.position.x = (-inner * (1 - share)) / 2;
      bar.fill.material = b.energy < C.lowBelow ? this.mats.low : this.mats.tired;
      bar.root.visible = true;
    });
    for (let i = placed.length; i < this.bars.length; i++) this.bars[i]!.root.visible = false;
  }

  /** None up, until the next `draw`. */
  clear(): void {
    for (const b of this.bars) b.root.visible = false;
  }

  private make(): Bar {
    const C = this.cfg, root = new THREE.Group();
    const part = (mat: any, wide: number, high: number, order: number): any => {
      const m = new THREE.Mesh(this.geo, mat);
      m.scale.set(wide, high, 1);
      m.renderOrder = order;
      m.frustumCulled = false;
      root.add(m);
      return m;
    };
    part(this.mats.back, C.widthPx, C.heightPx, 20);
    part(this.mats.track, C.widthPx - 2 * C.edgePx, C.heightPx - 2 * C.edgePx, 21);
    const fill = part(this.mats.tired, 1, 1, 22);
    this.parent.add(root);
    return { root, fill };
  }
}
