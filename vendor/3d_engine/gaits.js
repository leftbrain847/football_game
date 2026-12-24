// Gaits: walking to sprinting for anyone, generated from how people move instead of a football player's captures
// (src/locomotion.js). One cycle at a speed is built from published gait numbers: step rate, contact time and joint
// angles (Winter, "Biomechanics and Motor Control of Human Movement"; Novacheck 1998, "The biomechanics of running").
//
//   const lib2 = withGaits(lib, figure.skeleton)       // lib: any motion library; bakes at runtime
//   setAction(m, 'move', { speed })                    // stand still at 0, then walk, brisk walk, jog, run, sprint by speed
//   setAction(m, 'march', { speed: 1.7 })              // a style of walking: src/gait_styles.js
//
// How a cycle is made (pure, no three.js):
//   - a planted foot stays where it is on the ground: heel down, flat, up on the ball, off the toes;
//   - running, the hips fall and rise as a weight does: a ballistic hop between contacts, a spring while a foot is down;
//     walking, the hips ride over the standing leg, at the height that gives its knee the bend a walker's has;
//   - the free leg swings in joint angles (thigh and knee), leaving and joining the ground without a jolt;
//   - pelvis and chest turn against each other, the arms swing from the shoulder against the legs, the head stays level.
// Body space: +x the body's left, +y up, +z forward, metres; angles in degrees (src/motion_author.js channels).
import { keyedClip } from './motion_author.js';
import { bakeInto, poserFor } from './motion_bake.js';

const D2R = Math.PI / 180, TAU = 2 * Math.PI;
const frac = (x) => x - Math.floor(x), lerp = (a, b, k) => a + (b - a) * k, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), ease = (k) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
/** A value from a table [[speed, value], ...] (linear between rows, held past the ends). */
const at = (rows, v) => { if (!Array.isArray(rows)) return rows; if (v <= rows[0][0]) return rows[0][1]; for (let k = 1; k < rows.length; k++) if (v <= rows[k][0]) return lerp(rows[k - 1][1], rows[k][1], (v - rows[k - 1][0]) / (rows[k][0] - rows[k - 1][0])); return rows[rows.length - 1][1]; };
/** A smooth curve through [[u, value], ...] that eases at every row. */
const curve = (rows, u) => { if (u <= rows[0][0]) return rows[0][1]; for (let k = 1; k < rows.length; k++) if (u <= rows[k][0]) return lerp(rows[k - 1][1], rows[k][1], ease((u - rows[k - 1][0]) / (rows[k][0] - rows[k - 1][0]))); return rows[rows.length - 1][1]; };
/** Hermite through [[u, value], ...] with set slopes at the ends (per unit u), Catmull-Rom inside, flat at a turning point. */
function hermite(rows, s0, s1, u) {
  let i = 0; while (i < rows.length - 2 && u > rows[i + 1][0]) i++;
  const d = (k) => (rows[k + 1][1] - rows[k][1]) / (rows[k + 1][0] - rows[k][0]);
  const tan = (k) => { if (k === 0) return s0; if (k === rows.length - 1) return s1; const a = d(k - 1), b = d(k); if (a * b <= 0) return 0; const h0 = rows[k][0] - rows[k - 1][0], h1 = rows[k + 1][0] - rows[k][0]; return (3 * (h0 + h1)) / ((2 * h1 + h0) / a + (h1 + 2 * h0) / b); };
  const h = rows[i + 1][0] - rows[i][0], s = clamp((u - rows[i][0]) / h, 0, 1), s2 = s * s, s3 = s2 * s;
  return (2 * s3 - 3 * s2 + 1) * rows[i][1] + (s3 - 2 * s2 + s) * h * tan(i) + (-2 * s3 + 3 * s2) * rows[i + 1][1] + (s3 - s2) * h * tan(i + 1);
}

/** The numbers of an ordinary person's gait by speed (m/s). A style changes some of them. Below `run` he walks, from it on he runs. */
export const GAIT = {
  run: 2.3, g: 9.81,
  /** Steps a second, and the share of a cycle a foot is down. */
  cadence: [[0.4, 1.15], [0.8, 1.5], [1.4, 1.87], [2.0, 2.2], [2.29, 2.36], [2.3, 2.6], [3.2, 2.72], [4.6, 2.9], [6, 3.3], [8, 4.1], [9.5, 4.5]],
  duty: [[0.4, 0.7], [0.8, 0.66], [1.4, 0.62], [2.0, 0.58], [2.29, 0.565], [2.3, 0.35], [2.7, 0.325], [3.8, 0.265], [5.2, 0.225], [6, 0.21], [8, 0.19], [9.5, 0.18]],
  /** Share of the contact spent in front of the hips; each foot's line out from the middle (m); toes turned out. */
  ahead: [[0.4, 0.43], [1.4, 0.42], [2.29, 0.42], [2.3, 0.3], [3.8, 0.27], [5.2, 0.27], [8, 0.3]],
  width: [[0.4, 0.09], [1.4, 0.078], [2.3, 0.055], [4.6, 0.045], [8, 0.035]],
  toeOut: [[0.4, 8], [1.4, 7], [3, 5], [8, 2]],
  /** The sole's pitch when it lands and as it leaves (degrees, toes up +), and the parts of the contact it is flat between. */
  landPitch: [[0.4, 11], [1.4, 19], [2.29, 21], [2.3, 13], [3.2, 11], [4.6, 3], [6, -4], [8, -5.5]],
  offPitch: [[0.4, -42], [1.4, -58], [2.29, -62], [2.3, -50], [4.6, -60], [8, -50]],
  /** Its pitch through mid-contact: flat, until a sprinter stays up off the heel. */
  level: [[4.5, 0], [8, -4.5]],
  flat: [[0.4, 0.16], [1.4, 0.16], [2.29, 0.14], [2.3, 0.2], [4.6, 0.24], [8, 0.34]], heelUp: [[0.4, 0.62], [1.4, 0.56], [2.29, 0.5], [2.3, 0.46], [4.6, 0.42], [6, 0.4], [8, 0.41]],
  /** The knee's bend through a walker's contact: landing, taking the weight, standing over it, last, leaving. Runners: at the landing. */
  kneeStance: [[0, 7], [0.2, 1], [0.5, 0.45], [0.7, 0.4]], kneeLoad: [[0.4, 12], [1.4, 19], [2.29, 27]], kneeOff: [[0.4, 34], [1.4, 40], [2.29, 44]],
  kneeLand: [[2.3, 12], [3.8, 13], [5.2, 16], [8, 22]],
  /** The free leg: most knee bend and when (share of the swing), furthest thigh lift and when. */
  kneeSwing: [[0.4, 52], [1.4, 60], [2.29, 66], [2.3, 88], [2.7, 96], [3.8, 114], [5.2, 124], [8, 138]], kneeAt: [[0.4, 0.3], [2.29, 0.3], [2.3, 0.42], [4.6, 0.43], [8, 0.43]],
  thighLift: [[0.4, 20], [1.4, 27], [2.29, 33], [2.3, 40], [3.2, 48], [4.6, 60], [6, 70], [8, 80]], thighAt: [[0.4, 0.8], [2.29, 0.78], [2.3, 0.7], [4.6, 0.68], [8, 0.67]],
  /** A runner's shin stays folded as the knee comes through: this share of the bend is left late in the swing. */
  kneeHold: [[2.3, 0.34], [5, 0.46], [8, 0.5]],
  /** How hard the free leg draws back to meet the ground: the most its thigh and knee turn at the landing (degrees a swing). */
  meetThigh: [[2, 60], [2.8, 140], [4.5, 330], [7, 330]], meetKnee: [[2, 40], [2.8, 150], [4.5, 260], [7, 340]],
  /** Toes clear the ground by this much (m) at the least. */
  clear: [[0.4, 0.014], [2.3, 0.02], [8, 0.04]],
  /** Trunk: forward lean (split over pelvis, back and chest), pelvis turn, drop and sway (m), chest turn against it. */
  lean: [[0.4, 1], [1.4, 2.5], [2.29, 5], [2.3, 8], [4.6, 13], [6, 17], [8, 21]],
  pelvisYaw: [[0.4, 2.5], [1.4, 4.5], [2.29, 7], [2.3, 8], [4.6, 11], [8, 13]], pelvisDrop: [[0.4, 2], [1.4, 4], [2.3, 6], [8, 6]], sway: [[0.4, 0.028], [1.4, 0.021], [2.3, 0.01], [8, 0.004]],
  chestYaw: [[0.4, 3], [1.4, 6], [2.29, 9], [2.3, 17], [4.6, 23], [8, 24]],
  /** The hips' small push and check along the way (m). */
  surge: [[0.4, 0.006], [1.4, 0.012], [2.29, 0.012], [2.3, 0.008], [8, 0.006]],
  /** Arms: furthest forward and back at the shoulder, out from the body, turned in; elbow bend at the back and at the front of the swing. */
  armFwd: [[0.4, 10], [1.4, 15], [2.29, 24], [2.3, 8], [4.6, 14], [6, 22], [8, 34]], armBack: [[0.4, -17], [1.4, -29], [2.29, -40], [2.3, -50], [4.6, -60], [6, -68], [8, -74]],
  armOut: [[0.4, 4], [1.4, 5], [2.3, 5], [8, 4]], armIn: [[0.4, 4], [2.29, 6], [2.3, 6], [4.6, 5], [8, 2]],
  elbowBack: [[0.4, 9], [1.4, 11], [2.29, 24], [2.3, 88], [4.6, 90], [8, 78]], elbowFwd: [[0.4, 15], [1.4, 26], [2.29, 40], [2.3, 108], [4.6, 118], [8, 124]],
  /** When the arms are furthest apart, after a foot lands (share of the cycle). A walker's legs are widest as the heel lands; a runner's as
   *  he pushes off, a quarter of a cycle on, and his arms, chest and pelvis go with them. */
  armLag: [[0.4, 0.03], [2.29, 0.03], [2.3, -0.21], [4.6, -0.24], [8, -0.26]], grip: [[0.4, 0.28], [2.29, 0.34], [2.3, 0.78], [8, 0.72]], clav: [0, 3], clavSwing: [[0.4, 1], [1.4, 2], [4.6, 5], [8, 6]],
  head: [2, 0],
};

const J3 = (R, p) => [R[0] * p[0] + R[1] * p[1] + R[2] * p[2], R[3] * p[0] + R[4] * p[1] + R[5] * p[2], R[6] * p[0] + R[7] * p[1] + R[8] * p[2]];
/** Turn (Y) then bend (X) then tilt (Z): the trunk channels' rotation, as rows. */
function turn(fwd, left, right) {
  const a = fwd * D2R, b = left * D2R, c = right * D2R, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cc = Math.cos(c), sc = Math.sin(c);
  return [cb * cc + sb * sa * sc, -cb * sc + sb * sa * cc, sb * ca, ca * sc, ca * cc, -sa, -sb * cc + cb * sa * sc, sb * sc + cb * sa * cc, cb * ca];
}

/** The lengths a gait needs, from the rig (a poser's neutral pose): hip joints from the Hips joint, thigh, shin, ankle over the sole, ball and heel along the foot. */
export function rigMetrics(poser) {
  const J = poser.neutralJoints(), d = (a, b) => Math.hypot(J[a][0] - J[b][0], J[a][1] - J[b][1], J[a][2] - J[b][2]), R = poser.restPos;
  const toeY = Math.min(R.LeftToeBase.y, R.RightToeBase.y), ankle = toeY + J.LeftFoot[1] - J.LeftToeBase[1]; // the flat foot's toe joint at its rest height
  return { hip: ['LeftUpLeg', 'RightUpLeg'].map((n) => J[n].map((x, k) => x - J.Hips[k])), thigh: d('LeftUpLeg', 'LeftLeg'), shin: d('LeftLeg', 'LeftFoot'), ankle, ball: J.LeftToeBase[2] - J.LeftFoot[2], heel: 0.055, toeY };
}

/** Thigh angle and knee bend (degrees) of a leg from hip to ankle, both [z, y]; and back. */
function legAngles(M, h, a) {
  const dz = a[0] - h[0], dy = a[1] - h[1], L = M.thigh + M.shin, d = Math.min(Math.hypot(dz, dy), L * 0.9999), k = Math.PI - Math.acos(clamp((M.thigh ** 2 + M.shin ** 2 - d * d) / (2 * M.thigh * M.shin), -1, 1));
  return [(Math.atan2(dz, -dy) + Math.asin(clamp((M.shin * Math.sin(k)) / d, -1, 1))) / D2R, k / D2R];
}
const legEnd = (M, h, th, kn) => { const t = th * D2R, s = (th - kn) * D2R; return [h[0] + M.thigh * Math.sin(t) + M.shin * Math.sin(s), h[1] - M.thigh * Math.cos(t) - M.shin * Math.cos(s)]; };
const legSpan = (M, kn) => Math.sqrt(M.thigh ** 2 + M.shin ** 2 + 2 * M.thigh * M.shin * Math.cos(kn * D2R));

/** Where the ankle is over a planted foot at (x, z) with the sole pitched and yawed: up on the ball (about the toe joint, which stays put), or back on the heel. */
function planted(M, x, z, pitch, yaw) {
  const toe = pitch < 0, piv = toe ? M.ball : -M.heel, y0 = toe ? M.toeY : 0, a = M.ankle - y0, p = -pitch * D2R, up = y0 + a * Math.cos(p) + piv * Math.sin(p), fz = piv + a * Math.sin(p) - piv * Math.cos(p);
  return [x + Math.sin(yaw * D2R) * fz, up, z + Math.cos(yaw * D2R) * fz];
}

/**
 * A gait at speed v on a rig: { T (s a cycle), pose(p) -> channels at phase p (0: the left foot lands, 0.5: the right),
 * contact: { left, right } (when each ball of the foot is down, fractions of the cycle), P (its numbers) }.
 * style: numbers to change (a value or a table by speed) and `over(p, P, ch)`, which may change the channels.
 */
export function gait(M, v, style = {}) {
  const S = { ...GAIT, ...style }, P = { v }; for (const [k, x] of Object.entries(S)) P[k] = Array.isArray(x) && Array.isArray(x[0]) && k !== 'kneeStance' ? at(x, v) : x;
  const walk = P.walk ?? v < S.run, d = P.duty, T = 2 / P.cadence, stride = v * T; Object.assign(P, { walk, T, stride });
  // each leg's own contact: when it lands and how long it stays (a limp hurries off the sore leg: style.limp, right leg)
  const lame = P.limp ?? 0, land = [0, 0.5 + lame * 0.35], dn = [d + lame, d - lame], phaseOf = (i, p) => frac(p - land[i]);
  const own = (i, k) => P[i ? 'right' : 'left']?.[k] ?? P[k];
  // a clip of several cycles whose steps fall off the line (style.wander: each step's place sideways, m): feet and body follow
  const cycles = P.wander ? P.wander.length / 2 : 1, off = (n) => (P.wander ? P.wander[((n % P.wander.length) + P.wander.length) % P.wander.length] : 0);
  const foot = (i, c) => stride * dn[i] * (P.ahead - c);
  const pitchRows = [[0, P.landPitch], [P.flat, P.level], [P.heelUp, P.level], [lerp(P.heelUp, 1, 0.6), lerp(P.level, P.offPitch, 0.44)], [1, P.offPitch]];
  const pitchAt = (c) => hermite(pitchRows, (1.2 * (P.level - P.landPitch)) / P.flat, (1.05 * (P.offPitch - P.level)) / (1 - P.heelUp), c);
  const stanceFoot = (i, c) => { const s = i ? -1 : 1; return planted(M, s * P.width, foot(i, c), pitchAt(c), s * P.toeOut); };
  // the pelvis: its turn (the landing side forward), its drop on the free side, its sway over the standing foot
  const early = walk ? 0 : P.armLag - 0.03, pel = (p) => [P.lean * 0.45 + (P.pelvisFwd ?? 0), -P.pelvisYaw * Math.cos(TAU * (p - early)), P.pelvisDrop * Math.cos(TAU * (p - d * 0.42))];
  const swayX = (p) => P.sway * Math.cos(TAU * (p - d / 2)), surge = (p) => -P.surge * Math.sin(2 * TAU * (p - (walk ? 0.02 : d * 0.5)));
  const hipAt = (p, y, i) => { const h = J3(turn(...pel(p)), M.hip[i]); return [swayX(p) + h[0], y + h[1], surge(p) + h[2]]; };
  // how high the hips are
  let hipsY;
  if (walk) {
    // the height that gives the standing knee its bend, over both legs by the weight each carries, kept to the step's own two waves
    const knee = (c) => hermite([[0, P.kneeStance[0][1]], [0.2, P.kneeLoad], [0.55, P.kneeLoad * 0.42], [0.72, P.kneeLoad * 0.42], [1, P.kneeOff]], 60, 130, c), N = 48, need = [];
    for (let k = 0; k < N; k++) {
      const p = k / N; let s = 0, w = 0;
      for (const i of [0, 1]) { const q = phaseOf(i, p); if (q >= dn[i]) continue; const c = q / dn[i], a = stanceFoot(i, c), h = hipAt(p, 0, i), span = legSpan(M, knee(c)), flat = (a[2] - h[2]) ** 2 + (a[0] - h[0]) ** 2, wt = Math.min(1, c / 0.18) * Math.min(1, (1 - c) / 0.18) + 1e-3; s += wt * (a[1] - h[1] + Math.sqrt(Math.max(0.01, span * span - flat))); w += wt; }
      need.push(s / w);
    }
    const mean = need.reduce((a, b) => a + b, 0) / N, co = [2, 4].map((n) => [need.reduce((a, y, k) => a + y * Math.cos((TAU * n * k) / N), 0) * (2 / N), need.reduce((a, y, k) => a + y * Math.sin((TAU * n * k) / N), 0) * (2 / N)]);
    hipsY = (p) => mean + (P.crouch ?? 0) + (P.bob ?? 1) * co.reduce((s, [a, b], j) => s + a * Math.cos(TAU * [2, 4][j] * p) + b * Math.sin(TAU * [2, 4][j] * p), 0);
  } else {
    // a hop: ballistic in the air, a half wave of a spring on the ground, meeting at the same speed
    const air = (0.5 - d) * T, vy = (P.g * air) / 2, dip = (vy * d * T) / Math.PI, a = stanceFoot(0, 0), h = hipAt(0, 0, 0), y0 = a[1] - h[1] + Math.sqrt(legSpan(M, P.kneeLand) ** 2 - (a[2] - h[2]) ** 2 - (a[0] - h[0]) ** 2) + (P.crouch ?? 0);
    hipsY = (p) => { const q = frac(p * 2) / 2; if (q < d) return y0 - dip * Math.sin((Math.PI * q) / d); const t = (q - d) * T; return y0 + vy * t - (P.g * t * t) / 2; };
  }
  const hips = (p) => [swayX(p), hipsY(p), surge(p)];
  // the free leg: from its angles as the toes leave to its angles as the heel lands, at their own speeds
  const hipOf = (i, p) => hipAt(p, hipsY(frac(p)), i);
  const swing = [0, 1].map((i) => {
    const d = dn[i], e = 0.004, ang = (q) => { const c = clamp(q / d, 0, 1), a = stanceFoot(i, c), h = hipOf(i, frac(q + land[i])); return [...legAngles(M, [h[2], h[1]], [a[2], a[1]]), pitchAt(c)]; };
    const off = ang(d), off0 = ang(d - e), on = ang(0), on1 = ang(e), w = 1 - d;
    const v0 = off.map((x, k) => ((x - off0[k]) / e) * w), v1 = on.map((x, k) => ((on1[k] - x) / e) * w);
    return { off, on, v0, v1 };
  });
  const legAt = (i, p) => {
    const s = i ? -1 : 1, d = dn[i], q = phaseOf(i, p), h = hipOf(i, p);
    if (q < d) { const c = q / d; return { foot: stanceFoot(i, c), pitch: pitchAt(c), stance: c, toes: 1 }; }
    const u = (q - d) / (1 - d), W = swing[i];
    const th = hermite([[0, W.off[0]], [P.thighAt, own(i, 'thighLift')], [1, W.on[0]]], W.v0[0], clamp(W.v1[0], -P.meetThigh, 60), u);
    const kn = hermite([[0, W.off[1]], [P.kneeAt, own(i, 'kneeSwing')], ...(P.walk ? [] : [[0.72, lerp(W.on[1], own(i, 'kneeSwing'), P.kneeHold)]]), [1, W.on[1]]], Math.max(20, W.v0[1]), clamp(W.v1[1], -50, P.meetKnee), u);
    const [z, y] = legEnd(M, [h[2], h[1]], th, kn);
    // the ankle: pointed as the toes leave, back to square with the shin, set for the landing
    const shin = th - kn, rel0 = W.off[2] - (W.off[0] - W.off[1]), rel1 = W.on[2] - (W.on[0] - W.on[1]), mid = P.walk ? 1 : -6;
    const pitch = shin + hermite([[0, rel0], [0.45, mid], [1, rel1]], clamp(W.v0[2] - (W.v0[0] - W.v0[1]), -200, 200), clamp(W.v1[2] - (W.v1[0] - W.v1[1]), -300, 300), u);
    let ay = y;
    // the lowest point of the sole under this ankle; keep it clear of the ground through the middle of the swing
    const under = ay - (pitch < 0 ? M.ankle * Math.cos(pitch * D2R) + M.ball * Math.sin(-pitch * D2R) : M.ankle * Math.cos(pitch * D2R) + M.heel * Math.sin(pitch * D2R)), want = P.clear * Math.sin(Math.PI * clamp(u, 0, 1)) ** 0.5;
    if (under < want) ay += want - under;
    const x = lerp(s * P.width, s * P.width + s * (own(i, 'swingOut') ?? 0.012), Math.sin(Math.PI * u));
    return { foot: [x, ay, z], pitch, stance: -1, toes: 1 - ease(u / 0.42) + ease((u - 0.8) / 0.2) };
  };
  const pose = (whole) => {
    const p = frac(whole), round = Math.floor(whole + 1e-9) % cycles; const [pf, py, pr] = pel(p), L = legAt(0, p), R = legAt(1, p), late = P.armLag; let drift = 0;
    if (P.wander) { // this step's place, moving to the next one's while the foot is in the air; the body between its two feet
      const place = (i, leg) => { const q = p - land[i], n = 2 * (q < 0 ? round - 1 : round) + i, u = leg.stance >= 0 ? 0 : (frac(q) - dn[i]) / (1 - dn[i]); return lerp(off(n), off(n + 2), ease(u)); }, a = place(0, L), b = place(1, R); L.foot[0] += a; R.foot[0] += b; drift = (a + b) / 2;
    }
    const chest = P.chestYaw * Math.cos(TAU * (p - 0.02 - early)), turnUp = chest - py, tilt = -pr;
    // each arm swings against its own leg: forward as the other foot lands
    const arm = (sd) => { const w = 0.5 - 0.5 * Math.cos(TAU * (p - (sd > 0 ? 0 : 0.5) - late)), k = w + 0.06 * Math.sin(2 * TAU * (p - late)) * 0.5, el = 0.5 - 0.5 * Math.cos(TAU * (p - (sd > 0 ? 0 : 0.5) - late - 0.05)); return { a: [lerp(P.armBack, P.armFwd, k), P.armOut + 2 * (1 - w), P.armIn + (P.walk ? 4 : 6) * w], e: [lerp(P.elbowBack, P.elbowFwd, el), P.walk ? 4 * el : -28], c: [P.clav[0], P.clav[1] + P.clavSwing * (2 * w - 1)], wr: [(P.walk ? 6 : -6) - 10 * (el - w), 0] }; };
    const A = arm(1), B = arm(-1), up = P.lean * 0.55, headTo = P.head;
    const ch = {
      hips: hips(p).map((x, k) => (k ? x : x + drift)), pelvis: [pf, py, pr],
      back: [up * 0.45, turnUp * 0.3, tilt * 0.55], spine: [up * 0.3, turnUp * 0.35, tilt * 0.3], chest: [up * 0.25, turnUp * 0.35, tilt * 0.15],
      clavL: A.c, clavR: B.c, armL: A.a, armR: B.a, elbowL: A.e, elbowR: B.e, wristL: A.wr, wristR: B.wr, gripL: P.grip, gripR: P.grip,
      legL: [20, 0, P.toeOut * 0.6], legR: [20, 0, P.toeOut * 0.6], kneeL: 30, kneeR: 30, footL: L.foot, footR: R.foot, soleL: [L.pitch, P.toeOut, 1, L.toes], soleR: [R.pitch, -P.toeOut, 1, R.toes],
      _stance: [L.stance, R.stance],
    };
    // the head level and facing ahead, whatever the trunk does
    const lean = pf + up; ch.neck = [-lean * 0.5 + headTo[0] * 0.5, -chest * 0.5 + headTo[1] * 0.5, 0]; ch.head = [-lean * 0.5 + headTo[0] * 0.5, -chest * 0.5 + headTo[1] * 0.5, 0];
    return P.over ? P.over(ch, P.wander ? whole % cycles : p, P) || ch : ch;
  };
  const r3 = (x) => Math.round(x * 1000) / 1000, on = P.landPitch > 0 ? P.flat * 0.75 : 0.02, win = (i) => Array.from({ length: cycles }, (_, k) => [r3(frac((k + land[i] + on * dn[i]) / cycles)), r3(frac((k + land[i] + 0.97 * dn[i]) / cycles))]);
  return { T, P, pose, cycles, contact: { left: win(0), right: win(1) } };
}

/** A looping clip definition for bakeClips: one cycle at speed v. */
export function gaitClip(name, M, v, style) {
  const G = gait(M, v, style), D = G.T * G.cycles, frames = Math.max(16, Math.round(D * (G.P.walk ? GAITS.fps : GAITS.fpsRun)));
  return { name, loop: true, duration: D, frames, speed: v, contact: G.contact, sample: (t) => { const { _stance, ...ch } = G.pose(t / G.T); void _stance; return ch; }, info: { contact: G.contact } };
}

export const GAITS = {
  /** Keys a second in the baked cycles: walking, and running (a foot lands in a few hundredths of a second). */
  fps: 30, fpsRun: 60,
  /** The speeds (m/s) baked for 'move'; the player blends between neighbours, their cycles in phase. */
  speeds: { gait_slow: 0.7, gait_walk: 1.35, gait_brisk: 1.95, gait_jog: 2.7, gait_run: 3.8, gait_fast: 5.2, gait_sprint: 7 },
  /** Speeds a game can feed 'move' for each pace. */
  pace: { stroll: 0.7, walk: 1.35, brisk: 1.95, jog: 2.7, run: 4.2, sprint: 7 },
  fade: { stand: 0.35, move: 0.22, sprint: 0.2 },
  /** Setting off from a stand, the cycle starts here: weight on the left leg, the right swinging through. */
  phase: 0.36,
};

/** The stand: weight mostly on one leg and moving over, a slow breath, small looks. */
const ankle = (x, z) => [x, 0.078, z];
const STAND = { hips: [0, 1.0, 0], pelvis: [0, 0, 0], back: [0, 0, 0], spine: [0, 0, 0], chest: [0, 0, 0], neck: [0, 0, 0], head: [2, 0, 0], clavL: [0, 0], clavR: [0, 0], armL: [-2, 3, 8], armR: [-2, 3, 8], elbowL: [12, 6], elbowR: [12, 6], wristL: [6, 0], wristR: [6, 0], gripL: 0.3, gripR: 0.3,
  legL: [4, 0, 6], legR: [4, 0, 6], kneeL: 6, kneeR: 6, footL: ankle(0.13, 0.03), footR: ankle(-0.13, -0.02), soleL: [0, 13, 1], soleR: [0, -15, 1] };
/** Weight on one leg (s: +1 left): the hip rides up and out over it, the other knee gives, the chest comes back level. */
const onto = (s, o = {}) => ({ ...STAND, hips: [s * 0.075, 0.99, 0], pelvis: [0, -s * 6, s * 7], back: [0, s * 2, -s * 6], spine: [0, s * 1.5, -s * 2.5], chest: [0, s * 1.5, -s * 1], neck: [0, 0, s * 1.5], ...o });
const breath = { chest: [-2.4, 0, 0], clavL: [2.4, 0], clavR: [2.4, 0] };
/** The other leg's turn: the hip well out over the right foot, where it stepped to, the left leg easy. */
const LEFT = { ...onto(-1.25), hips: [-0.115, 0.985, 0.01], footR: ankle(-0.185, 0.04), soleR: [0, -23, 1], kneeL: 14, armL: [2, 4, 8], armR: [-5, 5, 8], elbowL: [17, 6] };
export const GAIT_STAND = { name: 'gait_stand', duration: 12, loop: true, keys: [
  { t: 0, ...onto(1) }, { t: 1.4, ...onto(1, breath) }, { t: 2.8, ...onto(1, { neck: [1, 18, 1], head: [2, 16, 2], chest: [0, 7, 0] }) }, { t: 4.2, ...onto(1, { ...breath, neck: [1, 18, 1], head: [4, 15, 2], chest: [-2.4, 7, 0] }) },
  // the right foot steps out a little and takes the weight, the left knee gives; later it steps back in
  { t: 5.0, ...onto(1.05, { footR: [-0.155, 0.115, 0.02], soleR: [-10, -19, 1], neck: [3, 4, 0] }) }, { t: 5.3, ...onto(0.5, { footR: ankle(-0.185, 0.04), soleR: [0, -23, 1], neck: [3, 2, 0] }) },
  { t: 6, ...LEFT, neck: [2, -2, -1] }, { t: 7.2, ...LEFT, ...breath, head: [5, -4, 0] }, { t: 8.4, ...LEFT, neck: [0, -18, -1], head: [1, -15, 0], chest: [0, -7, 0] }, { t: 9.6, ...LEFT, ...breath, neck: [0, -17, -1], head: [3, -14, 0], chest: [-2.4, -7, 0] },
  { t: 10.6, ...onto(0.7, { footR: ankle(-0.185, 0.04), soleR: [0, -23, 1] }) }, { t: 10.95, ...onto(1.1, { footR: [-0.15, 0.11, 0.0], soleR: [-10, -19, 1] }) }, { t: 11.3, ...onto(1.05) }, { t: 12, ...onto(1) }] };

/** A motion library with the gaits added: stand, walk, jog, run, sprint and move (idle plays the stand), replacing its own of those names. */
export function withGaits(lib, skeleton, C = GAITS) {
  if (lib.clips.gait_walk) return lib;
  const M = rigMetrics(poserFor(skeleton)), names = Object.keys(C.speeds), F = C.fade, walkers = names.slice(0, 3);
  const defs = [keyedClip(GAIT_STAND), ...names.map((n) => gaitClip(n, M, C.speeds[n]))];
  return bakeInto(lib, skeleton, defs, {
    stand: { clip: 'gait_stand', fade: F.stand }, idle: { clip: 'gait_stand', fade: F.stand },
    walk: { blend: walkers, fade: F.move, phase: C.phase }, jog: { blend: names.slice(1, 5), fade: F.move, phase: C.phase }, run: { blend: names, fade: F.move, phase: C.phase }, move: { blend: names, fade: F.move, phase: C.phase }, sprint: { blend: names.slice(-3), fade: F.sprint, phase: C.phase },
  }, { group: 'Gaits' });
}
