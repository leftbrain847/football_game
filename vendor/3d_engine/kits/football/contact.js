// Contact: which paired clips two players play when they collide, and where each stands so the hit lands. Pure (no
// three.js, no clock): the same calls give the same answer, so a game's presentation layer or a test can call it.
//
//   const pc = pairedContact('tackle', tackler, carrier, { speed: 6.5 })    // tackler / carrier: { x, z, heading }
//   setAction(tacklerMotion, pc.a.action); setAction(carrierMotion, pc.b.action)   // at pc.a.delay / pc.b.delay
//       (before pc.a.delay the tackler lunges: he runs at pc.lead.mps to his place, see CONTACT.lunge)
//   each frame t (s since the pair began): const at = placeAt(pc, t, { a: whereSimPutA, b: whereSimPutB })
//       (a body whose clip records its own travel, the broken tackle's stumble, moves by it when meta is given)
//       -> { a: { x, z, heading }, b: { x, z, heading } }: set each figure's root there (src/motion.js createMotion with
//          { facing: false }, or the pair's actions, which never turn: turn: false)
//   when it ends and he gets up: restAt(pc, 'a', meta) -> { x, z, heading, action: 'down' | 'down_back' }
//   bodies of their own size (bodies.js bodyOf: each figure scaled by its `scale`): pass { scale: { a, b } } and the
//   pair's offset, a clip's own travel and where the hips rest all scale with the bodies (see `scaled` below)
//
// Kinds: 'tackle' (the variant by where the tackler comes from: head-on, his left, his right, from behind; o.dive for a
// shoestring dive at his feet), 'truck' (the carrier runs the defender over: a is the defender), 'broken' (a broken
// tackle: the carrier stumbles and runs on, a goes down), 'block' (two linemen locked up; o.winner: 'a' | 'b' shoves; o.drive: a drives b back, both moving; o.shed: 'l' | 'r', b
// throws a off to b's left or right and runs past; o.pancake: a puts b on his back and finishes on top).
// 'drag' (loops: a has him wrapped and hangs on while b drives on; both clips are drawn at DRAG_SPEED, so play both at
// rate = b's speed / DRAG_SPEED; the game moves b, and dragAt(pc, b) is a's root on him: placeAt holds still). A tackle's o.hit is the big hit. joinContact(pc, c) and pileContact(pc, c) add a second
// man to a tackle: riding the carrier down with the first, or landing on the pile once they are on the turf.
// fallAction(angle) is the hit-reactive fall on its own, for a hit with no paired clip (a sack from the blind side).
//
// Angles: radians in the carrier's body frame (b's), from his facing toward his left: 0 the hit comes from straight
// ahead, +pi/2 from his left, -pi/2 from his right, +-pi from behind. A body's heading turns its +z toward world +x
// (three's rotation.y), as in src/motion_state.js. Clips and pairs: motion/contact.js.
import { CONTACT_PAIRS } from './motion/contact.js';

export const CONTACT = {
  /** Where the tackler comes from, by |angle| (radians): under `front` head-on, over `behind` from behind, else from the side. */
  front: (50 * Math.PI) / 180,
  behind: (125 * Math.PI) / 180,
  /** The pair a tackle plays for each side it comes from (CONTACT_PAIRS names; o.dive picks `dive`). */
  tackles: { front: 'tackle_front', left: 'tackle_side_l', right: 'tackle_side_r', behind: 'tackle_behind', dive: 'tackle_dive' },
  /** The big hit (o.hit) for each side it comes from; from behind there is none (he is dragged down as ever). */
  hits: { front: 'hit_front', left: 'hit_side_l', right: 'hit_side_r' },
  /** Wrapped and dragging (kind 'drag', loops): the pair for each side the tackler hangs on from. */
  drags: { front: 'drag_front', left: 'drag_side_l', right: 'drag_side_r', behind: 'drag_behind' },
  /** The second man in on a tackle (joinContact), by that tackle's pair: the sides he can come from (radians on the
   *  carrier, as every angle here) and the pair he plays. */
  joins: {
    tackle_front: [{ at: Math.PI / 2, pair: 'join_front_l' }, { at: -Math.PI / 2, pair: 'join_front_r' }],
    tackle_behind: [{ at: Math.PI / 2, pair: 'join_behind_l' }, { at: -Math.PI / 2, pair: 'join_behind_r' }],
    tackle_dive: [{ at: Math.PI / 2, pair: 'join_behind_l' }, { at: -Math.PI / 2, pair: 'join_behind_r' }],
    tackle_side_l: [{ at: Math.PI, pair: 'join_side_l' }],
    tackle_side_r: [{ at: Math.PI, pair: 'join_side_r' }],
  },
  /** He joins only from within this of one of those sides (radians). */
  joinWithin: (80 * Math.PI) / 180,
  /** He may be this late to the carrier's fall (s): he runs in and picks his clip up that far in, in step with the fall.
   *  Later than that his grab has passed: no join (he can land on the pile). */
  joinLate: 0.16,
  /** A man landing on the pile (pileContact): his clip, how fast he runs at it (m/s), the longest he runs first (s; from
   *  further off there is no pile) and how far into the clip he lands (s). */
  pile: { action: 'pile_on', mps: 6.5, maxS: 0.9, land: 0.5 },
  /** The other kinds' pairs. */
  pairs: { truck: 'truck', broken: 'broken', block: 'block', shove: 'block_shove', drive: 'block_drive', shedL: 'block_shed_l', shedR: 'block_shed_r', pancake: 'block_pancake' },
  /** The carrier's fall away from a hit, by the side it comes from (hit-reactive): an action in FOOTBALL_ACTIONS. */
  falls: { front: 'fall_back', left: 'fall_right', right: 'fall_left', behind: 'fall_forward' },
  /** The action that plays each pair clip once (clips not listed play under their own name). */
  actions: { fall: 'fall_back' },
  /** Seconds the game takes to slide each player from where the sim put him to his place in the pair (eased). */
  warp: 0.12,
  /** How much of that slide each makes: 0 the carrier (b) stays and a moves to him, 1 a stays, 0.5 both meet halfway. */
  anchor: 0,
  /** Momentum: after contact the pair skids on along b's heading, slowing with this time constant (s). */
  skid: 0.22,
  /** Which bodies the skid carries, by pair: 'both', 'b' (the carrier runs on; a stays down), 'none'. */
  carry: { tackle_front: 'both', tackle_side_l: 'both', tackle_side_r: 'both', tackle_behind: 'both', tackle_dive: 'both', truck: 'b', broken: 'b', block: 'none', block_shove: 'none', block_drive: 'none', block_shed_l: 'none', block_shed_r: 'none', block_pancake: 'none',
    hit_front: 'none', hit_side_l: 'both', hit_side_r: 'both', join_front_l: 'both', join_front_r: 'both', join_behind_l: 'both', join_behind_r: 'both', join_side_l: 'both', join_side_r: 'both' },
  /** A carried body whose clip records its own travel (motions.json clips[clip].travel: the stumble) moves by that
   *  instead of the skid, so its feet plant; past the clip's end it keeps the clip's last speed for this long (s). */
  travelCoast: 0.3,
  /** Clip lengths (s) when no motions meta is given (motions.json's own win): the time each pair's longer half takes. */
  fallbackDuration: 1.1,
  /** The lunge lead-in: when the sim fires a hit with a (the tackler) short of his place in the pair, he covers the gap
   *  with steps of his own before his clip starts, instead of the warp sliding him there. His root runs from where the sim
   *  had him to his place in a straight line at one speed (`pc.lead.mps`; the game shows his run at it, so the gait's
   *  feet plant), and the whole pair waits for him (`pc.a.delay`, `pc.b.delay`, `contactAt` all move by `pc.lead.s`;
   *  b runs on with the skid at his speed meanwhile). lead.s = gap / mps, mps = o.lungeMps ?? `mps`, held under
   *  `maxS` (a longer gap is covered faster, never slower); a gap under `minGap` (m) has no lead: the pair as before,
   *  exactly. Kinds without it: none. */
  lunge: { mps: 6.5, maxS: 0.35, minGap: 0.05, kinds: ['tackle'] },
};

const wrap = (a) => { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI; };
const ease = (k) => { k = Math.min(1, Math.max(0, k)); return k * k * (3 - 2 * k); };

/** The angle (radians, see the header) of a hit from `from` ({ x, z }) on a body at `on` ({ x, z, heading }). */
export function hitAngle(from, on) {
  const dx = from.x - on.x, dz = from.z - on.z, c = Math.cos(on.heading ?? 0), s = Math.sin(on.heading ?? 0);
  return Math.atan2(c * dx - s * dz, s * dx + c * dz);
}

/** The side a hit comes from: 'front' | 'left' | 'right' | 'behind'. */
export function hitSide(angle, cfg = CONTACT) {
  const a = wrap(angle);
  if (Math.abs(a) < cfg.front) return 'front';
  if (Math.abs(a) > cfg.behind) return 'behind';
  return a > 0 ? 'left' : 'right';
}

/** The hit-reactive fall on its own: away from the hit (hit from the left, he goes down to his right). */
export const fallAction = (angle, cfg = CONTACT) => cfg.falls[hitSide(angle, cfg)];

/** The action that plays a pair clip. */
export const pairAction = (clip, cfg = CONTACT) => cfg.actions[clip] ?? clip;

/** b's root and heading -> where a's root goes in the pair: { x, z, heading }. */
export function alignedRoot(align, b) {
  const c = Math.cos(b.heading ?? 0), s = Math.sin(b.heading ?? 0);
  return { x: b.x + c * align.x + s * align.z, z: b.z - s * align.x + c * align.z, heading: wrap((b.heading ?? 0) + align.yaw) };
}

/**
 * The pair two players play. kind: 'tackle' | 'truck' | 'broken' | 'block'. a: the tackler (the trucked defender, the
 * diving or missing tackler, a blocker), b: the carrier (the other blocker); each { x, z, heading }. o: { angle (the hit's
 * angle on b; default from the positions), speed (m/s: b's speed into the hit, for the skid), dive (a shoestring tackle),
 * winner ('a' | 'b': a block's shove; with drive / shed / pancake, who is a), drive (a sustained drive: both move), shed ('l' | 'r'),
 * pancake (a puts b on his back), meta (motions.json, for the clip lengths), scale ({ a, b }: each body's overall
 * scale, bodies.js bodyOf; default 1: the pair's offset scales by the mean of the two, and each body's own travel and
 * rest by his own), cfg }.
 * hit (a big hit: he is knocked off his feet; from behind it is the plain tackle), lungeMps (a's own speed into the hit, for the lunge lead-in: CONTACT.lunge) }.
 * -> { pair, kind, side, angle, a: { action, x, z, heading, delay }, b: { action, x, z, heading, delay }, align,
 *      contactAt, duration, carry, speed, lead: { s, mps, gap }, start: { a, b } } where a and b are each player's place
 *      in the pair (b where he is). a.delay: when a's clip starts (the lunge's lead; before it he runs, see lead).
 */
export function pairedContact(kind, a, b, o = {}) {
  const cfg = o.cfg || CONTACT;
  let A = a, B = b, swap = false;
  if (kind === 'block' && o.winner === 'b') { A = b; B = a; swap = true; }
  const angle = o.angle ?? hitAngle(A, B), side = hitSide(angle, cfg);
  const pair = kind === 'tackle' ? (o.dive ? cfg.tackles.dive : (o.hit && cfg.hits?.[side]) || cfg.tackles[side])
    : kind === 'drag' ? cfg.drags[side]
    : kind === 'block' ? blockPair(o, cfg) : cfg.pairs[kind];
  const p = CONTACT_PAIRS[pair]; if (!p) throw new Error(`no contact pair for "${kind}" (${pair})`);
  const len = (clip) => { const c = o.meta?.clips?.[clip]; return c ? c.frames / c.fps : cfg.fallbackDuration; };
  const sc = scalesOf(o.scale, swap), k0 = (sc.a + sc.b) / 2;
  const align = k0 === 1 ? p.align : { ...p.align, x: p.align.x * k0, z: p.align.z * k0 };
  const placedA = alignedRoot(align, B);
  const out = {
    pair, kind, side, angle, swapped: swap, align, scale: sc, contactAt: p.contact, loop: !!p.loop,
    duration: Math.max(len(p.a), len(p.b) + (p.delay ?? 0)), carry: cfg.carry[pair] ?? 'none', speed: o.speed ?? 0,
    a: { action: pairAction(p.a, cfg), ...placedA }, b: { action: pairAction(p.b, cfg), x: B.x, z: B.z, heading: B.heading ?? 0, delay: p.delay ?? 0 },
    start: { a: { x: A.x, z: A.z, heading: A.heading ?? placedA.heading }, b: { x: B.x, z: B.z, heading: B.heading ?? 0 } },
    cfg,
  };
  // a block that goes somewhere (the drive): both roots move together along a's facing
  if (p.speed) out.drive = { mps: p.speed * k0, heading: placedA.heading };
  // a carried body's clip with its own travel: { fps, path: [[x, z]...] } (body space), from motions.json
  out.travel = {};
  for (const who of ['a', 'b']) {
    const c = o.meta?.clips?.[who === 'a' ? p.a : p.b];
    if (c?.travel && (out.carry === 'both' || out.carry === who)) out.travel[who] = { fps: c.fps, path: sc[who] === 1 ? c.travel : c.travel.map(([x, z]) => [x * sc[who], z * sc[who]]) };
  }
  // where the two meet: the anchor splits the slide between them (0: b stays put)
  const k = cfg.anchor;
  if (k > 0) {
    const dx = (A.x - placedA.x) * k, dz = (A.z - placedA.z) * k;
    out.a.x += dx; out.a.z += dz; out.b.x += dx; out.b.z += dz;
  }
  // the lunge: a covers the gap to his place with steps before the pair's clips start
  out.lead = leadOf(kind, out, o, cfg);
  out.a.delay = out.lead.s;
  if (out.lead.s > 0) { out.b.delay += out.lead.s; out.contactAt += out.lead.s; out.duration += out.lead.s; }
  return out;
}

/** Which block: o.pancake, o.shed ('l' | 'r': the side a is thrown to, in b's body frame), o.drive, o.winner (the shove), else locked up. */
function blockPair(o, cfg) {
  const P = cfg.pairs;
  if (o.pancake) return P.pancake;
  if (o.shed) return o.shed === 'r' ? P.shedR : P.shedL;
  if (o.drive) return P.drive;
  return o.winner ? P.shove : P.block;
}

/** The lunge lead-in for a pair (CONTACT.lunge): { s (seconds a runs before his clip), mps (his root's world speed on the
 *  way, the skid included: what the game shows his run at), gap (m from where the sim had him to his place) }; s 0 when
 *  there is none. a meets his place as it moves with b's skid: the soonest s with |gap + skid velocity × s| = mps × s,
 *  held under maxS (no catching him, or a long gap: he goes faster). */
function leadOf(kind, pc, o, cfg) {
  const L = cfg.lunge, dx = pc.a.x - pc.start.a.x, dz = pc.a.z - pc.start.a.z, gap = Math.hypot(dx, dz);
  if (!L || !L.kinds?.includes(kind) || pc.swapped || !(gap >= L.minGap)) return { s: 0, mps: 0, gap };
  const m = Number.isFinite(o.lungeMps) && o.lungeMps > 0 ? o.lungeMps : L.mps;
  const carried = pc.carry === 'both' || pc.carry === 'a', v = carried ? pc.speed : 0;
  const vx = Math.sin(pc.start.b.heading) * v, vz = Math.cos(pc.start.b.heading) * v;
  // (V·V − m²) s² + 2 D·V s + D·D = 0, the smallest positive root
  const qa = vx * vx + vz * vz - m * m, qb = 2 * (dx * vx + dz * vz), qc = gap * gap;
  let s = Infinity;
  if (Math.abs(qa) < 1e-9) { if (qb < 0) s = -qc / qb; }
  else {
    const disc = qb * qb - 4 * qa * qc;
    if (disc >= 0) for (const r of [(-qb - Math.sqrt(disc)) / (2 * qa), (-qb + Math.sqrt(disc)) / (2 * qa)]) if (r > 0 && r < s) s = r;
  }
  s = Math.min(L.maxS, s);
  return { s, mps: Math.hypot(dx / s + vx, dz / s + vz), gap };
}

/** The pair's body scales as { a, b } in the pair's own order (a block's winner swaps them); each defaults to 1. */
function scalesOf(scale, swap) {
  const ok = (v) => (Number.isFinite(v) && v > 0 ? v : 1), a = ok(scale?.a), b = ok(scale?.b);
  return swap ? { a: b, b: a } : { a, b };
}

/** How far (m) the pair's skid has carried it along b's heading at time t: full speed to contact, then slowing. */
export function skidAt(pc, t) {
  const v = pc.speed, tc = pc.contactAt, tau = pc.cfg.skid;
  if (!v || t <= 0) return 0;
  if (t <= tc) return v * t;
  return v * tc + v * tau * (1 - Math.exp(-(t - tc) / tau));
}

/**
 * Where each root goes at time t (s since the pair began): the warp eases each from where the sim had him (`from`:
 * { a, b }, default the pair's start) into his place over cfg.warp, and the skid carries the bodies it carries along b's
 * heading. -> { a: { x, z, heading }, b: { x, z, heading } }.
 */
export function placeAt(pc, t, from = pc.start) {
  const lead = pc.lead?.s ?? 0, w = ease(t / Math.max(1e-6, pc.cfg.warp)), d = skidAt(pc, t), hx = Math.sin(pc.start.b.heading), hz = Math.cos(pc.start.b.heading);
  const at = (who) => {
    const to = pc[who], f = from[who] || to, carried = pc.carry === 'both' || pc.carry === who, tr = pc.travel?.[who];
    // a lunging: straight to his place at one speed (his steps carry him), his heading turned to it over the warp
    const k = who === 'a' && lead > 0 ? Math.min(1, Math.max(0, t / lead)) : w;
    let mx = carried ? hx * d : 0, mz = carried ? hz * d : 0;
    if (pc.drive) { const m = pc.drive.mps * Math.max(0, t); mx = Math.sin(pc.drive.heading) * m; mz = Math.cos(pc.drive.heading) * m; }
    if (tr) { const [x, z] = travelAt(tr, t - (pc[who].delay ?? 0), pc.cfg), c = Math.cos(to.heading), s = Math.sin(to.heading); mx = c * x + s * z; mz = -s * x + c * z; }
    return { x: f.x + (to.x - f.x) * k + mx, z: f.z + (to.z - f.z) * k + mz, heading: wrap(f.heading + wrap(to.heading - f.heading) * w) };
  };
  return { a: at('a'), b: at('b') };
}

/** Where a clip's own travel has taken the root at time t (body space [x, z], m): interpolated, coasting on past the end. */
export function travelAt(tr, t, cfg = CONTACT) {
  const n = tr.path.length, u = Math.max(0, t) * tr.fps;
  if (u <= n - 1) { const k = Math.min(n - 2, Math.floor(u)), f = u - k, a = tr.path[k], b = tr.path[k + 1]; return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; }
  const last = tr.path[n - 1], back = tr.path[Math.max(0, n - 1 - Math.round(0.2 * tr.fps))], span = (n - 1 - Math.max(0, n - 1 - Math.round(0.2 * tr.fps))) / tr.fps;
  const over = Math.min(u / tr.fps - (n - 1) / tr.fps, cfg.travelCoast);
  return [last[0] + ((last[0] - back[0]) / span) * over, last[1] + ((last[1] - back[1]) / span) * over];
}

/**
 * Where a body ends up, for what follows the pair (lying there, then getting up): the root moved under his hips and the
 * lying action ('down' face down, 'down_back' on the back; null when he's still on his feet). who: 'a' | 'b'; meta:
 * motions.json (its clips' `end`); t: when (default the end, skid included).
 */
export function restAt(pc, who, meta, t = pc.duration) {
  const root = placeAt(pc, t)[who], p = CONTACT_PAIRS[pc.pair], clip = who === 'a' ? p.a : p.b, end = meta?.clips?.[clip]?.end;
  if (!end) return { ...root, action: null };
  const k = pc.scale?.[who] ?? 1, x = end.hips[0] * k, z = end.hips[1] * k, c = Math.cos(root.heading), s = Math.sin(root.heading);
  return { x: root.x + c * x + s * z, z: root.z - s * x + c * z, heading: root.heading, action: end.lying === 'back' ? 'down_back' : end.lying ? 'down' : null };
}

/** Where the man hanging on is this frame (kind 'drag'): in his place on the carrier's root, wherever the game has moved it. */
export const dragAt = (pc, b) => alignedRoot(pc.align, b);

/** What an extra man (c) plays in a contact, wherever he is placed: where he lies when it ends. */
const extra = (clip, meta, k, last) => {
  const end = meta?.clips?.[clip]?.end; if (!end) return { ...last, action: null };
  const x = end.hips[0] * k, z = end.hips[1] * k, c = Math.cos(last.heading), s = Math.sin(last.heading);
  return { x: last.x + c * x + s * z, z: last.z - s * x + c * z, heading: last.heading, action: end.lying === 'back' ? 'down_back' : end.lying ? 'down' : null };
};
const lenOf = (clip, meta, cfg) => { const c = meta?.clips?.[clip]; return c ? c.frames / c.fps : cfg.fallbackDuration; };

/**
 * A second man in on a tackle that has just begun (pc: pairedContact's answer for the first): he gets his arms round
 * the carrier's chest from his own side and rides him down, clear of the first tackler. c: { x, z, heading }; o: { angle
 * (his, on the carrier; default from the positions), meta, scale (his), lungeMps }. -> { action, delay (he runs to his
 * place first), from (start the clip this far in, s: he was late), duration, contactAt, place(t, from) -> root, rest() -> as restAt } with t from the pair's start, or null:
 * no clip for him there (the wrong side, a big hit, too far off to be in time).
 */
export function joinContact(pc, c, o = {}) {
  const cfg = pc.cfg, sides = cfg.joins?.[pc.pair]; if (!sides) return null;
  const angle = o.angle ?? hitAngle(c, pc.start.b), off = (j) => Math.abs(wrap(angle - j.at));
  const j = sides.reduce((a, b) => (off(b) < off(a) ? b : a)); if (off(j) > cfg.joinWithin) return null;
  const p = CONTACT_PAIRS[j.pair], k = o.scale ?? 1, m = (k + (pc.scale?.b ?? 1)) / 2;
  const spot = alignedRoot({ x: p.align.x * m, z: p.align.z * m, yaw: p.align.yaw }, pc.b), start = { x: c.x, z: c.z, heading: c.heading ?? spot.heading };
  // in step with the carrier's fall (his clip was solved against it): he starts with it, or, arriving late, that far in
  const gap = Math.hypot(spot.x - start.x, spot.z - start.z), fall = pc.b.delay ?? 0, delay = Math.max(fall, gap / (o.lungeMps > 0 ? o.lungeMps : cfg.lunge.mps));
  const into = delay - fall; if (into > cfg.joinLate) return null;
  const place = (t, from = start) => {
    const u = delay > 0 ? Math.min(1, Math.max(0, t / delay)) : ease(t / cfg.warp), w = ease(t / cfg.warp), b = placeAt(pc, t).b, dx = b.x - pc.b.x, dz = b.z - pc.b.z;
    return { x: from.x + (spot.x + dx - from.x) * u, z: from.z + (spot.z + dz - from.z) * u, heading: wrap(from.heading + wrap(spot.heading - from.heading) * w) };
  };
  const duration = fall + lenOf(p.a, o.meta, cfg);
  return { pair: j.pair, action: pairAction(p.a, cfg), start, delay, from: into, duration, contactAt: Math.max(delay, fall + p.contact), place, rest: () => extra(p.a, o.meta, k, place(duration)) };
}

/**
 * A man landing on the pile: he runs at it and drops across the carrier's chest where the tackle leaves him. c and o as
 * joinContact; o.at: when he sets off (s since the pair began, default now, 0). t in place() is since he set off.
 */
export function pileContact(pc, c, o = {}) {
  const cfg = pc.cfg, P = cfg.pile, k = o.scale ?? 1, at = o.at ?? 0, bk = pc.scale?.b ?? 1;
  const endB = o.meta?.clips?.[CONTACT_PAIRS[pc.pair].b]?.end, mine = o.meta?.clips?.[P.action]?.end; if (!endB?.lying || !mine || pc.loop || pc.kind === 'block') return null;   // nobody lands on a man who is still up, or on a block
  const chestOf = (t) => { const b = placeAt(pc, t).b, [x, z] = (endB.chest ?? endB.hips).map((v) => v * bk), cs = Math.cos(b.heading), s = Math.sin(b.heading); return { x: b.x + cs * x + s * z, z: b.z - s * x + cs * z }; };
  const to = chestOf(pc.duration + 1), d = Math.hypot(to.x - c.x, to.z - c.z), [mx, mz] = (mine.chest ?? mine.hips).map((v) => v * k);
  const heading = d > 1e-6 ? Math.atan2(to.x - c.x, to.z - c.z) : (c.heading ?? 0), hx = Math.sin(heading), hz = Math.cos(heading);
  // where he takes off, so that his chest comes down on the carrier's; he lands after the carrier has
  const spot = { x: to.x - hz * mx - hx * mz, z: to.z + hx * mx - hz * mz, heading }, start = { x: c.x, z: c.z, heading: c.heading ?? heading }, land = P.land;
  const run = Math.hypot(spot.x - start.x, spot.z - start.z) / P.mps, wait = pc.duration * 0.6 - at - land;
  if (run > P.maxS) return null;
  const delay = Math.max(run, wait, 0);
  const place = (t, from = start) => {
    const u = delay > 0 ? Math.min(1, Math.max(0, t / delay)) : ease(t / cfg.warp), w = ease(t / cfg.warp);
    return { x: from.x + (spot.x - from.x) * u, z: from.z + (spot.z - from.z) * u, heading: wrap(from.heading + wrap(spot.heading - from.heading) * w) };
  };
  const duration = delay + lenOf(P.action, o.meta, cfg);
  return { pair: 'pile', action: P.action, start, delay, from: 0, duration, contactAt: delay + land, place, rest: () => extra(P.action, o.meta, k, place(duration)) };
}
