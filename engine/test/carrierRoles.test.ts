import { describe, expect, it } from 'vitest';
import { EXTRA_RUN_PLAYS, canReceiveHandoff, runPlay, step, type PlayerInput, type ResolvedConfig } from '../src';
import { SETUP, feed, fullConfig, play } from './helpers';

// Q9 part 3a-i: any offensive man may carry a designed run (`run.carrierRoles`, default only the back).
const ANY = () => fullConfig({ run: { carrierRoles: ['RB', 'WR', 'TE', 'QB'] } });
const go = (cfg: ResolvedConfig, seed: number, carrierId?: string, runId = 'insideZone') =>
  runPlay({
    config: cfg,
    setup: { ...SETUP, seed, yardsToGoal: 70 },
    inputs: [
      { tick: 0, input: { type: 'setRun', runId, dir: 1, ...(carrierId !== undefined ? { carrierId } : {}) } as PlayerInput },
      { tick: 1, input: { type: 'snap' } },
    ],
  });
const events = (r: ReturnType<typeof go>) => r.log.ticks.flatMap((t) => t.events);
/** What was played: every tick's events, where everyone ended and the result (the log's `inputs` differ by the named id, which is the point). */
const played = (r: ReturnType<typeof go>) => ({ events: r.log.ticks.map((t) => t.events), disks: r.state.disks, result: r.state.result, timeMs: r.state.timeMs });
const carriers = (r: ReturnType<typeof go>) => events(r).filter((e) => e.type === 'handoff');

describe('who carries a designed run', () => {
  it('default: no carrierId, the back (and a named man the config does not allow) play bit for bit the same', () => {
    const cfg = fullConfig();
    for (const seed of [1, 2, 3]) {
      const base = go(cfg, seed);
      expect(played(go(cfg, seed, 'o5'))).toEqual(played(base)); // the back, named
      expect(played(go(cfg, seed, 'o1'))).toEqual(played(base)); // a WR: not in carrierRoles, falls back
      expect(played(go(cfg, seed, 'o1'))).toEqual(played(go(ANY(), seed))); // widening the roles alone changes nothing
    }
  });

  it('an unknown id, a defender and a lineman fall back to the back and never crash', () => {
    const cfg = ANY();
    for (const id of ['nope', 'd0', 'o6', '']) {
      const r = go(cfg, 4, id);
      expect(played(r)).toEqual(played(go(cfg, 4)));
      expect(carriers(r)[0]).toMatchObject({ fromId: 'o0', toId: 'o5' });
    }
  });

  it('a direct snap goes straight to the named WR / TE: the event names him and the run ends normally', () => {
    const base = ANY();
    const cfg = fullConfig({ run: { carrierRoles: ['RB', 'WR', 'TE', 'QB'], plays: [...base.run.plays, ...EXTRA_RUN_PLAYS] } });
    for (const id of ['o1', 'o3', 'o4']) {
      const r = go(cfg, 3, id, 'directPower');
      expect(events(r).find((x) => x.type === 'directSnap')).toMatchObject({ toId: id });
      expect(r.state.result?.kind === 'run' || r.state.result?.kind === 'fumbleLost' || r.state.result?.outcome === 'touchdown').toBe(true);
    }
    expect(events(go(cfg, 3, undefined, 'directPower')).find((x) => x.type === 'directSnap')).toMatchObject({ toId: 'o5' });
  });

  it('on a mesh play a named WR or TE is handed it only if he and the QB meet; otherwise the QB keeps it (as today), never the back', () => {
    const cfg = ANY();
    for (const id of ['o1', 'o3']) {
      for (const seed of [1, 2]) {
        const r = go(cfg, seed, id);
        for (const e of carriers(r)) expect(e).toMatchObject({ fromId: 'o0', toId: id });
        expect(carriers(r).some((e) => (e as { toId: string }).toId === 'o5')).toBe(false);
      }
    }
    let s = feed(play(cfg), [{ type: 'setRun', runId: 'insideZone', dir: 1, carrierId: 'o1' }, { type: 'snap' }], cfg);
    for (let i = 0; i < 120 && !s.yac && s.phase === 'live'; i++) s = step(s, [], cfg);
    expect(s.yac?.carrierId).toBe('o0');
    // A mesh play never hands to a man on the line: he is past meshReachYds, so the QB keeps it (not the back, not him).
    for (const id of ['o1', 'o3']) {
      let t = feed(play(cfg), [{ type: 'setRun', runId: 'insideZone', dir: 1, carrierId: id }, { type: 'snap' }], cfg);
      for (let i = 0; i < 120 && !t.yac && t.phase === 'live'; i++) t = step(t, [], cfg);
      expect(t.yac?.carrierId, id).toBe('o0');
    }
  });

  it('a named TE carrier is not a blocker: he is absent from line.assignments', () => {
    const cfg = ANY();
    for (const id of ['o3']) {
      const s = feed(play(cfg), [{ type: 'setRun', runId: 'directPower', dir: 1, carrierId: id }, { type: 'snap' }], fullConfig({ run: { carrierRoles: ['RB', 'WR', 'TE', 'QB'], plays: [...cfg.run.plays, ...EXTRA_RUN_PLAYS] } }));
      expect(s.disks.find((d) => d.id === id)?.role).toBe('TE');
      expect(s.line?.mode).toBe('run');
      expect(Object.keys(s.line?.assignments ?? {})).not.toContain(id);
    }
    const base = feed(play(cfg), [{ type: 'setRun', runId: 'insideZone', dir: 1 }, { type: 'snap' }], cfg);
    expect(Object.keys(base.line?.assignments ?? {})).toContain('o3'); // unnamed, the TE blocks
  });

  it('a lead back leads when a WR carries: the other RB takes a man at the point of attack', () => {
    const cfg = fullConfig({
      formation: { qbDepthYds: 1, backSpots: [{ x: 0, y: 7 }, { x: 0, y: 4.5 }], receiverRoles: ['WR', 'WR', 'TE', 'RB', 'RB'] },
      run: { carrierRoles: ['RB', 'WR'] },
    });
    const s = feed(play(cfg), [{ type: 'setRun', runId: 'power', dir: 1, carrierId: 'o1' }, { type: 'snap' }], cfg);
    const backs = s.disks.filter((d) => d.side === 'offense' && d.role === 'RB').map((d) => d.id);
    expect(backs.length).toBeGreaterThan(1);
    for (const b of backs) expect(Object.keys(s.line?.assignments ?? {}), b).toContain(b);
  });

  it('a named QB keeps it: no handoff event, he carries', () => {
    const cfg = ANY();
    const r = go(cfg, 5, 'o0');
    expect(carriers(r)).toHaveLength(0);
    expect(r.state.result?.kind === 'run' || r.state.result?.kind === 'fumbleLost' || r.state.result?.outcome === 'touchdown').toBe(true);
    let s = feed(play(cfg), [{ type: 'setRun', runId: 'power', dir: 1, carrierId: 'o0' }, { type: 'snap' }], cfg);
    for (let i = 0; i < 120 && !s.yac && s.phase === 'live'; i++) s = step(s, [], cfg);
    expect(s.yac?.carrierId).toBe('o0');
  });

  it('callPlay can name the carrier too (a run from the book)', () => {
    const cfg = ANY();
    const book = cfg.plays.entries.find((p) => p.type === 'run');
    if (!book) throw new Error('no run in the book');
    const s = feed(play(cfg), [{ type: 'callPlay', playId: book.id, carrierId: 'o3' }], cfg);
    expect(s.call).toMatchObject({ type: 'run', carrierId: 'o3' });
    expect(feed(play(cfg), [{ type: 'callPlay', playId: book.id }], cfg).call).not.toHaveProperty('carrierId');
  });
});

describe('receivers block on a designed run', () => {
  it('at the snap every receiver but the carrier has no route, with or without a named carrier', () => {
    for (const named of [undefined, 'o3']) {
      const cfg = ANY();
      const s = feed(play(cfg), [{ type: 'setRun', runId: 'outsideZone', dir: 1, ...(named ? { carrierId: named } : {}) } as PlayerInput, { type: 'snap' }], cfg);
      const carrier = named ?? 'o5';
      for (const d of s.disks.filter((x) => x.side === 'offense')) {
        if (d.id === carrier) expect(d.path).not.toBeNull();
        else if (d.role !== 'QB') expect(d.path, d.id).toBeNull();
      }
    }
  });
});

describe('a named carrier runs the back path from where he stands at the snap', () => {
  const firstPoint = (s: ReturnType<typeof play>, id: string) => s.disks.find((d) => d.id === id)?.path?.waypoints[0];
  const at = (s: ReturnType<typeof play>, id: string) => s.disks.find((d) => d.id === id)!.pos;

  it('a WR placed wide: his path is the back path translated by the gap between their spots', () => {
    const cfg = ANY();
    const pre = play(cfg);
    const a = feed(pre, [{ type: 'setRun', runId: 'insideZone', dir: 1 }, { type: 'snap' }], cfg);
    const b = feed(pre, [{ type: 'setRun', runId: 'insideZone', dir: 1, carrierId: 'o2' }, { type: 'snap' }], cfg);
    const dx = at(pre, 'o2').x - at(pre, 'o5').x;
    const dy = at(pre, 'o2').y - at(pre, 'o5').y;
    const wa = firstPoint(a, 'o5')!, wb = firstPoint(b, 'o2')!;
    expect(wb.x - wa.x).toBeCloseTo(dx, 5);
    expect(wb.y - wa.y).toBeCloseTo(dy, 5);
    expect(b.disks.find((d) => d.id === 'o5')?.path).toBeNull(); // the back blocks
  });

  it('a man moved by setMotion carries from his post-motion spot, not his slot', () => {
    const cfg = ANY();
    let pre = feed(play(cfg), [{ type: 'setMotion', diskId: 'o4', motionId: 'jet' }], cfg);
    for (let i = 0; i < 300 && pre.disks.find((d) => d.id === 'o4')?.path; i++) pre = step(pre, [], cfg);
    const slot = at(play(cfg), 'o4');
    const moved = at(pre, 'o4');
    expect(Math.abs(moved.x - slot.x) + Math.abs(moved.y - slot.y)).toBeGreaterThan(1);
    const a = feed(pre, [{ type: 'setRun', runId: 'insideZone', dir: 1 }, { type: 'snap' }], cfg);
    const b = feed(pre, [{ type: 'setRun', runId: 'insideZone', dir: 1, carrierId: 'o4' }, { type: 'snap' }], cfg);
    const wa = firstPoint(a, 'o5')!, wb = firstPoint(b, 'o4')!;
    expect(wb.x - wa.x).toBeCloseTo(at(pre, 'o4').x - at(pre, 'o5').x, 5);
    expect(wb.y - wa.y).toBeCloseTo(at(pre, 'o4').y - at(pre, 'o5').y, 5);
  });
});

describe('canReceiveHandoff', () => {
  const cfg = fullConfig({ run: { carrierRoles: ['RB', 'WR', 'TE', 'QB'], plays: [...fullConfig().run.plays, ...EXTRA_RUN_PLAYS] } });
  const playOf = (id: string) => {
    const p = cfg.run.plays.find((x) => x.id === id);
    if (!p) throw new Error(id);
    return p;
  };
  const roleOf = (s: { disks: { id: string; role: string }[] }, id: string) => s.disks.find((d) => d.id === id)?.role as 'QB' | 'WR' | 'TE' | 'RB';
  /** Who has the ball once the run is live (the carrier, or the QB when he keeps it). */
  const holderAfter = (runId: string, id: string) => {
    let s = feed(play(cfg), [{ type: 'setRun', runId, dir: 1, carrierId: id }, { type: 'snap' }], cfg);
    const role = roleOf(s, id);
    for (let i = 0; i < 120 && !s.yac && s.phase === 'live'; i++) s = step(s, [], cfg);
    return { role, carrier: s.yac?.carrierId };
  };

  it('by role and shape', () => {
    expect(canReceiveHandoff(playOf('insideZone'), 'RB')).toBe(true);
    expect(canReceiveHandoff(playOf('insideZone'), 'QB')).toBe(true);
    expect(canReceiveHandoff(playOf('insideZone'), 'WR')).toBe(false);
    expect(canReceiveHandoff(playOf('insideZone'), 'TE')).toBe(false);
    for (const r of ['QB', 'RB', 'WR', 'TE'] as const) expect(canReceiveHandoff(playOf('directPower'), r)).toBe(true);
    expect(canReceiveHandoff(playOf('iso'), 'WR')).toBe(false); // iso is a mesh play (no directSnap), despite older notes
  });

  it('agrees with an actual snap: a named man carries exactly when the helper says so', () => {
    for (const runId of ['insideZone', 'directPower']) {
      for (const id of ['o0', 'o1', 'o3', 'o5']) {
        const { role, carrier } = holderAfter(runId, id);
        expect(carrier === id, `${runId} ${id} (${role})`).toBe(canReceiveHandoff(playOf(runId), role));
        if (carrier !== id) expect(carrier).toBe('o0'); // refused: the QB keeps it
      }
    }
  });
});
