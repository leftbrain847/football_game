/**
 * The designer's one panel per man (src/client/designer/seat.ts, Q9 part 2): which seat a tap picks, his heading, his
 * duty chips (allowed or disabled with the plain-words reason, from `dutyChoices`), and what a tap on a chip does to the
 * design (a disabled one, or the one he has, changes nothing).
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG } from '../../engine/src';
import { DUTY_WORDS, canDrawRoute, dutyChips, seatHeading, seatKeyOf, seatOf, tapDuty } from '../../src/client/designer/seat';
import { FIELD_VIEW, markCentres, seatAt } from '../../src/client/designer/draw';
import { newDesign, programOf, type PlayDesign } from '../../src/league/adapt/design';
import { dutyOf, seatKeys, ELEVEN_CONFIG } from '../../src/league/adapt/eleven';
import { DESIGN_PRESETS } from '../../src/league/adapt/presets';

const chipOf = (d: PlayDesign, key: string, kind: string) => dutyChips(d, key).find((c) => c.kind === kind)!;

describe('the designer: one panel per man', () => {
  it('a tap picks one seat: a man, a lineman or the QB', () => {
    expect(seatKeyOf(2, null, false)).toBe('m2');
    expect(seatKeyOf(null, 4, false)).toBe('ol4');
    expect(seatKeyOf(null, null, true)).toBe('qb');
    expect(seatKeyOf(null, null, false)).toBeNull();
  });

  it('his heading says who, his number, where he stands and whether he may catch', () => {
    const d = newDesign('user.1', 'pass');
    expect(seatHeading(seatOf(d, 'ol0')!)).toMatch(/^LT · #\d+ · on the line · not eligible$/);
    expect(seatHeading(seatOf(d, 'qb')!)).toMatch(/^QB · #\d+ · \d+(\.\d+)? yards off the line$/);
    expect(seatOf(d, 'm9')).toBeNull();
  });

  it('on a pass a lineman may block; his route chip is disabled with the rules\' reason, and tapping it does nothing', () => {
    const d = newDesign('user.2', 'pass');
    const block = chipOf(d, 'ol1', 'block'), route = chipOf(d, 'ol1', 'route');
    expect(block).toMatchObject({ label: DUTY_WORDS.block, on: true, allowed: true });
    expect(route.allowed).toBe(false);
    expect(route.why.length).toBeGreaterThan(0);
    expect(route.why.every((w) => w.length > 10)).toBe(true);
    expect(tapDuty(d, 'ol1', 'route')).toBe(d);
  });

  it('on a pass a receiver\'s chips are route, read and block; tapping changes his duty and only his', () => {
    const d = newDesign('user.3', 'pass');
    const key = seatKeys(d).find((k) => k.startsWith('m') && dutyOf(d, k)!.kind === 'block' && chipOf(d, k, 'route').allowed)!;
    expect(dutyChips(d, key).map((c) => c.kind)).toEqual(['route', 'read', 'block']);
    const routed = tapDuty(d, key, 'route');
    expect(dutyOf(routed, key)).toEqual({ kind: 'route', route: { kind: 'library', id: ELEVEN_CONFIG.probeRouteId } });
    const read = tapDuty(routed, key, 'read');
    expect(dutyOf(read, key)).toEqual({ kind: 'read' });
    const back = tapDuty(read, key, 'block');
    expect(dutyOf(back, key)).toEqual({ kind: 'block' });
    expect(programOf(back)).toEqual(programOf(d));
  });

  it('on a run the carrier carries, a route is disabled with why, and a WR/TE only where the run can hand to him: one tap gives it to another back', () => {
    const d = newDesign('user.4', 'run');
    const carrier = `m${d.run.carrier}`;
    expect(chipOf(d, carrier, 'carry')).toMatchObject({ on: true, allowed: true });
    expect(chipOf(d, carrier, 'route')).toMatchObject({ allowed: false, why: [ELEVEN_CONFIG.noRouteOnRun] });
    expect(chipOf(d, carrier, 'block').allowed).toBe(false);
    expect(chipOf(d, 'm3', 'carry')).toMatchObject({ allowed: false, why: [expect.stringContaining('can\'t hand to him')] });
    const two: PlayDesign = { ...d, men: d.men.map((m, i) => (i === 3 ? { ...m, role: 'RB' } : m)) };
    const other = 'm3';
    expect(chipOf(two, other, 'carry').allowed).toBe(true);
    const moved = tapDuty(two, other, 'carry');
    expect(dutyOf(moved, other)).toEqual({ kind: 'carry' });
    expect(dutyOf(moved, carrier)).toEqual({ kind: 'block' });
    expect(chipOf(d, 'ol2', 'route').why).toEqual([ELEVEN_CONFIG.noRouteOnRun]);
  });

  it('the QB throws on a pass and hands off on a run', () => {
    expect(dutyChips(newDesign('user.5', 'pass'), 'qb').map((c) => [c.label, c.on])).toEqual([[DUTY_WORDS.throw, true]]);
    expect(dutyChips(newDesign('user.6', 'run'), 'qb').map((c) => [c.label, c.on])).toEqual([[DUTY_WORDS.handoff, true]]);
  });

  it('on every quick formation, pass and run, exactly one chip is on per man, and tapping it leaves the design as it was', () => {
    for (const kind of ['pass', 'run'] as const) {
      for (const p of [{ apply: (x: PlayDesign) => x }, ...DESIGN_PRESETS]) {
        const d = p.apply(newDesign(`user.q.${kind}`, kind));
        for (const key of seatKeys(d, DEFAULT_GAME_CONFIG)) {
          const on = dutyChips(d, key).filter((c) => c.on);
          expect(on).toHaveLength(1);
          expect(on[0]!.allowed).toBe(true);
          expect(tapDuty(d, key, on[0]!.kind)).toBe(d);
        }
      }
    }
  });

  it('a route is drawn only for a man who may have one: never the QB, never on a run, not an unreported guard', () => {
    const d = newDesign('user.7', 'pass');
    const wr = seatKeys(d).find((k) => k.startsWith('m') && chipOf(d, k, 'route').allowed)!;
    expect(canDrawRoute(d, wr)).toBe(true);
    expect(canDrawRoute(d, 'ol1')).toBe(false);
    expect(canDrawRoute(d, 'qb')).toBe(false);
    expect(canDrawRoute(d, null)).toBe(false);
    expect(canDrawRoute(newDesign('user.8', 'run'), wr)).toBe(false);
  });
});

describe('the designer: who a tap picks', () => {
  /** A phone's field: 390 px wide over the view's width, so a finger is about this many yards across. */
  const yardsPerPx = (FIELD_VIEW.halfWidth * 2) / 390;
  const finger = 8 * yardsPerPx;
  for (const kind of ['pass', 'run'] as const) {
    it(`on a new ${kind} play, a tap on any man's mark (or a finger's width off it) picks him, the QB beside the back included`, () => {
      const d = newDesign(`user.t.${kind}`, kind);
      for (const c of markCentres(d)) {
        expect(seatAt(d, c.at)).toBe(c.key);
        // A finger's width off his centre, away from his neighbours along the line: still him.
        expect(seatAt(d, { x: c.at.x, y: c.at.y - finger })).toBe(c.key);
      }
      expect(seatAt(d, { x: 0, y: 20 })).toBeNull();
    });
  }
  it('every quick formation: each mark\'s centre picks its own man', () => {
    for (const p of DESIGN_PRESETS) {
      const d = p.apply(newDesign('user.p', 'pass'));
      for (const c of markCentres(d)) expect(seatAt(d, c.at)).toBe(c.key);
    }
  });
});
