/**
 * Oklahoma Run's rules (src/game/oklahoma.ts): a rep is a real engine play (a direct snap to a lone back through the
 * drill rows), points ride on the engine's events with combos, and the next rep snaps where he went down (a touchdown
 * wraps back to the start).
 */
import { describe, expect, it } from 'vitest';
import { applyPresnapInputs, createPlay, DEFAULT_GAME_CONFIG, isDrillId, renderView, step, type SimEvent } from '../../engine/src';
import { carryShift, drawnView, drawShift, endRep, OKLAHOMA, oklahomaSnap, repPoints, scoreEvents, startOklahoma } from '../../src/game/oklahoma';

const snapAndRun = (seed: number, steer: { x: number; y: number }) => {
  const np = oklahomaSnap(DEFAULT_GAME_CONFIG, startOklahoma(seed));
  let s = applyPresnapInputs(createPlay(np.config, np.setup), [{ type: 'callPlay', playId: OKLAHOMA.playId }], np.config).state;
  s = step(s, [{ type: 'snap' }], np.config);
  for (let i = 0; i < 2000 && s.phase !== 'resolved'; i++) s = step(s, [{ type: 'steer', ...steer }], np.config);
  return { s, np };
};

describe('Oklahoma Run', () => {
  it('lines up a lone back, one man over the ball and the drill rows', () => {
    const np = oklahomaSnap(DEFAULT_GAME_CONFIG, startOklahoma(1));
    const s = createPlay(np.config, np.setup);
    expect(s.disks.filter((d) => d.side === 'offense').map((d) => d.role).sort()).toEqual(['QB', 'RB']);
    expect(s.disks.filter((d) => isDrillId(d.id)).length).toBe(np.config.drill.pool);
    expect(np.config.yac.carrier.control).toBe('player');
  });

  it('the back has it at the snap and a rep ends in a tackle you can replay', () => {
    const a = snapAndRun(3, { x: 0, y: 1 }), b = snapAndRun(3, { x: 0, y: 1 });
    expect(a.s.result?.reason).toBe('tackle');
    expect(a.s.result).toEqual(b.s.result);
    expect(a.s.yac?.carrierId).toBe(a.s.disks.find((d) => d.role === 'RB')?.id);
  });

  it('beats chain into a combo; a broken tackle and a touchdown score', () => {
    const at = (t: number, move: 'juke' | 'spin'): SimEvent => ({ type: 'move', carrierId: 'o1', move, dir: 1, outcome: 'beat', defenderId: 'w1', timing: 1, timeMs: t });
    let s = startOklahoma(1);
    s = scoreEvents(s, [at(1000, 'juke')]).session;
    s = scoreEvents(s, [at(2000, 'spin')]).session;
    const r = scoreEvents(s, [{ type: 'brokenTackle', defenderId: 'w2', timeMs: 2500 }, { type: 'touchdown', scorerId: 'o1', timeMs: 3000 }]);
    const S = OKLAHOMA.scoring;
    expect(r.session.total).toBe(S.beat.juke + S.beat.spin * 2 + S.broken * 3 + S.touchdown);
    expect(r.session.bestCombo).toBe(3);
    // Past the window the chain starts again.
    const late = scoreEvents(r.session, [at(2500 + S.comboWindowMs + 1, 'juke')]);
    expect(late.pops[0]).toMatchObject({ kind: 'beat', combo: 1, points: S.beat.juke });
    // A move that wasn't a beat scores nothing.
    expect(scoreEvents(s, [{ ...at(2100, 'juke'), outcome: 'whiff' } as SimEvent]).pops).toEqual([]);
  });

  it('draws each rep on the drawn field: the line in its band, the QB left out, no line to gain', () => {
    for (const ytg of [OKLAHOMA.startYardsToGoal, OKLAHOMA.startYardsToGoal - 37, OKLAHOMA.startYardsToGoal - 1234]) {
      const s = { ...startOklahoma(1), yardsToGoal: ytg };
      const np = oklahomaSnap(DEFAULT_GAME_CONFIG, s);
      const st = createPlay(np.config, np.setup);
      const v = drawnView(renderView(st, np.config));
      const shift = drawShift(st.losY);
      expect(st.losY - shift).toBeGreaterThanOrEqual(OKLAHOMA.drawnLosYds);
      expect(st.losY - shift).toBeLessThan(OKLAHOMA.drawnLosYds + OKLAHOMA.shiftStepYds);
      // Yard lines repeat every 5: everyone moves by a whole number of them.
      expect(shift % 5).toBe(0);
      const realBack = st.disks.find((d) => d.role === 'RB')!;
      expect(v.players.find((p) => p.id === realBack.id)?.pos.y).toBeCloseTo(realBack.pos.y - shift, 6);
      // No line of scrimmage drawn across the screen: it's put off the drawn field.
      expect(v.losY).toBeLessThan(0);
      expect(v.players.some((p) => p.role === 'QB')).toBe(false);
      const back = v.players.find((p) => p.role === 'RB')!;
      expect(v.ball.carrierId).toBe(back.id);
      expect(v.ball.pos).toEqual(back.pos);
      expect(v.firstDownY).toBeGreaterThanOrEqual(OKLAHOMA.drawn.lengthYds);
      expect(Math.max(...v.players.map((p) => p.pos.y))).toBeLessThan(OKLAHOMA.drawn.lengthYds);
    }
  });

  it('a long run moves the drawing on in whole steps, never back, keeping room ahead of him', () => {
    const C = OKLAHOMA, start = drawShift(C.field.lengthYds - C.startYardsToGoal);
    expect(carryShift(start, null)).toBe(start);
    expect(carryShift(start, start + 60)).toBe(start);
    for (const y of [start + 125, start + 160, start + 1000]) {
      const n = carryShift(start, y);
      expect(n % C.shiftStepYds).toBe(0);
      expect(y - n).toBeLessThanOrEqual(C.drawn.lengthYds - C.carryRoomYds);
      expect(n).toBeGreaterThan(start);
    }
    expect(carryShift(500, 10)).toBe(500);
  });

  it('a tackler a yard behind the ball gives up: nobody chases from further back', () => {
    let checked = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const np = oklahomaSnap(DEFAULT_GAME_CONFIG, startOklahoma(seed));
      expect(np.config.drill).toMatchObject({ dropBehindYds: 1, beatenGiveUp: true, wholeDefense: true, recycleBehindYds: OKLAHOMA.drill.recycleBehindYds });
      expect(np.config.drill.recycleBehindYds).toBeGreaterThan(10);
      let s = applyPresnapInputs(createPlay(np.config, np.setup), [{ type: 'callPlay', playId: OKLAHOMA.playId }], np.config).state;
      s = step(s, [{ type: 'snap' }], np.config);
      for (let i = 0; i < 2000 && s.phase !== 'resolved'; i++) {
        s = step(s, [{ type: 'steer', x: Math.sin(i / 25), y: 1 }, ...(i % 9 === 0 ? [{ type: 'move' as const, move: 'juke' as const, dir: 1 as const }] : [])], np.config);
        const c = s.yac ? s.disks.find((d) => d.id === s.yac!.carrierId) : null;
        if (!c || s.phase !== 'live') continue;
        for (const d of s.disks) {
          if (!isDrillId(d.id) || d.dormant) continue;
          expect(d.pos.y).toBeGreaterThanOrEqual(c.pos.y - 1 - 0.01);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('the man over the ball gives up like the rest: past him, nobody of the defense chases', () => {
    let past = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const np = oklahomaSnap(DEFAULT_GAME_CONFIG, startOklahoma(seed));
      let s = applyPresnapInputs(createPlay(np.config, np.setup), [{ type: 'callPlay', playId: OKLAHOMA.playId }], np.config).state;
      s = step(s, [{ type: 'snap' }], np.config);
      for (let i = 0; i < 2000 && s.phase !== 'resolved'; i++) {
        s = step(s, [{ type: 'steer', x: Math.sin(i / 25), y: 1 }, ...(i % 9 === 0 ? [{ type: 'move' as const, move: 'juke' as const, dir: 1 as const }] : [])], np.config);
        const c = s.yac ? s.disks.find((d) => d.id === s.yac!.carrierId) : null;
        if (!c || s.phase !== 'live') continue;
        for (const d of s.disks) if (d.side === 'defense' && !d.dormant) expect(d.pos.y).toBeGreaterThanOrEqual(c.pos.y - 1 - 0.01);
        if (s.disks.some((d) => d.side === 'defense' && !isDrillId(d.id) && d.pos.y < c.pos.y - 1)) past++;
      }
    }
    expect(past).toBeGreaterThan(0);
  });

  it('the endless field: no rep can reach a goal line', () => {
    const np = oklahomaSnap(DEFAULT_GAME_CONFIG, startOklahoma(1));
    expect(np.config.sport.field.endZoneYds).toBe(0);
    expect(np.setup.yardsToGoal).toBeGreaterThan(10000);
  });

  it('the next rep snaps where he went down; a touchdown wraps back to the start', () => {
    let s = startOklahoma(1);
    const pts = repPoints(s, 23);
    s = endRep(s, 23, false);
    expect(s.rep).toBe(2);
    expect(s.yardsToGoal).toBe(OKLAHOMA.startYardsToGoal - 23);
    expect(s.bestRep).toBe(pts);
    expect(s.total).toBe(23 * OKLAHOMA.scoring.perYard);
    s = endRep(s, s.yardsToGoal, true);
    expect(s.yardsToGoal).toBe(OKLAHOMA.wrapYardsToGoal);
    // Driven back: the spot goes back with him (never past the own 1).
    expect(endRep(startOklahoma(1), -5, false).yardsToGoal).toBe(Math.min(OKLAHOMA.field.lengthYds - 1, OKLAHOMA.startYardsToGoal + 5));
  });
});
