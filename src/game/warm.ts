/**
 * Warming the real players in slices (J, 2026-12-06: "When first loading a game, switching to run takes too long").
 *
 * Measured on first load: 3d_engine's skinned players arrive while the play picker is up, and swapping them in built
 * all 22 figures in one go. Each new body shape sews its gear (garment shells, `gearFor` in figures.js) on the main
 * thread, so the page froze until all 22 were done and a tap on Run waited behind it. The gear is cached per body and
 * uniform, so it is warmed one figure at a time (`runSlice`) before the swap. Since 2026-12-18 (B2-a) that all runs
 * behind a loading card at game open (`warmBeforeSnap`, below), not in idle slices during the first plays.
 *
 * Pure: the clock and the jobs are handed in.
 *
 * Game day (J, 2026-12-12: the watch screen froze at a change of possession): the first play's 22 don't cover the first
 * snap of each team's other unit, which rebuilt every new body's gear in one go (a 7.6 s stall on SwiftShader after the
 * first touchdown). `rosterWarmList` lists every body either team can bring on, in the order they're likely needed; the
 * gate warms the `must` ones (the next unit's starters) and, within `rosterMaxMs` (0 by default), the rest.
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
  /** Units whose first `mustDepths` rows are never cut by the loading card's roster budget (a change of possession brings the `next` unit on at once). */
  mustUnits: readonly WarmUnit[];
  /** How many depth rows of `mustUnits` are always warmed (1: the starters). */
  mustDepths: number;
}

export const DEFAULT_ROSTER_WARM: RosterWarmConfig = { units: ['next', 'now', 'special'], depths: 3, pool: true, mustUnits: ['next'], mustDepths: 1 };

/** One body to warm: his team (the field's index), who he is, his jersey, and the body his figure is built with (`figureBodiesOf`'s). */
export interface WarmBody {
  team: 0 | 1;
  id: PlayerId;
  number: number;
  body: FigureBody;
  /** Never cut by the roster budget: a starter of a unit in `RosterWarmConfig.mustUnits`. */
  must: boolean;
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
  const seen = new Map<string, number>();
  const add = (team: 0 | 1, p: LineupPlayer | undefined, must = false): void => {
    if (!p?.body) return;
    const key = `${team}|${p.body.heightIn}|${p.body.weightLb}|${p.position}`;
    const was = seen.get(key);
    if (was !== undefined) {
      if (must && !out[was]!.must) out[was]!.must = true;
      return;
    }
    seen.set(key, out.length);
    out.push({ team, id: p.id, number: p.jersey, body: { heightIn: p.body.heightIn, weightLb: p.body.weightLb, position: p.position }, must });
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
        const must = d < cfg.mustDepths && cfg.mustUnits.includes(u);
        for (const src of sources(l)) for (const s of slots) add(team, src.slots[s]?.[d], must);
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

/**
 * The warm-up gate (J, 2026-12-18: "the first few plays of a game are very laggy before the snap and after the whistle").
 * Every one-time cost (loading the real players, sewing their gear, linking their shaders, swapping them in with the
 * first level prewarm, then the roster) used to run in idle slices while the first plays were being played, so each
 * landed in a presnap or post-whistle stretch. Now the game holds behind a short loading card at open and all of it
 * runs there, in slices small enough that the card keeps drawing; after the card is gone nothing is scheduled.
 */
export interface WarmGateConfig {
  /** Work this long per slice behind the card, ms (a body's gear can't be split, so at least one job runs). */
  sliceMs: number;
  /** Rest this long between slices so the page can draw the card and take taps, ms. */
  gapMs: number;
  /** Wait for the real players to load, and for the field's own first frames, this long in all, ms of visible time (the clock stops while the page is hidden); later than that the game plays with the stand-ins. */
  loadWaitMs: number;
  /** Wait for the shader link (`compileAsync`, which never settles on a lost WebGL context) this long, ms of visible time; then swap anyway and let shaders link on first use. Precedent: `WarmConfig.venueWaitMs`. */
  compileWaitMs: number;
  /** Spend at most this long on the roster beyond its must-have bodies (`WarmBody.must`: the next unit's starters, always warmed), ms. */
  rosterMaxMs: number;
  /** Bodies whose levels are drawn off screen together in one pass (`FieldPlay.rosterJobs`): fewer passes, but a bigger one. */
  levelBatch: number;
  /** The loading card's words (system fonts): `title`, the line while loading, the progress line (`{done}` of `{total}` jobs), and the way out. */
  words: { title: string; loading: string; progress: string; leave: string };
}

export const DEFAULT_WARM_GATE: WarmGateConfig = {
  sliceMs: 40,
  gapMs: 16,
  loadWaitMs: 30000,
  compileWaitMs: 6000,
  rosterMaxMs: 0,
  levelBatch: 11,
  words: { title: 'Getting the players ready', loading: 'Loading players…', progress: '{done} of {total}', leave: 'Leave' },
};

/** What `warmBeforeSnap` needs from the screen; every effect is handed in so the order can be tested without a page. */
export interface WarmGateDeps<K, T> {
  /** Visible time, ms: stops while the page is hidden (a backgrounded app must not lose its real players). */
  now(): number;
  /** Let the page run (a timer: frames, taps) for about this long, ms. */
  wait(ms: number): Promise<void>;
  /** The real players (rejects when they can't load). */
  load(): Promise<K>;
  /** The field has drawn enough frames for its own shaders to be linked. */
  fieldReady(): boolean;
  /** The first play's gear jobs, and the teams to hand the swap. */
  jobsFor(kit: K): { jobs: (() => void)[]; teams: T };
  /** Link the kit's shaders off the field. May never settle. */
  compile(kit: K, teams: T): Promise<void>;
  /** Put the real players on the field (their level prewarm included). */
  swap(kit: K, teams: T): void;
  /** Every other body the teams can bring on: `must` (never cut) and `rest` (cut at `rosterMaxMs`), each in the order they're likely needed. */
  roster(kit: K, teams: T): { must: (() => void)[]; rest: (() => void)[] };
  /** Jobs done of total (all stages together), for the card. */
  progress(done: number, total: number): void;
  /** Stop everything (the screen was left). */
  stopped(): boolean;
}

/**
 * Run the whole warm-up now and return when it's finished: 'ready' (the real players are on the field and every job has
 * run, the roster's `rest` within its budget) or 'stand_in' (they didn't load in `loadWaitMs`, or failed, or the screen
 * was left: the game plays with the stand-ins and nothing more is scheduled). A shader link that never settles is given
 * `compileWaitMs`. Never schedules anything after it resolves.
 */
export async function warmBeforeSnap<K, T>(d: WarmGateDeps<K, T>, cfg: WarmGateConfig = DEFAULT_WARM_GATE, warm: WarmConfig = DEFAULT_WARM): Promise<'ready' | 'stand_in'> {
  const t0 = d.now();
  // Polled, not raced against a timer, so no timer is left running once the gate has resolved.
  let got: { kit: K } | 'failed' | null = null;
  d.load().then((kit) => { got = { kit }; }, () => { got = 'failed'; });
  while (got === null) {
    if (d.stopped() || d.now() - t0 > cfg.loadWaitMs) return 'stand_in';
    await d.wait(cfg.gapMs);
  }
  if (got === 'failed') return 'stand_in';
  const kit = (got as { kit: K }).kit;
  while (!d.fieldReady()) {
    if (d.stopped() || d.now() - t0 > cfg.loadWaitMs) return 'stand_in';
    await d.wait(cfg.gapMs);
  }
  if (d.stopped()) return 'stand_in';
  const { jobs, teams } = d.jobsFor(kit);
  const roster = d.roster(kit, teams);
  // The card's total counts only what can run: the rest of the roster is out of it when its budget is 0.
  const total = jobs.length + roster.must.length + (cfg.rosterMaxMs > 0 ? roster.rest.length : 0);
  let done = 0;
  const drain = async (list: (() => void)[], budgetMs: number): Promise<void> => {
    const tStart = d.now();
    while (list.length && !d.stopped() && d.now() - tStart < budgetMs) {
      done += runSlice(list, d.now, { ...warm, sliceMs: cfg.sliceMs });
      d.progress(done, total);
      await d.wait(cfg.gapMs);
    }
  };
  await drain(jobs, Infinity);
  if (d.stopped()) return 'stand_in';
  let settled = false;
  d.compile(kit, teams).then(() => { settled = true; }, () => { settled = true; });
  const tc = d.now();
  while (!settled && !d.stopped() && d.now() - tc < cfg.compileWaitMs) await d.wait(cfg.gapMs);
  if (d.stopped()) return 'stand_in';
  d.swap(kit, teams);
  await drain(roster.must, Infinity);
  await drain(roster.rest, cfg.rosterMaxMs);
  if (roster.rest.length) d.progress(done, done);
  roster.must.length = 0;
  roster.rest.length = 0;
  return 'ready';
}
