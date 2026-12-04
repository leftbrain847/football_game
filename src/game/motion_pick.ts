/**
 * Which 3d_engine motion action each player plays (kits/football/motions.js `FOOTBALL_ACTIONS`), from the engine's view
 * of him (his action, speed, the ball) and this tick's events. Pure and presentation-only: the sim never reads it.
 *
 * Events start one-shots that hold for their clip's length (a juke, a handoff, a wrap, a fall, a celebration); a
 * carrier's move is retimed so the clip lasts as long as the move does in the sim. Between one-shots, the player's
 * state picks a loop (a stance, the run blend, a pass set, a block, lying down).
 */
import type { DiskRole, MoveKind, PlayerAction, SimEvent, Vec } from '../../engine/src';

export interface MotionPickConfig {
  /** Seconds each one-shot clip lasts at rate 1 (from the kit's motions.json; tests use their own). */
  clipSec: Record<string, number>;
  /** How long each carrier move lasts in the sim, ms (engine `config.moves.moves[kind].durationMs`). */
  moveMs: Partial<Record<MoveKind, number>>;
  /** A retimed move plays between these rates (too fast reads as a glitch, too slow as a float). */
  rate: [number, number];
  /**
   * Moves whose clip plays at its own pace instead of being squeezed into the sim's move: the truck's shoulder lands at
   * the hit (about 0.3 s after the flick) and he drives through; the stiff-arm's arm locks out as the man arrives; the
   * slide sits down feet first, unhurried (the whistle doesn't stop it). Rate 1 = the clip as captured.
   */
  moveRate: Partial<Record<MoveKind, number>>;
  /** Where each move's clip starts (s in): the juke from its plant, so the cut lands as the sim steps across. */
  moveFrom: Partial<Record<string, number>>;
  /** A catch made at more than this ground speed is caught over the shoulder, on the run (m/s). */
  catchOnRunMps: number;
  /** Moving backward (velocity against facing) faster than this is a backpedal (m/s). */
  backpedalMps: number;
  /** After the whistle, a runner slower than this (m/s) stands (the view stops; his legs shouldn't run on in place). */
  standMps: number;
}

export const DEFAULT_MOTION_PICK: MotionPickConfig = {
  clipSec: {},
  moveMs: {},
  rate: [0.8, 2.6],
  moveRate: { truck: 1.25, stiffArm: 1, slide: 1.3, juke: 1.3 },
  moveFrom: { juke: 0.2, juke_r: 0.2 },
  catchOnRunMps: 4,
  backpedalMps: 1.2,
  standMps: 0.6,
};

/** The kit's action for each carrier move (burst stays a loop: it changes the stride, not a one-shot). */
export const MOVE_ACTION: Partial<Record<MoveKind, string>> = {
  juke: 'juke', spin: 'spin', truck: 'truck', hurdle: 'hurdle', stiffArm: 'stiff_arm', protect: 'protect', slide: 'slide',
};

/**
 * A move's action, by the way it goes: the captured juke plants the right foot and breaks to his left; a juke to his
 * right (the engine's `dir` +1) plays it mirrored (`juke_r`).
 */
export const moveAction = (move: MoveKind, dir: -1 | 0 | 1): string | undefined => (move === 'juke' && dir > 0 ? 'juke_r' : MOVE_ACTION[move]);

/** The one-shot clip each cue action plays (for its length); actions not here hold for `fallbackSec`. */
const CLIP_OF: Record<string, string> = {
  stiff_arm: 'stiff_arm', protect: 'protect', handoff_take: 'handoff_take', catch_over: 'catch_over', tackle_wrap: 'wrap',
  rush_swim: 'rush_swim', rush_rip: 'rush_rip', block_engage: 'engage', tackle_dive: 'dive',
};
const fallbackSec = 0.8;

export interface MotionInput {
  id: string;
  role: DiskRole;
  side: 'offense' | 'defense';
  action: PlayerAction;
  playType: 'run' | 'pass';
  /** Sim time of the view, ms. */
  timeMs: number;
  /** View tick: events are read once per tick. */
  tick: number;
  speedMps: number;
  /** Moving against the way he faces (a backpedal, a QB's drop). */
  backward: boolean;
  carrying: boolean;
  /** This tick's events. */
  events: readonly SimEvent[];
  /** The whistle has gone (the play is over; the caller winds his speed down). */
  dead?: boolean;
}

export interface MotionPick {
  action: string;
  speed: number;
  rate: number;
  /** The frame a one-shot starts: play it from the top even if the same action is on (a second juke). */
  restart?: boolean;
  /** …starting this far into its clip, s. */
  from?: number;
}

/** A player's picker state: the one-shot holding, the last tick whose events were read, and whether he slid (he lies on his back once the play is dead). */
export interface PickState {
  cue: { action: string; untilMs: number; rate: number; from?: number } | null;
  tick: number;
  slid?: boolean;
}

export const newPickState = (): PickState => ({ cue: null, tick: -1 });

const clamp = (x: number, [lo, hi]: [number, number]) => Math.min(hi, Math.max(lo, x));

/** The one-shot this player's events start, if any (the last that applies wins). */
export function cueOf(i: MotionInput, c: MotionPickConfig): { action: string; rate: number; from?: number } | null {
  let cue: { action: string; rate: number; from?: number } | null = null;
  const set = (action: string, rate = 1, from?: number) => { cue = from ? { action, rate, from } : { action, rate }; };
  for (const e of i.events) {
    switch (e.type) {
      case 'handoff': if (e.fromId === i.id) set('handoff'); else if (e.toId === i.id) set('handoff_take'); break;
      case 'catch': if (e.receiverId === i.id) set(i.speedMps > c.catchOnRunMps ? 'catch_over' : 'catch'); break;
      case 'interception': if (e.defenderId === i.id) set(i.speedMps > c.catchOnRunMps ? 'catch_over' : 'catch'); break;
      case 'jump': if (e.defenderId === i.id) set('catch_high'); break;
      case 'engage': if (e.blockerId === i.id) set('block_engage'); break;
      case 'shed': if (e.rusherId === i.id) set('rush_rip'); break;
      case 'rushMove': if (e.defenderId === i.id) set(e.made ? 'rush_swim' : 'rush_rip'); break;
      case 'tackle': if (e.tacklerId === i.id) set('tackle_wrap'); else if (e.carrierId === i.id) set('fall'); break;
      case 'sack': if (e.rusherId === i.id) set('tackle_wrap'); else if (e.qbId === i.id) set('fall'); break;
      case 'dive': if (e.defenderId === i.id) set('tackle_dive'); break;
      case 'brokenTackle': if (e.defenderId === i.id) set('fall'); break;
      case 'touchdown': if (e.scorerId === i.id) set('celebrate'); break;
      case 'move': {
        if (e.carrierId !== i.id) break;
        const a = moveAction(e.move, e.dir);
        if (!a) break;
        const from = c.moveFrom[a] ?? 0;
        const clip = (c.clipSec[CLIP_OF[a] ?? a] ?? fallbackSec) - from, ms = c.moveMs[e.move], own = c.moveRate[e.move];
        // Retimed to the sim (the clip lasts as long as the move does), unless the move plays at its own pace.
        set(a, own ?? (ms ? clamp(clip / (ms / 1000), c.rate) : 1), from);
        break;
      }
      default: break;
    }
  }
  return cue;
}

/** The loop for his state when no one-shot holds. */
export function loopOf(i: MotionInput, c: MotionPickConfig): MotionPick {
  const speed = i.speedMps, at = (action: string) => ({ action, speed, rate: 1 });
  if (i.dead && speed < c.standMps && (i.action === 'run' || i.action === 'carry' || i.action === 'catch')) return at('idle');
  switch (i.action) {
    case 'stance':
      return at(i.role === 'QB' ? 'stance_qb_gun' : i.role === 'OL' || i.role === 'DL' ? 'stance3' : 'stance2');
    case 'down':
      return at('down');
    case 'tackle':
    case 'idle':
      return at('idle');
    case 'throw':
      return at('throw');
    case 'catch':
      return at(speed > c.catchOnRunMps ? 'catch_over' : 'catch');
    case 'engaged':
      return at(i.side === 'defense' ? 'bull_rush' : i.playType === 'run' ? 'block_drive' : 'block');
    case 'block':
      return at(i.playType === 'pass' ? 'pass_set' : 'block_drive');
    case 'carry':
      // A QB holding it in the pocket drops back with it at his chest; anyone else runs with it tucked.
      if (i.role === 'QB' && i.playType === 'pass' && (i.backward || speed < 1)) return at('qb_drop');
      return at('carry');
    case 'run':
    default:
      return at(i.backward && speed > c.backpedalMps ? 'backpedal' : 'run');
  }
}

/** One frame: read new events (once per tick), keep a holding one-shot, else the loop. */
export function pickMotion(st: PickState, i: MotionInput, c: MotionPickConfig = DEFAULT_MOTION_PICK): { state: PickState; pick: MotionPick } {
  let cue = st.cue, fresh = false, slid = st.slid ?? false;
  if (i.tick !== st.tick) {
    const n = cueOf(i, c);
    if (n) {
      const from = n.from ?? 0;
      cue = { action: n.action, rate: n.rate, untilMs: i.timeMs + (((c.clipSec[CLIP_OF[n.action] ?? n.action] ?? fallbackSec) - from) / n.rate) * 1000, ...(from ? { from } : {}) };
      fresh = true;
      slid = n.action === 'slide';
    }
  }
  // A one-shot holds until its clip is done; a new play (presnap) clears it.
  if (cue && (i.timeMs >= cue.untilMs || i.action === 'stance')) cue = null;
  if (i.action === 'stance') slid = false;
  let pick: MotionPick;
  if (cue) {
    pick = { action: cue.action, speed: i.speedMps, rate: cue.rate };
    if (fresh) {
      pick.restart = true;
      if (cue.from) pick.from = cue.from;
    }
  } else if (slid && i.dead) pick = { action: 'down_back', speed: 0, rate: 1 }; // he gave himself up: he stays down
  else pick = loopOf(i, c);
  return { state: { cue, tick: i.tick, ...(slid ? { slid } : {}) }, pick };
}

// ---------------------------------------------------------------------------------------------------------------------
// Contact: which collisions play 3d_engine's paired clips (kits/football/contact.js `pairedContact`), between whom, from
// which angle, and what each body does once his half is over. Pure: the client places the pair (`placeAt`) and plays it.

/** A collision as 3d_engine's `pairedContact` takes it: a is the tackler (the trucked or missing defender, a blocker), b the carrier (the rusher). */
export type ContactKind = 'tackle' | 'truck' | 'broken' | 'block';

export interface Contact {
  kind: ContactKind;
  aId: string;
  bId: string;
  /** Where the hit comes from on b: radians from b's facing toward his left (0 head-on, ±π/2 his left/right, ±π behind). */
  angle: number;
  /** The head-on cone for this hit (radians): wider than `angle` → the side or behind variant. A sack narrows it. */
  frontRad: number;
  /** A shoestring dive at his feet. */
  dive: boolean;
  sack: boolean;
  /** b's speed into the hit, m/s (the pile's momentum). */
  speedMps: number;
  /**
   * Who the pair takes off the sim while it plays: 'both' (the whistle went: a tackle or a sack), 'a' (the carrier runs
   * on and the sim keeps him: a truck, a broken tackle), 'none' (a block: both stay where the sim has them, squared up).
   */
  holds: 'both' | 'a' | 'none';
}

export interface ContactPickConfig {
  /** Metres per yard. */
  yardM: number;
  /** 3d_engine's head-on cone (`CONTACT.front`): within it a tackle is head-on. */
  frontRad: number;
  /** A sack is head-on only inside this narrower cone; otherwise the side or behind tackle (a rusher off the edge, the blind side). */
  sackFrontRad: number;
  /** 3d_engine's behind cone (`CONTACT.behind`): past it the hit comes from behind. */
  behindRad: number;
  /** A tackle this soon (ms) after the tackler's dive is the shoestring. */
  diveWindowMs: number;
  /** A tackle from behind on a carrier outrunning the tackler by this much (m/s) is a shoestring dive too; null: never. */
  chaseDiveMps: number | null;
  /** A carrier move that beats a defender within this reach (yd) plays his missed tackle (the broken pair). */
  missReachYds: number;
  /** The carrier moves whose beaten defender plays the missed tackle (the truck has its own pair). */
  missMoves: readonly MoveKind[];
  /** A whistle with no tackle (forward progress stopped, the clock on his carry ran out): the nearest defender within this (yd) takes him down. */
  whistleReachYds: number;
}

export const DEFAULT_CONTACT_PICK: ContactPickConfig = {
  yardM: 0.9144,
  frontRad: (50 * Math.PI) / 180,
  sackFrontRad: (20 * Math.PI) / 180,
  behindRad: (125 * Math.PI) / 180,
  diveWindowMs: 700,
  chaseDiveMps: 1.5,
  missReachYds: 1.6,
  missMoves: ['juke', 'spin', 'stiffArm'],
  whistleReachYds: 1.8,
};

/** What a contact reads of a player: the engine's view of him (field yards, yd/s, facing in radians). */
export interface ContactBody {
  id: string;
  side?: 'offense' | 'defense';
  pos: Vec;
  vel: Vec;
  facing: number;
  action?: PlayerAction;
}

const wrapPi = (a: number) => {
  let x = (a + Math.PI) % (2 * Math.PI);
  if (x < 0) x += 2 * Math.PI;
  return x - Math.PI;
};

/**
 * The angle of a hit from `from` on `on`, in the engine's frame (x toward the right sideline, y downfield; facing 0 =
 * right sideline): radians from his facing toward his left. The engine's frame is right-handed seen from above, so +90°
 * from his facing is his left, as in 3d_engine's `hitAngle` on the world (the view flip keeps the sides).
 */
export function hitAngleOf(from: Vec, on: { pos: Vec; facing: number }): number {
  const dx = from.x - on.pos.x, dy = from.y - on.pos.y, c = Math.cos(on.facing), s = Math.sin(on.facing);
  return Math.atan2(-s * dx + c * dy, c * dx + s * dy);
}

/** The side a hit comes from, as 3d_engine's `hitSide` (with this contact's head-on cone). */
export function sideOf(angle: number, frontRad: number, behindRad: number): 'front' | 'left' | 'right' | 'behind' {
  const a = wrapPi(angle);
  if (Math.abs(a) < frontRad) return 'front';
  if (Math.abs(a) > behindRad) return 'behind';
  return a > 0 ? 'left' : 'right';
}

/** Recent dives (defender id → sim ms), carried tick to tick, so a tackle that follows a dive plays the shoestring. */
export type ContactMemory = Record<string, number>;

const speedOf = (p: ContactBody | undefined, yardM: number) => (p ? Math.hypot(p.vel.x, p.vel.y) * yardM : 0);
const rankOf = (k: Contact) => (k.holds === 'both' ? 3 : k.holds === 'a' ? 2 : 1);

/**
 * This tick's contacts, from the engine's events and the two players' positions, headings and speeds. One per player:
 * a stronger one (a tackle over a block) wins. `memory` (recent dives) is returned updated.
 */
export function contactsOf(
  view: { timeMs: number; players: readonly ContactBody[]; events: readonly SimEvent[]; ball: { carrierId: string | null } },
  memory: ContactMemory,
  c: ContactPickConfig = DEFAULT_CONTACT_PICK,
): { contacts: Contact[]; memory: ContactMemory } {
  const by = new Map(view.players.map((p) => [p.id, p]));
  const mem: ContactMemory = {};
  for (const [id, t] of Object.entries(memory)) if (view.timeMs - t <= c.diveWindowMs) mem[id] = t;
  const out: Contact[] = [];
  const add = (kind: ContactKind, aId: string, bId: string | null, o: { sack?: boolean; dive?: boolean; holds: Contact['holds'] }) => {
    const a = by.get(aId), b = bId ? by.get(bId) : undefined;
    if (!a || !b || a.id === b.id) return;
    const angle = hitAngleOf(a.pos, b);
    const sack = !!o.sack;
    const frontRad = sack ? c.sackFrontRad : c.frontRad;
    let dive = !!o.dive;
    // A tackler chasing a faster carrier from behind leaves his feet for the shoestring.
    if (kind === 'tackle' && !sack && c.chaseDiveMps !== null && sideOf(angle, frontRad, c.behindRad) === 'behind' && speedOf(b, c.yardM) - speedOf(a, c.yardM) >= c.chaseDiveMps) dive = true;
    const contact: Contact = { kind, aId, bId: b.id, angle, frontRad, dive, sack, speedMps: speedOf(b, c.yardM), holds: o.holds };
    for (let i = out.length - 1; i >= 0; i--) {
      const k = out[i]!;
      if (k.aId === aId || k.bId === aId || k.aId === b.id || k.bId === b.id) {
        if (rankOf(k) > rankOf(contact)) return;
        out.splice(i, 1);
      }
    }
    out.push(contact);
  };
  for (const e of view.events) {
    switch (e.type) {
      case 'dive':
        mem[e.defenderId] = e.timeMs;
        break;
      case 'engage':
        add('block', e.blockerId, e.rusherId, { holds: 'none' });
        break;
      case 'block':
        add('block', e.blockerId, e.defenderId, { holds: 'none' });
        break;
      case 'brokenTackle':
        add('broken', e.defenderId, view.ball.carrierId, { holds: 'a' });
        break;
      case 'move': {
        if (!e.defenderId || e.outcome !== 'beat') break;
        if (e.move === 'truck') add('truck', e.defenderId, e.carrierId, { holds: 'a' });
        else if (c.missMoves.includes(e.move)) {
          const a = by.get(e.defenderId), b = by.get(e.carrierId);
          if (a && b && Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y) <= c.missReachYds) add('broken', e.defenderId, e.carrierId, { holds: 'a' });
        }
        break;
      }
      case 'tackle':
        add('tackle', e.tacklerId, e.carrierId, { dive: e.tacklerId in mem, holds: 'both' });
        break;
      case 'sack':
        add('tackle', e.rusherId, e.qbId, { sack: true, holds: 'both' });
        break;
      case 'ball_down': {
        // Forward progress: the man on him when the whistle went brings him down.
        const cid = view.ball.carrierId ?? e.result.targetId;
        const car = cid ? by.get(cid) : undefined;
        if (e.result.reason !== 'whistle' || !car || out.some((k) => k.bId === car.id)) break;
        let best: ContactBody | null = null, bd = c.whistleReachYds;
        for (const p of view.players) {
          const d = Math.hypot(p.pos.x - car.pos.x, p.pos.y - car.pos.y);
          if (p.side === 'defense' && d <= bd) {
            best = p;
            bd = d;
          }
        }
        if (best) add('tackle', best.id, car.id, { holds: 'both' });
        break;
      }
      default:
        break;
    }
  }
  return { contacts: out, memory: mem };
}

/** A block's pair lasts while both are still engaged in the engine's view. */
export const blockHolds = (a: ContactBody | undefined, b: ContactBody | undefined): boolean => a?.action === 'engaged' && b?.action === 'engaged';

export interface ContactTimingConfig {
  /** A body the sim still plays (a trucked or missed defender) lies this long before he gets up, s. */
  lieS: number;
  /** He gets up this much faster than the captured get-up (the sim wants him back in the play). */
  getUpRate: number;
  /** Back to where the sim has him: at least this long, s… */
  releaseMinS: number;
  /** …and no faster than this, m/s (a long way back is a run, not a slide). */
  catchUpMps: number;
  /** Squaring two blockers up eases in and out over this long, s. */
  lockEaseS: number;
  /** Two blockers moving slower than this (m/s) lock up (the paired loop); faster, they keep the drive or the bull rush. */
  lockMaxMps: number;
  /** Bodies on the ground after a whistle keep everyone else this far (m) from their roots and hips… */
  clearM: number;
  /** …eased in over this long (s), so nobody stands inside the pile. */
  clearEaseS: number;
}

export const DEFAULT_CONTACT_TIMING: ContactTimingConfig = { lieS: 0.5, getUpRate: 2.2, releaseMinS: 0.3, catchUpMps: 7, lockEaseS: 0.18, lockMaxMps: 2.2, clearM: 0.7, clearEaseS: 0.35 };

export type ContactStage = 'pair' | 'down' | 'getup' | 'release' | 'done';

/**
 * Where a held body is in his contact `t` s after it began: his half of the pair (`duration`); then, if the whistle has
 * gone, his clip's last frame for good; if the sim still plays him, down (the last frame) for `lieS`, up (`getUpS` at
 * `getUpRate`), and back to the sim over `releaseS` (`releaseSeconds`). `k`: how far through the stage (0–1).
 */
export function contactStage(t: number, s: { duration: number; lying: boolean; live: boolean; getUpS: number; releaseS: number }, c: ContactTimingConfig = DEFAULT_CONTACT_TIMING): { stage: ContactStage; k: number } {
  const k = (x: number, len: number) => (len > 0 ? Math.min(1, Math.max(0, x / len)) : 1);
  if (t < s.duration) return { stage: 'pair', k: k(t, s.duration) };
  let u = t - s.duration;
  // The whistle went: each holds his clip's last frame (lying or not). Cross-fading into the get-up's first frame instead
  // twists the body through a pose neither clip has.
  if (!s.live) return { stage: 'pair', k: 1 };
  if (s.lying) {
    if (u < c.lieS) return { stage: 'down', k: k(u, c.lieS) };
    u -= c.lieS;
    const up = s.getUpS / c.getUpRate;
    if (u < up) return { stage: 'getup', k: k(u, up) };
    u -= up;
  }
  if (u < s.releaseS) return { stage: 'release', k: k(u, s.releaseS) };
  return { stage: 'done', k: 1 };
}

/** How long the way back to the sim takes for a body `distM` metres from where the sim has him. */
export const releaseSeconds = (distM: number, c: ContactTimingConfig = DEFAULT_CONTACT_TIMING): number => Math.max(c.releaseMinS, distM / c.catchUpMps);

/** A root on the turf (world metres; heading as three's rotation.y: +z turned toward +x). */
export interface Root2 {
  x: number;
  z: number;
  heading: number;
}

/**
 * Two blockers squared up for the lock loop: the pair's spacing (`align`: a's root in b's body space, as 3d_engine's
 * pairs) set about the middle of where the sim has them, b facing a, so neither leaves his sim spot by more than half the gap.
 */
export function lockPlace(a: { x: number; z: number }, b: { x: number; z: number }, align: { x: number; z: number; yaw: number }): { a: Root2; b: Root2 } {
  const h = Math.atan2(a.x - b.x, a.z - b.z), c = Math.cos(h), s = Math.sin(h);
  const ox = c * align.x + s * align.z, oz = -s * align.x + c * align.z;
  const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
  return { b: { x: mx - ox / 2, z: mz - oz / 2, heading: h }, a: { x: mx + ox / 2, z: mz + oz / 2, heading: wrapPi(h + align.yaw) } };
}

/**
 * A body standing inside the pile, moved out of it: the shortest way out of every circle (`clearM` about each downed
 * body's root and hips) by `w` (0–1, eased in by the caller). Presentation only: the sim's spot is unchanged.
 */
export function clearOf(p: { x: number; z: number }, circles: readonly { x: number; z: number }[], r: number, w: number): { x: number; z: number } {
  let x = p.x, z = p.z;
  for (const c of circles) {
    const dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz);
    if (d >= r) continue;
    const ux = d > 1e-6 ? dx / d : 1, uz = d > 1e-6 ? dz / d : 0;
    x += ux * (r - d) * w;
    z += uz * (r - d) * w;
  }
  return { x, z };
}
