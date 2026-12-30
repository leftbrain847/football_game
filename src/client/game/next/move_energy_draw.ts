/** The ring that drains at your runner's feet (src/game/next/move_energy.ts): flat on the turf, under his feet and the ball. */
import * as THREE from 'three';
import { MOVE_ENERGY, type EnergyTone, type MoveEnergyLook, type MoveEnergyShown } from '../../../game/next/move_energy';

const SEGMENTS = 48;

export class MoveEnergyRing {
  private readonly track: any;
  private readonly fill: any;
  private readonly colors: Record<EnergyTone, any>;

  constructor(group: any, private readonly liftM: number, look: MoveEnergyLook = MOVE_ENERGY) {
    const make = (color: string, opacity: number, order: number): any => {
      const m = new THREE.Mesh(
        new THREE.RingGeometry(look.ringM[0], look.ringM[1], SEGMENTS).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(color), transparent: true, opacity, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
      );
      m.renderOrder = order;
      m.visible = false;
      group.add(m);
      return m;
    };
    this.track = make(look.colors.track, look.trackOpacity, 4);
    this.fill = make(look.colors.all, look.opacity, 5);
    this.colors = { all: new THREE.Color(look.colors.all), some: new THREE.Color(look.colors.some), none: new THREE.Color(look.colors.none) };
  }

  /** `at`: his feet and the size of a mark there; `near`: the way back from downfield, where what is left stays, so his body never hides it. */
  draw(e: MoveEnergyShown | null, at: { x: number; z: number; size: number } | null, near: { x: number; z: number }): void {
    const on = !!e && !!at;
    this.track.visible = on;
    this.fill.visible = on && e.share > 0;
    if (!e || !at) return;
    const share = Math.min(1, Math.max(0, e.share)), n = Math.ceil(share * SEGMENTS);
    for (const m of [this.track, this.fill]) {
      m.position.set(at.x, this.liftM * 4, at.z);
      m.scale.setScalar(at.size);
    }
    this.fill.geometry.setDrawRange(0, n * 6);
    this.fill.rotation.y = Math.atan2(-near.z, near.x) - (n / SEGMENTS) * Math.PI;
    this.fill.material.color.copy(this.colors[e.tone]);
  }
}
