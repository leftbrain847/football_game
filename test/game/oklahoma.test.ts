/**
 * Oklahoma Run's rules (src/game/oklahoma.ts): seeded and replayable, rows spawn ahead, a live move that beats a kind
 * breaks his tackle, the wrong move (or none) ends the run, a lunge slipped by steering is a shake, chains multiply,
 * variety pays once a chain has used enough kinds, and every 100 yards is a touchdown.
 */
import { describe, expect, it } from 'vitest';
import { createRun, DEFAULT_OKLAHOMA, stepRun, total, type OkKind, type OkMove, type RunInput, type RunState, type Tackler } from '../../src/game/oklahoma';

const run = (s: RunState, n: number, input: (s: RunState) => RunInput = () => ({ steer: 0 })): RunState => {
  for (let i = 0; i < n && s.alive; i++) stepRun(s, input(s));
  return s;
};

/** A run with no one spawning, and one tackler of `kind` set `ahead` yards straight in front of him. */
function oneOnOne(kind: OkKind, ahead = 12, x = 0): RunState {
  const s = createRun(1);
  s.genY = 1e9;
  const t: Tackler = { id: 'x', kind, x, y: s.y + ahead, vx: 0, vy: 0, state: 'set', closest: Infinity, sinceTick: 0 };
  s.tacklers = [t];
  return s;
}

/** Hold still, then send `move` once the nearest live man is `yds` away (about when the HUD's cue lights). */
const moveOnLunge = (move: OkMove, dir: -1 | 1 = 1, yds = 3) => (s: RunState): RunInput =>
  s.tacklers.some((t) => (t.state === 'closing' || t.state === 'lunging') && Math.hypot(t.x - s.x, t.y - s.y) < yds) && !s.move
    ? { steer: 0, move: { kind: move, dir } }
    : { steer: 0 };

describe('Oklahoma Run', () => {
  it('replays bit for bit from its seed and inputs', () => {
    const steer = (s: RunState): RunInput => ({ steer: Math.sin(s.tick / 40), ...(s.tick % 50 === 0 ? { move: { kind: 'juke' as const, dir: 1 as const } } : {}) });
    const a = run(createRun(42), 3000, steer), b = run(createRun(42), 3000, steer);
    expect(total(a)).toBe(total(b));
    expect(a.tick).toBe(b.tick);
    expect(a.y).toBe(b.y);
    expect(a.tacklers.map((t) => [t.id, t.x, t.y])).toEqual(b.tacklers.map((t) => [t.id, t.x, t.y]));
  });

  it('keeps the field filled ahead and nobody in the safe start', () => {
    const s = run(createRun(7), 1);
    expect(s.tacklers.length).toBeGreaterThan(0);
    expect(Math.min(...s.tacklers.map((t) => t.y))).toBeGreaterThanOrEqual(DEFAULT_OKLAHOMA.field.safeStartYds);
    expect(s.genY).toBeGreaterThanOrEqual(s.y + DEFAULT_OKLAHOMA.field.spawnAheadYds);
  });

  it('a different seed is a different field', () => {
    const a = run(createRun(1), 1), b = run(createRun(2), 1);
    expect(a.tacklers.map((t) => t.x)).not.toEqual(b.tacklers.map((t) => t.x));
  });

  it('running straight at a man with no move ends the run', () => {
    const s = run(oneOnOne('backer'), 600);
    expect(s.alive).toBe(false);
    expect(s.tacklers[0]!.state).toBe('tackler');
  });

  it('a move that beats his kind breaks the tackle and scores it', () => {
    for (const [kind, move] of [['backer', 'truck'], ['diver', 'hurdle'], ['big', 'spin'], ['safety', 'stiffArm']] as const) {
      const s = oneOnOne(kind);
      const seen: string[] = [];
      for (let i = 0; i < 600 && s.alive; i++) {
        stepRun(s, moveOnLunge(move)(s));
        for (const e of s.events) seen.push(e.type);
      }
      expect(seen, `${move} vs ${kind}`).toContain('broken');
      expect(s.alive, `${move} vs ${kind}`).toBe(true);
      expect(s.broken).toBe(1);
      expect(s.score).toBeGreaterThanOrEqual(DEFAULT_OKLAHOMA.moves[move].points);
    }
  });

  it('the wrong move for his kind is a tackle', () => {
    // A big man can't be trucked; a diver can't be stiff-armed.
    for (const [kind, move] of [['big', 'truck'], ['diver', 'stiffArm']] as const) {
      const s = run(oneOnOne(kind), 600, moveOnLunge(move));
      expect(s.alive, `${move} vs ${kind}`).toBe(false);
    }
  });

  it('slipping a lunge by steering is a shake', () => {
    // The man sits 3 yd off his line; he cuts away once the man is 6 yd off.
    const s = oneOnOne('backer', 14, 3);
    let shook = false;
    for (let i = 0; i < 600 && s.alive; i++) {
      const near = s.tacklers.some((t) => t.state !== 'missed' && Math.hypot(t.x - s.x, t.y - s.y) < 6);
      stepRun(s, { steer: near ? -1 : 0 });
      if (s.events.some((e) => e.type === 'shake')) shook = true;
    }
    expect(s.alive).toBe(true);
    expect(shook).toBe(true);
    expect(s.shakes).toBe(1);
  });

  it('a chain multiplies and pays for variety', () => {
    const s = createRun(3);
    s.genY = 1e9;
    const kinds: OkMove[] = ['juke', 'spin', 'truck'];
    const seen: { type: string; combo?: number; points?: number }[] = [];
    for (const [i, move] of kinds.entries()) {
      s.tacklers = [{ id: `m${i}`, kind: 'backer', x: s.x, y: s.y + 6, vx: 0, vy: 0, state: 'set', closest: Infinity, sinceTick: 0 }];
      s.cooldownUntil = 0;
      s.move = null;
      for (let k = 0; k < 120 && s.alive && !s.tacklers.every((t) => t.state === 'beaten'); k++) {
        stepRun(s, moveOnLunge(move)(s));
        seen.push(...s.events);
      }
    }
    const broken = seen.filter((e) => e.type === 'broken');
    expect(broken.map((e) => e.combo)).toEqual([1, 2, 3]);
    expect(broken[2]!.points).toBe(DEFAULT_OKLAHOMA.moves.truck.points * 3);
    expect(seen.some((e) => e.type === 'variety')).toBe(true);
  });

  it('every 100 yards is a touchdown and a level', () => {
    const s = createRun(9);
    s.genY = 1e9;
    run(s, 60 * 30);
    expect(s.level).toBeGreaterThanOrEqual(1);
    expect(s.score).toBeGreaterThanOrEqual(DEFAULT_OKLAHOMA.scoring.touchdown);
  });

  it('a move cools down: a second one right away is ignored', () => {
    const s = oneOnOne('backer', 40);
    stepRun(s, { steer: 0, move: { kind: 'juke', dir: 1 } });
    stepRun(s, { steer: 0, move: { kind: 'spin' } });
    expect(s.move?.kind).toBe('juke');
  });

  it('a juke hops him sideways', () => {
    const s = oneOnOne('backer', 40);
    run(s, 40, (r) => (r.tick === 0 ? { steer: 0, move: { kind: 'juke', dir: -1 } } : { steer: 0 }));
    expect(s.x).toBeCloseTo(-DEFAULT_OKLAHOMA.moves.juke.sideYds, 1);
  });

  it('stays inside the sidelines', () => {
    const s = createRun(5);
    s.genY = 1e9;
    run(s, 600, () => ({ steer: 1 }));
    expect(s.x).toBeLessThanOrEqual(DEFAULT_OKLAHOMA.field.halfWidthYds);
  });
});
