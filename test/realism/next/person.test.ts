import { describe, expect, it } from 'vitest';
import { createPlay, resolveConfig, slotsOf, step, type PlayState, type SeriesState } from '../../../engine/src';
import { NEXT_FEATURES } from '../../../src/game/next';
import { base } from '../../game/difficulty_harness';
import { epaOf, featureLayers, measureCell, paired, playSnap, snapOf, sum, type CellSpec } from './measure';
import { ORDINARY, READER, type Person } from './person';

const N = 6, SEED = 11;
const rote = (slot: 'H' | 'X', atMs: number): Person => ({ ...ORDINARY, pass: { kind: 'rote', slot, atMs } });
const RUN: CellSpec = { playId: 'insideZone', person: ORDINARY }, PASS: CellSpec = { playId: 'stick', person: ORDINARY };
const JUKE: CellSpec = { playId: 'sweep', person: { ...ORDINARY, carry: { kind: 'move', move: 'juke', timed: true } } };
const CHASE: CellSpec = { playId: 'power', defend: 'chase' }, SWITCH: CellSpec = { playId: 'mesh', defend: 'switcher' };
const snaps = (c: CellSpec, n = N) => Array.from({ length: n }, (_, i) => playSnap(c, i, SEED));

/** Replays a snap, calling `at` with the state before and after every tick. */
function replay(c: CellSpec, i: number, at: (before: PlayState, after: PlayState) => void): PlayState {
  const { n } = snapOf(c, i, SEED);
  let s = createPlay(n.config, n.setup);
  for (const x of playSnap(c, i, SEED).inputs) {
    const next = step(s, x, n.config);
    at(s, next);
    s = next;
  }
  return s;
}

describe('the scripted people the balance reports are made of', () => {
  it('a snap is a pure function of its spec, number and seed, and its inputs replay it exactly', () => {
    for (const c of [RUN, PASS, JUKE, CHASE, SWITCH, { playId: 'slants', person: rote('H', 1000) }]) {
      snaps(c).forEach((a, i) => {
        expect(playSnap(c, i, SEED).end).toEqual(a.end);
        expect(replay(c, i, () => undefined)).toEqual(a.end);
      });
    }
  });

  it('the engine takes the passer\'s throw, and a throw on a clock goes to the man who lined up in that slot', () => {
    for (const [playId, slot, atMs] of [['stick', 'H', 1900], ['stick', 'H', 2500], ['slants', 'H', 2500], ['fourVerticals', 'X', 1400]] as const) {
      let thrown = 0;
      snaps({ playId, person: rote(slot, atMs) }, 12).forEach((r, i) => {
        const t = r.events.find((e) => e.type === 'throw');
        if (!t) return;
        thrown++;
        const { n } = snapOf({ playId, person: ORDINARY }, i, SEED), at = slotsOf(createPlay(n.config, n.setup));
        expect(at[(t as { receiverId: string }).receiverId]).toBe(slot);
      });
      expect(thrown, `${playId} ${slot} ${atMs}`).toBeGreaterThan(6);
    }
    expect(snaps(PASS).filter((r) => r.events.some((e) => e.type === 'throw')).length).toBeGreaterThan(N / 2);
    // Nobody is ever open enough for him: he keeps it.
    const shy: Person = { ...ORDINARY, pass: { ...READER, openYds: 99, tuckMs: 1500 } as Person['pass'] };
    expect(measureCell({ ...PASS, person: shy }, N, SEED).att).toBe(0);
  });

  it('the thumb bends the run and the moves reach a tackler', () => {
    const straight: CellSpec = { ...RUN, person: { ...ORDINARY, carry: { kind: 'straight' } } };
    expect(snaps(RUN).some((r, i) => JSON.stringify(r.end.result) !== JSON.stringify(playSnap(straight, i, SEED).end.result))).toBe(true);
    expect(snaps(RUN).flatMap((r) => r.inputs.flat()).some((x) => x.type === 'steer' && Math.abs(x.x) > 0.1)).toBe(true);
    expect(snaps(JUKE).flatMap((r) => r.events).some((e) => e.type === 'move')).toBe(true);
  });

  it('the defender gets nearer the ball than he would by himself', () => {
    for (const [c, from] of [[CHASE, 'defSteer'], [SWITCH, 'defSteer']] as const) {
      let closing = 0, steered = 0;
      for (let i = 0; i < N; i++) replay(c, i, (a, b) => {
        const me = b.human && b.disks.find((d) => d.id === b.human!.id), was = me && a.disks.find((d) => d.id === me.id);
        if (!me || !was || !b.human || b.phase !== 'live') return;
        const ball = a.ball.status === 'inFlight' ? a.ball.to : a.ball.status === 'held' ? a.disks.find((d) => d.id === (a.ball as { carrierId: string }).carrierId)!.pos : null;
        if (!ball || (c === SWITCH && a.ball.status === 'held' && !a.yac)) return;
        steered++;
        if (Math.hypot(me.pos.x - ball.x, me.pos.y - ball.y) < Math.hypot(was.pos.x - ball.x, was.pos.y - ball.y)) closing++;
      });
      expect(snaps(c).flatMap((r) => r.inputs.flat()).some((x) => x.type === from)).toBe(true);
      expect(steered).toBeGreaterThan(20);
      expect(closing / steered, c.playId).toBeGreaterThan(0.6);
    }
  });

  it('the button does something: dives, and rush moves for the end man', () => {
    const events = (c: CellSpec): Set<string> => new Set(snaps(c, 12).flatMap((x) => x.events).map((e) => e.type));
    expect(events({ playId: 'stick', defend: 'chase' })).toContain('dive');
    expect(events({ playId: 'stick', defend: 'stick' })).not.toContain('dive');
    expect(events({ playId: 'stick', defend: 'button' })).toContain('rushMove');
  });

  it('a snap is worth what it did: scores and takeaways have the right sign', () => {
    const cfg = resolveConfig(base);
    // A run that was stopped, so its yards are ours to state.
    const { g, end } = Array.from({ length: 20 }, (_, i) => i).map((i) => playSnap(RUN, i, SEED)).find((x) => x.end.result?.outcome !== 'touchdown')!;
    const at = (yards: number, more: object): { epa: number; outcome: string } => {
      const before: SeriesState = { ...g.series, drive: { ...g.series.drive, down: 1, distance: 10, yardsToGoal: 50 } };
      return epaOf(before, { ...end, result: { ...end.result!, yards, ...more } } as PlayState, cfg);
    };
    const gain = at(12, { touchdown: false }), none = at(0, {});
    expect(gain.epa).toBeGreaterThan(none.epa);
    expect(none.epa).toBeLessThan(0);
    const picks = snaps({ playId: 'fourVerticals', person: rote('X', 1400) }, 60).map((r) => ({ r, e: epaOf(r.g.series, r.end, r.config) }));
    const by = (o: string): number[] => picks.filter((p) => p.e.outcome === o).map((p) => p.e.epa);
    expect(by('interception').length).toBeGreaterThan(0);
    expect(by('touchdown').length).toBeGreaterThan(0);
    for (const e of by('interception')) expect(e).toBeLessThan(0);
    for (const e of by('touchdown')) expect(e).toBeGreaterThan(0);
  });

  it('the spec reaches the snap: the coverage, the blitz, a feature, one more layer', () => {
    for (const coverage of ['man', 'cover3'] as const) for (const blitzers of [0, 2]) {
      const d = snapOf({ ...PASS, coverage, blitzers }, 0, SEED).n;
      expect(d.call).toMatchObject({ coverage, blitzers });
      expect(d.config.defense.rush.blitzers).toBe(blitzers);
    }
    expect(snapOf(PASS, 0, SEED).n.config.next.tk.enabled).toBe(false);
    expect(snapOf({ ...PASS, features: 'tk,bc' }, 0, SEED).n.config.next).toMatchObject({ tk: { enabled: true }, bc: { enabled: true }, ct: { enabled: false } });
    expect(snapOf({ ...PASS, extra: { defense: { ballBreak: { underneathRangeYds: 3 } } } }, 0, SEED).n.config.defense.ballBreak.underneathRangeYds).toBe(3);
    expect(featureLayers('')).toEqual([]);
    expect(featureLayers('all')).toEqual(NEXT_FEATURES.map((f) => f.layer));
    expect(featureLayers('ready')).toEqual(NEXT_FEATURES.filter((f) => f.ready).map((f) => f.layer));
    expect(() => featureLayers('nope')).toThrow();
  });

  it('counts every snap once, and compares two sets snap by snap', () => {
    const t = measureCell(PASS, N, SEED);
    expect(t.n).toBe(N);
    expect(t.att + t.sack + t.keep).toBe(N);
    expect(t.epas).toHaveLength(N);
    expect(sum([t, t]).n).toBe(2 * N);
    expect(paired(t, t)).toEqual({ diff: 0, se: 0 });
    expect(paired(t, { ...t, epas: t.epas.map((x) => x + 0.5) }).diff).toBeCloseTo(0.5);
    expect(() => paired(t, sum([t, t]))).toThrow();
  });
});
