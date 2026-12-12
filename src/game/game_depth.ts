/**
 * The depth chart for this game only (J, 2026-12-12: "In game pause allows for depth chart adjustments (including an
 * all 2nd or all 3rd string unit or complete team switch) that only persist for that game"; docs/decisions/
 * in_game_depth_chart.md). The pause menu picks a string per unit (1st, 2nd, 3rd, Development) and can start any man
 * a slot lists; this works the game's lineup out from the lineup it began with. Nothing here touches the franchise:
 * saving to the team's chart is the caller's (`savedOrders` says what would change, `mergeOrder` how).
 * Special teams (K, P, holder, snapper, returners) are never changed here: kicks keep the game's kicker and punter.
 * Pure: no DOM, no clock.
 */
import { CHART_SLOTS, CHART_SLOT_IDS, MIRROR_ORDER, PACKAGES, shortName, type ChartSlot, type LineupPlayer, type PackageId, type PlayerId, type TeamLineup } from '../franchise';

/** A unit the pause menu switches whole. */
export type DepthUnit = 'offense' | 'defense';
export const DEPTH_UNITS: readonly DepthUnit[] = ['offense', 'defense'];
/** Which men a unit sends out: its starters, its 2nd or 3rd string, or its young developing players first. */
export type DepthString = 'first' | 'second' | 'third' | 'development';
export const DEPTH_STRINGS: readonly DepthString[] = ['first', 'second', 'third', 'development'];

/** What the pause menu knows of a man beyond his lineup line (a franchise player's; none in quick play). */
export interface Youth { age: number; seasons: number; potential: number }

export interface GameDepthConfig {
  /**
   * Development: a man is developing while he is at most `maxAge` years old or has played at most `maxSeasons`
   * seasons. In each slot the developing men the chart lists there go first, highest potential first (ties: the
   * chart's order), then the rest in the chart's order.
   */
  development: { maxAge: number; maxSeasons: number };
  /** Names each slot shows in the pause menu (the rest of its list still plays in order). */
  shown: number;
}

export const DEFAULT_GAME_DEPTH: GameDepthConfig = { development: { maxAge: 24, maxSeasons: 2 }, shown: 4 };

/** One man started at one slot by hand (he moves to the head of that slot's list, wherever the slot is listed). */
export interface DepthStart { slot: ChartSlot; id: PlayerId }

/** This game's depth chart: a string per unit, then the starts made by hand, in order. */
export interface GameDepth { offense: DepthString; defense: DepthString; starts: readonly DepthStart[] }

/** The chart the game began with. */
export const GAME_CHART: GameDepth = Object.freeze({ offense: 'first', defense: 'first', starts: Object.freeze([]) as readonly DepthStart[] });

export const isGameChart = (d: GameDepth): boolean => d.offense === 'first' && d.defense === 'first' && d.starts.length === 0;

/** The slots a unit's string reorders (its side's: never special teams). */
export const unitSlots = (u: DepthUnit): ChartSlot[] => CHART_SLOT_IDS.filter((s) => CHART_SLOTS[s].side === u);

/** A string picked for one unit (or the whole team): the starts made by hand in that unit go (the string is the whole unit's). */
export function withString(d: GameDepth, units: readonly DepthUnit[], s: DepthString): GameDepth {
  const out = { ...d };
  for (const u of units) out[u] = s;
  return { ...out, starts: d.starts.filter((x) => !units.includes(CHART_SLOTS[x.slot].side as DepthUnit)) };
}

/** `id` started at `slot` (a start of him there before goes: the last one stands). */
export function withStart(d: GameDepth, slot: ChartSlot, id: PlayerId): GameDepth {
  return { ...d, starts: [...d.starts.filter((x) => !(x.slot === slot && x.id === id)), { slot, id }] };
}

const move = <T>(list: readonly T[], first: (x: T) => boolean): T[] => [...list.filter(first), ...list.filter((x) => !first(x))];

/**
 * One head per slot, every head a different man whenever the lists allow it (a maximum matching of slots to men, so
 * no slot is left without a man of its own while one could have had one): the unit's slots are taken in the chart's
 * order (QB, the backs, receivers and tight ends, then the line; on defense the line, linebackers, corners, safeties),
 * each trying the men of `order(slot)` in order, never one in `skip`; a slot whose men are all taken may move an
 * earlier slot to another man of that slot's (an augmenting path, Kuhn's algorithm: deterministic, at most ~13 slots).
 * A slot left with no man of its own takes the first not taken in its order, else its first man.
 */
function heads(slots: readonly ChartSlot[], order: (s: ChartSlot) => readonly LineupPlayer[], skip: ReadonlySet<PlayerId>): Map<ChartSlot, LineupPlayer> {
  const owner = new Map<PlayerId, ChartSlot>(), got = new Map<ChartSlot, LineupPlayer>();
  const lists = new Map(slots.map((s) => [s, order(s).filter((p) => !skip.has(p.id))] as const));
  const tryFill = (s: ChartSlot, seen: Set<PlayerId>): boolean => {
    for (const p of lists.get(s)!) {
      if (seen.has(p.id)) continue;
      seen.add(p.id);
      const o = owner.get(p.id);
      if (o === undefined || tryFill(o, seen)) {
        owner.set(p.id, s);
        got.set(s, p);
        return true;
      }
    }
    return false;
  };
  for (const s of slots) tryFill(s, new Set());
  const out = new Map<ChartSlot, LineupPlayer>();
  const taken = new Set([...got.values()].map((p) => p.id));
  for (const s of slots) {
    const mine = got.get(s);
    if (mine) { out.set(s, mine); continue; }
    const list = order(s), p = list.find((x) => !taken.has(x.id)) ?? list[0];
    if (!p) continue;
    taken.add(p.id);
    out.set(s, p);
  }
  return out;
}

/** One lineup (the whole chart, or one package's: `pkg`) under `d`; `hurt`: out of this game (never counted as a string's man). */
function oneLineup(l: TeamLineup, pkg: PackageId | null, d: GameDepth, youth: ((id: PlayerId) => Youth | undefined) | null, hurt: ReadonlySet<PlayerId>, cfg: GameDepthConfig): TeamLineup {
  const slots = { ...l.slots };
  const inPkg = (s: ChartSlot): boolean => (pkg ? (PACKAGES[pkg].slots as readonly ChartSlot[]).includes(s) : true);
  const healthy = (s: ChartSlot): LineupPlayer[] => slots[s].filter((p) => !hurt.has(p.id));
  const sitting = new Set<PlayerId>();
  for (const u of DEPTH_UNITS) {
    const s = d[u], own = unitSlots(u).filter((x) => inPkg(x) && slots[x].length > 0);
    if (s === 'second' || s === 'third') {
      // Strings by turns: the 1st string is one head per slot (distinct men, healthy lists); the 2nd is the next one
      // per slot from the men left, the 3rd from those left after that. The men of earlier strings sit: they go to
      // the end of their lists and play only when a slot runs dry.
      const out = new Set<PlayerId>();
      let h = heads(own, healthy, out);
      for (let k = s === 'second' ? 1 : 2; k > 0; k--) {
        for (const p of h.values()) out.add(p.id);
        h = heads(own, healthy, out);
      }
      for (const x of own) {
        const head = h.get(x);
        slots[x] = move(move(slots[x], (p) => !out.has(p.id)), (p) => p.id === head?.id);
      }
      for (const id of out) sitting.add(id);
    } else if (s === 'development' && youth) {
      const dev = (p: LineupPlayer): number | null => {
        const y = youth(p.id);
        return y && (y.age <= cfg.development.maxAge || y.seasons <= cfg.development.maxSeasons) ? y.potential : null;
      };
      // Each slot's developing men first, highest potential first (stable: equal potential keeps the chart's order).
      for (const x of own) {
        const list = slots[x], young = list.filter((p) => dev(p) !== null);
        const ranked = young.map((p, i) => ({ p, i, v: dev(p)! })).sort((a, b) => b.v - a.v || a.i - b.i).map((y) => y.p);
        slots[x] = [...ranked, ...list.filter((p) => dev(p) === null)];
      }
      // Then one head per slot, distinct men, in that order.
      const h = heads(own, healthy, new Set());
      for (const x of own) { const head = h.get(x); slots[x] = move(slots[x], (p) => p.id === head?.id); }
    }
  }
  for (const st of d.starts) {
    if (!inPkg(st.slot) || !slots[st.slot].some((p) => p.id === st.id)) continue;
    const was = slots[st.slot][0];
    slots[st.slot] = move(slots[st.slot], (p) => p.id === st.id);
    // He headed another slot of this package: that slot goes to the man he put out if it lists him, else to the next
    // man down there (he stays second). Like the hub's placePlayer, nobody heads two slots; unlike it, the man put out
    // only moves where his slot's list already has him (his ratings at a slot exist only where it lists him).
    const side = CHART_SLOTS[st.slot].side;
    for (const o of CHART_SLOT_IDS) {
      if (o === st.slot || !inPkg(o) || CHART_SLOTS[o].side !== side || slots[o][0]?.id !== st.id) continue;
      const rest = slots[o].slice(1);
      const swap = was && was.id !== st.id ? rest.find((p) => p.id === was.id) : undefined;
      slots[o] = swap ? [swap, slots[o][0]!, ...rest.filter((p) => p !== swap)] : [...rest.slice(0, 1), slots[o][0]!, ...rest.slice(1)];
    }
  }
  const pool = sitting.size ? move(l.pool, (p) => !sitting.has(p.id)) : l.pool;
  const starters = !l.starters ? undefined : pkg ? PACKAGES[pkg].slots.map((s) => slots[s][0]).filter((x): x is LineupPlayer => !!x) : move(l.starters, (p) => !sitting.has(p.id));
  return { teamId: l.teamId, slots, pool, ...(starters ? { starters } : {}) };
}

/**
 * The game's lineup under `d`, worked out from the lineup the game began with (`base`): the whole chart and every
 * personnel package alike. `youth`: who is developing (none: Development leaves the unit as it is). `hurt`: the men
 * out of this game, so a string is counted from the healthy (2nd string with the starting QB hurt starts the third
 * QB); they stay in the lists (the run keeps them out).
 */
export function depthLineup(base: TeamLineup, d: GameDepth, youth: ((id: PlayerId) => Youth | undefined) | null = null, cfg: GameDepthConfig = DEFAULT_GAME_DEPTH, hurt: ReadonlySet<PlayerId> = new Set()): TeamLineup {
  if (isGameChart(d)) return base;
  const top = oneLineup(base, null, d, youth, hurt, cfg);
  if (!base.packages) return top;
  const packages: TeamLineup['packages'] = {};
  for (const [id, sub] of Object.entries(base.packages) as [PackageId, TeamLineup][]) packages[id] = oneLineup(sub, id, d, youth, hurt, cfg);
  // The whole chart's slots are its mirror packages' (as the bridge reads them: `lineupOf`), so the list the pause
  // menu shows is the one that package plays, and the chart saved reads back as this.
  const slots = { ...top.slots };
  for (const s of CHART_SLOT_IDS) {
    const from = MIRROR_ORDER.find((p) => (PACKAGES[p].slots as readonly ChartSlot[]).includes(s)), sub = from ? packages[from] : undefined;
    if (sub) slots[s] = sub.slots[s];
  }
  return { ...top, slots, packages };
}

/**
 * This game's chart as the screen keeps it: the lineup it began with, the chart picked, and when it goes into the
 * game. `take` at a snap boundary (no step open) gives the lineup to put in now, or null: after a change, and again
 * when someone has been hurt since (a string is counted from the healthy). Also before the rest of a game left
 * part-way is simmed, so it plays the chart you left it with.
 */
export class InGameDepth {
  depth: GameDepth = GAME_CHART;
  private pending = false;
  private hurtKey = '';

  constructor(public base: TeamLineup, private readonly youth: () => ((id: PlayerId) => Youth | undefined) | null, private readonly cfg: GameDepthConfig = DEFAULT_GAME_DEPTH) {}

  /** A new chart for this game (in at the next `take`). */
  set(d: GameDepth): void { this.depth = d; this.pending = true; }
  /** Saved as the team's: it is the chart the game began with now (nothing else changes). */
  rebase(now: TeamLineup): void { this.base = now; this.depth = GAME_CHART; }
  /** Your lineup under this game's chart, `hurt` out of the count. */
  lineup(hurt: ReadonlySet<PlayerId> = new Set()): TeamLineup { return depthLineup(this.base, this.depth, this.youth(), this.cfg, hurt); }
  /** The lineup to put into the game now, or null when the game already has it. */
  take(hurt: ReadonlySet<PlayerId> = new Set()): TeamLineup | null {
    const key = [...hurt].sort().join();
    if (!this.pending && (isGameChart(this.depth) || key === this.hurtKey)) return null;
    this.pending = false;
    this.hurtKey = key;
    return this.lineup(hurt);
  }
}

/** A slot as the pause menu lists it: its label, every man listed there in order (the starter first). */
export interface DepthSlotRow {
  slot: ChartSlot;
  label: string;
  /** The package the list is read from when it isn't the unit's base one ("Goal" for RB2, "Nickel" for NB): its own list, so its men may head another slot too. */
  pkg: string | null;
  men: { id: PlayerId; name: string }[];
}

/** The offense's and the defense's slots of a lineup, in the chart's order, each with the men it lists (none: left out). */
export function depthSlotRows(l: TeamLineup, u: DepthUnit): DepthSlotRow[] {
  const base: PackageId = u === 'offense' ? 'off_base' : 'def_base';
  return unitSlots(u).filter((s) => l.slots[s].length > 0).map((s) => {
    const from = MIRROR_ORDER.find((p) => (PACKAGES[p].slots as readonly ChartSlot[]).includes(s));
    return { slot: s, label: s, pkg: from && from !== base ? PACKAGES[from].short : null, men: l.slots[s].map((p) => ({ id: p.id, name: shortName(p) })) };
  });
}

/**
 * Leaving a game part-way (the screen's quit): this game's chart goes into the run first (`relineup`), so the rest is
 * simmed with it. Never throws (leaving must always work): a run that is broken, or a step left open, keeps its
 * lineup and the error comes back for the caller to show or drop.
 */
export function depthOnLeave(depth: InGameDepth | null, hurt: () => ReadonlySet<PlayerId>, relineup: ((l: TeamLineup) => void) | null): Error | null {
  if (!depth || !relineup) return null;
  try {
    const now = depth.take(hurt());
    if (now) relineup(now);
    return null;
  } catch (e) {
    return e instanceof Error ? e : new Error(String(e));
  }
}

/** One change saving would make, in words for the confirm: under `group` (a personnel package, or "Depth chart"). */
export interface DepthChange { group: string; slot: ChartSlot; label: string; text: string }

/**
 * What saving this game's chart to the team's would change: every slot of every personnel package whose order moves
 * (what `savedOrders` writes), a new starter ("B. Smith starts (was J. Doe)") or the same starter with his backups
 * reordered. Grouped by package, in the chart's package order.
 */
export function depthChanges(base: TeamLineup, now: TeamLineup): DepthChange[] {
  const out: DepthChange[] = [];
  for (const o of savedOrders(base, now)) {
    const was = (o.pkg ? base.packages![o.pkg]! : base).slots[o.slot], is = (o.pkg ? now.packages![o.pkg]! : now).slots[o.slot];
    const group = o.pkg ? PACKAGES[o.pkg].label : 'Depth chart', label = CHART_SLOTS[o.slot].label;
    if (was[0]!.id !== is[0]!.id) out.push({ group, slot: o.slot, label, text: `${shortName(is[0]!)} starts (was ${shortName(was[0]!)})` });
    else out.push({ group, slot: o.slot, label, text: `${shortName(is[0]!)} still starts; behind him: ${is.slice(1, 4).map((p) => shortName(p)).join(', ')}` });
  }
  return out;
}

const sameIds = (a: readonly LineupPlayer[], b: readonly LineupPlayer[]): boolean => a.length === b.length && a.every((p, i) => p.id === b[i]!.id);

/** One slot of one package as saving writes it: its men in this game's order. */
export interface SlotOrder { pkg: PackageId | null; slot: ChartSlot; ids: PlayerId[] }

/**
 * Every slot whose order this game changed, per package (`pkg` null: the whole chart, for a lineup without packages),
 * for the caller to write into the team's chart (src/franchise/chart/order.ts `withSlotOrders`).
 */
export function savedOrders(base: TeamLineup, now: TeamLineup): SlotOrder[] {
  const out: SlotOrder[] = [];
  const one = (a: TeamLineup, b: TeamLineup, pkg: PackageId | null): void => {
    const slots = pkg ? PACKAGES[pkg].slots : CHART_SLOT_IDS;
    for (const s of slots) {
      if (CHART_SLOTS[s].side === 'special') continue;
      const x = a.slots[s] ?? [], y = b.slots[s] ?? [];
      if (x.length && !sameIds(x, y)) out.push({ pkg, slot: s, ids: y.map((p) => p.id) });
    }
  };
  if (base.packages && now.packages) {
    for (const [id, sub] of Object.entries(base.packages) as [PackageId, TeamLineup][]) {
      const n = now.packages[id];
      if (n) one(sub, n, id);
    }
  } else one(base, now, null);
  return out;
}
