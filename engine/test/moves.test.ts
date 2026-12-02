import { describe, expect, it } from 'vitest';
import { contestantsAt, isContested, step, type PlayState } from '../src';
import { feed, gameConfig, idle, play } from './helpers';

const throwStyle = (style: 'touch' | 'bullet') => {
  const c = gameConfig({ qb: { policy: 'player' } });
  const s = idle(feed(play(c), [{ type: 'setRoute', diskId: 'o1', routeId: 'go' }, { type: 'snap' }], c), 10, c);
  return step(s, [{ type: 'throw', receiverId: 'o1', style }], c);
};

describe('touch and bullet throws', () => {
  it('a bullet gets there sooner than a touch ball and is tagged with its style', () => {
    const touch = throwStyle('touch');
    const bullet = throwStyle('bullet');
    if (touch.ball.status !== 'inFlight' || bullet.ball.status !== 'inFlight') throw new Error('not thrown');
    expect(bullet.ball.style).toBe('bullet');
    expect(bullet.ball.arriveMs).toBeLessThan(touch.ball.arriveMs);
  });

  it('a touch ball floats over a defender underneath it; a bullet is harder to hold', () => {
    const c = gameConfig();
    const s = play(c);
    const target = { x: 20, y: s.losY + 15 };
    const from = { x: 20, y: s.losY - 5 };
    const placed: PlayState = {
      ...s,
      disks: s.disks.map((d) => (d.id === 'o1' ? { ...d, pos: { ...target } } : d.side === 'defense' ? { ...d, pos: { x: 20, y: target.y - 1 } } : d)),
    };
    const touch = contestantsAt(placed, target, c, 'o0', { from, style: 'touch' });
    const bullet = contestantsAt(placed, target, c, 'o0', { from, style: 'bullet' });
    expect(touch.filter((x) => x.side === 'defense').every((x) => (x.bonus ?? 0) < 0)).toBe(true);
    expect(bullet.filter((x) => x.side === 'defense').every((x) => (x.bonus ?? 0) === 0)).toBe(true);
    expect(bullet.find((x) => x.id === 'o1')?.bonus).toBe(c.qb.throwStyles.bullet.catchBonus);
  });
});

describe('near misses and contested balls', () => {
  it('an overthrow records how far out of reach the receiver was', () => {
    const c = gameConfig({ qb: { policy: 'player', accuracy: { baseErrorYds: 0, errorPerYd: 0 } }, formation: { defenseCount: 1 } });
    let s = idle(feed(play(c), [{ type: 'setRoute', diskId: 'o1', routeId: 'go' }, { type: 'snap' }], c), 10, c);
    s = step(s, [{ type: 'throw', receiverId: 'o1' }], c);
    if (s.ball.status !== 'inFlight') throw new Error('not thrown');
    const far = { x: s.ball.to.x, y: s.ball.to.y + 8 };
    s = { ...s, ball: { ...s.ball, to: far } };
    while (s.phase === 'live' && s.ball.status === 'inFlight') s = step(s, [], c);
    expect(s.result?.kind).not.toBe('receiverWins');
    expect(s.result?.missYds).toBeGreaterThan(0);
  });

  it('isContested needs both sides near the ball', () => {
    const c = gameConfig();
    const s = play(c);
    const to = { x: 20, y: s.losY + 10 };
    const ball = { status: 'inFlight' as const, from: { x: 20, y: s.losY }, to, targetId: 'o1', style: 'touch' as const, lateral: null, launchMs: 0, arriveMs: 1000 };
    const only = { ...s, ball, disks: s.disks.map((d) => (d.id === 'o1' ? { ...d, pos: { ...to } } : d)) };
    expect(isContested(only, c, 0.5)).toBe(false);
    const both = { ...only, disks: only.disks.map((d) => (d.side === 'defense' ? { ...d, pos: { x: to.x + 1, y: to.y } } : d)) };
    expect(isContested(both, c, 0.5)).toBe(true);
  });
});

describe('coverage tells', () => {
  it('in a disguise one defender cheats toward his real spot pre-snap', () => {
    const at = (tell: number) => {
      const c = gameConfig({ defense: { disguise: { rate: 1, tell } } });
      return idle(play(c), 30, c).disks.filter((d) => d.side === 'defense').map((d) => d.pos.x);
    };
    const honest = at(0);
    const tells = at(0.6);
    expect(tells.filter((x, i) => Math.abs(x - (honest[i] ?? x)) > 0.25).length).toBe(1);
  });
});

describe('throwing to a spot', () => {
  it('the ball flies to the spot (no receiver named) and the nearest receiver is the nominal target', () => {
    const c = gameConfig({ qb: { policy: 'player', accuracy: { baseErrorYds: 0, errorPerYd: 0 } } });
    const s = idle(feed(play(c), [{ type: 'setRoute', diskId: 'o1', routeId: 'go' }, { type: 'snap' }], c), 10, c);
    const o1 = s.disks.find((d) => d.id === 'o1')!;
    const spot = { x: o1.pos.x, y: o1.pos.y + 12 };
    const t = step(s, [{ type: 'throwAt', ...spot, style: 'bullet' }], c);
    if (t.ball.status !== 'inFlight') throw new Error('not thrown');
    expect(t.ball.to.x).toBeCloseTo(spot.x);
    expect(t.ball.to.y).toBeCloseTo(spot.y);
    expect(t.ball.style).toBe('bullet');
    expect(t.ball.targetId).toBe('o1');
  });
});
