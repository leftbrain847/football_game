/**
 * 3d_engine's paired contact as the game's `PlayerKit.contact` (pure: no three.js, no assets but the motion meta), so
 * the real kit and the headless move harness (test/game/move_anim_harness.ts) place the same pairs. The carrier's moves
 * add contacts the tackler plays on his own (`SOLO`): no pair to stand in, he reacts where he is.
 */
import { CONTACT, pairedContact, placeAt, restAt } from '3d_engine/kits/football/contact.js';
import type { Contact, ContactKind } from '../../game/motion_pick';
import type { ContactPair, Root2 } from './players';

/** The get-up each way of lying plays (FOOTBALL_ACTIONS), and the clip whose length it takes. */
export const GET_UP: Record<string, { action: string; clip: string }> = { down: { action: 'get_up', clip: 'getup' }, down_back: { action: 'get_up_back', clip: 'getup_back' } };

/**
 * What the tackler plays on his own, by kind: the action and its clip. Juked or spun, he lunges at the carrier and
 * misses (the broken tackle's dive, onto his front); stiff-armed, he stumbles off the arm (the captured stumble); a
 * stiff-arm that fails, he rips through it on his sim spot (`follow`).
 */
export const SOLO: Partial<Record<ContactKind, { action: string; clip: string; aim?: boolean; follow?: boolean }>> = {
  miss: { action: 'tk_miss', clip: 'tk_miss', aim: true },
  shoved: { action: 'stumble', clip: 'stumble' },
  ripped: { action: 'rush_rip', clip: 'rush_rip', follow: true },
};

interface ClipMeta { clips: Record<string, { frames: number; fps: number; end?: { hips: [number, number]; lying: string | null } }> }

const wrap = (a: number) => {
  let x = (a + Math.PI) % (2 * Math.PI);
  if (x < 0) x += 2 * Math.PI;
  return x - Math.PI;
};

/** The kit's contact: `meta` is motions.json, `clipSec` each clip's length (s). */
export function kitContact(meta: unknown, clipSec: Record<string, number>) {
  const m = meta as ClipMeta;
  const solo = (c: Contact, a: Root2, b: Root2, scale = 1): ContactPair => {
    const s = SOLO[c.kind]!;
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
  return (c: Contact, a: Root2, b: Root2, scale?: { a: number; b: number }): ContactPair | null => {
    if (SOLO[c.kind]) return solo(c, a, b, scale?.a ?? 1);
    const pc = pairedContact(c.kind as 'tackle' | 'truck' | 'broken' | 'block', a, b, { angle: c.angle, speed: c.speedMps, dive: c.dive, meta, scale, cfg: { ...CONTACT, front: c.frontRad } });
    return {
      duration: pc.duration,
      loop: pc.loop,
      align: pc.align,
      action: { a: pc.a.action, b: pc.b.action },
      delayB: pc.b.delay,
      place: (t, from) => placeAt(pc, t, from),
      rest(who) {
        const r = restAt(pc, who, meta);
        const up = r.action ? GET_UP[r.action] : undefined;
        return { x: r.x, z: r.z, heading: r.heading, action: r.action, getUp: up?.action ?? null, getUpS: up ? (clipSec[up.clip] ?? 0) : 0 };
      },
    };
  };
}
