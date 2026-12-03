// Parametric locomotion: a gait cycle generated from the ground speed. Cadence and contact time come from the speed
// (tables below), so the stride length is speed / cadence; the stance foot moves back under the body at exactly the
// ground speed (planted) while the leg reaches it by IK; the swing foot follows a heel-recovery path that rises with
// speed. Pelvis rotation and drop, a counter-rotating chest, arm swing opposite the legs, hip bob (an inverted
// pendulum walking, a spring running) and lean all follow the speed too. Pure: channels for src/motion_author.js.
//
//   const g = gaitCycle('run', 6.5)          // { duration, speed, sample(t) -> channels }
//
// Body space: +x the body's left, +y up, +z forward, metres; angles in degrees (see src/motion_author.js channels).

/** Foot geometry of the library rig (m): ankle height over the turf, ball (toe joint contact) forward of the ankle, heel back of it. */
export const FOOT = { ankle: 0.078, ball: 0.15, heel: 0.055 };

const D2R = Math.PI / 180;
export const lerp = (a, b, k) => a + (b - a) * k;
export const clamp01 = (k) => Math.min(1, Math.max(0, k));
export const smooth = (k) => { k = clamp01(k); return k * k * (3 - 2 * k); };
const frac = (x) => x - Math.floor(x);
/** A value from a speed table [[v, value], ...] (linear between rows, held past the ends). */
export function table(rows, v) {
  if (v <= rows[0][0]) return rows[0][1];
  for (let k = 1; k < rows.length; k++) if (v <= rows[k][0]) { const [a, x] = rows[k - 1], [b, y] = rows[k]; return lerp(x, y, (v - a) / (b - a)); }
  return rows[rows.length - 1][1];
}
/** A curve over 0..1 from [[u, value], ...] with smooth (eased) steps between rows. */
export function curve(rows, u) {
  if (u <= rows[0][0]) return rows[0][1];
  for (let k = 1; k < rows.length; k++) if (u <= rows[k][0]) { const [a, x] = rows[k - 1], [b, y] = rows[k]; return lerp(x, y, smooth((u - a) / (b - a))); }
  return rows[rows.length - 1][1];
}

/**
 * Where the ankle is when the foot is planted at (x, z) (the flat foot's ankle point) with the sole pitched (degrees,
 * + toes up) and yawed: heel up pivots about the ball, toes up about the heel, so the contact point stays put.
 */
export function plantedAnkle(x, z, pitch = 0, yaw = 0, lift = 0) {
  const a = FOOT.ankle, piv = pitch < 0 ? FOOT.ball : -FOOT.heel, p = -pitch * D2R, cy = Math.cos(yaw * D2R), sy = Math.sin(yaw * D2R);
  // offset ankle - pivot in the foot's frame (up, forward), rotated by pitch about the pivot
  const up = a * Math.cos(p) + piv * Math.sin(p), fwd = a * Math.sin(p) - piv * Math.cos(p);
  const fz = piv + fwd; // forward of the flat ankle
  return [x + sy * fz, lift + up, z + cy * fz];
}

/** Locomotion styles: each a set of speed tables (m/s -> value). */
export const GAIT_STYLES = {
  // walk -> jog -> run -> sprint: one style, shaped by speed (walking has no flight phase and strikes with the heel)
  run: {
    dir: 1,
    cadence: [[0.5, 1.5], [1.4, 1.8], [2.2, 2.1], [2.6, 2.6], [3.2, 2.7], [5.5, 2.95], [6.5, 3.2], [8, 3.85], [10, 4.4]], // steps / s
    duty: [[0.5, 0.66], [1.4, 0.6], [2.2, 0.56], [2.6, 0.4], [3.2, 0.36], [5.5, 0.26], [8, 0.215], [10, 0.19]],               // stance share of a cycle
    land: [[0, 0.4], [2.2, 0.4], [2.6, 0.36], [8, 0.33]],      // share of the contact the foot lands ahead of the hips
    width: [[0, 0.105], [2.2, 0.095], [3.2, 0.08], [8, 0.06]], // each foot's line out from the middle (m)
    toeOut: [[0, 7], [3, 5], [8, 3]],
    hips: [[0, 0.975], [1.4, 0.965], [2.2, 0.955], [2.6, 0.95], [3.2, 0.945], [5.5, 0.925], [8, 0.905]],
    bob: [[0, 0.012], [1.4, 0.022], [2.2, 0.024], [2.6, 0.04], [3.2, 0.045], [5.5, 0.04], [8, 0.03]],
    sway: [[0, 0.02], [1.4, 0.022], [2.6, 0.012], [8, 0.008]],
    kick: [[0, 0.17], [1.4, 0.2], [2.2, 0.24], [2.6, 0.3], [3.2, 0.34], [5.5, 0.47], [8, 0.6]],   // ankle height at heel recovery
    knee: [[0, 0.12], [2.2, 0.14], [2.6, 0.22], [5.5, 0.32], [8, 0.42]],                          // ankle height under the driving knee
    reach: [[0, 0.06], [2.6, 0.08], [8, 0.16]],
    landPitch: [[0, 15], [2.2, 12], [2.6, 5], [5.5, 0], [8, -8]],
    offPitch: [[0, -38], [2.6, -42], [8, -52]],
    pelvis: [[0, 2], [3.2, 5], [5.5, 7], [8, 9]], back: [[0, 1], [3.2, 4], [5.5, 6], [8, 8]], spine: [[0, 0], [3.2, 2], [8, 4]],
    yaw: [[0, 5], [3.2, 8], [8, 9]], roll: [[0, 4], [3.2, 4], [8, 3]], counter: [[0, 1.2], [8, 1.5]],
    armFwd: [[0, 2], [2.2, 4], [2.6, 8], [8, 10]], armSwing: [[0, 17], [1.4, 20], [2.2, 24], [2.6, 34], [3.2, 38], [5.5, 52], [8, 64]],
    armOut: [[0, 6], [3, 10], [8, 12]], armIn: [[0, 4], [3, 18], [8, 14]],
    elbow: [[0, 14], [1.4, 18], [2.2, 30], [2.6, 78], [3.2, 82], [8, 84]], elbowSwing: [[0, 6], [2.2, 10], [3.2, 12], [8, 26]],
    grip: [[0, 0.25], [3, 0.55], [8, 0.45]], clav: [[0, 1], [8, 5]],
  },
  // a defensive back's backpedal: low, chest over the toes, short quick steps on the balls of the feet, arms pumping
  pedal: {
    dir: -1,
    cadence: [[0, 2.4], [2.5, 3.4], [4, 4.2]], duty: [[0, 0.5], [2.5, 0.42], [4, 0.36]], land: [[0, 0.42]],
    width: [[0, 0.13]], toeOut: [[0, 4]], hips: [[0, 0.87], [4, 0.85]], bob: [[0, 0.012]], sway: [[0, 0.01]],
    kick: [[0, 0.14], [4, 0.18]], knee: [[0, 0.12], [4, 0.14]], reach: [[0, 0.04]], landPitch: [[0, -12]], offPitch: [[0, -32]], stancePitch: -8,
    pelvis: [[0, 22]], back: [[0, 8]], spine: [[0, 4]], neck: -14, head: -16, yaw: [[0, 4]], roll: [[0, 2]], counter: [[0, 1]],
    armFwd: [[0, 8]], armSwing: [[0, 26]], armOut: [[0, 14]], armIn: [[0, 12]], elbow: [[0, 88]], elbowSwing: [[0, 10]], grip: [[0, 0.4]], clav: [[0, 4]],
  },
  // a quarterback's drop: upright, quick, the ball up at the chest in both hands (motions.js reaches for it)
  drop: {
    dir: -1,
    cadence: [[0, 2.6], [3, 3.5], [5, 4]], duty: [[0, 0.48], [3, 0.4]], land: [[0, 0.4]],
    width: [[0, 0.12]], toeOut: [[0, 8]], hips: [[0, 0.93], [3, 0.92]], bob: [[0, 0.015]], sway: [[0, 0.01]],
    kick: [[0, 0.16], [3, 0.2]], knee: [[0, 0.13]], reach: [[0, 0.05]], landPitch: [[0, -10]], offPitch: [[0, -34]], stancePitch: -6,
    pelvis: [[0, 6]], back: [[0, 3]], spine: [[0, 0]], neck: -4, head: -4, yaw: [[0, 5]], roll: [[0, 2]], counter: [[0, 1.6]],
    armFwd: [[0, 30]], armSwing: [[0, 4]], armOut: [[0, 12]], armIn: [[0, 30]], elbow: [[0, 100]], elbowSwing: [[0, 4]], grip: [[0, 0.5]], clav: [[0, 4]],
  },
  // a lineman holding a block: wide, low, short choppy steps, trunk forward, head up (the hands come up by IK)
  block: {
    dir: 1,
    cadence: [[0, 2.4], [0.5, 2.8], [1.5, 3.2]], duty: [[0, 0.62], [1.5, 0.55]], land: [[0, 0.45]],
    width: [[0, 0.2]], toeOut: [[0, 10]], hips: [[0, 0.84]], bob: [[0, 0.01]], sway: [[0, 0.025]],
    kick: [[0, 0.13]], knee: [[0, 0.12]], reach: [[0, 0.03]], landPitch: [[0, 0]], offPitch: [[0, -26]], stancePitch: 0,
    pelvis: [[0, 26]], back: [[0, 8]], spine: [[0, 2]], neck: -22, head: -18, yaw: [[0, 3]], roll: [[0, 3]], counter: [[0, 1]],
    armFwd: [[0, 55]], armSwing: [[0, 6]], armOut: [[0, 18]], armIn: [[0, 20]], elbow: [[0, 85]], elbowSwing: [[0, 6]], grip: [[0, 0.3]], clav: [[0, 8]],
  },
  // a run block driving a man back: lower, more forward, powerful steps
  drive: {
    dir: 1,
    cadence: [[0, 2.4], [1.5, 3.0], [3, 3.4]], duty: [[0, 0.6], [1.5, 0.52], [3, 0.46]], land: [[0, 0.4]],
    width: [[0, 0.17]], toeOut: [[0, 8]], hips: [[0, 0.82], [3, 0.83]], bob: [[0, 0.015]], sway: [[0, 0.02]],
    kick: [[0, 0.16], [3, 0.2]], knee: [[0, 0.15]], reach: [[0, 0.05]], landPitch: [[0, -4]], offPitch: [[0, -40]], stancePitch: -3,
    pelvis: [[0, 34]], back: [[0, 12]], spine: [[0, 4]], neck: -30, head: -22, yaw: [[0, 4]], roll: [[0, 3]], counter: [[0, 1]],
    armFwd: [[0, 70]], armSwing: [[0, 8]], armOut: [[0, 16]], armIn: [[0, 20]], elbow: [[0, 70]], elbowSwing: [[0, 6]], grip: [[0, 0.3]], clav: [[0, 10]],
  },
  // pass protection's kick-slide: backward, wide, the hips square and low
  set: {
    dir: -1,
    cadence: [[0, 2.2], [1.5, 2.8]], duty: [[0, 0.6], [1.5, 0.55]], land: [[0, 0.45]],
    width: [[0, 0.22]], toeOut: [[0, 12]], hips: [[0, 0.85]], bob: [[0, 0.01]], sway: [[0, 0.03]],
    kick: [[0, 0.12]], knee: [[0, 0.11]], reach: [[0, 0.03]], landPitch: [[0, 0]], offPitch: [[0, -22]], stancePitch: 0,
    pelvis: [[0, 18]], back: [[0, 4]], spine: [[0, 0]], neck: -14, head: -12, yaw: [[0, 2]], roll: [[0, 3]], counter: [[0, 1]],
    armFwd: [[0, 42]], armSwing: [[0, 5]], armOut: [[0, 16]], armIn: [[0, 22]], elbow: [[0, 100]], elbowSwing: [[0, 6]], grip: [[0, 0.25]], clav: [[0, 6]],
  },
};

// acceleration (a carrier's burst): the sprint's numbers, lower and leaning further, arms driving harder
const shift = (rows, d) => rows.map(([v, x]) => [v, x + d]);
GAIT_STYLES.burst = { ...GAIT_STYLES.run, pelvis: shift(GAIT_STYLES.run.pelvis, 10), back: shift(GAIT_STYLES.run.back, 6), hips: shift(GAIT_STYLES.run.hips, -0.035),
  armSwing: shift(GAIT_STYLES.run.armSwing, 8), duty: shift(GAIT_STYLES.run.duty, 0.03), kick: shift(GAIT_STYLES.run.kick, -0.08) };

// a Hermite spline through [[u, [x, y, z]], ...] with end velocities v0, v1 (per unit u); interior tangents Catmull-Rom
function spline(pts, v0, v1, u) {
  let i = 0; while (i < pts.length - 2 && u > pts[i + 1][0]) i++;
  const [ua, pa] = pts[i], [ub, pb] = pts[i + 1], h = ub - ua, s = clamp01((u - ua) / h);
  const tan = (k) => (k === 0 ? v0 : k === pts.length - 1 ? v1 : pts[k + 1][1].map((x, c) => (x - pts[k - 1][1][c]) / (pts[k + 1][0] - pts[k - 1][0])));
  const ta = tan(i), tb = tan(i + 1), s2 = s * s, s3 = s2 * s;
  return pa.map((x, c) => (2 * s3 - 3 * s2 + 1) * x + (s3 - 2 * s2 + s) * h * ta[c] + (-2 * s3 + 3 * s2) * pb[c] + (s3 - s2) * h * tb[c]);
}

/** The gait's numbers at speed v (style: a GAIT_STYLES name or object). */
export function gaitParams(style, v) {
  const S = typeof style === 'string' ? GAIT_STYLES[style] : style, P = { v, dir: S.dir ?? 1 };
  for (const [k, rows] of Object.entries(S)) if (Array.isArray(rows)) P[k] = table(rows, v); else if (k !== 'dir') P[k] = rows;
  P.T = 2 / P.cadence; P.walk = P.duty > 0.5;
  return P;
}

/**
 * One foot at cycle phase p (0..1; the left foot lands at 0, the right at 0.5). -> channels for that side:
 * foot (ankle target), sole [pitch, yaw, weight], ankle (relative, for the swing), stance (0..1 or -1 in the air).
 */
export function footAt(P, side, p) {
  const q = frac(p - (side > 0 ? 0 : 0.5)), d = P.duty, L = P.v * P.T, Lc = L * d, dir = P.dir;
  const x = side * P.width, yaw = side * P.toeOut;
  const zLand = dir * Lc * P.land + (dir < 0 ? 0 : 0.02), zOff = zLand - dir * Lc;
  const stancePitch = (c) => (P.stancePitch != null
    ? curve([[0, P.landPitch], [0.25, P.stancePitch], [0.6, P.stancePitch], [1, P.offPitch]], c)
    : curve([[0, P.landPitch], [P.walk ? 0.14 : 0.2, 0], [P.walk ? 0.55 : 0.42, 0], [P.walk ? 0.82 : 0.75, P.offPitch * 0.35], [1, P.offPitch]], c));
  if (q < d) {
    const c = q / d, z = zLand - dir * Lc * c, pitch = stancePitch(c);
    return { foot: plantedAnkle(x, z, pitch, yaw), sole: [pitch, yaw, 1], ankle: [0, 0], stance: c };
  }
  const u = (q - d) / (1 - d), sw = (1 - d) * P.T; // u: 0..1 through the swing, sw: its length (s)
  const A = plantedAnkle(x, zOff, P.offPitch, yaw), B = plantedAnkle(x, zLand, P.landPitch, yaw);
  const kick = P.kick, kneeY = P.knee, reach = P.reach;
  const mid = dir > 0 ? 0.12 * clamp01((P.v - 1) / 7) : -0.04;
  const pts = [[0, A], [0.3, [x, kick, A[2] * 0.75 + dir * (P.walk ? 0.06 : -0.02)]], [0.62, [x, kneeY + 0.04, mid]], [0.86, [x, B[1] + 0.05 + 0.06 * clamp01((P.v - 2) / 6), B[2] + dir * reach]], [1, B]];
  // leave and arrive moving back with the ground (no pop at the hand-over to the stance)
  const g = -dir * P.v * sw;
  const pos = spline(pts, [0, 0.35 * sw, g * 0.8], [0, -0.25 * sw, g * 0.55], u);
  // the sole through the swing (world pitch): off the toes, hanging down-back under a high heel recovery, level as the
  // knee drives, set for the landing
  const r = clamp01((kick - 0.2) / 0.4), kickPitch = P.offPitch * 0.8 - 45 * r;
  const pitch = curve([[0, P.offPitch], [0.3, kickPitch], [0.62, -12 * r], [0.86, P.landPitch + 6], [1, P.landPitch]], u);
  return { foot: pos, sole: [pitch, yaw, 1], ankle: [0, 0], stance: -1 };
}

/** Every channel of the gait at phase p. */
export function gaitPose(P, p) {
  const L = footAt(P, 1, p), R = footAt(P, -1, p), d = P.duty, tau = 2 * Math.PI;
  // hips: up at mid-stance walking (vaulting over the leg), down at mid-stance running (loading the spring)
  const bobSign = P.walk ? 1 : -1, cyc2 = Math.cos(2 * tau * (p - d / 2));
  const hipsY = P.hips + bobSign * P.bob * cyc2 * (P.walk ? 1 : 1) + (P.walk ? 0 : 0);
  const swayX = P.sway * Math.cos(tau * (p - d / 2));
  // the pelvis turns its swinging hip forward: the left leg reaches forward to land at p = 0
  const c1 = Math.cos(tau * p), s1 = Math.sin(tau * p);
  const yaw = -P.dir * P.yaw * c1, roll = P.roll * Math.cos(tau * (p - d / 2));
  const chestTurn = -yaw * P.counter;
  // arms swing opposite the legs, a touch late
  const armPh = tau * (p - 0.5 - 0.03);
  const swingL = Math.cos(armPh), swingR = -swingL;
  const arm = (sw) => [P.armFwd + P.armSwing * sw * P.dir, P.armOut, P.armIn + 6 * Math.max(0, sw)];
  const elbow = (sw) => [P.elbow - P.elbowSwing * sw * P.dir, 0];
  const lean = P.pelvis + P.back + P.spine;
  return {
    hips: [swayX, hipsY, 0],
    pelvis: [P.pelvis, yaw, roll],
    back: [P.back, chestTurn * 0.3, -roll * 0.5], spine: [P.spine, chestTurn * 0.35, -roll * 0.3], chest: [0.6 * Math.sin(2 * tau * p), chestTurn * 0.35, -roll * 0.2],
    neck: [P.neck ?? -lean * 0.45, -(yaw + chestTurn) * 0.4, 0], head: [P.head ?? -lean * 0.4, -(yaw + chestTurn) * 0.5, roll * 0.3],
    clavL: [P.clav, 4 * swingL], clavR: [P.clav, 4 * swingR],
    armL: arm(swingL), armR: arm(swingR), elbowL: elbow(swingL), elbowR: elbow(swingR), wristL: [8, 0], wristR: [8, 0], gripL: P.grip, gripR: P.grip,
    legL: [15, 0, P.toeOut * 0.6], legR: [15, 0, P.toeOut * 0.6], kneeL: 30, kneeR: 30,
    footL: L.foot, footR: R.foot, soleL: L.sole, soleR: R.sole, ankleL: L.ankle, ankleR: R.ankle,
    toeL: 0, toeR: 0, _stance: [L.stance, R.stance], _s1: s1,
  };
}

/** A looping clip definition for src/motion_author.js bakeClips: one gait cycle at speed v. */
export function gaitCycle(name, style, v, o = {}) {
  const P = gaitParams(style, v);
  return { name, loop: true, duration: P.T, speed: v, sample: (t) => ({ ...gaitPose(P, t / P.T), ...(o.over ? o.over(t / P.T, P) : {}) }), info: { style: typeof style === 'string' ? style : 'custom' } };
}

/**
 * A lateral shuffle (no crossing): the lead foot steps out, the trail foot closes, the feet never meet. side +1 moves to
 * the body's left. -> a looping clip definition.
 */
export function shuffleCycle(name, side, v, o = {}) {
  const T = o.period ?? 0.32, L = v * T, wMin = 0.3;
  // lead foot: swings 0..0.35, planted 0.35..1; trail foot: planted 0.85..0.5 (wrapping), swings 0.5..0.85
  const xLead = wMin + L - 0.5 * L + (0.65 * L - wMin - 0.5 * L) * 0; // landing x of the lead foot (see below)
  const sum = 0.65 * L, lead = (sum + (wMin + 0.5 * L)) / 2, trail = sum - lead; void xLead;
  const foot = (isLead, p) => {
    const land = isLead ? lead : trail, s0 = isLead ? 0 : 0.5, s1 = s0 + 0.35, q = frac(p - s0);
    if (q >= 0.35) { const c = (q - 0.35) / 0.65; return { x: land - L * 0.65 * c, y: 0, w: 1, st: c }; }
    const u = q / 0.35, from = land - 0.65 * L; return { x: lerp(from, land, smooth(u)), y: 0.07 * Math.sin(Math.PI * u), w: u < 0.15 ? 1 - u / 0.15 : u > 0.75 ? (u - 0.75) / 0.25 : 0, st: -1, s1 };
  };
  return {
    name, loop: true, duration: T, speed: v, info: { style: 'shuffle', side },
    sample(t) {
      const p = t / T, a = foot(true, p), b = foot(false, p);
      const [l, r] = side > 0 ? [a, b] : [{ ...b, x: -b.x }, { ...a, x: -a.x }];
      const sx = side > 0 ? 1 : -1;
      const fx = (f, s) => (side > 0 ? f.x : f.x) * 1 + 0 * s;
      const hipsX = 0.02 * Math.sin(2 * Math.PI * p) * sx;
      return {
        hips: [hipsX, 0.86 + 0.01 * Math.cos(4 * Math.PI * p), 0], pelvis: [20, 0, 2 * Math.sin(2 * Math.PI * p) * sx], back: [6, 0, 0], spine: [4, 0, 0], chest: [0, 0, 0],
        neck: [-14, 0, 0], head: [-14, -6 * sx, 0],
        clavL: [6, 4], clavR: [6, 4], armL: [38, 14, 18], armR: [38, 14, 18], elbowL: [92, 0], elbowR: [92, 0], wristL: [10, 0], wristR: [10, 0], gripL: 0.35, gripR: 0.35,
        legL: [20, 12, 8], legR: [20, 12, 8], kneeL: 40, kneeR: 40,
        footL: plantedAnkle(fx(l, 1), 0.02, 0, 8, l.y), footR: plantedAnkle(fx(r, -1), 0.02, 0, -8, r.y),
        soleL: [0, 8, l.w], soleR: [0, -8, r.w], ankleL: [6, 0], ankleR: [6, 0],
      };
    },
  };
}
