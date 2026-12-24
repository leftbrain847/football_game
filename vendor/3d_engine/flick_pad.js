/**
 * The flick pad: a steering stick on one side, a glass plus on the other that is a legend for the flicks the other
 * thumb makes anywhere off the stick. Pure (no DOM, no three.js, no clock): px are CSS px, y down. Drawing is in
 * src/pad_draw.js.
 *
 * Ported from football_game (src/game/flick_pad.ts, two_thumbs.ts) and Undercover (src/render/flick_pad.js,
 * controls.js), same owner. The game supplies its arms (which flicks exist, their words and the actions each can do);
 * the engine does the layout, the side swap, the camera slot, gesture reading, targeting and the arm words.
 *
 *   const arms = padArms([{ arm: 'up', label: 'Tackle', types: ['knockout'] }, { arm: 'down', label: 'Engage', types: ['drag'] }]);
 *   const side = loadControlsSide(localStorage, controlsSideKey('my-game'));   // 'stickRight' (default) | 'stickLeft'
 *   const spots = controlSpots(innerWidth, innerHeight, PAD_LAYOUT, side);   // { stick, pad, camera }
 *   const way = classifyFlick(samples);                                       // 'up' | ... | null
 *   const targets = armTargets(nearby, hero, people, null, arms);             // { up: entry | null, ... }
 *   const words = armWords(targets, arms, { knockout: 'Tackle' });            // { up: 'Tackle' }: drawn inside the arm
 */

/** The pad's look and gesture thresholds (football_game DEFAULT_FLICK_PAD plus Undercover's arm words). */
export const FLICK_PAD = {
  innerR: 32, // the plain flicks' chevrons sit inside this
  outerR: 54, // the pad's edge; out-and-back marks sit between innerR and here
  litMs: 450, // an arm stays lit this long after it fires
  wordMs: 900, // the fired word shows over the pad this long
  litScale: 1.7,
  litGlowPx: 18,
  streakPx: 22,
  streakWidthPx: 7,
  dimAlpha: 0.35, // the pad (or an arm) with nothing to do
  chevronPx: 6,
  diagonalScale: 0.8,
  backTickScale: 0.6,
  backGapPx: 5,
  barHalfW: 17,
  cornerPx: 9,
  grainAlpha: 0.06,
  font: '600 12px -apple-system, system-ui, sans-serif', // system fonts only
  armFont: '700 9px -apple-system, system-ui, sans-serif',
  armWordAt: 42, // px from the centre: an arm's word sits past its chevron
  armLinePx: 10, // a two-word arm word stacks this far apart
  colors: {
    glassTop: 'rgba(255,255,255,0.2)', glassBottom: 'rgba(255,255,255,0.05)', rim: 'rgba(255,255,255,0.55)',
    edgeShade: 'rgba(0,0,0,0.12)', glare: 'rgba(255,255,255,0.38)', short: 'rgba(255,255,255,0.9)',
    diagonal: 'rgba(255,255,255,0.75)', lit: '#ffffff', glow: 'rgba(245,198,68,0.9)', streak: '#f5c644',
    text: 'rgba(255,255,255,0.95)', shadow: 'rgba(0,0,0,0.55)',
  },
  // a flick: out at least flickMinPx within flickMaxMs, mostly along one axis. eight: read diagonals too (football).
  // back: an out-and-back (out at least flickMinPx, ending within backReturnShare of that from the start, in backMaxMs).
  gesture: { flickMinPx: 36, flickMaxMs: 320, axisRatio: 1.6, eight: false, back: false, backMaxMs: 450, backReturnShare: 0.5 },
  glassReachPx: 4, // the glass cross reaches this far past outerR
  stickGrab: 1.35, // a touch within the stick's radius x this grabs it
  frontDeg: 75, // a person-targeted arm takes the nearest valid person within this of where the hero faces
  carriedCost: 100, // m added for the body the hero is carrying: offered only when no other is near
};

/** The steering stick's look and shaping (football_game DEFAULT_STICK_LOOK, Undercover STICK). */
export const PAD_STICK_LOOK = {
  radiusPx: 56, knobR: 18, dead: 0.12, curve: 1.4, dimAlpha: 0.4, label: null,
  knob: { top: 'rgba(255,255,255,0.5)', bottom: 'rgba(255,255,255,0.22)', rim: 'rgba(255,255,255,0.75)' },
  knobHeld: { top: 'rgba(255,255,255,0.72)', bottom: 'rgba(255,255,255,0.38)', rim: 'rgba(255,255,255,0.9)' },
  cue: { deadShare: 0.18, arcRad: 0.5, widthPx: 4, glowPx: 12, tickPx: 7, color: '#f5c644', glow: 'rgba(245,198,68,0.85)' },
};

/**
 * Where the controls sit, px from the screen's edges (football_game DEFAULT_CONTROLS_LAYOUT): the stick bottom right,
 * the pad bottom left; landscape a little further in. `camera`: a round button stacked above the pad, `gapPx` clear of
 * the pad's glass. A layout written as { portrait, landscape } (Undercover's shape) works too.
 */
export const PAD_LAYOUT = {
  stickFromSidePx: 82, stickFromBottomPx: 104, padFromSidePx: 80, padFromBottomPx: 104,
  landscape: { stickFromSidePx: 112, stickFromBottomPx: 104, padFromSidePx: 104, padFromBottomPx: 96 },
  camera: { sizePx: 40, gapPx: 26 },
};

// ------------------------------------------------------------------------------------------------------------------
// Sides (football_game two_thumbs.ts: "L and R stick / d pad to flip. All game modes.")

export const CONTROLS_SIDES = ['stickRight', 'stickLeft'];
export const DEFAULT_CONTROLS_SIDE = 'stickRight';
export const CONTROLS_SIDE_KEY_PREFIX = '3d-engine.controls-side.';

/** The per-device storage key for a game's side. */
export const controlsSideKey = (gameId = 'game') => `${CONTROLS_SIDE_KEY_PREFIX}${gameId}`;

/** A stored value back as a side; anything else is the default. */
export const parseControlsSide = (v) => (CONTROLS_SIDES.includes(v) ? v : DEFAULT_CONTROLS_SIDE);

/** (fallback: a game's own starting side for a player who has never chosen.) The side saved on this device (storage: localStorage or anything with getItem); a storage that throws reads as the default. */
export function loadControlsSide(storage, key = controlsSideKey(), fallback = DEFAULT_CONTROLS_SIDE) {
  try { const v = storage?.getItem?.(key); return CONTROLS_SIDES.includes(v) ? v : fallback; } catch { return fallback; }
}

/** Save the side on this device; false when the storage refused (private mode: this session only). */
export function saveControlsSide(storage, side, key = controlsSideKey()) {
  try { storage?.setItem?.(key, parseControlsSide(side)); return !!storage?.setItem; } catch { return false; }
}

/** Which thumb steers and which flicks. */
export function thumbSides(side = DEFAULT_CONTROLS_SIDE) {
  return side === 'stickLeft' ? { steer: 'left', flick: 'right' } : { steer: 'right', flick: 'left' };
}

const SWAP = { right: 'left', left: 'right', Right: 'Left', Left: 'Right' };
/** Controls words written for the default sides ("Right thumb steers"), with right and left swapped for 'stickLeft'. */
export function sideWords(text, side = DEFAULT_CONTROLS_SIDE) {
  return side === 'stickLeft' ? String(text).replace(/\b(right|left|Right|Left)\b/g, (w) => SWAP[w] ?? w) : String(text);
}

/**
 * Where the stick, the pad and the camera button sit on a `w` x `h` screen: stick bottom right, pad bottom left, either
 * way up, the camera button straight above the pad; 'stickLeft' mirrors all three across the screen.
 */
export function controlSpots(w, h, c = PAD_LAYOUT, side = DEFAULT_CONTROLS_SIDE, pad = FLICK_PAD) {
  const l = w > h ? (c.landscape ?? c.portrait ?? c) : (c.portrait ?? c);
  const stick = { x: w - l.stickFromSidePx, y: h - l.stickFromBottomPx };
  const p = { x: l.padFromSidePx, y: h - l.padFromBottomPx };
  const cam = c.camera ?? PAD_LAYOUT.camera, reach = pad.outerR + (pad.glassReachPx ?? 4); // the glass's edge
  const camera = { x: p.x, y: p.y - reach - cam.gapPx - cam.sizePx / 2, r: cam.sizePx / 2 };
  if (side !== 'stickLeft') return { stick, pad: p, camera };
  return { stick: { x: w - stick.x, y: stick.y }, pad: { x: w - p.x, y: p.y }, camera: { ...camera, x: w - camera.x } };
}

// ------------------------------------------------------------------------------------------------------------------
// Arms

/** Where each mark sits and how it's drawn (football_game SPOTS): bars, corners (diagonals), out-and-back marks. */
export const PAD_SPOTS = {
  left: { from: [-12, 0], to: [-24, 0], glyph: 'flick' },
  right: { from: [12, 0], to: [24, 0], glyph: 'flick' },
  up: { from: [0, -12], to: [0, -24], glyph: 'flick' },
  down: { from: [0, 12], to: [0, 24], glyph: 'flick' },
  upLeft: { from: [-22, -22], to: [-30, -30], glyph: 'diagonal' },
  upRight: { from: [22, -22], to: [30, -30], glyph: 'diagonal' },
  downLeft: { from: [-22, 22], to: [-30, 30], glyph: 'diagonal' },
  downRight: { from: [22, 22], to: [30, 30], glyph: 'diagonal' },
  upBack: { from: [0, -36], to: [0, -46], glyph: 'back' },
  downBack: { from: [0, 36], to: [0, 46], glyph: 'back' },
};

/**
 * A game's arms: each { arm, label, types?, ... } (arm one of PAD_SPOTS' ways; label the word when it fires; types the
 * action types it can do, first match wins; anything else the game wants kept, e.g. football's move) with its spot.
 */
export function padArms(list) {
  return list.map((a) => {
    const spot = PAD_SPOTS[a.arm];
    if (!spot) throw new Error(`padArms: unknown arm '${a.arm}'`);
    return { types: [], ...spot, ...a };
  });
}

/** The four plain arms with no actions: a game passes its own to padArms. */
export const PAD_ARMS = padArms([
  { arm: 'up', label: 'Up' }, { arm: 'down', label: 'Down' }, { arm: 'left', label: 'Left' }, { arm: 'right', label: 'Right' },
]);

/** The word for an entry: the game's word for its type, else the arm's own label. */
export function fireWord(entry, arm, arms = PAD_ARMS, words = {}) {
  return words[entry?.type] ?? entry?.label ?? arms.find((a) => a.arm === arm)?.label ?? '';
}

/** Each arm's word for the entry armTargets picked ({ up: 'Tackle' }); arms with nothing to do are left out. */
export function armWords(targets, arms = PAD_ARMS, words = {}) {
  return Object.fromEntries(arms.filter((a) => targets?.[a.arm]).map((a) => [a.arm, fireWord(targets[a.arm], a.arm, arms, words)]));
}

/** Which arms can act now ({ up: true, ... }); the pad dims when none can. */
export const armReady = (targets, arms = PAD_ARMS) => Object.fromEntries(arms.map((a) => [a.arm, !!targets?.[a.arm]]));

// ------------------------------------------------------------------------------------------------------------------
// Gestures

/** Which way a move of dx, dy goes: one of the four, or with `eight` a diagonal; null when neither axis wins (four). */
export function flickWay(dx, dy, G = FLICK_PAD.gesture) {
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || (dx === 0 && dy === 0)) return null;
  const ax = Math.abs(dx), ay = Math.abs(dy);
  if (ax >= ay * G.axisRatio) return dx > 0 ? 'right' : 'left';
  if (ay >= ax * G.axisRatio) return dy > 0 ? 'down' : 'up';
  if (!G.eight) return null;
  return `${dy > 0 ? 'down' : 'up'}${dx > 0 ? 'Right' : 'Left'}`;
}

/**
 * A touch's samples [{x, y, at}] as a flick way, or null (a tap, a slow drag, a diagonal on a four-way pad). With
 * `back`, an up or down that returns near its start is 'upBack' / 'downBack'.
 */
export function classifyFlick(samples, gesture = FLICK_PAD.gesture) {
  if (!samples || samples.length < 2) return null;
  const G = { ...FLICK_PAD.gesture, ...gesture }; // a partial config keeps the other thresholds
  const a = samples[0], b = samples[samples.length - 1], ms = b.at - a.at;
  if (!Number.isFinite(ms) || ms < 0) return null;
  if (G.back && ms <= G.backMaxMs) {
    let far = a, farD = 0;
    for (const s of samples) { const d = Math.hypot(s.x - a.x, s.y - a.y); if (d > farD) { far = s; farD = d; } }
    const home = Math.hypot(b.x - a.x, b.y - a.y);
    if (farD >= G.flickMinPx && home <= farD * G.backReturnShare) {
      const way = flickWay(far.x - a.x, far.y - a.y, { ...G, eight: false });
      if (way === 'up' || way === 'down') return `${way}Back`;
    }
  }
  if (ms > G.flickMaxMs) return null;
  const dx = b.x - a.x, dy = b.y - a.y;
  if (Math.hypot(dx, dy) < G.flickMinPx) return null;
  return flickWay(dx, dy, G);
}

// ------------------------------------------------------------------------------------------------------------------
// Targeting (Undercover): what each arm would do now

/** Is a point at (x, z) within deg of where someone at p (x, z, heading; 0 = +z) faces? */
export function inFront(p, x, z, deg = FLICK_PAD.frontDeg) {
  const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
  if (d < 1e-6) return true;
  return (dx * Math.sin(p.heading) + dz * Math.cos(p.heading)) / d >= Math.cos((deg * Math.PI) / 180);
}

/** Distance, stretched for people off to the side, so the one straight ahead beats a slightly nearer one beside you. */
export function aimCost(p, at) {
  const dx = at.x - p.x, dz = at.z - p.z, d = Math.hypot(dx, dz);
  const cos = d < 1e-6 ? 1 : (dx * Math.sin(p.heading) + dz * Math.cos(p.heading)) / d;
  return d * (2 - cos);
}

/** Is this person down (knocked out or dead)? */
export const personDown = (p) => !!p && (p.alive === false || p.conscious === false);

/**
 * What each arm would do now: { arm: entry | null }. `nearby`: the game's offered actions [{ type, targetId?, disabled? }].
 * An entry without a person (a door, a drop) wins at once; person entries take the nearest valid person in front of
 * the hero (a body on the ground: nearest, no facing test). The body the hero carries (player.carrying) comes last.
 * `where` (id -> {x, z, heading}) may give drawn places for the facing test.
 */
export function armTargets(nearby, player, people = [], where = null, arms = PAD_ARMS, C = FLICK_PAD) {
  const byId = new Map((people ?? []).map((p) => [p.id, p]));
  const out = {};
  for (const a of arms) {
    out[a.arm] = null;
    for (const type of a.types ?? []) {
      const list = (nearby ?? []).filter((n) => n.type === type && !n.disabled);
      if (!list.length) continue;
      const plain = list.filter((n) => !n.targetId);
      if (plain.length) { out[a.arm] = plain[0]; break; }
      const me = where?.get?.('player') ?? player, pl = { x: me.x, z: me.z, heading: me.heading ?? player.heading ?? 0 };
      const cands = list.map((n) => {
        const sp = byId.get(n.targetId), down = personDown(sp);
        return down ? { n, at: sp, from: player, down } : { n, at: where?.get?.(n.targetId) ?? sp, from: pl, down };
      }).filter((c) => c.at && (c.down || inFront(pl, c.at.x, c.at.z, C.frontDeg)))
        .map((c) => ({ ...c, cost: (c.down ? Math.hypot(c.at.x - c.from.x, c.at.z - c.from.z) : aimCost(pl, c.at)) + (c.n.targetId === player.carrying ? C.carriedCost : 0) }))
        .sort((u, v) => u.cost - v.cost);
      if (cands.length) { out[a.arm] = cands[0].n; break; }
    }
  }
  return out;
}

// ------------------------------------------------------------------------------------------------------------------
// Lit arm, stick

/** The arm lit now: the last fired, for litMs. */
export function padLit(last, now, C = FLICK_PAD) {
  return last && now - last.at >= 0 && now - last.at < C.litMs ? last.arm : null;
}

/** The arm lit now and how far through its light (t 0 just fired .. 1 out), or null. */
export function padLitAt(last, now, C = FLICK_PAD) {
  const arm = padLit(last, now, C);
  return arm ? { arm, t: (now - last.at) / Math.max(1, C.litMs) } : null;
}

/** The fired word while it shows (last word: { text, at }), or null. */
export const padWordAt = (word, now, C = FLICK_PAD) => (word && now - word.at >= 0 && now - word.at < C.wordMs ? word.text : null);

/** A stick offset (px from its centre) as a value: x right, y down, m 0..1 after the dead zone and the curve. */
export function padStickValue(dx, dy, S = PAD_STICK_LOOK) {
  const r = Math.hypot(dx, dy) / S.radiusPx;
  if (r < S.dead) return { x: 0, y: 0, m: 0 };
  const m = Math.pow(Math.min(1, (r - S.dead) / (1 - S.dead)), S.curve), k = m / (r * S.radiusPx);
  return { x: dx * k, y: dy * k, m };
}

/** The knob's drawn offset: the thumb's, held to the rim. */
export function padKnob(dx, dy, S = PAD_STICK_LOOK) {
  const r = Math.min(1, S.radiusPx / Math.max(1, Math.hypot(dx, dy)));
  return { x: dx * r, y: dy * r };
}

/** The stick's rim cue: which way it's pushed (radians, 0 right, y down) and how far (0..1); null near the middle. */
export function stickCue(knob, radiusPx = PAD_STICK_LOOK.radiusPx, S = PAD_STICK_LOOK) {
  if (!knob || radiusPx <= 0) return null;
  const share = Math.hypot(knob.x, knob.y) / radiusPx, dead = S.cue.deadShare;
  if (share <= dead) return null;
  return { angle: Math.atan2(knob.y, knob.x), strength: Math.min(1, (share - dead) / Math.max(1e-6, 1 - dead)) };
}

/** Is a touch at (x, y) on the stick (within its radius times `grab`)? */
export const onStick = (x, y, spots, S = PAD_STICK_LOOK, grab = FLICK_PAD.stickGrab) => Math.hypot(x - spots.stick.x, y - spots.stick.y) <= S.radiusPx * grab;
