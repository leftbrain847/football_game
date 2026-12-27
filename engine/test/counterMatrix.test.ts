// The whole file states its config (docs/decisions/switch_on_3.md): the engine before carriers chose by expected points and the move and tackle physics that came with it; its configs are built as the file loads. The matrix's counters were measured on that engine.
import './ev_off';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  COVERAGE_TYPES,
  DEFAULT_EPA_TABLE,
  DEFAULT_GAME_CONFIG,
  DEFAULT_PLAYS,
  DEFAULT_ROUTES,
  applyPlay,
  callDefense,
  defenseLayer,
  expectedPoints,
  resolveConfig,
  runPlay,
  startSeries,
  type CoverageType,
  type DeepPartial,
  type LayeredConfig,
  type PassPlayDef,
  type PathDef,
  type ReceiverRole,
  type ReceiverSlot,
  type Waypoint,
} from '../src';

/**
 * The play × call matrix on a fixed seed set (neutral players): every play in the book and the two dig-and-drag
 * drop-backs the adaptive league settled on, against every call (no blitz), EPA a snap. A defense with no counter to a
 * concept lets a league drift upward (#90: 23 → 40 points a team in four seasons); the counter calls (`sink`, `trap`,
 * `runBlitz`) are there so every concept has an answer and every answer has a hole. The full matrix with franchise
 * lineups: `SNAPS=200 npm run tune -- test/realism/matrix`.
 */
type Route = { waypoints: Waypoint[]; end?: 'continue' | 'stop' };
const DIG: Route = { waypoints: [{ dx: 0, dy: 10 }, { dx: -10, dy: 10 }] };
const DRAG: Route = { waypoints: [{ dx: 0, dy: 2 }, { dx: -14, dy: 3 }] };
const GO_WIDE: Route = { waypoints: [{ dx: 4, dy: 1 }, { dx: 6, dy: 4 }, { dx: 6, dy: 25 }] };
const CORNER: Route = { waypoints: [{ dx: 0, dy: 10 }, { dx: 7, dy: 20 }] };
const CROSS: Route = { waypoints: [{ dx: 0, dy: 4 }, { dx: -14, dy: 5 }] };
const INVENTED: { id: string; routes: Partial<Record<ReceiverSlot, Route>>; reads: ReceiverSlot[]; fake: string | null; receivers?: ReceiverRole[]; deep?: boolean; qbSlideId?: string }[] = [
  {
    // "Trident Fork": two digs, a drag, a seam and the back to the flat, off a draw fake.
    id: 'digDrag',
    routes: { X: DIG, Z: DIG, H: DRAG, Y: { waypoints: [{ dx: -1, dy: 10 }, { dx: -2, dy: 30 }] }, RB: { waypoints: [{ dx: 5.2, dy: -2 }, { dx: 10, dy: 2 }] } },
    reads: ['Z', 'H', 'Y', 'X', 'RB'],
    fake: 'draw',
  },
  {
    // "Lantern Fork": a dig, a corner, a drag, a 12-yard in and the back's wheel.
    id: 'digCorner',
    routes: {
      X: DIG,
      Z: { waypoints: [{ dx: 0, dy: 10 }, { dx: 7, dy: 20 }] },
      H: DRAG,
      Y: { waypoints: [{ dx: 0, dy: 12 }, { dx: 9, dy: 12 }] },
      RB: { waypoints: [{ dx: 4, dy: 1 }, { dx: 6, dy: 4 }, { dx: 6, dy: 25 }] },
    },
    reads: ['Z', 'H', 'Y', 'X', 'RB'],
    fake: null,
  },
  {
    // toledo_ironworkers.2028.3 ("Saddle Bend"): a boot away with a hitch, the flat, a slant, the back's in and a go
    // clearing out: the Tampa call's hole (four under, all of them walling the digs: the hitch and the flat are open).
    id: 'bootHitch',
    routes: {
      X: { waypoints: [{ dx: 0, dy: 2 }, { dx: -6, dy: 8 }] },
      Z: { waypoints: [{ dx: 0, dy: 30 }] },
      H: { waypoints: [{ dx: 5, dy: 1 }, { dx: 10, dy: 2 }] },
      Y: { waypoints: [{ dx: 0, dy: 6 }, { dx: 0, dy: 5, speed: 0.4 }], end: 'stop' },
      RB: { waypoints: [{ dx: 0, dy: 6 }, { dx: -9, dy: 6 }] },
    },
    reads: ['Y', 'H', 'X', 'RB', 'Z'],
    fake: null,
    qbSlideId: 'bootWeak',
  },
  {
    // hartford_redtails.2030.2 ("Prairie Pinch"): the dig under a corner, a drag, a curl and the back's wheel up the
    // seam, the QB sliding left off an iso fake. The most-called concept of #97's 12-season league for 8 straight
    // seasons: the dig is caught at 9 yards under deep zones that bailed over its stem and runs 10–12 yards after the
    // catch. The poach's safety sits in its window.
    id: 'pinch',
    routes: { X: DIG, Z: CORNER, H: DRAG, Y: { waypoints: [{ dx: 0, dy: 10 }, { dx: -1, dy: 8, speed: 0.4 }], end: 'stop' }, RB: GO_WIDE },
    reads: ['Z', 'H', 'X', 'Y', 'RB'],
    fake: 'iso',
    qbSlideId: 'slideLeft',
  },
  // The deep concepts that took the 32-team league from 26 to 65 points a team (#94's run): the X releases to the
  // sideline and goes vertical, thrown at about 1.3 s, against a deep half 16 yards inside him or a deep third who split
  // him with a seam.
  {
    // burlington_kudus.2032.1: the sideline go under two shallow crossers, a slant and the back to the flat.
    id: 'goCross',
    routes: { X: GO_WIDE, Z: CROSS, H: { waypoints: [{ dx: 0, dy: 2 }, { dx: -6, dy: 8 }] }, Y: CROSS, RB: { waypoints: [{ dx: 6, dy: 1.1 }, { dx: 10, dy: 2 }] } },
    reads: ['Z', 'H', 'X', 'Y', 'RB'],
    fake: null,
    deep: true,
  },
  {
    // seattle_muskoxen.2030.0: the sideline go and two corner routes, a slant and a cross, two tight ends.
    id: 'goCorners',
    receivers: ['WR', 'WR', 'TE', 'TE', 'RB'],
    routes: { X: GO_WIDE, Z: CORNER, H: { waypoints: [{ dx: 0, dy: 2 }, { dx: -6, dy: 8 }] }, Y: CROSS, RB: CORNER },
    reads: ['Z', 'H', 'X', 'Y', 'RB'],
    fake: null,
    deep: true,
  },
  {
    // las_vegas_wardens.2030.1 (dagger and a wheel): a dig under a seam, a corner, a drag and the back's wheel up the sideline.
    id: 'dagger',
    routes: { X: DIG, Z: CORNER, H: DRAG, Y: { waypoints: [{ dx: -1, dy: 10 }, { dx: -2, dy: 30 }] }, RB: GO_WIDE },
    reads: ['Z', 'H', 'Y', 'X', 'RB'],
    fake: null,
    deep: true,
  },
];

function layerOf(p: (typeof INVENTED)[number]): DeepPartial<LayeredConfig> {
  const routes: PathDef[] = [];
  const ids: PassPlayDef['routes'] = {};
  for (const [slot, r] of Object.entries(p.routes) as [ReceiverSlot, Route][]) {
    ids[slot] = `${p.id}#${slot}`;
    routes.push({ id: `${p.id}#${slot}`, label: slot, mirror: true, end: r.end ?? 'continue', waypoints: r.waypoints.map((w) => ({ ...w })) });
  }
  const def: PassPlayDef = { id: p.id, label: p.id, type: 'pass', routes: ids, qbSlideId: p.qbSlideId ?? 'drop', fake: p.fake ? { runId: p.fake } : null, depth: 'medium', reads: p.reads };
  const formation = p.receivers ? { formation: { receiverRoles: [...p.receivers, 'WR', 'WR', 'TE', 'WR', 'RB'] } } : {};
  return { ...formation, routes: { entries: [...DEFAULT_ROUTES.entries, ...routes] }, plays: { entries: [def] } } as DeepPartial<LayeredConfig>;
}

const TOUCHDOWN_POINTS = 6.95;
const SNAPS = 40;

/** EPA a snap of `playId` against `coverage` over `SNAPS` situations (downs 1–3, 10/7/4/2 to go, the 20 to the 80). */
function epaOf(playId: string, layer: DeepPartial<LayeredConfig>, coverage: CoverageType): number {
  const withPlay = resolveConfig(DEFAULT_GAME_CONFIG, layer);
  let epa = 0;
  for (let i = 0; i < SNAPS; i++) {
    const seed = (Math.imul(3, 7919) + Math.imul(i + 1, 2654435761)) >>> 0;
    const down = 1 + (i % 3), ytg = 20 + ((i * 17) % 61), distance = Math.min([10, 7, 4, 2][i % 4]!, ytg);
    const s0 = startSeries(withPlay);
    const series = { ...s0, drive: { ...s0.drive, down, distance, yardsToGoal: ytg } };
    const setup = { seed, down, distance, yardsToGoal: ytg, spotX: series.drive.spotX };
    const pc = resolveConfig(DEFAULT_GAME_CONFIG, layer, defenseLayer({ packageId: callDefense(setup, withPlay, seed * 7).packageId, coverage, blitzers: 0 }));
    const r = runPlay({ config: pc, setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId } }, { tick: 1, input: { type: 'snap' } }], log: false });
    const after = applyPlay(series, r.state, pc);
    const ep0 = expectedPoints(DEFAULT_EPA_TABLE, down, distance, ytg);
    const nd = after.drive;
    const ep1 = expectedPoints(DEFAULT_EPA_TABLE, nd.down, nd.distance, nd.yardsToGoal);
    const out = after.last?.outcome;
    epa += out === 'touchdown' ? TOUCHDOWN_POINTS - ep0 : out === 'safety' ? -2 - ep0 : (nd.offense === series.drive.offense ? ep1 : -ep1) - ep0;
  }
  return epa / SNAPS;
}

const PLAYS = [
  ...DEFAULT_PLAYS.entries.map((p) => ({ id: p.id, run: p.type === 'run', layer: {} as DeepPartial<LayeredConfig> })),
  ...INVENTED.map((p) => ({ id: p.id, run: false, layer: layerOf(p) })),
];
/** Calls that sit back for the pass: runs should gain against them. */
const PASS_FIRST: CoverageType[] = ['zone', 'quarters', 'sink', 'trap'];

describe('the play × call matrix: every concept has a counter, every call a weakness', () => {
  const m = new Map<string, number>();
  const at = (p: string, c: CoverageType): number => m.get(`${p}|${c}`)!;
  let avg = 0;
  beforeAll(() => {
    for (const p of PLAYS) for (const c of COVERAGE_TYPES) m.set(`${p.id}|${c}`, epaOf(p.id, p.layer, c));
    avg = [...m.values()].reduce((a, b) => a + b, 0) / m.size;
    // `PRINT=1`: the matrix, relative to its average.
    if (process.env.PRINT) console.log([`avg ${avg.toFixed(3)}`, `${''.padEnd(13)}${COVERAGE_TYPES.map((c) => c.padStart(9)).join('')}`, ...PLAYS.map((p) => `${p.id.padEnd(13)}${COVERAGE_TYPES.map((c) => (at(p.id, c) - avg).toFixed(2).padStart(9)).join('')}`)].join('\n'));
  }, 300_000);

  it('every play has a call that holds it to the matrix average or less', () => {
    for (const p of PLAYS) {
      const best = Math.min(...COVERAGE_TYPES.map((c) => at(p.id, c)));
      expect(best - avg, `${p.id}: ${COVERAGE_TYPES.map((c) => `${c} ${(at(p.id, c) - avg).toFixed(2)}`).join(', ')}`).toBeLessThanOrEqual(0);
    }
  });

  it('every call has a play that beats it by 0.4 EPA a snap or more', () => {
    for (const c of COVERAGE_TYPES) {
      const worst = Math.max(...PLAYS.map((p) => at(p.id, c)));
      expect(worst - avg, c).toBeGreaterThanOrEqual(0.4);
    }
  });

  it('the dig-and-drag drop-backs have their answer in the sink', () => {
    for (const p of INVENTED.filter((x) => x.id.startsWith('dig'))) {
      const others = COVERAGE_TYPES.filter((c) => c !== 'sink' && c !== 'trap');
      expect(at(p.id, 'sink'), p.id).toBeLessThan(Math.min(...others.filter((c) => c !== 'tampa').map((c) => at(p.id, c))));
    }
  });

  it('the sideline go and dagger concepts have their answer in a deep call, and the two-deep shells without the Mike are their hole', () => {
    for (const p of INVENTED.filter((x) => x.deep)) {
      const deep = Math.min(at(p.id, 'cover3'), at(p.id, 'quarters'), at(p.id, 'tampa'));
      expect(deep - avg, p.id).toBeLessThanOrEqual(0);
      expect(Math.min(at(p.id, 'zone'), at(p.id, 'trap')) - avg, p.id).toBeGreaterThan(0.4);
    }
  });

  it("the dig under the slide (#97's longest-lived leader) has its answer in the poach: clearly under the average, and under the sink", () => {
    expect(at('pinch', 'poach') - avg).toBeLessThan(-0.15);
    expect(at('pinch', 'poach')).toBeLessThan(at('pinch', 'sink'));
  });

  it('runs gain against the calls that sit back for the pass and lose against the run blitz', () => {
    const runs = PLAYS.filter((p) => p.run);
    const mean = (cs: CoverageType[]) => runs.reduce((a, p) => a + cs.reduce((b, c) => b + at(p.id, c), 0) / cs.length, 0) / runs.length;
    expect(mean(['runBlitz'])).toBeLessThan(mean(PASS_FIRST) - 0.15);
    expect(mean(['runBlitz'])).toBeLessThan(Math.min(...COVERAGE_TYPES.filter((c) => c !== 'runBlitz').map((c) => mean([c]))));
  });
});
