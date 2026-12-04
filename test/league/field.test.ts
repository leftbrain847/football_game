import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, deepMerge } from '../../engine/src';
import { seeded } from '../../src/teams';
import { clampToField, offFieldWaypoints, roomOf } from '../../src/league/adapt/field';
import { DEFAULT_MUTATE_CONFIG, ideaFrom, mutateOnce } from '../../src/league/adapt/mutate';
import { baseBook, type PlayProgram } from '../../src/league/adapt/program';
import { roomOf as designRoomOf } from '../../src/league/adapt/design';
import { programOf } from '../../src/league/adapt/design';
import { forestersDesign } from './design_fixtures';

/** The invented play that ran the league's scoring away: Z's flat-and-up aimed two yards past the sideline. */
const greenSail = (): PlayProgram => ({
  id: 'burlington_kudus.2029.0', name: 'Green Sail', kind: 'pass', formation: { receivers: ['WR', 'WR', 'TE', 'WR', 'RB'], qbDepthYds: 5 },
  pass: {
    routes: {
      X: { waypoints: [{ dx: 0, dy: 6 }, { dx: 0, dy: 5, speed: 0.4 }], end: 'stop' },
      Z: { waypoints: [{ dx: 4, dy: 1 }, { dx: 6, dy: 4 }, { dx: 6, dy: 25 }], end: 'continue' },
      H: { waypoints: [{ dx: 0, dy: 10 }, { dx: 7, dy: 20 }], end: 'continue' },
      Y: { waypoints: [{ dx: 2.8, dy: 3.9 }, { dx: 0, dy: 5, speed: 0.4 }], end: 'stop' },
      RB: { waypoints: [{ dx: 5, dy: 1 }, { dx: 10, dy: 2 }], end: 'continue' },
    },
    qbSlideId: 'drop', fakeRunId: null, reads: ['RB', 'Z', 'H', 'Y', 'X'], depth: 'deep',
  },
});

describe('the field rule: routes stay in from the sideline', () => {
  it('is the same room the play designer gives an alignment', () => {
    expect(roomOf()).toBe(designRoomOf());
    expect(roomOf()).toBeCloseTo(DEFAULT_GAME_CONFIG.sport.field.widthYds / 2 - DEFAULT_GAME_CONFIG.formation.sidelineMarginYds);
  });

  it('the engine\'s own book is not held to it (it isn\'t an idea): two base routes aim past the margin, and an idea grown from them is pulled in', () => {
    const off = baseBook().filter((p) => offFieldWaypoints(p).length).map((p) => `${p.id} ${offFieldWaypoints(p).join(',')}`);
    expect(off).toEqual(['base.mesh slot:Z:1', 'base.paBoot slot:X:1']);
    for (const p of baseBook()) {
      const q = clampToField(p)!;
      expect(offFieldWaypoints(q), p.id).toEqual([]);
      if (!off.some((o) => o.startsWith(`${p.id} `))) expect(q).toBe(p);
    }
  });

  it('a route past the sideline is pulled back onto it; nothing else moves', () => {
    const p = greenSail();
    expect(offFieldWaypoints(p)).toEqual(['slot:Z:0', 'slot:Z:1', 'slot:Z:2']);
    const q = clampToField(p)!;
    expect(offFieldWaypoints(q)).toEqual([]);
    // The widest receiver lines up on the margin: he can't go any further out, only up.
    expect(q.pass!.routes.Z!.waypoints.map((w) => w.dx)).toEqual([0, 0, 0]);
    expect(q.pass!.routes.Z!.waypoints.map((w) => w.dy)).toEqual([1, 4, 25]);
    expect({ ...q.pass!.routes, Z: null }).toEqual({ ...p.pass!.routes, Z: null });
    expect(q.pass!.depth).toBe(p.pass!.depth);
  });

  it('reads the league\'s own field: a sandbox width moves the sidelines it holds routes to', () => {
    for (const widthYds of [40, 80]) {
      const base = deepMerge(DEFAULT_GAME_CONFIG, { sport: { field: { widthYds } } });
      expect(roomOf(base)).toBeCloseTo(widthYds / 2 - base.formation.sidelineMarginYds);
      expect(offFieldWaypoints(greenSail(), base)).toContain('slot:Z:2');
      expect(offFieldWaypoints(clampToField(greenSail(), base)!, base)).toEqual([]);
    }
  });

  it('the margin is config: a 2-yard margin lets the widest receiver drift 2 yards out', () => {
    const z = clampToField(greenSail(), DEFAULT_GAME_CONFIG, 2)!.pass!.routes.Z!.waypoints;
    expect(z.map((w) => Math.round(w.dx))).toEqual([2, 2, 2]);
    expect(offFieldWaypoints(greenSail(), DEFAULT_GAME_CONFIG, 2)).toEqual(['slot:Z:0', 'slot:Z:1', 'slot:Z:2']);
  });

  it('a mutation that sends a route off the field comes out of ideaFrom clamped', () => {
    // Find a seeded edit of Green Sail's on-field version that bends Z back out of bounds, then run it through ideaFrom.
    const onField = clampToField(greenSail())!;
    let found = 0;
    for (let s = 1; s <= 400 && found < 3; s++) {
      const raw = mutateOnce(onField, seeded(s));
      if (offFieldWaypoints(raw).length === 0) continue;
      found++;
      const idea = ideaFrom([raw], seeded(s), { ...DEFAULT_MUTATE_CONFIG, maxEdits: 1, crossChance: 0 });
      // The idea is a further edit of the off-field one, so check the rule on whatever came out.
      if (idea) expect(offFieldWaypoints(idea)).toEqual([]);
    }
    expect(found).toBeGreaterThan(0);
  });

  it('every idea ideaFrom makes passes the field rule (seeded, base book and designed plays as parents)', () => {
    const parents = [...baseBook(), greenSail(), programOf(forestersDesign())];
    let made = 0, offBefore = 0;
    for (let s = 1; s <= 300; s++) {
      const rand = seeded(s * 7919 + 11);
      const idea = ideaFrom(parents, rand);
      if (!idea) continue;
      made++;
      expect(offFieldWaypoints(idea), `seed ${s}: ${idea.id}`).toEqual([]);
    }
    // And without the clamp the same edits do leave the field (the rule is doing work).
    for (let s = 1; s <= 300; s++) {
      const rand = seeded(s * 7919 + 11);
      const a = parents[Math.floor(rand() * parents.length)]!;
      if (offFieldWaypoints(mutateOnce(a, rand)).length) offBefore++;
    }
    expect(made).toBeGreaterThan(250);
    expect(offBefore).toBeGreaterThan(0);
  });
});
