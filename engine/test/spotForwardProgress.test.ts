// The whole file states its config (docs/decisions/switch_on_3.md): the engine before carriers chose by expected points and the move and tackle physics that came with it; its configs are built as the file loads. Its contacts are set up for a fall that can land behind the contact (the old fall forward of -0.2).
import './ev_off';
import { describe, expect, it } from 'vitest';
import { applyPlay, ballX, fallForward, goalLineY, newDrive, playSetupOf, spotBetweenHashes, startSeries, tackled, type PlayState, type Stone, type Team } from '../src';
import { SETUP, fullConfig, play } from './helpers';

// Spot = real forward progress (J, 2026-12-18; docs/decisions/spot_forward_progress.md).
// `yac.tackle.forwardProgressOnly`: the spot is contact y + max(0, fall) (the default since the re-pin); off it is contact y + fall.
const on = fullConfig({ yac: { tackle: { forwardProgressOnly: true }, fumbles: { enabled: false } } });
const off = fullConfig({ yac: { tackle: { forwardProgressOnly: false }, fumbles: { enabled: false } } });
/** The bottom of the rating scale (−1 in `ratingDelta`) and the top (+1). */
const lo = 0;
const hi = on.ratings.max;

/** A run in progress: the RB carries at `pos` with `vel`, `str` strength; the tackler is an LB of `tStr` strength. */
function contact(cfg: typeof on, pos: { x: number; y: number }, vel: { x: number; y: number }, str: number, tStr: number, yardsToGoal = SETUP.yardsToGoal) {
  const s0 = play(cfg, { ...SETUP, yardsToGoal });
  const carrier: Stone = { ...s0.disks.find((d) => d.role === 'RB')!, pos, vel, ratings: { strength: str } };
  const tackler: Stone = { ...s0.disks.find((d) => d.role === 'LB')!, pos: { x: pos.x, y: pos.y + 1 }, vel: { x: 0, y: 0 }, ratings: { strength: tStr } };
  const disks = s0.disks.map((d) => (d.id === carrier.id ? carrier : d.id === tackler.id ? tackler : d));
  const state: PlayState = { ...s0, disks, yac: { kind: 'run', lane: null, carrierId: carrier.id, catchMs: 0, catchYards: 0, targetId: carrier.id, odds: null, bestY: pos.y, bestMs: 0 } };
  return { state, carrier, tackler };
}

describe('spot: real forward progress (yac.tackle.forwardProgressOnly)', () => {
  it('defaults to on (J, 2026-12-18; goldens re-pinned with it)', () => {
    expect(fullConfig().yac.tackle.forwardProgressOnly).toBe(true);
  });

  it('a driven-back carrier (negative fall) is spotted at the contact y, not behind it', () => {
    for (const cfg of [on, off]) {
      const { state, carrier, tackler } = contact(cfg, { x: ballX(cfg.sport), y: state0Y(cfg) }, { x: 0, y: 0 }, lo, hi);
      const fall = fallForward(tackler, carrier, cfg);
      expect(fall).toBeLessThan(0);
      const end = tackled(state, carrier, tackler, cfg, 'wrap');
      const want = cfg === on ? carrier.pos.y : carrier.pos.y + fall;
      expect(spot(end).y).toBeCloseTo(want, 9);
      expect(end.result!.yards).toBeCloseTo(want - state.losY, 9);
    }
  });

  it('a hit that stops him short behind the contact costs no ground either', () => {
    const { state, carrier, tackler } = contact(on, { x: ballX(on.sport), y: state0Y(on) }, { x: 0, y: 0 }, lo, hi);
    expect(spot(tackled(state, carrier, tackler, on, 'hit')).y).toBeCloseTo(carrier.pos.y, 9);
  });

  it('a dive whose fall still lands behind the contact (worst fall + dive.fallYds < 0) is spotted at the contact y', () => {
    const { state, carrier, tackler } = contact(on, { x: ballX(on.sport), y: state0Y(on) }, { x: 0, y: 0 }, lo, hi);
    expect(fallForward(tackler, carrier, on) + on.yac.tackleStyle.dive.fallYds).toBeLessThan(0);
    expect(spot(tackled(state, carrier, tackler, on, 'dive')).y).toBeCloseTo(carrier.pos.y, 9);
  });

  it('a lost fumble is spotted the same way: at the contact y, not behind it', () => {
    // Every tackle fumbles and the defense always recovers.
    const lost = fullConfig({ yac: { tackle: { forwardProgressOnly: true }, fumbles: { enabled: true, chancePerTackle: 1, offenseRecoveryChance: 0 } } });
    const { state, carrier, tackler } = contact(lost, { x: ballX(lost.sport), y: state0Y(lost) }, { x: 0, y: 0 }, lo, hi);
    expect(fallForward(tackler, carrier, lost)).toBeLessThan(0);
    const end = tackled(state, carrier, tackler, lost, 'wrap');
    expect(end.result!.kind).toBe('fumbleLost');
    expect(spot(end).y).toBeCloseTo(carrier.pos.y, 9);
    expect(end.result!.yards).toBeCloseTo(carrier.pos.y - state.losY, 9);
  });

  // The engine plays every snap in the offense's own +y frame (`createPlay` from yards to goal); which team has the
  // ball lives only in the series. So "the other team on offense" is the same spot math, checked here through the
  // series with each team on offense.
  for (const offense of [0, 1] as Team[]) {
    it(`team ${offense} on offense: driven back from just outside his own goal line is no safety`, () => {
      const len = on.sport.field.lengthYds;
      const ownGoal = goalLineY(on.sport) - len;
      const ytg = len - 1;
      const run = (cfg: typeof on) => {
        const { state, carrier, tackler } = contact(cfg, { x: ballX(cfg.sport), y: ownGoal + 0.5 }, { x: 0, y: 0 }, lo, hi, ytg);
        const end = tackled(state, carrier, tackler, cfg, 'wrap');
        const series = { ...startSeries(cfg), drive: newDrive(offense, ytg, cfg) };
        return { end, next: applyPlay(series, end, cfg), carrier };
      };
      const a = run(on);
      expect(spot(a.end).y).toBeCloseTo(a.carrier.pos.y, 9);
      expect(spot(a.end).y).toBeGreaterThan(ownGoal);
      expect(a.next.last!.outcome).not.toBe('safety');
      expect(a.next.score).toEqual([0, 0]);
      expect(a.next.drive.offense).toBe(offense);
      // Off (today's rule) the same contact is spotted in his end zone: a safety for the other team.
      const b = run(off);
      expect(spot(b.end).y).toBeLessThan(ownGoal);
      expect(b.next.last!.outcome).toBe('safety');
    });
  }

  it('a forward fall still counts, the same with the switch on or off', () => {
    const at = (cfg: typeof on) => {
      const { state, carrier, tackler } = contact(cfg, { x: ballX(cfg.sport), y: state0Y(cfg) }, { x: 0, y: 8 }, hi, lo);
      const fall = fallForward(tackler, carrier, cfg);
      expect(fall).toBeGreaterThan(0);
      const end = tackled(state, carrier, tackler, cfg, 'wrap');
      expect(spot(end).y).toBeCloseTo(carrier.pos.y + fall, 9);
      return end;
    };
    expect(at(on).result).toEqual(at(off).result);
  });

  it('across the field: the carrier\'s x, spotted between the hashes by the series', () => {
    const series = startSeries(on);
    const h = on.sport.field.hashFromCenterYds;
    for (const x of [1, ballX(on.sport) - h - 2, ballX(on.sport) + 0.7, on.sport.field.widthYds - 1]) {
      const { state, carrier, tackler } = contact(on, { x, y: state0Y(on) }, { x: 0, y: 0 }, lo, hi);
      const end = tackled(state, carrier, tackler, on, 'wrap');
      expect(spot(end).x).toBe(x);
      const next = applyPlay({ ...series, drive: { ...series.drive, yardsToGoal: playSetupOf(series, 1).yardsToGoal } }, end, on);
      expect(next.drive.spotX).toBe(spotBetweenHashes(on.sport, x));
      expect(Math.abs(next.drive.spotX - ballX(on.sport))).toBeLessThanOrEqual(h);
    }
  });

  it('consumes no extra RNG: the rng after the tackle is the same on and off, fumbles on', () => {
    const f = (forwardProgressOnly: boolean) => fullConfig({ yac: { tackle: { forwardProgressOnly } } });
    const a = contact(f(true), { x: ballX(on.sport), y: state0Y(on) }, { x: 0, y: 0 }, lo, hi);
    const b = contact(f(false), { x: ballX(on.sport), y: state0Y(on) }, { x: 0, y: 0 }, lo, hi);
    expect(tackled(a.state, a.carrier, a.tackler, f(true), 'wrap').rng).toEqual(tackled(b.state, b.carrier, b.tackler, f(false), 'wrap').rng);
  });
});

/** Two yards past the line of scrimmage of the default play. */
function state0Y(cfg: typeof on): number {
  return play(cfg).losY + 2;
}

/** Where the dead ball lies after the play. */
function spot(end: PlayState): { x: number; y: number } {
  expect(end.ball.status).toBe('dead');
  return (end.ball as { pos: { x: number; y: number } }).pos;
}
