/**
 * The tutorial's test setup (J's UAT sandbox): any player at any spot of a lesson, on your side or the defense,
 * picked from a league team's or your franchise's players, or made up with a chosen height, weight and ratings.
 * It goes through the lineup path (`PlaySetup.ratings` / `bodies` and `onField`, as franchise lineups do), so the
 * engine plays the chosen bodies and ratings and the figures are drawn from the same bodies.
 *
 * A setup is stored (the client keeps it in localStorage) so a scenario can be run again. Pure: no DOM, no storage.
 */
import { RATING_KEYS, type Body, type PlaySetup, type PlayState, type RatingKey, type Ratings } from '../../engine/src';
import { CHART_SLOT_IDS, CHART_SLOTS, overallOf, toEngineRatings, type ChartSlot, type LineupPlayer, type Player, type Position, POSITIONS, type TeamLineup } from '../franchise';

/**
 * Every spot a play can have: its QB, the other ten on offense and the eleven on defense, each side in id order. The
 * lessons use the first few (`TUTORIAL_SLOTS`); Play rep (src/game/rep.ts) uses all 22.
 */
export const TEST_SLOTS = ['QB', 'O1', 'O2', 'O3', 'O4', 'O5', 'O6', 'O7', 'O8', 'O9', 'O10', 'D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'D9', 'D10', 'D11'] as const;
export type TestSlot = (typeof TEST_SLOTS)[number];
/** The spots the tutorial's lessons have: the QB, three more on offense, four defenders. */
export const TUTORIAL_SLOTS: readonly TestSlot[] = ['QB', 'O1', 'O2', 'O3', 'D1', 'D2', 'D3', 'D4'];
const OFFENSE_SLOTS = TEST_SLOTS.filter((s) => s.startsWith('O'));
const DEFENSE_SLOTS = TEST_SLOTS.filter((s) => s.startsWith('D'));

/** One player as the setup stores him: everything a play needs, so it reruns without the league that he came from. */
export interface TestPlayer {
  name: string;
  /** Where he came from ("Custom", or the team's abbreviation). */
  from: string;
  position: Position;
  jersey: number;
  heightIn: number;
  weightLb: number;
  /** On the engine's scale (50 = neutral). Missing keys play neutral. */
  ratings: Partial<Ratings>;
}

/** A whole team brought in for one side (Play rep): its players by depth chart slot, best first, as stored. */
export interface TestTeam {
  name: string;
  /** Where it came from (the source's label). */
  from: string;
  abbr: string;
  slots: Partial<Record<ChartSlot, TestPlayer[]>>;
}

export type TestSide = 'offense' | 'defense';

export interface TestSetup {
  slots: Partial<Record<TestSlot, TestPlayer>>;
  /** Whole teams for a side (Play rep only; the lessons ignore them). */
  teams?: Partial<Record<TestSide, TestTeam>>;
}

export interface TestSetupConfig {
  /** localStorage key for the stored setup. */
  storageKey: string;
  /** What each slot is called in the setup sheet. */
  labels: Record<TestSlot, string>;
  /** The position a made-up player at this slot is listed at (his ratings are what count). */
  customPosition: Record<TestSlot, Position>;
  /** Limits the sheet and a stored setup are held to. */
  limits: { heightIn: { min: number; max: number }; weightLb: { min: number; max: number }; rating: { min: number; max: number }; jersey: { min: number; max: number } };
  /** A new made-up player starts here. */
  custom: { heightIn: number; weightLb: number; rating: number };
  /** Bodies offered as one tap in a made-up player's sheet (src/game/next/bz_setup.ts). None: no such row. */
  quick?: readonly { label: string; heightIn: number; weightLb: number }[];
  /** Players kept per depth chart slot when a whole team is brought in. */
  teamDepth: number;
}

export const DEFAULT_TEST_SETUP: TestSetupConfig = {
  storageKey: 'football-game.tutorial-test.v1',
  labels: {
    QB: 'Your QB', O1: 'Receiver / back 1', O2: 'Receiver / back 2', O3: 'Receiver / back 3', D1: 'Defender 1', D2: 'Defender 2', D3: 'Defender 3', D4: 'Defender 4',
    ...Object.fromEntries(OFFENSE_SLOTS.slice(3).map((s, i) => [s, `Offense ${i + 4}`])),
    ...Object.fromEntries(DEFENSE_SLOTS.slice(4).map((s, i) => [s, `Defender ${i + 5}`])),
  } as Record<TestSlot, string>,
  customPosition: {
    QB: 'QB', O1: 'RB', O2: 'WR', O3: 'WR', D1: 'LB', D2: 'S', D3: 'CB', D4: 'LB',
    ...Object.fromEntries(OFFENSE_SLOTS.slice(3).map((s) => [s, 'WR'])),
    ...Object.fromEntries(DEFENSE_SLOTS.slice(4).map((s) => [s, 'LB'])),
  } as Record<TestSlot, Position>,
  limits: { heightIn: { min: 60, max: 96 }, weightLb: { min: 140, max: 500 }, rating: { min: 0, max: 100 }, jersey: { min: 0, max: 99 } },
  custom: { heightIn: 73, weightLb: 220, rating: 50 },
  teamDepth: 2,
};

export const EMPTY_TEST_SETUP: TestSetup = { slots: {} };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const num = (v: unknown, fallback: number, lim: { min: number; max: number }): number => (typeof v === 'number' && Number.isFinite(v) ? clamp(Math.round(v), lim.min, lim.max) : fallback);

/** A stored or typed value read back as a setup: unknown slots and fields dropped, numbers held to the limits. */
export function parseTestSetup(raw: unknown, c: TestSetupConfig = DEFAULT_TEST_SETUP): TestSetup {
  const slots: TestSetup['slots'] = {};
  const o = raw && typeof raw === 'object' ? ((raw as { slots?: unknown }).slots ?? {}) : {};
  if (!o || typeof o !== 'object') return { slots };
  for (const slot of TEST_SLOTS) {
    const p = parsePlayer((o as Record<string, unknown>)[slot], c.customPosition[slot], c);
    if (p) slots[slot] = p;
  }
  const out: TestSetup = { slots };
  const t = raw && typeof raw === 'object' ? (raw as { teams?: unknown }).teams : null;
  if (t && typeof t === 'object') {
    const teams: NonNullable<TestSetup['teams']> = {};
    for (const side of ['offense', 'defense'] as const) {
      const q = (t as Record<string, unknown>)[side];
      if (!q || typeof q !== 'object') continue;
      const r = q as Record<string, unknown>;
      const chart = r['slots'] && typeof r['slots'] === 'object' ? (r['slots'] as Record<string, unknown>) : {};
      const tslots: TestTeam['slots'] = {};
      for (const cs of CHART_SLOT_IDS) {
        const list = chart[cs];
        if (!Array.isArray(list)) continue;
        const ps = list.slice(0, c.teamDepth).map((x) => parsePlayer(x, CHART_SLOTS[cs].position, c)).filter((x): x is TestPlayer => !!x);
        if (ps.length) tslots[cs] = ps;
      }
      const str = (v: unknown, fallback: string, n: number): string => (typeof v === 'string' ? v.slice(0, n) : fallback);
      if (Object.keys(tslots).length) teams[side] = { name: str(r['name'], 'Team', 40), from: str(r['from'], '', 40), abbr: str(r['abbr'], '', 6), slots: tslots };
    }
    if (teams.offense || teams.defense) out.teams = teams;
  }
  return out;
}

function parsePlayer(p: unknown, position: Position, c: TestSetupConfig): TestPlayer | null {
  if (!p || typeof p !== 'object') return null;
  const q = p as Record<string, unknown>;
  const ratings: Partial<Ratings> = {};
  const r = q['ratings'] && typeof q['ratings'] === 'object' ? (q['ratings'] as Record<string, unknown>) : {};
  for (const k of RATING_KEYS) if (typeof r[k] === 'number') ratings[k] = num(r[k], c.custom.rating, c.limits.rating);
  const pos = POSITIONS.includes(q['position'] as Position) ? (q['position'] as Position) : position;
  return {
    name: typeof q['name'] === 'string' ? q['name'].slice(0, 40) : 'Custom',
    from: typeof q['from'] === 'string' ? q['from'].slice(0, 12) : 'Custom',
    position: pos,
    jersey: num(q['jersey'], 0, c.limits.jersey),
    heightIn: num(q['heightIn'], c.custom.heightIn, c.limits.heightIn),
    weightLb: num(q['weightLb'], c.custom.weightLb, c.limits.weightLb),
    ratings,
  };
}

/** A league or franchise player as a test player: his body, and his ratings on the engine's scale at his own position. */
export function testPlayerOf(p: Player, from: string, c: TestSetupConfig = DEFAULT_TEST_SETUP): TestPlayer {
  return {
    name: `${p.firstName} ${p.lastName}`,
    from,
    position: p.position,
    jersey: p.jersey,
    heightIn: clamp(p.heightIn, c.limits.heightIn.min, c.limits.heightIn.max),
    weightLb: clamp(p.weightLb, c.limits.weightLb.min, c.limits.weightLb.max),
    ratings: toEngineRatings(p.position, p.ratings),
  };
}

/** A made-up player: this body, every rating at `rating` unless `ratings` says otherwise. */
export function customPlayer(slot: TestSlot, body: Body, rating: number, ratings: Partial<Ratings> = {}, c: TestSetupConfig = DEFAULT_TEST_SETUP): TestPlayer {
  const all: Partial<Ratings> = {};
  for (const k of RATING_KEYS) all[k] = clamp(Math.round(ratings[k] ?? rating), c.limits.rating.min, c.limits.rating.max);
  return {
    name: 'Custom',
    from: 'Custom',
    position: c.customPosition[slot],
    jersey: 0,
    heightIn: clamp(Math.round(body.heightIn), c.limits.heightIn.min, c.limits.heightIn.max),
    weightLb: clamp(Math.round(body.weightLb), c.limits.weightLb.min, c.limits.weightLb.max),
    ratings: all,
  };
}

const idOrder = (a: { id: string }, b: { id: string }) => Number(a.id.slice(1)) - Number(b.id.slice(1)) || (a.id < b.id ? -1 : 1);

/** Which spot (`o0`, `d2`…) each slot is on this play: QB, the other offensive players in id order, the defenders in id order. */
export function slotSpots(state: Pick<PlayState, 'disks'>): Partial<Record<TestSlot, string>> {
  const out: Partial<Record<TestSlot, string>> = {};
  const qb = state.disks.find((d) => d.side === 'offense' && d.role === 'QB');
  if (qb) out.QB = qb.id;
  const off = state.disks.filter((d) => d.side === 'offense' && d !== qb).sort(idOrder);
  const def = state.disks.filter((d) => d.side === 'defense').sort(idOrder);
  OFFENSE_SLOTS.forEach((s, i) => { if (off[i]) out[s] = off[i]!.id; });
  DEFENSE_SLOTS.forEach((s, i) => { if (def[i]) out[s] = def[i]!.id; });
  return out;
}

/** Is anything set? */
export const hasTestSetup = (s: TestSetup): boolean => TEST_SLOTS.some((k) => !!s.slots[k]) || !!s.teams?.offense || !!s.teams?.defense;

/** A test player as the lineup path reads him (`id` names him on the field). */
export function lineupPlayerOf(p: TestPlayer, id: string): LineupPlayer {
  const [first, ...rest] = p.name.split(' ');
  const full = {} as Ratings;
  for (const k of RATING_KEYS) full[k as RatingKey] = p.ratings[k] ?? 50;
  return { id, firstName: first ?? '', lastName: rest.join(' ') || (first ?? ''), jersey: p.jersey, position: p.position, ratings: full, overall: overallOf(p.position, full), body: { heightIn: p.heightIn, weightLb: p.weightLb } };
}

/**
 * A team brought in whole: its lineup's players by depth chart slot (as the franchise's `lineupOf` resolves them, each
 * rated at the slot he fills), the first `teamDepth` at each, stored as test players so it reruns without the league.
 */
export function testTeamOf(l: TeamLineup, team: { name: string; abbr: string }, from: string, c: TestSetupConfig = DEFAULT_TEST_SETUP): TestTeam {
  const slots: TestTeam['slots'] = {};
  for (const cs of CHART_SLOT_IDS) {
    if (CHART_SLOTS[cs].side === 'special') continue;
    const ps = (l.slots[cs] ?? []).slice(0, c.teamDepth).map((p): TestPlayer => ({
      name: `${p.firstName} ${p.lastName}`,
      from: team.abbr,
      position: p.position,
      jersey: p.jersey,
      heightIn: clamp(p.body?.heightIn ?? c.custom.heightIn, c.limits.heightIn.min, c.limits.heightIn.max),
      weightLb: clamp(p.body?.weightLb ?? c.custom.weightLb, c.limits.weightLb.min, c.limits.weightLb.max),
      ratings: { ...p.ratings },
    }));
    if (ps.length) slots[cs] = ps;
  }
  return { name: team.name, from, abbr: team.abbr, slots };
}

/** A stored team as a lineup the bridge fills a formation from (`personnelFor`). */
export function lineupOfTestTeam(t: TestTeam, teamId = `test-${t.abbr}`): TeamLineup {
  const slots = {} as TeamLineup['slots'];
  const pool: LineupPlayer[] = [];
  for (const cs of CHART_SLOT_IDS) {
    slots[cs] = (t.slots[cs] ?? []).map((p, i) => lineupPlayerOf(p, `${teamId}-${cs}-${i}`));
    pool.push(...slots[cs]);
  }
  return { teamId, slots, pool: pool.sort((a, b) => b.overall - a.overall || (a.id < b.id ? -1 : 1)) };
}

/**
 * The play's setup with the test players on their spots (ratings and bodies, as `withPersonnel` writes a franchise
 * lineup), and who is on the field. Slots the play doesn't have are skipped; an empty setup changes nothing.
 */
export function withTestSetup(state: Pick<PlayState, 'disks'>, setup: PlaySetup, test: TestSetup): { setup: PlaySetup; onField: Record<string, LineupPlayer> } {
  const spots = slotSpots(state);
  const onField: Record<string, LineupPlayer> = {};
  const ratings: Record<string, Partial<Ratings>> = { ...(setup.ratings ?? {}) };
  const bodies: Record<string, Body> = { ...(setup.bodies ?? {}) };
  for (const slot of TEST_SLOTS) {
    const p = test.slots[slot];
    const spot = spots[slot];
    if (!p || !spot) continue;
    onField[spot] = lineupPlayerOf(p, `test-${slot}`);
    ratings[spot] = p.ratings;
    bodies[spot] = { heightIn: p.heightIn, weightLb: p.weightLb };
  }
  if (Object.keys(onField).length === 0) return { setup, onField };
  return { setup: { ...setup, ratings: ratings as PlaySetup['ratings'], bodies }, onField };
}
