/**
 * Warming the real players in slices (J, 2026-12-06: "When first loading a game, switching to run takes too long").
 *
 * Measured on first load: 3d_engine's skinned players arrive while the play picker is up, and swapping them in built
 * all 22 figures in one go. Each new body shape sews its gear (garment shells, `gearFor` in figures.js) on the main
 * thread, so the page froze until all 22 were done and a tap on Run waited behind it. The gear is cached per body and
 * uniform, so the screen now warms that cache one figure at a time when the page is idle (`runSlice`), keeps the stand-ins
 * playing meanwhile, and swaps the real players in once every figure on the field is warm (between plays, never mid-snap).
 *
 * Pure: the clock and the jobs are handed in.
 *
 * Game day (J, 2026-12-12: the watch screen froze at a change of possession): the first warm-up only covers the first
 * play's 22, so the first snap of each team's other unit rebuilt every new body's gear in one go (a 7.6 s stall on
 * SwiftShader after the first touchdown). `rosterWarmList` lists every body either team can bring on, in the order
 * they are likely needed, and the screen warms them in the same idle slices from game start (`RosterWarmConfig`).
 */
import { CHART_SLOT_IDS, CHART_SLOTS, PACKAGE_IDS, type FigureBody, type LineupPlayer, type PlayerId, type TeamLineup } from '../franchise';

export interface WarmConfig {
  /** Work this long per slice, ms (at least one job runs, however long it takes: a body's gear can't be split). */
  sliceMs: number;
  /** Slices wait for the page to be idle (a frame and any tap go first), but no longer than this, ms. */
  idleWaitMs: number;
  /** Where the browser can't say when it's idle: this long between slices, ms. */
  gapMs: number;
  /** Start only once the field has drawn this many frames. */
  afterFrames: number;
  /** The stadium's shaders link before its first frame (`compileAsync`), drawn anyway after this long, ms. */
  venueWaitMs: number;
}

export const DEFAULT_WARM: WarmConfig = { sliceMs: 12, idleWaitMs: 400, gapMs: 16, afterFrames: 30, venueWaitMs: 4000 };

/**
 * Run jobs off the front of `jobs` (it is consumed) until `sliceMs` has passed since the slice began: always at least
 * one, never more than are left. Returns how many ran.
 */
export function runSlice(jobs: (() => void)[], now: () => number, cfg: WarmConfig = DEFAULT_WARM): number {
  const t0 = now();
  let n = 0;
  while (jobs.length) {
    jobs.shift()!();
    n++;
    if (now() - t0 >= cfg.sliceMs) break;
  }
  return n;
}

/**
 * Whether a finished warm-up swaps the players in now: only while the play is lined up (the picker, presnap). Live or
 * after the whistle (figures in a tackle, held in their last pose) it waits for the next snap's line-up.
 */
export function canSwapKit(phase: string): boolean {
  return phase === 'presnap';
}

/** A unit, as seen from the first play: `next` = the one each team fields once the ball changes hands, `now` = the one on the field, `special` = kickers, holders, returners. */
export type WarmUnit = 'next' | 'now' | 'special';

export interface RosterWarmConfig {
  /** At each depth, the units in this order (the next unit first: a change of possession brings it all on at once). */
  units: readonly WarmUnit[];
  /** Depth chart rows walked (0 = the starters), unit by unit, before the rest of each team's pool. */
  depths: number;
  /** Then every other healthy player in each team's pool (fallbacks when a slot runs dry, injuries, in-game depth). */
  pool: boolean;
  /** The engine phases a slice waits through (a whole body's gear can't be split: none lands mid-snap). */
  holdPhases: readonly string[];
}

export const DEFAULT_ROSTER_WARM: RosterWarmConfig = { units: ['next', 'now', 'special'], depths: 3, pool: true, holdPhases: ['live'] };

/** One body to warm: his team (the field's index), who he is, his jersey, and the body his figure is built with (`figureBodiesOf`'s). */
export interface WarmBody {
  team: 0 | 1;
  id: PlayerId;
  number: number;
  body: FigureBody;
}

/**
 * Every body the two teams can bring on (`lineups`, the field's team order; null for a team without a roster), with
 * `offense` on the ball at the first play: for each depth row (starters first), for each unit in `cfg.units`, each
 * team's slots of that unit in the base lineup and then its packages'; then the rest of each pool. One entry per
 * distinct body and team (two men of one build share their gear); players without a body are left out (their figure is
 * their role's neutral build). Deterministic: the same lineups give the same list.
 */
export function rosterWarmList(lineups: readonly [TeamLineup | null, TeamLineup | null], offense: 0 | 1, cfg: RosterWarmConfig = DEFAULT_ROSTER_WARM): WarmBody[] {
  const out: WarmBody[] = [];
  const seen = new Set<string>();
  const add = (team: 0 | 1, p: LineupPlayer | undefined): void => {
    if (!p?.body) return;
    const key = `${team}|${p.body.heightIn}|${p.body.weightLb}|${p.position}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ team, id: p.id, number: p.jersey, body: { heightIn: p.body.heightIn, weightLb: p.body.weightLb, position: p.position } });
  };
  const defense: 0 | 1 = offense === 0 ? 1 : 0;
  // `next`: the team on defense gets the ball first (its offense), then the other's defense; `now` and `special` from the offense.
  const order = (u: WarmUnit): (0 | 1)[] => (u === 'next' ? [defense, offense] : [offense, defense]);
  const side = (u: WarmUnit, team: 0 | 1): 'offense' | 'defense' | 'special' => (u === 'special' ? 'special' : (u === 'now') === (team === offense) ? 'offense' : 'defense');
  const sources = (l: TeamLineup): TeamLineup[] => [l, ...PACKAGE_IDS.flatMap((k) => (l.packages?.[k] ? [l.packages[k]!] : []))];
  for (let d = 0; d < cfg.depths; d++)
    for (const u of cfg.units)
      for (const team of order(u)) {
        const l = lineups[team];
        if (!l) continue;
        const slots = CHART_SLOT_IDS.filter((s) => CHART_SLOTS[s].side === side(u, team));
        for (const src of sources(l)) for (const s of slots) add(team, src.slots[s]?.[d]);
      }
  if (cfg.pool) for (const team of [offense, defense]) for (const p of lineups[team]?.pool ?? []) add(team, p);
  return out;
}

const KEYS = new WeakMap<object, WeakMap<object, object>>();
const NO_INDEX = {};

/**
 * What a mesh's first draw uploads, as a key that a rebuilt figure shares (J, 2026-12-18: the first plays lag before the
 * snap). 3d_engine builds every figure's body level over a new `BufferGeometry` view that reuses the body's position
 * attribute and the gear's index attribute (the GPU buffers a first draw uploads), so the geometry object itself is new
 * for every figure and play. The level prewarm keyed on it and drew all 22 figures again at every line-up (121-342 ms on
 * SwiftShader). The key is the (position, index) pair, which every figure of one body, outfit shape and level shares;
 * a geometry without a position attribute is its own key.
 */
export function warmKeyOf(geometry: { attributes?: Record<string, object | undefined>; index?: object | null }): object {
  const pos = geometry.attributes?.position;
  if (!pos) return geometry;
  const idx = geometry.index ?? NO_INDEX;
  let byIndex = KEYS.get(pos);
  if (!byIndex) KEYS.set(pos, (byIndex = new WeakMap()));
  let key = byIndex.get(idx);
  if (!key) byIndex.set(idx, (key = {}));
  return key;
}
