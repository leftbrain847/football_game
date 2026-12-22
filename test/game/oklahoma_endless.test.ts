/**
 * A long Oklahoma run (J, 2026-12-22: "it sometimes gets stuck and loops the ball carrier back over the same 5-10 yard
 * stretch"): past 80 yards the drawing moves back under him every 10. The camera and a hit being played must move with it.
 */
import { describe, expect, it } from 'vitest';
import type { PlayState, SimEvent } from '../../engine/src';
import { camera, hooks, start, wait } from './tap_screen_harness';
import { DEFAULT_CONTACT_PICK as C, DEFAULT_SCREEN, toWorld, type ContactBody } from '../../src/game';
import { endlessLook, FIELD_LOOK } from '../../src/game/field_look';
import { OKLAHOMA } from '../../src/game/oklahoma';
import { Contacts } from '../../src/client/game/contact';
import { kitContact } from '../../src/client/game/kit_contact';
import type { PlayerKit, Root2 } from '../../src/client/game/players';
import motionsMeta from '../../vendor/3d_engine/kits/football/assets/players/motions.json';
import { CLIP_SEC } from './move_anim_harness';

describe('a run past the end of the drawn field', () => {
  it.each([[390, 844], [844, 390]])('the camera keeps its place behind him through every slide (%i x %i)', async (w, h) => {
    await start({ drill: { seed: 5 } }, w, h);
    await wait(1500);
    const size = { widthYds: OKLAHOMA.drawn.widthYds, totalYds: OKLAHOMA.drawn.lengthYds }, step10 = Math.abs(toWorld({ x: 0, y: 10 }, 0, 0, size, DEFAULT_SCREEN.yardM).z - toWorld({ x: 0, y: 0 }, 0, 0, size, DEFAULT_SCREEN.yardM).z);
    let gained = 0, last: number | null = null, slides = 0;
    for (let i = 0; i < 4000 && gained < 125; i++) {
      const s = hooks.play() as PlayState, c = s.yac ? s.disks.find((d) => d.id === s.yac!.carrierId) : undefined;
      if (c && s.phase === 'live') {
        gained = c.pos.y - s.losY;
        // The way cleared for him, so the run is long.
        for (const d of s.disks) if (d.side === 'defense' && Math.hypot(d.pos.x - c.pos.x, d.pos.y - c.pos.y) < 6) (d as { pos: { x: number; y: number } }).pos = { x: c.pos.x < 26 ? 50 : 3, y: d.pos.y };
      }
      await wait(16);
      const z = camera().position.z;
      if (last !== null && gained > 60) {
        const by = Math.abs(z - last);
        // A frame of running, or a slide of exactly 10 yards less that frame.
        if (by > 1) { slides++; expect(Math.abs(by - step10)).toBeLessThan(0.35); } else expect(by).toBeLessThan(0.35);
      }
      last = z;
    }
    expect(gained).toBeGreaterThan(120);
    expect(slides).toBeGreaterThanOrEqual(4);
  });
});

describe('the drawn field', () => {
  it('has nothing painted on it that is not the same every 10 yards, under any look', () => {
    for (const look of FIELD_LOOK.looks) expect(endlessLook(look).field).toMatchObject({ numbers: { on: false }, team_area: { on: false }, logo: { on: false } });
  });
});

describe('a hit playing as the drawing slides', () => {
  const KIT = { name: 't', contact: kitContact(motionsMeta, CLIP_SEC) } as unknown as PlayerKit;
  const yardM = C.yardM, up = Math.PI / 2;
  const body = (id: string, y: number, facing: number, mps: number, side: 'offense' | 'defense'): ContactBody => ({ id, pos: { x: 25, y }, facing, vel: { x: 0, y: (Math.sin(facing) * mps) / yardM }, side });
  /** A man trucked, drawn for `frames`; at `slideAt` everything is drawn `dz` metres back. Where each man is drawn, the slide taken out. */
  const draw = (slideAt: number | null, dz = 9.144, jumpAt: number | null = null) => {
    const c = new Contacts(KIT);
    const beat: SimEvent = { type: 'move', carrierId: 'rb', move: 'truck', dir: 1, outcome: 'beat', defenderId: 'lb', timing: 1, timeMs: 1000 };
    const players = [{ ...body('rb', 50, up, 6, 'offense'), action: 'carry' }, { ...body('lb', 51.2, -up, 3, 'defense'), action: 'tackle' }];
    let off = 0, shown = new Map<string, Root2>();
    const out: Record<string, number>[] = [];
    for (let k = 0; k < 60; k++) {
      if (k === slideAt) { c.shift(0, dz); off = dz; for (const [id, r] of shown) shown.set(id, { ...r, z: r.z - dz }); }
      const view = { timeMs: 1000 + (k * 1000) / 60, tick: 20 + Math.floor(k / 3), phase: 'live', players, events: k < 3 ? [beat] : [], ball: { carrierId: 'rb', status: 'held' } } as unknown as Parameters<Contacts['update']>[0];
      const sim = new Map<string, Root2>([['rb', { x: 25 * yardM, z: 50 * yardM + k * 0.1 - off, heading: 0 }], ['lb', { x: 25 * yardM, z: 51.2 * yardM - off + (jumpAt !== null && k >= jumpAt ? 40 : 0), heading: Math.PI }]]);
      const held = c.update(view, 1 / 60, shown.size ? shown : sim, sim);
      shown = new Map([...sim].map(([id, r]) => [id, held.get(id)?.root ?? r]));
      out.push({ rb: shown.get('rb')!.z + off, lb: shown.get('lb')!.z + off, held: held.size });
    }
    return out;
  };
  it('both men are drawn exactly as if it had not slid', () => {
    const still = draw(null), slid = draw(12);
    expect(still[12]!['held']).toBeGreaterThan(0);
    for (let k = 0; k < still.length; k++) for (const id of ['rb', 'lb']) expect(slid[k]![id]!).toBeCloseTo(still[k]![id]!, 6);
  });
  it('a tackler lined up again ahead is there at once, not running the way', () => {
    const f = draw(null, 0, 20);
    expect(f[20]!['lb']! - f[19]!['lb']!).toBeGreaterThan(35);
    expect(f[21]!['lb']).toBeCloseTo(f[20]!['lb']!, 6);
  });
});
