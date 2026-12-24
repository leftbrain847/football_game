/** Ball placement (`next.qb.placement`, sim/next/qb_placement.ts). */
import { describe, expect, it } from 'vitest';
import { aimAt, createPlay, holder, isReceiver, step, type PlayerInput, type PlayState, type ResolvedConfig, type Stone } from '../../src';
import { contestantsAt } from '../../src/sim/contest';
import { placeBall, placementEdge, throughCatch, toBall, type BallPlace } from '../../src/sim/next/qb_placement';
import { SETUP, fullConfig, idle } from '../helpers';

const person = (over: object = {}) => fullConfig({ qb: { policy: 'player' }, next: { qb: { enabled: true, ...over } } } as never);
const off = fullConfig({ qb: { policy: 'player' } });
const on = person();
const P = on.next.qb.placement;
const live = (cfg: ResolvedConfig, seed = 42, playId = 'curlFlat', ticks = 70): PlayState =>
  idle(step(createPlay(cfg, { ...SETUP, seed, yardsToGoal: 60 }), [{ type: 'callPlay', playId }, { type: 'snap' }], cfg), ticks, cfg);
const hyp = (v: { x: number; y: number }) => Math.hypot(v.x, v.y);
/** A running receiver, the QB and his dot. */
function runner(s: PlayState, cfg: ResolvedConfig): { r: Stone; qb: Stone; dot: { x: number; y: number }; ms: number; u: { x: number; y: number } } {
  const qb = holder(s)!;
  const r = s.disks.filter((d) => isReceiver(d) && d.role === 'WR').sort((a, b) => hyp(b.vel) - hyp(a.vel))[0]!;
  const a = aimAt(qb, r, s, cfg);
  return { r, qb, dot: a.target, ms: a.ticks * cfg.sim.tickMs, u: { x: r.vel.x / hyp(r.vel), y: r.vel.y / hyp(r.vel) } };
}
/** Only the man himself and one defender, standing at `d`. */
const guarded = (s: PlayState, r: Stone, d: { x: number; y: number }): PlayState => {
  const def = s.disks.find((o) => o.role === 'CB')!;
  return { ...s, disks: [...s.disks.filter((o) => o.side === 'offense'), { ...def, pos: d, vel: { x: 0, y: 0 } }] };
};
/** Plays a throw out, every state on the way. */
const playOut = (s0: PlayState, input: PlayerInput, cfg: ResolvedConfig): PlayState[] => {
  const out = [step(s0, [input], cfg)];
  while (out.at(-1)!.phase !== 'resolved' && out.length < 900) out.push(step(out.at(-1)!, [], cfg));
  return out;
};

describe('off', () => {
  it('its numbers are never read, for the engine\'s QB or a person\'s throws, and nothing is recorded (that off is today\'s play: the goldens)', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) for (const policy of ['player', undefined]) {
      const base = fullConfig(policy ? { qb: { policy } } as never : {});
      // The numbers changed, the switch still off: nothing reads them.
      const other = fullConfig({ ...(policy ? { qb: { policy } } : {}), next: { qb: { enabled: false, placement: { autoYds: 9, onManYds: 0, adjustMs: 9999 } } } } as never);
      const run = (cfg: ResolvedConfig) => {
        const s = live(cfg, seed);
        const w = s.phase === 'live' && holder(s) ? runner(s, cfg) : null;
        return playOut(s, policy && w ? { type: 'throwAt', x: w.dot.x + 1.5, y: w.dot.y } : { type: 'tick' }, cfg);
      };
      const a = run(base), b = run(other);
      expect(JSON.stringify(b)).toBe(JSON.stringify(a));
      expect(JSON.stringify(a)).not.toContain('"place"');
    }
  });
  it('the part switched off inside the feature leaves the aim alone', () => {
    const cfg = person({ placement: { enabled: false } });
    const s = live(cfg), { qb, dot, ms } = runner(s, cfg);
    expect(placeBall(s, qb, dot, ms, null, cfg)).toBeNull();
  });
});

describe('where it goes', () => {
  const s = live(on);
  const { r, qb, dot, ms, u } = runner(s, on);
  const dots = (o: Stone) => aimAt(qb, o, s, on).target;

  it('at an open man, it goes where it was aimed, at the chest', () => {
    const open = { ...s, disks: s.disks.filter((d) => d.side === 'offense') };
    const p = placeBall(open, qb, dot, ms, dots, on)!;
    expect(p.aim).toEqual(dot);
    expect(p.place).toMatchObject({ receiverId: r.id, height: 'chest', asked: false });
  });
  it('at a covered man, the passer nudges it off the defender, never further than autoYds', () => {
    for (const [dx, dy] of [[1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2]] as const) {
      const p = placeBall(guarded(s, r, { x: dot.x + dx, y: dot.y + dy }), qb, dot, ms, dots, on)!;
      const moved = { x: p.aim.x - dot.x, y: p.aim.y - dot.y };
      expect(hyp(moved)).toBeGreaterThan(0.1);
      expect(hyp(moved)).toBeLessThanOrEqual(P.autoYds + 1e-9);
      expect(moved.x * dx + moved.y * dy).toBeLessThan(0);
      expect(p.place.asked).toBe(false);
    }
  });
  it('asked for, it goes exactly there: ahead of his run a lead, behind him a back shoulder ball', () => {
    for (const [k, kind] of [[1.5, 'lead'], [-1.5, 'backShoulder']] as const) {
      const at = { x: dot.x + u.x * k, y: dot.y + u.y * k };
      const p = placeBall(s, qb, at, ms, dots, on)!;
      expect(p.aim).toEqual(at);
      expect(p.place).toMatchObject({ kind, asked: true, receiverId: r.id });
    }
  });
  it('open field is nobody\'s ball', () => {
    expect(placeBall(s, qb, { x: dot.x, y: dot.y + 25 }, ms, dots, on)).toBeNull();
  });
  it('high over a man underneath, low under a man over the top, chest high beside one', () => {
    const d = hyp({ x: dot.x - qb.pos.x, y: dot.y - qb.pos.y }), n = { x: (dot.x - qb.pos.x) / d, y: (dot.y - qb.pos.y) / d };
    const h = (k: number, side = 0) => placeBall(guarded(s, r, { x: dot.x + n.x * k - n.y * side, y: dot.y + n.y * k + n.x * side }), qb, dot, ms, dots, on)!.place.height;
    expect(h(-1.2)).toBe('high');
    expect(h(1.2)).toBe('low');
    expect(h(0, 1.2)).toBe('chest');
  });
});

describe('the catch', () => {
  const s = live(on);
  const { r, dot } = runner(s, on);
  const place = (height: BallPlace['height'], over: Partial<BallPlace> = {}): BallPlace => ({ receiverId: r.id, kind: 'side', height, asked: true, spot: dot, along: { x: 0, y: 1 }, ...over });
  const at = (y: number, over: Partial<Stone> = {}): Stone => ({ ...s.disks.find((d) => d.role === 'CB')!, pos: { x: dot.x, y: dot.y + y }, ...over });
  const man = (x: number, y: number): PlayState => ({ ...s, disks: s.disks.map((d) => (d.id === r.id ? { ...d, pos: { x: dot.x + x, y: dot.y + y } } : d)) });

  it('a high ball costs the man underneath more than the one behind it; a low ball the other way round', () => {
    const st = man(0, 0);
    expect(placementEdge(at(-1.5), dot, place('high'), st, on)).toBeLessThan(placementEdge(at(1.5), dot, place('high'), st, on));
    expect(placementEdge(at(1.5), dot, place('low'), st, on)).toBeLessThan(placementEdge(at(-1.5), dot, place('low'), st, on));
  });
  it('a high ball goes to the taller man', () => {
    const st = man(0, 0), body = (heightIn: number) => ({ body: { ...(at(0).body ?? {}), heightIn } as never });
    expect(placementEdge(at(0, body(78)), dot, place('high'), st, on)).toBeGreaterThan(placementEdge(at(0, body(68)), dot, place('high'), st, on));
  });
  it('his body keeps a defender off a ball on the far side of him, not off one on the near side', () => {
    expect(placementEdge(at(-3), dot, place('chest'), man(0, -1.6), on)).toBeCloseTo(P.shield.score, 6);
    expect(placementEdge(at(-1), dot, place('chest'), man(0, 1.6), on) + 0).toBe(0);
  });
  it('counts in the contest', () => {
    const st = { ...man(0, 0), disks: man(0, 0).disks.map((d) => (d.role === 'CB' ? { ...d, pos: { x: dot.x, y: dot.y - 1 } } : d)) };
    const bonus = (p?: BallPlace) => contestantsAt(st, dot, on, null, { from: { x: dot.x, y: dot.y - 15 }, style: 'touch', ...(p ? { place: p } : {}) }).find((c) => c.side === 'defense')!.bonus!;
    expect(bonus(place('high'))).toBeLessThan(bonus());
  });
  it('a lead is caught in stride; a back shoulder or low ball costs him speed; another man\'s catch is untouched', () => {
    const speed = (p: BallPlace) => hyp(throughCatch(s, r.id, p, on).disks.find((d) => d.id === r.id)!.vel);
    expect(speed(place('chest', { kind: 'lead' }))).toBe(hyp(r.vel));
    expect(speed(place('chest', { kind: 'backShoulder' }))).toBeCloseTo(hyp(r.vel) * P.keepsSpeed.backShoulder, 9);
    expect(speed(place('low'))).toBeLessThan(speed(place('high')));
    expect(throughCatch(s, 'someone', place('low'), on)).toBe(s);
  });
});

describe('played out', () => {
  it('he works to a ball put to a side of him, and only then; the ball keeps its own miss', () => {
    const s = live(on), { r, dot, u } = runner(s, on);
    const to = { x: dot.x - u.x * 1.6, y: dot.y - u.y * 1.6 };
    const gap = (states: PlayState[], q: { x: number; y: number }) => {
      const last = states.filter((x) => x.ball.status === 'inFlight').at(-1)!;
      const p = last.disks.find((d) => d.id === r.id)!.pos;
      return Math.hypot(p.x - q.x, p.y - q.y);
    };
    const run = playOut(s, { type: 'throwAt', ...to }, on);
    expect(gap(run, to)).toBeLessThan(gap(playOut(s, { type: 'throwAt', ...to }, off), to) - 0.8);
    expect(playOut(s, { type: 'throwAt', ...dot }, on).every((x) => toBall(x, on) === null)).toBe(true);
    const ball = run[0]!.ball;
    if (ball.status !== 'inFlight') throw new Error('no ball');
    expect(ball.place!.spot).toEqual(to);
    expect(ball.to).not.toEqual(to);
  });
  it('the same inputs from the start give the same play, bit for bit, through JSON too', () => {
    for (const seed of [3, 9, 27]) {
      const s = live(on, seed), { dot, u } = runner(s, on);
      const input = { type: 'throwAt' as const, x: dot.x + u.x * 1.3, y: dot.y + u.y * 1.3, style: 'bullet' as const };
      const a = playOut(s, input, on).at(-1);
      const again = playOut(live(person(), seed), JSON.parse(JSON.stringify(input)) as PlayerInput, person()).at(-1);
      expect(JSON.stringify(again)).toBe(JSON.stringify(a));
      expect(JSON.stringify(playOut(JSON.parse(JSON.stringify(s)) as PlayState, input, on).at(-1))).toBe(JSON.stringify(a));
    }
  });
  it('the engine\'s own QB throws by the same rules', () => {
    const ai = fullConfig({ next: { qb: { enabled: true } } } as never);
    let placed = 0;
    for (let seed = 1; seed <= 12; seed++) if (playOut(live(ai, seed, 'slants', 1), { type: 'tick' }, ai).some((x) => x.ball.status === 'inFlight' && x.ball.place)) placed++;
    expect(placed).toBeGreaterThan(4);
  });
});
