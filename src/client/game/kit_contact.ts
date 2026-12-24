/**
 * 3d_engine's paired contact as the game's `PlayerKit.contact` (pure: no three.js, no assets but the motion meta), so
 * the real kit and the headless move harness (test/game/move_anim_harness.ts) place the same pairs. The carrier's moves
 * add contacts the tackler plays on his own (`SOLO`): no pair to stand in, he reacts where he is.
 */
import * as contactModule from '3d_engine/kits/football/contact.js';
import { CONTACT, pairedContact, placeAt, restAt } from '3d_engine/kits/football/contact.js';
import type { Contact, ContactKind } from '../../game/motion_pick';
import type { ContactExtra, ContactPair, Root2 } from './players';

/** Lane AN's exports of the kit's contact.js: any the vendored copy lacks, the game does without (today's drawing). */
export interface NextContactApi {
  joinContact?: (primary: unknown, c: Root2, o: { angle: number; meta: unknown; scale: number }) => ContactExtra | null;
  pileContact?: (primary: unknown, c: Root2, o: { meta: unknown; scale: number }) => ContactExtra | null;
  pairedContact?: typeof pairedContact;
}

/** The get-up each way of lying plays (FOOTBALL_ACTIONS), and the clip whose length it takes. */
export const GET_UP: Record<string, { action: string; clip: string }> = { down: { action: 'get_up', clip: 'getup' }, down_back: { action: 'get_up_back', clip: 'getup_back' } };

/** A solo reaction's action and the clip whose length (and end) it takes. */
export interface SoloClip { action: string; clip: string }

/**
 * What the tackler plays on his own, by kind: the action and its clip. Juked or spun, he lunges at the carrier and
 * misses (the broken tackle's dive, onto his front); stiff-armed, he stumbles off the arm (the captured stumble); a
 * stiff-arm that fails, he rips through it on his sim spot (`follow`). A stiff-arm's reactions go a way: the stumble
 * staggers off to his right and the rip uppercuts with his right arm; `mirror` is each the other way (`soloClip` picks).
 */
export const SOLO: Partial<Record<ContactKind, SoloClip & { aim?: boolean; follow?: boolean; mirror?: SoloClip }>> = {
  miss: { action: 'tk_miss', clip: 'tk_miss', aim: true },
  shoved: { action: 'stumble', clip: 'stumble', mirror: { action: 'stumble_l', clip: 'stumble_l' } },
  ripped: { action: 'rush_rip', clip: 'rush_rip', follow: true, mirror: { action: 'rush_rip_l', clip: 'rush_rip_l' } },
};

/** Where the stiff-arm comes from: the carrier's shoulder of that arm, this far to the side and ahead of his root (m). */
export const STIFF_ARM_SHOULDER = { sideM: 0.2, aheadM: 0.3 };

/**
 * The tackler's solo reaction to a stiff-arm, in his own frame (roots as three's: heading turns +z toward +x; a body's +x
 * is his left). Shoved: the way the game knocks him (`Contacts` `knock`: off the carrier's line to the side he stands
 * on); off to his left plays the mirrored stumble. Ripped: he rips with the arm on the side the carrier's arm (`arm`,
 * `Contact.arm`: the carrier's +1 right, −1 left; none: right) comes in at; head-on, a right arm comes at his left: the
 * mirrored rip. Other kinds: as `SOLO`.
 */
export function soloClip(kind: ContactKind, arm: -1 | 1 | undefined, a: Root2, b: Root2): SoloClip | null {
  const s = SOLO[kind];
  if (!s) return null;
  if (!s.mirror) return { action: s.action, clip: s.clip };
  // The carrier's left and forward, and the tackler's left, in the world.
  const bx = Math.cos(b.heading), bz = -Math.sin(b.heading), fx = Math.sin(b.heading), fz = Math.cos(b.heading);
  const lx = Math.cos(a.heading), lz = -Math.sin(a.heading);
  let left: number;
  if (kind === 'shoved') {
    const side = (a.x - b.x) * bx + (a.z - b.z) * bz >= 0 ? 1 : -1;
    left = side * (bx * lx + bz * lz);
  } else {
    // The shoulder of his stiff arm: his right is −(his left).
    const k = -(arm ?? 1) * STIFF_ARM_SHOULDER.sideM;
    const px = b.x + k * bx + fx * STIFF_ARM_SHOULDER.aheadM, pz = b.z + k * bz + fz * STIFF_ARM_SHOULDER.aheadM;
    left = (px - a.x) * lx + (pz - a.z) * lz;
  }
  return left > 0 ? s.mirror : { action: s.action, clip: s.clip };
}

interface ClipMeta { clips: Record<string, { frames: number; fps: number; speed?: number; end?: { hips: [number, number]; lying: string | null } }> }

const wrap = (a: number) => {
  let x = (a + Math.PI) % (2 * Math.PI);
  if (x < 0) x += 2 * Math.PI;
  return x - Math.PI;
};

/** The kit's contact: `meta` is motions.json, `clipSec` each clip's length (s). */
export function kitContact(meta: unknown, clipSec: Record<string, number>, api: NextContactApi = { ...contactModule } as NextContactApi) {
  const paired = api.pairedContact ?? pairedContact;
  const m = meta as ClipMeta;
  const solo = (c: Contact, a: Root2, b: Root2, scale = 1): ContactPair => {
    const s = { ...SOLO[c.kind]!, ...soloClip(c.kind, c.arm, a, b)! };
    // He faces the carrier as he lunges at him; otherwise he keeps the way he was facing.
    const heading = s.aim ? Math.atan2(b.x - a.x, b.z - a.z) : a.heading;
    const at: Root2 = { x: a.x, z: a.z, heading };
    const end = m.clips[s.clip]?.end;
    return {
      duration: clipSec[s.clip] ?? 1,
      loop: false,
      align: { x: 0, z: 0, yaw: 0 },
      action: { a: s.action, b: '' },
      delayB: 0,
      ...(s.follow ? { follow: true } : {}),
      place: (t, from) => ({ a: { ...at, heading: wrap(from.a.heading + wrap(heading - from.a.heading) * Math.min(1, t / CONTACT.warp)) }, b: from.b }),
      rest(who) {
        if (who === 'b' || !end || !end.lying) return { ...(who === 'a' ? at : b), action: null, getUp: null, getUpS: 0 };
        const x = end.hips[0] * scale, z = end.hips[1] * scale, cs = Math.cos(heading), sn = Math.sin(heading);
        const action = end.lying === 'back' ? 'down_back' : 'down';
        const up = GET_UP[action]!;
        return { x: at.x + cs * x + sn * z, z: at.z - sn * x + cs * z, heading, action, getUp: up.action, getUpS: clipSec[up.clip] ?? 0 };
      },
    };
  };
  return (c: Contact, a: Root2, b: Root2, scale?: { a: number; b: number }, o?: { lungeMps?: number; lungeMaxS?: number }): ContactPair | null => {
    if (SOLO[c.kind]) return solo(c, a, b, scale?.a ?? 1);
    let pc: ReturnType<typeof pairedContact>;
    try {
      pc = paired(c.kind as 'tackle' | 'truck' | 'broken' | 'block', a, b, { ...(c.hit ? { hit: true } : {}), ...c.variant, angle: c.angle, speed: c.speedMps, dive: c.dive, meta, scale, ...(o?.lungeMps ? { lungeMps: o.lungeMps } : {}), cfg: { ...CONTACT, front: c.frontRad, ...(o?.lungeMaxS ? { lunge: { ...(CONTACT.lunge as Record<string, unknown>), maxS: o.lungeMaxS } } : {}) } });
    } catch (e) {
      // A kit with no drag pair: the carrier is drawn as today.
      if (c.kind === 'drag') return null;
      throw e;
    }
    if (c.kind === 'drag' && !pc.loop) return null;
    return {
      duration: pc.duration,
      loop: pc.loop,
      ...(c.kind === 'drag' && m.clips[pc.b.action]?.speed ? { loopMps: m.clips[pc.b.action]!.speed! } : {}),
      align: pc.align,
      ...(pc.drive ? { driveMps: pc.drive.mps } : {}),
      action: { a: pc.a.action, b: pc.b.action },
      delayB: pc.b.delay,
      delayA: pc.a.delay,
      contactS: pc.contactAt,
      join: (root, angle, k) => api.joinContact?.(pc, root, { angle, meta, scale: k }) ?? null,
      pile: (root, k) => api.pileContact?.(pc, root, { meta, scale: k }) ?? null,
      place: (t, from) => placeAt(pc, t, from),
      rest(who) {
        const r = restAt(pc, who, meta);
        const up = r.action ? GET_UP[r.action] : undefined;
        return { x: r.x, z: r.z, heading: r.heading, action: r.action, getUp: up?.action ?? null, getUpS: up ? (clipSec[up.clip] ?? 0) : 0 };
      },
    };
  };
}
