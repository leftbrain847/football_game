/**
 * 3d_engine's paired contact as the game's `PlayerKit.contact` (pure: no three.js, no assets but the motion meta), so
 * the real kit and the headless move harness (test/game/move_anim_harness.ts) place the same pairs.
 */
import { CONTACT, pairedContact, placeAt, restAt } from '3d_engine/kits/football/contact.js';
import type { Contact } from '../../game/motion_pick';
import type { ContactPair, Root2 } from './players';

/** The get-up each way of lying plays (FOOTBALL_ACTIONS), and the clip whose length it takes. */
export const GET_UP: Record<string, { action: string; clip: string }> = { down: { action: 'get_up', clip: 'getup' }, down_back: { action: 'get_up_back', clip: 'getup_back' } };

/** The kit's contact: `meta` is motions.json, `clipSec` each clip's length (s). */
export function kitContact(meta: unknown, clipSec: Record<string, number>) {
  return (c: Contact, a: Root2, b: Root2, scale?: { a: number; b: number }): ContactPair | null => {
    const pc = pairedContact(c.kind, a, b, { angle: c.angle, speed: c.speedMps, dive: c.dive, meta, scale, cfg: { ...CONTACT, front: c.frontRad } });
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
