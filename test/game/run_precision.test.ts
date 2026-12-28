/**
 * Run precision, drawn against the sim (J, 2026-12-06: "something is significantly off about running the ball... Players
 * score TDs yet don't pass the 2 yard line"). The spot is the engine's and the ball shows it at the next line-up (J,
 * 2026-12-19: the pile lands where its clip puts it, never slid onto the spot; checked against the engine), a touchdown on forward progress is drawn as a tackle over the plane (not a man stopping short of it), and a beaten man
 * the sim has back in the play is never drawn lying far from where it plays him. `run_precision_draw.ts` draws logged
 * league snaps the way `World.frame` does; `run_precision_measure.ts` measures the engine's own geometry.
 */
import { describe, expect, it } from 'vitest';
import type { SimEvent } from '../../engine/src';
import { contactsOf, contactStage, DEFAULT_CONTACT_PICK as C, DEFAULT_CONTACT_TIMING as T, DEFAULT_LINE_UP_BALL, lineUpBall, type ContactBody } from '../../src/game';
import { dist, loggedGames } from './run_precision_measure';
import { drawSnap } from './run_precision_draw';
import { COL, isKickRow, replayPlay, snapOf } from '../../src/league';
import { createPlay, DEFAULT_GAME_CONFIG, losYFromYardsToGoal, presnapSpots, renderView, resolveConfig, spotBetweenHashes, type PlayState, type ResolvedConfig } from '../../engine/src';

const yardM = C.yardM, up = Math.PI / 2;
const body = (id: string, x: number, y: number, facing: number, mps = 0, side?: 'offense' | 'defense'): ContactBody => ({
  id, pos: { x, y }, facing, vel: { x: (Math.cos(facing) * mps) / yardM, y: (Math.sin(facing) * mps) / yardM }, ...(side ? { side } : {}),
});
const down = (reason: 'touchdown' | 'whistle' | 'tackle'): SimEvent => ({ type: 'ball_down', timeMs: 1000, result: { kind: 'run', outcome: reason === 'touchdown' ? 'touchdown' : 'gain', reason, points: 0, timeMs: 1000, yards: 3, yacYards: 0, targetId: 'rb', winnerId: 'rb', tacklerId: null, odds: null, missYds: null } as never });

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
  it('a catch a tick earlier, drawn in the same late frame, does not cancel the pile', () => {
    expect(td(110, [{ type: 'catch', receiverId: 'rb', timeMs: 950, yards: 20 }])).toHaveLength(1);
  });
});

describe('run precision: the ball shows the spot at the next line-up', () => {
  // J, 2026-12-19: the pile lands where its clip puts it (no slide, test/game/pile_no_slide.test.ts); the spot is shown
  // by the ball at the next line-up, so the spot is checked against the engine, not against drawn bodies.
  it("the line-up's ball is on the engine's spot for the snap: its line of scrimmage, between the hashes", () => {
    const cfg = resolveConfig(DEFAULT_GAME_CONFIG);
    for (const [ytg, x] of [[80, 26.65], [33.3, 2], [1.5, 51], [62.52, 28.74]] as const) {
      const v = renderView(createPlay(cfg, { seed: 1, down: 1, distance: 10, yardsToGoal: ytg, spotX: x }), cfg);
      const b = lineUpBall(v);
      expect(b.x).toBeCloseTo(spotBetweenHashes(cfg.sport, x), 9);
      expect(b.y + DEFAULT_LINE_UP_BALL.behindYds).toBeCloseTo(losYFromYardsToGoal(cfg.sport, ytg), 9);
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
  it("nobody free is drawn off his sim spot (a closing tackler leans in, no more); a held man the sim plays stays near it; every next line-up's ball is on the engine's spot", () => {
    const whs = loggedGames(1);
    const free: number[] = [], lean: number[] = [], live: number[] = [], rest: number[] = [];
    // The half a row is in (each overtime period its own): a new half starts from a kickoff, not from the last spot.
    const halfOf = (q: number) => (q <= 2 ? 0 : q <= 4 ? 1 : q);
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
        // The spot (J, 2026-12-19): the engine's dead ball is where the next line-up's ball goes (`lineUpBall`), in the
        // next offense's frame (a change of possession turns the field). Measured on the engine, not on drawn bodies.
        const row = wh.plays[i]!, next = wh.plays[i + 1], end = st[st.length - 1]!;
        // (After a touchdown the next line-up is the try's, from its own spot.)
        if (next && !isKickRow(next) && end.result?.outcome !== 'touchdown' && end.ball.status === 'dead' && next[COL.game] === row[COL.game] && halfOf(next[COL.quarter]!) === halfOf(row[COL.quarter]!)) {
          const n = snapOf(wh, i + 1), f = n.config.sport.field, turned = next[COL.offense] !== row[COL.offense];
          const ps = presnapSpots(n.config, n.setup), ball = lineUpBall(ps);
          const dead = turned ? { x: f.widthYds - end.ball.pos.x, y: f.lengthYds + 2 * f.endZoneYds - end.ball.pos.y } : end.ball.pos;
          const spot = { x: spotBetweenHashes(n.config.sport, dead.x), y: dead.y - DEFAULT_LINE_UP_BALL.behindYds };
          rest.push(Math.hypot(ball.x - spot.x, ball.y - spot.y));
        }
        if (d.td && d.td.rootShort > C.progressTd.aheadYds) {
          progressTds++;
          // The engine spotted the ball on the plane (the screen shows the touchdown; the next line-up is the try's).
          expect(Math.abs(d.td.spotShort)).toBeLessThan(0.01);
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
