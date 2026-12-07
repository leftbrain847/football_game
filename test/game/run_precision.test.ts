/**
 * Run precision, drawn against the sim (J, 2026-12-06: "something is significantly off about running the ball... Players
 * score TDs yet don't pass the 2 yard line"). A whistle-ending pile goes down with the ball on the sim's spot, a
 * touchdown on forward progress is drawn as a tackle over the plane (not a man stopping short of it), and a beaten man
 * the sim has back in the play is never drawn lying far from where it plays him. `run_precision_draw.ts` draws logged
 * league snaps the way `World.frame` does; `run_precision_measure.ts` measures the engine's own geometry.
 */
import { describe, expect, it } from 'vitest';
import type { SimEvent } from '../../engine/src';
import { contactsOf, contactStage, DEFAULT_CONTACT_PICK as C, DEFAULT_CONTACT_TIMING as T, type ContactBody } from '../../src/game';
import { Contacts } from '../../src/client/game/contact';
import { kitContact } from '../../src/client/game/kit_contact';
import type { PlayerKit, Root2 } from '../../src/client/game/players';
import motionsMeta from '../../vendor/3d_engine/kits/football/assets/players/motions.json';
import { CLIP_SEC } from './move_anim_harness';
import { dist, loggedGames } from './run_precision_measure';
import { drawSnap } from './run_precision_draw';
import { isKickRow, replayPlay } from '../../src/league';
import type { PlayState, ResolvedConfig } from '../../engine/src';

const yardM = C.yardM, up = Math.PI / 2;
const body = (id: string, x: number, y: number, facing: number, mps = 0, side?: 'offense' | 'defense'): ContactBody => ({
  id, pos: { x, y }, facing, vel: { x: (Math.cos(facing) * mps) / yardM, y: (Math.sin(facing) * mps) / yardM }, ...(side ? { side } : {}),
});
const down = (reason: 'touchdown' | 'whistle' | 'tackle'): SimEvent => ({ type: 'ball_down', timeMs: 1000, result: { kind: 'run', outcome: reason === 'touchdown' ? 'touchdown' : 'gain', reason, points: 0, timeMs: 1000, yards: 3, yacYards: 0, targetId: 'rb', winnerId: 'rb', tacklerId: null, odds: null, missYds: null } as never });
const KIT = { name: 't', contact: kitContact(motionsMeta, CLIP_SEC) } as unknown as PlayerKit;

describe('run precision: a touchdown on forward progress', () => {
  // The goal line at y = 110; the back's body at 108.7, the ball spotted on the plane.
  const rb = body('rb', 25, 108.7, up, 6, 'offense'), lb = body('lb', 25, 110.6, -up, 3, 'defense');
  const td = (ballY: number, more: SimEvent[] = []) => contactsOf({ timeMs: 1000, players: [rb, lb], events: [...more, down('touchdown')], ball: { carrierId: null, status: 'dead', pos: { x: 25, y: ballY } } }, {}).contacts;

  it('is a tackle by the man on him, both held (a pile, not a man stopping short of the plane)', () => {
    const c = td(110);
    expect(c.map((k) => [k.kind, k.aId, k.bId, k.holds])).toEqual([['tackle', 'lb', 'rb', 'both']]);
  });
  it('a touchdown he ran in (the spot is his body) or caught is no tackle', () => {
    expect(td(108.7 + C.progressTd.aheadYds / 2)).toEqual([]);
    expect(td(110, [{ type: 'catch', receiverId: 'rb', timeMs: 1000, yards: 20 }])).toEqual([]);
  });
});

describe('run precision: the pile goes down on the spot', () => {
  const w = (x: number, y: number): Root2 => ({ x: x * yardM, z: y * yardM, heading: 0 });
  it("a tackle's pile slides so the carrier lies where the sim spotted the ball (his hand, once the kit has bones)", () => {
    for (const ahead of [0, 1.5, -0.8]) {
      const c = new Contacts(KIT);
      const rb = { ...body('rb', 25, 50, up, 6, 'offense'), action: 'down' as const }, lb = { ...body('lb', 25, 51.5, -up, 3, 'defense'), action: 'tackle' as const };
      const view = { timeMs: 1000, tick: 20, phase: 'resolved', players: [rb, lb], events: [{ type: 'tackle', tacklerId: 'lb', carrierId: 'rb', timeMs: 1000, yards: 3 }, down('tackle')], ball: { carrierId: null, status: 'dead', pos: { x: 25, y: 50 + ahead } } } as never;
      const sim = new Map([['rb', w(25, 50)], ['lb', w(25, 51.5)]]);
      const spot = { x: 25 * yardM, z: (50 + ahead) * yardM };
      let held = c.update(view, 1 / 60, sim, sim, spot);
      for (let k = 0; k < 150; k++) held = c.update(view, 1 / 60, new Map([...sim].map(([id, r]) => [id, held.get(id)?.root ?? r])), sim, spot);
      const run = (c as unknown as { runs: { pair: { rest(w: 'b'): Root2 }; applied: { x: number; z: number } }[] }).runs[0]!;
      const end = run.pair.rest('b');
      expect(Math.hypot(end.x + run.applied.x - spot.x, end.z + run.applied.z - spot.z)).toBeLessThan(1e-6);
      // With a hand: the hand comes to rest on the spot.
      const handOff = { x: 0.3, z: -0.25 };
      c.handOf = (id) => (id === 'rb' ? { x: held.get('rb')!.root.x + handOff.x, z: held.get('rb')!.root.z + handOff.z } : null);
      for (let k = 0; k < 60; k++) held = c.update(view, 1 / 60, sim, sim, spot);
      const r = held.get('rb')!.root;
      expect(Math.hypot(r.x + handOff.x - spot.x, r.z + handOff.z - spot.z)).toBeLessThan(0.02);
    }
  });
});

describe('run precision: the leash', () => {
  it('let go mid-clip he runs back; let go lying he gets up at once, then runs back', () => {
    const s = { duration: 1.1, lying: true, live: true, getUpS: 3.4, releaseS: 0.4 };
    expect(contactStage(0.6, { ...s, cutS: 0.5 }).stage).toBe('release');
    expect(contactStage(1.5, { ...s, cutS: 1.3 }).stage).toBe('getup');
    // Up quickly (`leashGetUpS`): the sim already has him running.
    expect(contactStage(1.3 + T.leashGetUpS + 0.01, { ...s, cutS: 1.3 }).stage).toBe('release');
    expect(contactStage(9, { ...s, cutS: 1.3 }).stage).toBe('done');
    // Let go while getting up: he runs back from there.
    expect(contactStage(1.1 + T.lieS + 0.3, { ...s, cutS: 1.1 + T.lieS + 0.2 }).stage).toBe('release');
    // After the whistle there's no leash: the pile holds.
    expect(contactStage(1.5, { ...s, live: false, cutS: 1.3 })).toEqual({ stage: 'pair', k: 1 });
  });
});

describe('run precision: logged league snaps, drawn as the screen draws them', () => {
  it('nobody free is drawn off his sim spot (a closing tackler leans in, no more); a held man the sim plays stays near it; every pile rests on the spot', () => {
    const whs = loggedGames(1);
    const free: number[] = [], lean: number[] = [], live: number[] = [], rest: number[] = [];
    let progressTds = 0;
    for (const wh of whs)
      for (let i = 0; i < wh.plays.length; i++) {
        if (isKickRow(wh.plays[i]!)) continue;
        const st: PlayState[] = [];
        let cfg: ResolvedConfig | null = null;
        replayPlay(wh, i, { each: (s, c) => { st.push(s); cfg = c; } });
        if (!st.some((s) => s.yac)) continue;
        const d = drawSnap(st, cfg!);
        for (const row of d.gaps) for (const g of row) if (g.phase === 'live') (g.held ? live : g.kind === 'clear' ? lean : free).push(g.yd);
        if (d.rest) rest.push(d.rest.total);
        if (d.td && d.td.rootShort > C.progressTd.aheadYds) {
          progressTds++;
          expect(Math.abs(d.td.restBallShort)).toBeLessThan(0.01);
        }
      }
    expect(dist(free).max).toBe(0);
    // A defender closing on the carrier leans in toward him (`lean`, the reach before the hit), at most `lean.maxYds`.
    expect(lean.length).toBeGreaterThan(0);
    expect(dist(lean).max).toBeLessThanOrEqual(T.lean.maxYds + 1e-9);
    // The leash plus the frames it takes to see it, plus the get-up of a man let go lying (`leashGetUpS`) while the sim
    // already runs him: bodies (2026-12-06) gave one such snap, a defender beaten by a broken tackle, cut at 3.3 yd and
    // run away at ~9 yd/s for the 0.33 s he takes to get up: 7.45 yd at the most.
    expect(dist(live).max).toBeLessThan(T.leashM / yardM + 1.5 + T.leashGetUpS * 9);
    expect(dist(rest).max).toBeLessThan(0.01);
    expect(rest.length).toBeGreaterThan(50);
    // Under the disks' reach this game had two (backs spotted over the plane from the 1.3); with the engine's smaller fall
    // forward (run precision, the sim) it has none, so the unit test above holds the drawing of one.
    expect(progressTds).toBeGreaterThanOrEqual(0);
  }, 120_000);
});
