import { describe, expect, it } from 'vitest';
import {
  COVERAGE_TYPES,
  DEFAULT_EPA_TABLE,
  DEFAULT_GAME_CONFIG,
  DEFAULT_ROUTES,
  applyPlay,
  callDefense,
  deepMerge,
  defenseLayer,
  expectedPoints,
  resolveConfig,
  runPlay,
  startSeries,
  type CoverageType,
  type DeepPartial,
  type GameConfig,
  type LayeredConfig,
  type PassPlayDef,
  type PathDef,
  type ReceiverSlot,
  type Waypoint,
} from '../src';

/**
 * Two pass plays a 32-team adaptive league invented (#88): a mesh with the Y on a seam and the back on a flat-to-wheel,
 * and a comeback / post / 12-yard out / drag with the QB holding. Against `zone` (two deep) they gained 44 and 22 yards
 * a snap: the deep halves stood on their landmarks until an outside vertical was nearly level with them (a circle round
 * the landmark, a 0.6 s bail) and were run past. Deep lanes (`defense.zone.deepLane`) fixed it.
 */
type Route = { waypoints: Waypoint[]; end?: 'continue' | 'stop' };
const DRAG: Route = { waypoints: [{ dx: 0, dy: 2 }, { dx: -14, dy: 3 }] };
const PLAYS: { id: string; routes: Partial<Record<ReceiverSlot, Route>>; qbSlideId: string; reads: ReceiverSlot[] }[] = [
  {
    id: 'wheel',
    routes: {
      X: { waypoints: [{ dx: -2.6, dy: 8.2 }, { dx: -10, dy: 10 }] },
      Z: { waypoints: [{ dx: 0, dy: 10 }, { dx: 7, dy: 20 }] },
      H: DRAG,
      Y: { waypoints: [{ dx: -1, dy: 10 }, { dx: -2, dy: 30 }] },
      RB: { waypoints: [{ dx: 4, dy: 1 }, { dx: 6, dy: 4 }, { dx: 7, dy: 28.5 }] },
    },
    qbSlideId: 'drop',
    reads: ['H', 'Y', 'Z', 'X', 'RB'],
  },
  {
    id: 'postOut',
    routes: {
      X: { waypoints: [{ dx: 0, dy: 14 }, { dx: 3, dy: 11, speed: 0.6 }], end: 'stop' },
      Z: { waypoints: [{ dx: 0, dy: 10 }, { dx: -7, dy: 24 }] },
      H: { waypoints: [{ dx: 0, dy: 12 }, { dx: 9, dy: 12 }] },
      Y: DRAG,
    },
    qbSlideId: 'hold',
    reads: ['H', 'Y', 'X', 'Z', 'RB'],
  },
];

function layerOf(p: (typeof PLAYS)[number]): DeepPartial<LayeredConfig> {
  const routes: PathDef[] = [];
  const ids: PassPlayDef['routes'] = {};
  for (const [slot, r] of Object.entries(p.routes) as [ReceiverSlot, Route][]) {
    ids[slot] = `${p.id}#${slot}`;
    routes.push({ id: `${p.id}#${slot}`, label: slot, mirror: true, end: r.end ?? 'continue', waypoints: r.waypoints.map((w) => ({ ...w })) });
  }
  const def: PassPlayDef = { id: p.id, label: p.id, type: 'pass', routes: ids, qbSlideId: p.qbSlideId, fake: null, depth: 'deep', reads: p.reads };
  return {
    formation: { receiverRoles: ['WR', 'WR', 'TE', 'WR', 'RB', 'WR', 'WR', 'TE', 'WR', 'RB'], qbDepthYds: 5 },
    routes: { entries: [...DEFAULT_ROUTES.entries, ...routes] },
    plays: { entries: [def] },
  } as DeepPartial<LayeredConfig>;
}

const TOUCHDOWN_POINTS = 6.95;

/** EPA and yards a snap of `p` against one call, over `snaps` situations (downs 1–3, 10/7/4/2 to go, the 20 to the 80). */
function epaOf(p: (typeof PLAYS)[number], coverage: CoverageType, blitzers: number, snaps: number, overrides: DeepPartial<GameConfig> = {}): { epa: number; ypp: number } {
  const base = deepMerge(DEFAULT_GAME_CONFIG, overrides);
  const layer = layerOf(p);
  const withPlay = resolveConfig(base, layer);
  let epa = 0;
  let yds = 0;
  for (let i = 0; i < snaps; i++) {
    const seed = (Math.imul(2, 7919) + Math.imul(i + 1, 2654435761)) >>> 0;
    const down = 1 + (i % 3), ytg = 20 + ((i * 17) % 61), distance = Math.min([10, 7, 4, 2][i % 4]!, ytg);
    const s0 = startSeries(withPlay);
    const series = { ...s0, drive: { ...s0.drive, down, distance, yardsToGoal: ytg } };
    const setup = { seed, down, distance, yardsToGoal: ytg, spotX: series.drive.spotX };
    const pc = resolveConfig(base, layer, defenseLayer({ packageId: callDefense(setup, withPlay, seed * 7).packageId, coverage, blitzers }));
    const r = runPlay({ config: pc, setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId: p.id } }, { tick: 1, input: { type: 'snap' } }], log: false });
    yds += r.state.result!.yards;
    const after = applyPlay(series, r.state, pc);
    const ep0 = expectedPoints(DEFAULT_EPA_TABLE, down, distance, ytg);
    const nd = after.drive;
    const ep1 = expectedPoints(DEFAULT_EPA_TABLE, nd.down, nd.distance, nd.yardsToGoal);
    const out = after.last?.outcome;
    epa += out === 'touchdown' ? TOUCHDOWN_POINTS - ep0 : out === 'safety' ? -2 - ep0 : (nd.offense === series.drive.offense ? ep1 : -ep1) - ep0;
  }
  return { epa: epa / snaps, ypp: yds / snaps };
}

const SNAPS = 40;
/** The zone calls, where the deep lanes play (man and hybrid have their own deep rules and are only held to a ceiling). */
const ZONES: CoverageType[] = ['zone', 'cover3', 'quarters'];
/** A zone call's ceiling in EPA a snap (1; 1.05 since momentum on a turn, `sim.turnCost`: the wheel v zone + 1 blitz came to 1.01). */
const ZONE_CAP = 1.05;

describe('deep lanes: invented wheel / seam / post plays against every coverage call', () => {
  for (const p of PLAYS) {
    it(`${p.id}: no zone call is a hole, no call at all is a gift, and the best call holds it`, { timeout: 120_000 }, () => {
      const rows = COVERAGE_TYPES.flatMap((c) => [0, 1].map((b) => ({ c, call: `${c}+${b}`, ...epaOf(p, c, b, SNAPS) })));
      for (const r of rows) expect(r.epa, `${p.id} v ${r.call}: ${r.ypp.toFixed(1)} y/snap`).toBeLessThan(ZONES.includes(r.c) ? ZONE_CAP : 2);
      expect(Math.min(...rows.map((r) => r.epa)), p.id).toBeLessThan(0.3);
    });
  }

  it('the old circle let the wheel mesh through against two deep', { timeout: 60_000 }, () => {
    const circle = { defense: { zone: { deepLane: false, deepBailS: 0.6 } } };
    expect(epaOf(PLAYS[0]!, 'zone', 0, SNAPS, circle).epa).toBeGreaterThan(1.5);
    expect(epaOf(PLAYS[0]!, 'zone', 0, SNAPS).epa).toBeLessThan(1);
  });
});
