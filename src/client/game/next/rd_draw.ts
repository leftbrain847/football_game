/** Reading the play (lane RD), on the turf: a ring closing on a catch dot, chevrons up the lane, an arrowhead at the hitter's feet. */
import * as THREE from 'three';
import { DEFAULT_READ_LOOK, type ReadLook, type ReadsShown } from '../../../game/next/rd';

type Ground = { x: number; z: number };

/** Where things are this frame, world metres. */
export interface ReadPlaces {
  /** A man's feet as drawn, or null. */
  feet: (id: string) => Ground | null;
  /** A receiver's catch dot, or null. */
  dot: (receiverId: string) => Ground | null;
  /** An engine direction (y upfield) as a unit vector on the ground. */
  along: (v: { x: number; y: number }) => Ground;
  /** How much a mark there grows with the camera's distance. */
  grow: (q: Ground) => number;
}

/** An engine direction as a unit vector on the ground, through the view's own yards-to-world (so it turns with the offense). */
export function alongOf(world: (p: { x: number; y: number }) => Ground, v: { x: number; y: number }): Ground {
  const a = world({ x: 0, y: 0 }), b = world(v), x = b.x - a.x, z = b.z - a.z, n = Math.hypot(x, z) || 1;
  return { x: x / n, z: z / n };
}

const mat = (color: string) =>
  new THREE.MeshBasicMaterial({ color: new THREE.Color(color), transparent: true, opacity: 0, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });

/** A flat shape on the ground pointing +z, 1 m long. */
const flat = (pts: [number, number][]) => {
  const s = new THREE.Shape();
  pts.forEach(([x, z], i) => (i ? s.lineTo(x, z) : s.moveTo(x, z)));
  return new THREE.ShapeGeometry(s).rotateX(Math.PI / 2);
};
/** The dark edge is this much bigger than the white face it sits under. */
const EDGE = 1.3;
const CHEVRON: [number, number][] = [[0, 0.5], [0.62, -0.18], [0.62, -0.5], [0, 0.16], [-0.62, -0.5], [-0.62, -0.18]];
/** Long and narrow: from the low camera a wide one turned sideways reads as pointing along its corner. */
const ARROW: [number, number][] = [[0, 1], [0.36, -0.55], [0, -0.28], [-0.36, -0.55]];

export class ReadMarks {
  private readonly ring: any;
  private readonly ringEdge: any;
  private readonly lane: { face: any; edge: any }[];
  private readonly arrow: { face: any; edge: any };

  constructor(group: any, private readonly dotRadiusM: number, private readonly liftM: number, private readonly look: ReadLook = DEFAULT_READ_LOOK) {
    const add = (geo: any, color: string, order: number) => {
      const x = new THREE.Mesh(geo, mat(color));
      x.renderOrder = order;
      x.visible = false;
      group.add(x);
      return x;
    };
    const torus = (extra: number) => new THREE.RingGeometry(1 - extra, 1 + extra, 40).rotateX(-Math.PI / 2);
    const thin = look.late.widthM / 2 / (dotRadiusM * look.late.from);
    this.ringEdge = add(torus(thin * 2), look.edge, 4);
    this.ring = add(torus(thin), look.color, 5);
    const pair = (pts: [number, number][]) => { const geo = flat(pts); return { edge: add(geo, look.edge, 4), face: add(geo, look.color, 5) }; };
    this.lane = look.lane.atYds.map(() => pair(CHEVRON));
    this.arrow = pair(ARROW);
  }

  draw(r: ReadsShown | null, at: ReadPlaces, yardM: number): void {
    const L = this.look, k = r?.opacity ?? 0;
    const dot = r?.late ? at.dot(r.late.receiverId) : null;
    this.ring.visible = this.ringEdge.visible = !!dot;
    if (dot && r?.late) {
      const size = this.dotRadiusM * (L.late.to + (L.late.from - L.late.to) * r.late.left) * at.grow(dot);
      for (const m of [this.ring, this.ringEdge]) {
        m.position.set(dot.x, this.liftM * 4, dot.z);
        m.scale.setScalar(size);
      }
      this.ring.material.opacity = L.opacity * k;
      this.ringEdge.material.opacity = L.edgeOpacity * k;
    }
    const me = r?.lane && r.carrierId ? at.feet(r.carrierId) : null;
    this.lane.forEach((m, i) => {
      const yds = L.lane.atYds[i]!;
      if (!me || !r?.lane || yds > r.lane.yds) return void (m.face.visible = m.edge.visible = false);
      const d = at.along(r.lane.heading), q = { x: me.x + d.x * yds * yardM, z: me.z + d.z * yds * yardM };
      // Fainter the farther up the lane, so it reads as a direction and not as three targets.
      this.place(m, q, d, L.lane.sizeM * Math.min(L.maxGrow, at.grow(q)), k * r.lane.show * (1 - i / (this.lane.length + 1)));
    });
    const him = r?.threat ? at.feet(r.threat.defenderId) : null;
    if (!him || !r?.threat) this.arrow.face.visible = this.arrow.edge.visible = false;
    else {
      const d = at.along(r.threat.toward), [far, near] = L.threat.sizeM;
      // Its tip is one size ahead of its middle: as he closes it shrinks and draws back, so it never points past you.
      const room = Math.max(0, r.threat.yds * yardM - L.threat.clearM);
      const size = Math.min((far + (near - far) * r.threat.near) * Math.min(L.maxGrow, at.grow(him)), room * 0.6), ahead = Math.min(L.threat.aheadM, room - size * EDGE);
      this.place(this.arrow, { x: him.x + d.x * ahead, z: him.z + d.z * ahead }, d, size, k * (L.threat.faint + (1 - L.threat.faint) * r.threat.near));
    }
  }

  private place(m: { face: any; edge: any }, q: Ground, d: Ground, sizeM: number, opacity: number): void {
    for (const x of [m.face, m.edge]) {
      x.position.set(q.x, this.liftM * 4, q.z);
      x.rotation.y = Math.atan2(d.x, d.z);
      x.visible = true;
    }
    m.face.scale.setScalar(sizeM);
    m.edge.scale.setScalar(sizeM * EDGE);
    m.face.material.opacity = this.look.opacity * opacity;
    m.edge.material.opacity = this.look.edgeOpacity * opacity;
  }
}
