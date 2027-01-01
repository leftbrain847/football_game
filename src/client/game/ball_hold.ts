/**
 * The carried ball, the forearm and the hand as one piece, held to the ribs. Each frame, after the motion: the ball goes
 * against the drawn trunk (pushed out of the jersey until at most `sinkM` of it is inside), the arm is bent round it so
 * the forearm lies along it and the hand closes over its nose, and the caller draws the ball where this says. So it
 * leans, falls and slides with him. `release()` before the motion's next update puts the arms back as it left them.
 * Nothing here knows the game: it is meant to move to 3d_engine.
 */
import * as THREE from 'three';

type V3 = readonly [number, number, number];

export interface BallHoldConfig {
  /** The ball's middle in the left arm, on the rest pose of a neutral body (m; +x his left, +z ahead, from the chest bone). */
  at: V3;
  /** Between the arms: how far ahead of the chest bone it passes, and how high. */
  cross: V3;
  /** The way it is pushed out of a bigger trunk. */
  out: V3;
  /** The way a knee or a thigh that comes up under it lifts it. */
  lift: V3;
  /** From the ball to the forearm, on the rest pose: under it and outside it. */
  under: V3;
  /** The way the forearm runs before the elbow is known: ahead, up and in. */
  along: V3;
  /** Forearm's middle line from the ball's skin (m), and the wrist ahead of the ball's middle (m). */
  forearmM: number;
  wristM: number;
  /** The same for a smaller man: this much further ahead per unit of size under 1 (the ball doesn't shrink with his hand). */
  smallM: number;
  /** His upper arm's own thickness from its middle line, kept off the ball, m. */
  upperM: number;
  /** Where the elbow points, on the rest pose. */
  pole: V3;
  /** How far the hand turns in over the nose (degrees). */
  curlDeg: number;
  /** How far the fingers close from open (degrees about each finger bone's own axes, his left hand's; the right mirrors). */
  grip: { base: V3; tip: V3 };
  /** The most of the ball inside him, m (half an inch is 0.0127). */
  sinkM: number;
  /** His legs are watched only while a knee is this near the ball, m. */
  kneeM: number;
  /** One point of his skin is watched in each cell this size, m. */
  cellM: number;
  /** Rounds of fitting the arm to the ball and the ball to the trunk, a frame. */
  rounds: number;
}

export const BALL_HOLD: BallHoldConfig = {
  at: [0.15, -0.13, 0.2],
  cross: [0, -0.15, 0.27],
  out: [0.6, 0, 0.8],
  lift: [0.1, 0.8, 0.6],
  under: [0.62, -0.75, 0.1],
  along: [-0.28, 0.1, 0.95],
  forearmM: 0.03,
  wristM: 0.1,
  smallM: 0.2,
  upperM: 0.055,
  pole: [0.55, -0.6, -0.55],
  curlDeg: 32,
  grip: { base: [8, -4, 15], tip: [24, 8, 11] },
  sinkM: 0.005,
  kneeM: 0.5,
  cellM: 0.03,
  rounds: 6,
};

/** Bones the trunk's skin hangs on; the arms' own skin is not something the ball is kept out of. */
const TRUNK = /^(Hips|LowerBack|Spine1?)$/, LEGS = /Leg$/;
const ARMS = { left: ['LeftArm', 'LeftForeArm', 'LeftHand'], right: ['RightArm', 'RightForeArm', 'RightHand'] } as const;
type Side = keyof typeof ARMS;

export interface HeldBall { at: any; quat: any }

export interface BallHold {
  /** The arms as the motion left them. Call every frame before it updates. */
  release(): void;
  /**
   * Hold it. `side`: +1 his left arm … −1 his right, between them as it crosses. `weight`: how much the arms take the
   * hold's pose (0 the clip's). `ball`: its size, m. Null: this rig has no such arms.
   */
  hold(side: number, weight: number, ball: { radiusM: number; halfLengthM: number }): HeldBall | null;
}

export function createBallHold(o: { skeleton: any; meshes: () => any[]; twoBoneIK: (u: any, l: any, e: any, target: any, pole: any, w?: number) => void }, c: BallHoldConfig = BALL_HOLD): BallHold {
  const bones: any[] = o.skeleton?.bones ?? [], find = (n: string) => bones.find((b) => b.name === n);
  const chest = find('Spine1'), shins = ['LeftLeg', 'RightLeg'].map(find).filter(Boolean);
  const arms = Object.fromEntries((Object.keys(ARMS) as Side[]).map((s) => [s, ARMS[s].map(find)])) as Record<Side, any[]>;
  if (!chest || arms.left.some((b) => !b) || arms.right.some((b) => !b)) return { release() {}, hold: () => null };
  const chestInv = o.skeleton.boneInverses[bones.indexOf(chest)] as any, chestBind = new THREE.Vector3().setFromMatrixPosition(chestInv.clone().invert());
  /** How each hand sits on its bone: the way its fingers run and the way its palm faces, in the bone's own frame. */
  const handOf = (s: Side) => {
    const inv = o.skeleton.boneInverses[bones.indexOf(arms[s][2])] as any, turn = new THREE.Matrix4().extractRotation(inv);
    const bind = new THREE.Matrix4().copy(inv).invert(), along = new THREE.Vector3().setFromMatrixColumn(bind, 1).normalize();
    const palm = new THREE.Vector3(s === 'left' ? -1 : 1, 0, 0).addScaledVector(along, s === 'left' ? along.x : -along.x).normalize();
    const f = new THREE.Matrix4().makeBasis(along.clone(), palm.clone(), along.clone().cross(palm));
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().multiplyMatrices(turn, f)).invert();
  };
  const hands = { left: handOf('left'), right: handOf('right') };
  const restOf = (b: any): any => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(new THREE.Matrix4().multiplyMatrices(o.skeleton.boneInverses[bones.indexOf(b.parent)], o.skeleton.boneInverses[bones.indexOf(b)].clone().invert())));
  /** Each hand's finger bones, round the ball (a clip's fist would close through it). */
  const fingers = Object.fromEntries((Object.keys(ARMS) as Side[]).map((s) => [s, bones.flatMap((b) => {
    let up = b.parent;
    while (up && up !== arms[s][2]) up = up.parent;
    if (!up) return [];
    const g = /FingerBase/.test(b.name) ? c.grip.base : /Finger/.test(b.name) ? c.grip.tip : null, open = restOf(b), m = (s === 'left' ? 1 : -1) * (Math.PI / 180);
    return [{ b, open: g ? open.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler((g[0] * Math.PI) / 180, g[1] * m, g[2] * m))) : open }];
  })])) as Record<Side, { b: any; open: any }[]>;
  const kept = (Object.keys(ARMS) as Side[]).flatMap((side) => [...arms[side], ...fingers[side].map((f) => f.b)].map((b) => ({ b, side, q: new THREE.Quaternion() })));
  /** The arm as modelled: the hold starts from it, so the forearm lies on the ball the same way whatever the clip's arm was doing. */
  const rest = { left: arms.left.map(restOf), right: arms.right.map(restOf) };
  let changed = false;

  /** His skin that can meet the ball, a point a cell, on each mesh drawn: the trunk's front, and the legs' (a knee coming up). */
  const watched = new WeakMap<object, { i: number; leg: boolean; x: number }[]>();
  const pointsOf = (m: any): { i: number; leg: boolean; x: number }[] => {
    let got = watched.get(m.geometry);
    if (got) return got;
    const P = m.geometry.attributes.position, si = m.geometry.attributes.skinIndex, sw = m.geometry.attributes.skinWeight;
    const names: string[] = m.skeleton.bones.map((b: any) => b.name), trunk = names.map((n) => TRUNK.test(n)), legs = names.map((n) => LEGS.test(n));
    const read = [(a: any, i: number) => a.getX(i), (a: any, i: number) => a.getY(i), (a: any, i: number) => a.getZ(i), (a: any, i: number) => a.getW(i)];
    const cells = new Map<string, { i: number; leg: boolean; x: number; r: number }>();
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
      if (z < -0.06 || y > chestBind.y + 0.12) continue;
      let t = 0, l = 0;
      for (const r of read) { const b = r(si, i), w = r(sw, i); if (trunk[b]) t += w; else if (legs[b]) l += w; }
      if (t + l < 0.6) continue;
      const leg = l > t, cell = c.cellM, key = `${leg}|${Math.round(x / cell)}|${Math.round(y / cell)}|${Math.round(z / cell)}`, r = Math.abs(x) * c.out[0] + z * c.out[2], was = cells.get(key);
      if (!was || r > was.r) cells.set(key, { i, leg, x, r });
    }
    got = [...cells.values()];
    watched.set(m.geometry, got);
    return got;
  };

  const M = new THREE.Matrix4(), turn = new THREE.Quaternion(), basis = new THREE.Matrix4(), inv = new THREE.Quaternion(), inv2 = new THREE.Quaternion();
  const at = new THREE.Vector3(), out = new THREE.Vector3(), p = new THREE.Vector3(), S = new THREE.Vector3(), E = new THREE.Vector3(), W = new THREE.Vector3();
  const along = new THREE.Vector3(), under = new THREE.Vector3(), pole = new THREE.Vector3(), axis = new THREE.Vector3(), off = new THREE.Vector3();
  const lift = new THREE.Vector3(), skin: { v: any; leg: boolean }[] = [];
  let skins = 0;
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const dir = (v: V3, x: number, to: any) => to.set(v[0] * x, v[1], v[2]).applyQuaternion(turn).normalize();

  /** Where each bone has taken the skin this frame, worked out once (three's own `getVertexPosition` does it again for every point). */
  const pose = new Map<number, any>(), poseOf: any[] = [];
  const bone = (b: number): any => {
    let at = pose.get(b);
    if (!at) pose.set(b, (at = (poseOf[b] ??= new THREE.Matrix4()).multiplyMatrices(bones[b].matrixWorld, o.skeleton.boneInverses[b])));
    return at;
  };
  const skinned = (m: any, i: number, to: any): void => {
    const g = m.geometry.attributes, si = g.skinIndex, sw = g.skinWeight;
    p.fromBufferAttribute(g.position, i);
    to.set(0, 0, 0);
    for (let k = 0; k < 4; k++) {
      const w = k === 0 ? sw.getX(i) : k === 1 ? sw.getY(i) : k === 2 ? sw.getZ(i) : sw.getW(i);
      if (w > 0) to.addScaledVector(off.copy(p).applyMatrix4(bone(k === 0 ? si.getX(i) : k === 1 ? si.getY(i) : k === 2 ? si.getZ(i) : si.getW(i))), w);
    }
  };

  /** Push the ball off his skin until none of it is more than `sinkM` into the ball: out from the trunk, up off a leg. */
  const clear = (ball: { radiusM: number; halfLengthM: number }): void => {
    const R = ball.radiusM, L = ball.halfLengthM;
    for (let round = 0; round < 5; round++) {
      let most = 0, up = 0;
      for (let i = 0; i < skins; i++) {
        off.subVectors(skin[i]!.v, at);
        const len = off.length();
        if (len >= L) continue;
        const a = off.dot(axis), q = Math.sqrt(Math.max(0, len * len - a * a) / (R * R) + (a * a) / (L * L));
        if (q >= 1) continue;
        // How far this point is under the ball's skin, less what is let in.
        const deep = len * (1 / Math.max(q, 1e-3) - 1) - c.sinkM;
        if (skin[i]!.leg) up = Math.max(up, deep);
        else most = Math.max(most, deep);
      }
      if (most <= 1e-4 && up <= 1e-4) return;
      if (most > 0) at.addScaledVector(out, most);
      if (up > 0) at.addScaledVector(lift, up);
    }
  };

  return {
    release() {
      if (!changed) return;
      for (const k of kept) k.b.quaternion.copy(k.q);
      changed = false;
    },
    hold(side, weight, ball) {
      chest.updateWorldMatrix(true, false);
      M.multiplyMatrices(chest.matrixWorld, chestInv);
      M.decompose(p, turn, off);
      const k = off.y, cross = 1 - Math.abs(side);
      at.set(side * c.at[0], lerp(c.at[1], c.cross[1], cross), lerp(c.at[2], c.cross[2], cross)).add(chestBind).applyMatrix4(M);
      out.set(side * c.out[0], c.out[1], c.out[2]).normalize().applyQuaternion(turn);
      lift.set(side * c.lift[0], c.lift[1], c.lift[2]).normalize().applyQuaternion(turn);
      skins = 0;
      pose.clear();
      const reach = 0.26 * Math.max(1, k), knees = shins.some((b) => off.setFromMatrixPosition(b.matrixWorld).distanceTo(at) < c.kneeM * k);
      for (const m of o.meshes()) {
        for (const w of pointsOf(m)) {
          // The other side of his trunk can't meet it.
          if (w.leg ? !knees : w.x * side < -0.05) continue;
          const s = (skin[skins] ??= { v: new THREE.Vector3(), leg: false });
          s.leg = w.leg;
          skinned(m, w.i, s.v);
          if (s.v.distanceToSquared(at) < reach * reach) skins++;
        }
      }
      // The arm it is in shapes it; the other only reaches while it crosses.
      const main: Side = side >= 0 ? 'left' : 'right';
      const D = ball.radiusM + c.forearmM * k;
      const fit = (s: Side): void => {
        const sx = s === 'left' ? 1 : -1, [u, l, e] = arms[s];
        S.setFromMatrixPosition(u.matrixWorld);
        const l1 = S.distanceTo(p.setFromMatrixPosition(l.matrixWorld)), l2 = p.distanceTo(off.setFromMatrixPosition(e.matrixWorld));
        dir(c.along, sx, along);
        dir(c.pole, sx, pole);
        for (let r = 0; r < c.rounds; r++) {
          dir(c.under, sx, under).addScaledVector(along, -under.dot(along)).normalize();
          if (s === main) { axis.copy(along); clear(ball); }
          W.copy(at).addScaledVector(under, D).addScaledVector(along, c.wristM * k + c.smallM * Math.max(0, 1 - k));
          // The elbow: on the circle both bones reach, on the pole's side.
          off.subVectors(W, S);
          const d = Math.min(l1 + l2 - 1e-4, Math.max(Math.abs(l1 - l2) + 1e-4, off.length()));
          off.normalize();
          const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
          E.copy(pole).addScaledVector(off, -pole.dot(off)).normalize().multiplyScalar(h).addScaledVector(off, a).add(S);
          along.subVectors(W, E).normalize();
          if (s !== main || r === c.rounds - 1) continue;
          // Squeezed up against his own upper arm (stooping), it goes ahead of it.
          p.subVectors(E, S);
          const t = Math.min(1, Math.max(0, off.subVectors(at, S).dot(p) / p.lengthSq()));
          off.subVectors(at, p.multiplyScalar(t).add(S));
          const near = off.length(), a1 = off.dot(axis) / Math.max(near, 1e-6), skinM = 1 / Math.sqrt((1 - a1 * a1) / (ball.radiusM * ball.radiusM) + (a1 * a1) / (ball.halfLengthM * ball.halfLengthM));
          const deep = skinM + c.upperM * k - near;
          if (deep > 0) at.addScaledVector(off, deep / Math.max(near, 1e-6));
        }
      };
      const place = (s: Side, w: number): void => {
        if (w <= 0) return;
        const [u, l, e] = arms[s];
        if (!changed) { for (const q of kept) q.q.copy(q.b.quaternion); changed = true; }
        arms[s].forEach((b, i) => b.quaternion.copy(rest[s][i]));
        o.twoBoneIK(u, l, e, W, p.copy(E).addScaledVector(off.subVectors(E, S), 1), 1);
        // The hand turns in over the nose, its palm on the ball.
        const a = (c.curlDeg * Math.PI) / 180;
        const point = off.copy(along).multiplyScalar(Math.cos(a)).addScaledVector(under, -Math.sin(a)).normalize();
        const palm = p.copy(under).multiplyScalar(-Math.cos(a)).addScaledVector(along, -Math.sin(a)).normalize();
        basis.makeBasis(point, palm, E.crossVectors(point, palm));
        l.matrixWorld.decompose(S, inv, W);
        e.quaternion.copy(inv.invert()).multiply(inv2.setFromRotationMatrix(basis)).multiply(hands[s]);
        for (const f of fingers[s]) f.b.quaternion.copy(f.open);
        // Part of the way there: between the clip's arm and this one.
        if (w < 1) for (const x of kept) if (x.side === s) x.b.quaternion.copy(inv.copy(x.q).slerp(x.b.quaternion, w));
        u.updateMatrixWorld(true);
      };
      chest.updateWorldMatrix(false, true);
      fit(main);
      const quat = new THREE.Quaternion().setFromUnitVectors(p.set(0, 0, 1), axis);
      place(main, weight);
      const other: Side = main === 'left' ? 'right' : 'left';
      if (cross > 0) { fit(other); place(other, weight * cross); }
      return { at: at.clone(), quat };
    },
  };
}
