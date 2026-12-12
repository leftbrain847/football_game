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

/** One lineup (the whole chart, or one package's: `pkg`) under `d`. */
function oneLineup(l: TeamLineup, pkg: PackageId | null, d: GameDepth, youth: ((id: PlayerId) => Youth | undefined) | null, cfg: GameDepthConfig): TeamLineup {
  const slots = { ...l.slots };
  const sitting = new Set<PlayerId>();
  for (const u of DEPTH_UNITS) {
    const s = d[u], own = unitSlots(u).filter((x) => slots[x].length > 0);
    if (s === 'second' || s === 'third') {
      // The heads of every slot of the unit sit (2nd string: the starters; 3rd: the first two of each list). They
      // still play when a slot runs dry before the pool would (after everyone else listed there).
      const k = s === 'second' ? 1 : 2, out = new Set<PlayerId>();
      for (const x of own) for (const p of slots[x].slice(0, k)) out.add(p.id);
      for (const x of own) slots[x] = move(slots[x], (p) => !out.has(p.id));
      for (const id of out) sitting.add(id);
    } else if (s === 'development' && youth) {
      const dev = (p: LineupPlayer): number | null => {
        const y = youth(p.id);
        return y && (y.age <= cfg.development.maxAge || y.seasons <= cfg.development.maxSeasons) ? y.potential : null;
      };
      for (const x of own) {
        const list = slots[x], young = list.filter((p) => dev(p) !== null);
        // Stable: equal potential keeps the chart's order.
        const ranked = young.map((p, i) => ({ p, i, v: dev(p)! })).sort((a, b) => b.v - a.v || a.i - b.i).map((x) => x.p);
        slots[x] = [...ranked, ...list.filter((p) => dev(p) === null)];
      }
    }
  }
  for (const st of d.starts) if (slots[st.slot].some((p) => p.id === st.id)) slots[st.slot] = move(slots[st.slot], (p) => p.id === st.id);
  const pool = sitting.size ? move(l.pool, (p) => !sitting.has(p.id)) : l.pool;
  const starters = !l.starters ? undefined : pkg ? PACKAGES[pkg].slots.map((s) => slots[s][0]).filter((x): x is LineupPlayer => !!x) : move(l.starters, (p) => !sitting.has(p.id));
  return { teamId: l.teamId, slots, pool, ...(starters ? { starters } : {}) };
}

/**
 * The game's lineup under `d`, worked out from the lineup the game began with (`base`): the whole chart and every
 * personnel package alike. `youth`: who is developing (none: Development leaves the unit as it is).
 */
export function depthLineup(base: TeamLineup, d: GameDepth, youth: ((id: PlayerId) => Youth | undefined) | null = null, cfg: GameDepthConfig = DEFAULT_GAME_DEPTH): TeamLineup {
  if (isGameChart(d)) return base;
  const top = oneLineup(base, null, d, youth, cfg);
  if (!base.packages) return top;
  const packages: TeamLineup['packages'] = {};
  for (const [id, sub] of Object.entries(base.packages) as [PackageId, TeamLineup][]) packages[id] = oneLineup(sub, id, d, youth, cfg);
  // The whole chart's slots are its mirror packages' (as the bridge reads them: `lineupOf`), so the list the pause
  // menu shows is the one that package plays, and the chart saved reads back as this.
  const slots = { ...top.slots };
  for (const s of CHART_SLOT_IDS) {
    const from = MIRROR_ORDER.find((p) => (PACKAGES[p].slots as readonly ChartSlot[]).includes(s)), sub = from ? packages[from] : undefined;
    if (sub) slots[s] = sub.slots[s];
  }
  return { ...top, slots, packages };
}

/** A slot as the pause menu lists it: its label, every man listed there in order (the starter first). */
export interface DepthSlotRow { slot: ChartSlot; label: string; men: { id: PlayerId; name: string }[] }

/** The offense's and the defense's slots of a lineup, in the chart's order, each with the men it lists (none: left out). */
export function depthSlotRows(l: TeamLineup, u: DepthUnit): DepthSlotRow[] {
  return unitSlots(u).filter((s) => l.slots[s].length > 0).map((s) => ({ slot: s, label: s, men: l.slots[s].map((p) => ({ id: p.id, name: shortName(p) })) }));
}

/** One change saving would make, in words for the confirm. */
export interface DepthChange { slot: ChartSlot; label: string; text: string }

/**
 * What saving this game's chart to the team's would change, slot by slot (the whole chart's slots; its packages
 * follow them): a new starter ("B. Smith starts (was J. Doe)") or the same starter with his backups reordered.
 */
export function depthChanges(base: TeamLineup, now: TeamLineup): DepthChange[] {
  const out: DepthChange[] = [];
  for (const u of DEPTH_UNITS) {
    for (const s of unitSlots(u)) {
      const a = base.slots[s], b = now.slots[s];
      if (!a.length || sameIds(a, b)) continue;
      const label = CHART_SLOTS[s].label;
      if (a[0]!.id !== b[0]!.id) out.push({ slot: s, label, text: `${shortName(b[0]!)} starts (was ${shortName(a[0]!)})` });
      else out.push({ slot: s, label, text: `${shortName(b[0]!)} still starts; new order behind him: ${b.slice(1, 4).map((p) => shortName(p)).join(', ')}` });
    }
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
