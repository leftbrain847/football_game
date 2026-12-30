import { describe, expect, it } from 'vitest';
import { chooseClips, DEFAULT_PICK, downWords, hookOf, kindOf, payoffOf, type ClipKind, type PayoffFacts } from '../../tools/clip_factory/pick';
import { DEFAULT_PLAN, followOf, momentOf, planOf, type PlayEvent } from '../../tools/clip_factory/plan';
import { DEFAULT_CAMERA, smoothAt, trackOf } from '../../tools/clip_factory/camera';
import { shownAt, wrapWords } from '../../tools/clip_factory/words';
import { soundFor } from '../../tools/clip_factory/sound.mjs';
import type { RenderView } from '../../engine/src';

const ev = (type: string, ms: number): PlayEvent => ({ type, ms, who: null });

describe('the clip factory: the words are the row\'s', () => {
  it('says the situation: score when close or late, the clock when late', () => {
    const f = { down: 3, distance: 10.2, toGoal: 78, lead: -2, quarter: 4, clockTenths: 25, stage: 'regular' as const };
    expect(hookOf(f)).toBe('Down 2. 3rd & 10. 0:02 left');
    expect(hookOf({ ...f, lead: 0, quarter: 1, clockTenths: 8000 })).toBe('Tied. 3rd & 10. 1st quarter');
    expect(hookOf({ ...f, lead: 21, quarter: 2, clockTenths: 8000 })).toBe('3rd & 10. 2nd quarter');
    expect(hookOf({ ...f, quarter: 5, stage: 'title' })).toBe('Title game. Down 2. 3rd & 10. Overtime');
    expect(downWords(1, 10, 8)).toBe('1st & goal');
  });

  it('says what happened, and that it won only when it did', () => {
    const f: PayoffFacts = { kind: 'longRun', yards: 61.3, beaten: 3, touchdown: true, pass: false, defScored: false, outcome: 'touchdown', winner: true, stage: 'regular', secondsLeft: 101, late: true };
    expect(payoffOf(f)).toBe('61-yard touchdown run. 3 men beaten. The winning score');
    expect(payoffOf({ ...f, winner: false, beaten: 1 })).toBe('61-yard touchdown run');
    expect(payoffOf({ ...f, late: false })).toBe('61-yard touchdown run. 3 men beaten');
    expect(payoffOf({ ...f, outcome: 'interception', touchdown: false, pass: true, defScored: true, winner: false })).toBe('Interception returned for a touchdown');
    expect(payoffOf({ ...f, outcome: 'interception', touchdown: false, pass: true, winner: false, beaten: 0 })).toBe('Intercepted');
  });

  it('a batch shows different plays, stars and games, best first', () => {
    const c = (score: number, kind: ClipKind, star: string, game: number) => ({ score, kind, star, game });
    const got = chooseClips([c(50, 'longRun', 'a', 1), c(90, 'longRun', 'b', 2), c(80, 'longPass', 'b', 3), c(70, 'pickSix', 'c', 2), c(60, 'takeaway', 'd', 4)], 5, DEFAULT_PICK);
    expect(got.map((x) => x.score)).toEqual([90, 60]);
    expect(kindOf({ outcome: 'interception', defScored: true, pass: true, yards: 0, touchdown: false, beaten: 0 })).toBe('pickSix');
  });
});

describe('the clip factory: the cut', () => {
  it('is always 6 to 15 seconds, whatever the play', () => {
    for (let ms = 1000; ms <= DEFAULT_PICK.maxPlayS * 1000; ms += 250) {
      const p = planOf([ev('snap', 50), ev('catch', ms / 2), ev('tackle', ms)], ms);
      const long = p.shots.reduce((s, x) => s + (x.to - x.from) / 1000 / x.speed + (x.still ?? 0), 0);
      expect(long).toBeCloseTo(p.seconds, 6);
      expect(p.seconds).toBeGreaterThanOrEqual(DEFAULT_PLAN.minS);
      expect(p.seconds).toBeLessThanOrEqual(DEFAULT_PLAN.maxS + 1e-9);
      for (const s of p.shots.slice(1)) { expect(s.from).toBeGreaterThanOrEqual(0); expect(s.from).toBeLessThanOrEqual(p.momentMs); expect(s.to).toBeGreaterThanOrEqual(p.momentMs); expect(s.to).toBeLessThanOrEqual(ms + 1e-6); }
    }
  });

  it('a play that ends on the catch cuts away before the dead ball drops, and finishes on the catch', () => {
    const p = planOf([ev('snap', 50), ev('catch', 6000), ev('touchdown', 6000)], 6000);
    expect(p.shots[0]!.to).toBeCloseTo(6000 + DEFAULT_PLAN.caughtHoldS * 1000);
    expect(p.shots[1]).toMatchObject({ to: 6000, still: DEFAULT_PLAN.stillS });
    expect(planOf([ev('catch', 4000), ev('touchdown', 6000)], 6000).shots[1]!.still).toBeUndefined();
  });

  it('looks again at the takeaway, else the last man beaten, else the catch', () => {
    expect(momentOf([ev('catch', 1), ev('interception', 2), ev('tackle', 3)], 9)).toBe(2);
    expect(momentOf([ev('catch', 1), ev('brokenTackle', 2), ev('brokenTackle', 3), ev('tackle', 4)], 9)).toBe(3);
    expect(momentOf([ev('catch', 1), ev('tackle', 4)], 9)).toBe(1);
    expect(momentOf([], 9)).toBe(9);
    const loose = [ev('catch', 1), { type: 'looseBall', ms: 2, who: 'o4' }, ev('fumble', 5)];
    expect(momentOf(loose, 9)).toBe(2);
    expect(followOf(loose, 'd2')).toBe('o4');
    expect(followOf([ev('catch', 1)], 'o3')).toBe('o3');
  });

  it('never gives the ending away: the result and the new score wait for the play', () => {
    const p = planOf([ev('touchdown', 5000)], 5000);
    expect(shownAt(p, { shot: 0, at: 4999, frame: 0 })).toMatchObject({ payoff: 0, done: false });
    expect(shownAt(p, { shot: 0, at: 5400, frame: 0 })).toMatchObject({ payoff: 1, done: true });
    expect(shownAt(p, { shot: 0, at: 0, frame: 0 }).hook).toBe(1);
  });

  it('breaks words to the width and lays sound exactly as long as the picture', () => {
    expect(wrapWords('Interception returned for a touchdown', 20, (s) => s.length)).toEqual(['Interception', 'returned for a', 'touchdown']);
    const p = planOf([ev('snap', 50), ev('tackle', 3000)], 3000);
    const a = soundFor(p, [ev('snap', 50), ev('tackle', 3000)], { id: 'x', before: [0, 0], after: [0, 6] });
    expect(a.length).toBe(44 + 2 * Math.round(p.seconds * 48000));
    expect(soundFor(p, [ev('snap', 50), ev('tackle', 3000)], { id: 'x', before: [0, 0], after: [0, 6] })).toEqual(a);
  });
});

describe('the clip factory: the camera', () => {
  // A run from the 20 to the far end zone, ten yards a second.
  const views = Array.from({ length: 180 }, (_, k) => ({
    phase: k < 5 ? 'presnap' : 'live', carry: k >= 10, losY: 30, firstDownY: 40, spotX: 26, events: [],
    players: [{ id: 'o1', pos: { x: 26, y: 30 + k * 0.5 } }], ball: { status: 'held', pos: { x: 26, y: 30 + k * 0.5 }, height: 1, carrierId: 'o1' },
  })) as unknown as RenderView[];
  const size = { widthYds: 53.3, totalYds: 120 };
  for (const offense of [0, 1] as const) {
    const t = trackOf({ views, start: 0, tickMs: 50, offense, size, yardM: 0.9144, star: 'o1' }), dir = offense === 0 ? 1 : -1;
    it(`stands behind the offense, closes in on the runner and never jumps (team ${offense})`, () => {
      const far = (ms: number): number => { const s = t.tv(ms); return Math.hypot(s.pos.x - s.look.x, s.pos.y - s.look.y, s.pos.z - s.look.z); };
      expect((t.tv(0).look.z - t.tv(0).pos.z) * dir).toBeGreaterThan(10);
      expect(far(4000)).toBeLessThan(far(0) * 0.6);
      for (let ms = 0; ms < 9000; ms += 33) {
        const a = t.tv(ms), b = t.tv(ms + 33);
        expect(Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y, a.pos.z - b.pos.z)).toBeLessThan(1.2);
      }
    });
    it(`stays out of the stands when the ball is backed up (team ${offense})`, () => {
      const back = trackOf({ views: views.slice(0, 5).map((v) => ({ ...v, losY: 12 })), start: 0, tickMs: 50, offense, size, yardM: 0.9144, star: null });
      expect(Math.abs(back.tv(0).pos.z)).toBeLessThanOrEqual(60 * 0.9144 + DEFAULT_CAMERA.behindEndM + 1e-6);
    });
  }
  it('stands in front of the star, on the side where nobody is in the way', () => {
    const shot = { from: 2000, to: 3000, speed: 0.4, view: 'close' as const };
    const crowd = (side: number): RenderView[] => views.map((v) => ({ ...v, players: [...v.players, { id: 'd1', pos: { x: v.ball.pos.x + side * 2, y: v.ball.pos.y + 2.6 } }] }) as RenderView);
    for (const side of [1, -1]) {
      const s = trackOf({ views: crowd(side), start: 0, tickMs: 50, offense: 0, size, yardM: 0.9144, star: 'o1' }).close(2500, shot);
      expect(s.pos.z).toBeGreaterThan(s.look.z + 4);
      // Offense attacking +z: yards to its right run toward -x.
      expect(Math.sign(s.pos.x - s.look.x)).toBe(side);
    }
  });
  it('looks ahead of a long throw, to the men under it', () => {
    const pass = Array.from({ length: 80 }, (_, k) => {
      const air = k >= 20 && k < 60, y = k < 20 ? 25 : k < 60 ? 25 + (k - 20) * 1.5 : 85;
      return { phase: 'live', carry: k >= 60, losY: 30, firstDownY: 40, spotX: 26, events: [], players: [], ball: { status: air ? 'inFlight' : 'held', pos: { x: 26, y }, height: 1, carrierId: null } };
    }) as unknown as RenderView[];
    const t = trackOf({ views: pass, start: 0, tickMs: 50, offense: 0, size, yardM: 0.9144, star: null });
    const yds = (ms: number): number => t.tv(ms).look.z / 0.9144 + 60;
    expect(yds(2000)).toBeGreaterThan(25 + 20 * 1.5 + 8);
    for (let ms = 0; ms < 3900; ms += 33) expect(Math.abs(yds(ms + 33) - yds(ms))).toBeLessThan(3.2);
  });
  it('smooths without moving a steady path', () => { expect(smoothAt(Array.from({ length: 100 }, (_, k) => k), 2500, 50, 0.3)).toBeCloseTo(50, 6); });
});
