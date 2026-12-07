/**
 * The tackler's lunge (J, 2026-12-06: the start-of-hit slide): a tackle fires with the two still apart, and the tackler
 * covers the gap by running to his place in the pair (3d_engine's `CONTACT.lunge`, `DEFAULT_CONTACT_TIMING.lungeMps`)
 * before his clip starts, instead of the pair sliding him there. Drawn as the screen draws it (`Contacts` with the kit).
 */
import { describe, expect, it } from 'vitest';
import type { SimEvent } from '../../engine/src';
import { DEFAULT_CONTACT_PICK as C, DEFAULT_CONTACT_TIMING as T, type ContactBody } from '../../src/game';
import { Contacts } from '../../src/client/game/contact';
import { kitContact } from '../../src/client/game/kit_contact';
import type { PlayerKit, Root2 } from '../../src/client/game/players';
import motionsMeta from '../../vendor/3d_engine/kits/football/assets/players/motions.json';
import { CLIP_SEC } from './move_anim_harness';

const yardM = C.yardM, up = Math.PI / 2, FPS = 60;
const KIT = { name: 't', contact: kitContact(motionsMeta, CLIP_SEC) } as unknown as PlayerKit;
const body = (id: string, x: number, y: number, facing: number, mps: number, side: 'offense' | 'defense'): ContactBody => ({
  id, pos: { x, y }, facing, vel: { x: (Math.cos(facing) * mps) / yardM, y: (Math.sin(facing) * mps) / yardM }, side,
});
const down: SimEvent = { type: 'ball_down', timeMs: 1000, result: { kind: 'run', outcome: 'gain', reason: 'tackle', points: 0, timeMs: 1000, yards: 3, yacYards: 0, targetId: 'rb', winnerId: 'rb', tacklerId: null, odds: null, missYds: null } } as never;

/** A head-on tackle fired with the tackler `apartYds` (center to center) up the field from the carrier: each frame's holds. */
function draw(apartYds: number, frames = 40) {
  const c = new Contacts(KIT);
  const rb = { ...body('rb', 25, 50, up, 6, 'offense'), action: 'down' as const }, lb = { ...body('lb', 25, 50 + apartYds, -up, 3, 'defense'), action: 'tackle' as const };
  const view = { timeMs: 1000, tick: 20, phase: 'resolved', players: [rb, lb], events: [{ type: 'tackle', tacklerId: 'lb', carrierId: 'rb', timeMs: 1000, yards: 3 }, down], ball: { carrierId: null, status: 'dead', pos: { x: 25, y: 50 } } } as never;
  const w = (x: number, y: number, heading: number): Root2 => ({ x: x * yardM, z: y * yardM, heading });
  const sim = new Map([['rb', w(25, 50, 0)], ['lb', w(25, 50 + apartYds, Math.PI)]]);
  const out: { lb: { root: Root2; action: string | undefined }; rb: { root: Root2; action: string | undefined } }[] = [];
  let held = c.update(view, 1 / FPS, sim, sim, null);
  for (let k = 0; k < frames; k++) {
    out.push({ lb: { root: held.get('lb')!.root, action: held.get('lb')!.force?.action }, rb: { root: held.get('rb')!.root, action: held.get('rb')!.force?.action } });
    held = c.update(view, 1 / FPS, new Map([...sim].map(([id, r]) => [id, held.get(id)?.root ?? r])), sim, null);
  }
  const run = (c as unknown as { runs: { pair: { delayA?: number; delayB: number; action: { a: string; b: string } } }[] }).runs[0]!;
  return { frames: out, pair: run.pair };
}

describe('the tackler lunges into the hit', () => {
  it('in his place already (about a yard apart center to center, the pair\'s own spacing): no lead, the clip at once', () => {
    const { frames, pair } = draw(0.95 / yardM);
    expect(pair.delayA ?? 0).toBe(0);
    expect(frames[0]!.lb.action).toBe(pair.action.a);
  });

  for (const gapYds of [1, 2.2]) {
    it(`a ${gapYds} yd gap: he runs it at one speed (his run gait at the drawn speed), then his clip; the carrier runs on into it`, () => {
      const { frames, pair } = draw(0.95 / yardM + gapYds);
      const lead = pair.delayA ?? 0;
      expect(lead).toBeGreaterThan(0);
      const n = Math.floor(lead * FPS - 1e-9);
      // before his clip: running, at one velocity (the gait's planted feet hold at that speed)
      const v = (k: number) => ({ x: (frames[k + 1]!.lb.root.x - frames[k]!.lb.root.x) * FPS, z: (frames[k + 1]!.lb.root.z - frames[k]!.lb.root.z) * FPS });
      for (let k = 0; k < n; k++) {
        expect(frames[k]!.lb.action).toBe(T.leadAction.a);
        expect(frames[k]!.rb.action).toBe(T.leadAction.b);
        if (k + 2 < n) { const a = v(k), b = v(k + 1); expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(1e-6); }
      }
      expect(frames[n]!.lb.action).toBe(pair.action.a);
      // the whole gap is his own travel: he ran toward the carrier, and no frame of his clip slides him faster than the
      // carrier's skid carries the pair (6 m/s) plus a margin
      expect(frames[n]!.lb.root.z).toBeLessThan(frames[0]!.lb.root.z);
      for (let k = n; k < frames.length - 1; k++) expect(Math.hypot(v(k).x, v(k).z)).toBeLessThan(6 + 0.5);
    });
  }
});
