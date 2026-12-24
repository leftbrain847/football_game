// Quick steps for a player who turns or slides over his own feet. The motion holds a planted foot where it landed until the
// body has gone too far from it; then it lets go, and the foot used to drag along the grass until its clip lifted it. Here
// it picks up, steps and lands again, one foot at a time. Run it round the motion each frame:
//
//   const steps = createQuickSteps(fig.skeleton, { twoBoneIK });       // src/motion.js; a kit never imports the engine
//   steps.release(); motion.update(dt); steps.step(motion.feet, dt);
//
// release() puts the leg back as the motion left it (see gaze.js): call it every frame, also one that skips step()
// (skip it while a pair of clips holds him: a tackle, a drag).

export const QUICK_STEPS = {
  /** How long a step takes (s), and how high the foot comes up in the middle of it (m). */
  stepS: 0.13, up: 0.09,
  /** How far the toes drop at the top of it (degrees). */
  toeDown: 14,
  /** He steps only on his feet: his hip at least this share of his leg's length over that ankle (1 standing tall, 0.55 in a three-point stance, 0 lying). A foot let go while he is down steps once he is up. */
  upright: 0.5,
  /** A second foot let go waits for the first to be this far (0..1) through its step. */
  apart: 0.6,
  /** With both feet planted, one this far (m) from where his clip has it steps before the motion has to let it go, the further one first. */
  early: 0.17,
  /**
   * The motion's reasons for letting a foot go early (src/motion_layers.js) that are answered with a step, and how long (s)
   * the foot waits first: a runner's back foot goes out of reach just before his stride lifts it anyway.
   */
  reasons: { slip: 0, reach: 0.034 },
  legs: { left: ['LeftUpLeg', 'LeftLeg', 'LeftFoot'], right: ['RightUpLeg', 'RightLeg', 'RightFoot'] },
};

/** How high a foot is, `u` (0..1) through its step (pure): up fast, down soft, 0 at both ends. */
export const stepHeight = (u, cfg = QUICK_STEPS) => (u <= 0 || u >= 1 ? 0 : cfg.up * Math.sin(Math.PI * Math.pow(u, 0.85)));

/** Quick steps for one figure (makeFigure's `skeleton`, on the library rig). A rig without these bones gets one that does nothing. */
export function createQuickSteps(skeleton, { twoBoneIK }, cfg = QUICK_STEPS) {
  const legs = Object.entries(cfg.legs).map(([side, names]) => ({ side, bones: names.map((n) => skeleton.bones.find((b) => b.name === n)), was: null, kept: names.map(() => null), due: false, waitS: 0, u: 1 }));
  if (legs.some((l) => l.bones.some((b) => !b))) return { release() {}, step() {}, stepping: () => false };
  const V = legs[0].bones[0].position.constructor, Q = legs[0].bones[0].quaternion.constructor;
  const hip = new V(), knee = new V(), ankle = new V(), pole = new V(), scale = new V(), side = new V(), turn = new Q(), footQ = new Q(), kneeQ = new Q();
  const M = legs[0].bones[0].matrixWorld.constructor; // the way a foot points in its own frame: the bind pose faces +z
  for (const l of legs) l.ahead = new V(0, 0, 1).applyQuaternion(new Q().setFromRotationMatrix(new M().extractRotation(skeleton.boneInverses[skeleton.bones.indexOf(l.bones[2])])));
  /** Whether he stands on this leg (its bones' places are left in hip, knee and ankle). */
  const stands = (l) => {
    const [up, lo, ft] = l.bones; up.updateWorldMatrix(true, true);
    hip.setFromMatrixPosition(up.matrixWorld); knee.setFromMatrixPosition(lo.matrixWorld); ankle.setFromMatrixPosition(ft.matrixWorld);
    return hip.y - ankle.y >= cfg.upright * (hip.distanceTo(knee) + knee.distanceTo(ankle));
  };
  let ran = true; // step() ran since the last release()
  return {
    release() { if (!ran) for (const l of legs) l.u = 1; ran = false; for (const l of legs) if (l.was) { l.bones.forEach((b, k) => b.quaternion.copy(l.was[k])); l.was = null; } },
    /** Whether that foot is in a step. */
    stepping: (s) => legs.some((l) => l.side === s && l.u < 1),
    /** feet: the motion's own ({ left, right }: `planted`, `at`, `clipPos`, `reason`, `needLift`). A foot that lands is the motion's to plant again. */
    step(feet, dt) {
      ran = true;
      const off = (f) => (f.planted && f.at && f.clipPos ? Math.hypot(f.clipPos.x - f.at[0], f.clipPos.z - f.at[2]) : 0), L = off(feet.left), R = off(feet.right);
      if (feet.left.planted && feet.right.planted && Math.max(L, R) > cfg.early && legs.every((l) => l.u >= 1) && stands(legs[L > R ? 0 : 1])) { const f = L > R ? feet.left : feet.right; f.planted = false; f.needLift = true; Object.assign(legs[L > R ? 0 : 1], { due: true, waitS: 0 }); }
      for (const l of legs) {
        const f = feet[l.side], other = legs[l === legs[0] ? 1 : 0];
        if (f.reason === 'jump') { f.needLift = false; l.due = false; l.u = 1; } // put somewhere else: he stands there, no foot owed a lift
        if (f.reason in cfg.reasons) { l.due = true; l.waitS = cfg.reasons[f.reason]; } else l.waitS -= dt;
        if (f.needLift && !l.due && l.u >= 1) Object.assign(l, { due: true, waitS: 0 }); // let go while step() was skipped
        if (!f.needLift) l.due = false; // his clip lifted it, or he landed somewhere else altogether
        if (l.due && l.waitS <= 0 && l.u >= 1 && (other.u >= 1 || other.u >= cfg.apart) && stands(l)) { l.u = 0; l.due = false; }
        if (l.u >= 1) continue;
        const upright = stands(l); // (finds the leg's places too)
        l.u = Math.min(1, l.u + dt / cfg.stepS);
        // landed: the motion may plant it again, but not if he went down meanwhile: it would only be let go and step again
        if (l.u >= 1) { if (upright) f.needLift = false; else l.due = true; continue; }
        const [up, lo, ft] = l.bones, lift = stepHeight(l.u, cfg);
        l.was = l.bones.map((b, k) => (l.kept[k] ??= new Q()).copy(b.quaternion));
        ft.matrixWorld.decompose(pole, footQ, scale);
        // the knee keeps the side it bends to; the foot its own turn, toes dropped a little
        pole.copy(knee).sub(side.copy(hip).add(ankle).multiplyScalar(0.5));
        if (pole.lengthSq() < 1e-6) pole.copy(l.ahead).applyQuaternion(footQ).setY(0); // a straight leg: the knee goes the way the foot points
        pole.normalize().add(knee);
        side.subVectors(hip, ankle).cross(scale.subVectors(pole, knee)).normalize();
        turn.setFromAxisAngle(side, (cfg.toeDown * Math.PI / 180) * (lift / cfg.up));
        ankle.y += lift;
        twoBoneIK(up, lo, ft, ankle, pole, 1);
        lo.matrixWorld.decompose(hip, kneeQ, scale);
        ft.quaternion.copy(kneeQ.invert().multiply(footQ.premultiply(turn))); ft.updateMatrixWorld(true);
      }
    },
  };
}
