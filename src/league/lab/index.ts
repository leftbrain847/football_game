/**
 * The rules lab: what's working under a league's rules before anyone is drafted (J: "run some sort of designed
 * simulation of 100 designed plays to give the AI teams (and you) an idea of what's working and what isn't").
 *
 * A designed set of snaps (`LabConfig`: every kind of play against a spread of calls and situations) is played by two
 * teams of average men (every man his position's league-average starter, the engine's neutral) under the pending
 * rules, physics and house rules, each snap the real engine and the real series rules (a house rule rewrites it as in
 * a league game). Then the same snaps again, same seeds, with one position group made strong (`ratingSwing` above the
 * average starter on every rating his position is judged by) and then weak: the difference in EPA a snap is what that
 * group is worth under these rules. Counted, never invented. Pure and seeded: the same rules give the same lab.
 *
 * `labPrefs` turns a lab against the same lab under standard rules into AI draft and free-agency values, the way
 * `adapt/prefs.ts` turns film into body values.
 */
import {
  applyPlay,
  callDefense,
  deepMerge,
  defenseLayer,
  houseRuling,
  playFacts,
  resolveConfig,
  ruledEvents,
  runPlay,
  startSeries,
  type DeepPartial,
  type GameConfig,
  type PlaySetup,
  type Ratings,
  type SimEvent,
} from '../../../engine/src';
import { baselineOf, CHART_SLOT_IDS, CHART_SLOTS, POSITION_SPECS, RATING_FLOOR, overallOf, toEngineRatings, withPersonnel, type ChartSlot, type LineupPlayer, type Position, type TeamLineup } from '../../franchise';
import { RATING_KEYS } from '../../../engine/src';
import { hashNormal } from '../../franchise/trade';
import { deriveSeed } from '../../franchise/seeds';
import type { FranchiseState, TeamId } from '../../franchise/types';
import { callInputs, carrierIdOf, compileProgram, motionsOf } from '../adapt/program';
import { snapEpa } from '../adapt/epa';
import { DEFAULT_LEAGUE_SIM_CONFIG } from '../config';
import { succeeded } from '../match';
import { leagueBase } from '../playview';
import { DEFAULT_LAB_CONFIG, DEFAULT_LAB_PREFS, LAB_GROUPS, LAB_PLAY_TYPES, LAB_TYPE_LABELS, type LabConfig, type LabGroup, type LabPlayType, type LabPrefsConfig } from './config';

export * from './config';

/** `[snaps, summed EPA, successes, summed yards]`. */
export type LabLine = [number, number, number, number];

/**
 * The forward passes of the base snaps (average teams), counted after the league's rules ruled on each snap, as a
 * league game's box score counts them (`houseRuling`, `ruledEvents`): `[thrown, completed, yards on the completed]`.
 */
export type LabPasses = [number, number, number];

export interface LabGroupValue {
  /** EPA a snap with this group strong, and weak (the offense's EPA either way). */
  strong: number;
  weak: number;
  /** What the group is worth: the EPA its side gains going from weak to strong (defense: the offense's EPA it takes away). */
  value: number;
}

export interface LabResult {
  snaps: number;
  /** EPA a snap and success share, all plays, average teams. */
  epa: number;
  success: number;
  /** Per play type, and per play (`<play id>`), average teams. */
  byType: Partial<Record<LabPlayType, LabLine>>;
  byPlay: Record<string, LabLine>;
  /** Forward passes thrown and completed (absent in a lab kept from before it was counted). A tally: nothing reads it to decide anything. */
  passes?: LabPasses;
  /** Per position group (`LAB_GROUPS` ids). */
  groups: Record<string, LabGroupValue>;
}

/** A position's league-average starter, ratings moved by `swing` franchise points on every rating it's judged by. */
function labPlayer(slot: ChartSlot, n: number, swing: number, weightLb: number): LineupPlayer {
  const pos = CHART_SLOTS[slot].position, spec = POSITION_SPECS[pos];
  const franchise = {} as Ratings;
  for (const k of RATING_KEYS) franchise[k] = baselineOf(pos, k) + (spec.overall[k] ? swing : 0);
  const ratings = toEngineRatings(pos, franchise);
  return {
    id: `lab-${slot}-${n}`, firstName: 'Lab', lastName: pos, jersey: n + 1, position: pos, ratings, overall: overallOf(pos, ratings),
    body: { heightIn: Math.round(spec.heightIn.mean), weightLb: Math.max(1, Math.round(spec.weightLb.mean + weightLb)) },
  };
}

/** A lab team: every slot two deep with average men; the group's positions moved by `sign` (−1 weak, 0, +1 strong). */
export function labLineup(teamId: string, cfg: LabConfig = DEFAULT_LAB_CONFIG, group: LabGroup | null = null, sign = 0): TeamLineup {
  const slots = {} as TeamLineup['slots'], pool: LineupPlayer[] = [];
  for (const s of CHART_SLOT_IDS) {
    const pos: Position = CHART_SLOTS[s].position, moved = group?.positions.includes(pos) ? sign : 0;
    slots[s] = CHART_SLOTS[s].side === 'special' ? [] : [0, 1].map((n) => labPlayer(s, n, moved * cfg.ratingSwing, moved * cfg.weightSwingLb));
    pool.push(...slots[s]);
  }
  return { teamId, slots, pool };
}

const emptyLine = (): LabLine => [0, 0, 0, 0];
const addLine = (l: LabLine, epa: number, ok: boolean, yards: number): void => { l[0]++; l[1] += epa; l[2] += ok ? 1 : 0; l[3] += yards; };

/** What the base part counts: the lines by play type and play, and its forward passes. */
export interface LabLines { byType: LabResult['byType']; byPlay: Record<string, LabLine>; passes?: LabPasses }

/** One variant: every lab snap, the offense's EPA each (same seeds in every variant), plus the lines for the base. */
function playVariant(base: GameConfig, cfg: LabConfig, off: TeamLineup, def: TeamLineup, lines?: LabLines): number[] {
  const len = base.sport.field.lengthYds, width = base.sport.field.widthYds, downs = base.sport.series.downsPerSeries;
  const tdPoints = base.sport.scoring[base.sport.outcomeMapping.receiverWinsInGoal] ?? 0, safety = base.sport.series.safetyPoints;
  const out: number[] = [];
  for (let i = 0; i < cfg.snaps; i++) {
    const lp = cfg.plays[i % cfg.plays.length]!;
    // Pairs vary: the defense steps once per pass through the plays, so every play meets every call.
    const dc = cfg.defenses[(i + Math.floor(i / cfg.plays.length)) % cfg.defenses.length]!;
    const sit = cfg.situations[i % cfg.situations.length]!;
    const seed = deriveSeed(cfg.seed, 'lab', i);
    const yardsToGoal = Math.max(2, Math.min(len - 1, Math.round(len * sit.toGoal)));
    const down = Math.min(sit.down, downs), distance = Math.min(sit.distance, yardsToGoal);
    const spotX = width / 2 + (cfg.spots[i % cfg.spots.length] ?? 0);
    const raw: PlaySetup = { seed, down, distance, yardsToGoal, spotX };
    const pkg = callDefense(raw, base, seed).packageId;
    const prog = typeof lp.play === 'string' ? [] : [compileProgram(lp.play, cfg.mastery, seed ^ 0x2545f491)];
    const playId = typeof lp.play === 'string' ? lp.play : lp.play.id;
    const pc = resolveConfig(base, ...prog, defenseLayer({ packageId: pkg, coverage: dc.coverage, blitzers: dc.blitzers }));
    const { setup } = withPersonnel(pc, raw, off, def);
    const events: SimEvent[] = [];
    const r = runPlay({ config: pc, setup, inputs: callInputs(playId, typeof lp.play === 'string' ? undefined : carrierIdOf(lp.play), typeof lp.play === 'string' ? undefined : motionsOf(lp.play)), inputsAt: (s) => { events.push(...s.events); return []; }, log: false });
    if (!r.state.result) { out.push(0); continue; }
    const series = { ...startSeries(pc), drive: { offense: 0 as const, down, distance, yardsToGoal, spotX: pc.sport.field.widthYds / 2, plays: 0 } };
    const after = applyPlay(series, r.state, pc, [...events, ...r.state.events]);
    const last = after.last ?? { outcome: 'continue' as const, yards: 0 };
    const nd = after.drive;
    let epa = snapEpa({}, { down, distance, yardsToGoal }, last.outcome, { down: nd.down, distance: nd.distance, yardsToGoal: nd.yardsToGoal, sameOffense: nd.offense === 0 });
    // Points a house rule adds on top of what the play scored (a takeaway bonus, a big-play bonus) count too.
    const scored = after.score[0] - after.score[1], expected = last.outcome === 'touchdown' ? tdPoints : last.outcome === 'safety' ? -safety : 0;
    epa += scored - expected;
    out.push(epa);
    if (lines) {
      const ok = succeeded(down, distance, last.yards, last.outcome, DEFAULT_LEAGUE_SIM_CONFIG.game.success);
      addLine((lines.byType[lp.type] ??= emptyLine()), epa, ok, last.yards);
      addLine((lines.byPlay[playId] ??= emptyLine()), epa, ok, last.yards);
      const all = [...events, ...r.state.events];
      if (lines.passes && playFacts(r.state, pc, all).forwardPass) {
        lines.passes[0]++;
        // A catch that still stands after the rules ruled (a pass ruled incomplete keeps its throw and nothing after).
        if (ruledEvents(all, houseRuling(after.last, pc)).some((e) => e.type === 'catch')) { lines.passes[1]++; lines.passes[2] += last.yards; }
      }
    }
  }
  return out;
}

const mean = (xs: readonly number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const r3 = (v: number): number => Math.round(v * 1000) / 1000;

/** The engine settings a lab plays under: the league's base (`leagueBase`) with these rules on top. */
export const labBase = (rules: DeepPartial<GameConfig> = {}): GameConfig => leagueBase(rules);

/** One piece of a lab: the base (average teams) or one group strong (+1) or weak (−1). Plain data (a worker job). */
export type LabPart = { kind: 'base' } | { kind: 'group'; group: string; sign: 1 | -1 };

/** What a part played: the offense's EPA each snap, and (the base) the lines by play type and play. */
export interface LabPartResult { part: LabPart; epas: number[]; lines?: LabLines }

/** Every part of a lab, in order: the base, then each group strong and weak. */
export function labParts(groups: readonly LabGroup[] = LAB_GROUPS): LabPart[] {
  return [{ kind: 'base' }, ...groups.flatMap((g): LabPart[] => [{ kind: 'group', group: g.id, sign: 1 }, { kind: 'group', group: g.id, sign: -1 }])];
}

/** Play one part under `rules` (the league's pending rules: rulebook, physics, house rules, as `LeagueWorld.rules`). */
export function runLabPart(rules: DeepPartial<GameConfig>, part: LabPart, cfg: LabConfig = DEFAULT_LAB_CONFIG): LabPartResult {
  const base = labBase(rules), avgOff = labLineup('lab-o', cfg), avgDef = labLineup('lab-d', cfg);
  if (part.kind === 'base') {
    const lines: LabLines = { byType: {}, byPlay: {}, passes: [0, 0, 0] };
    return { part, epas: playVariant(base, cfg, avgOff, avgDef, lines), lines };
  }
  const g = LAB_GROUPS.find((x) => x.id === part.group);
  if (!g) throw new Error(`no lab group ${part.group}`);
  const [off, def] = g.side === 'offense' ? [labLineup('lab-o', cfg, g, part.sign), avgDef] : [avgOff, labLineup('lab-d', cfg, g, part.sign)];
  return { part, epas: playVariant(base, cfg, off, def) };
}

/** The lab from its parts (any order): what `runLab` gives. */
export function foldLab(results: readonly LabPartResult[]): LabResult {
  const b = results.find((r) => r.part.kind === 'base');
  if (!b?.lines) throw new Error('a lab needs its base part');
  const all = Object.values(b.lines.byType).reduce((a, l) => { a[0] += l![0]; a[2] += l![2]; return a; }, emptyLine());
  const out: LabResult = { snaps: b.epas.length, epa: r3(mean(b.epas)), success: r3(all[0] ? all[2] / all[0] : 0), byType: {}, byPlay: {}, groups: {} };
  for (const t of LAB_PLAY_TYPES) { const l = b.lines.byType[t]; if (l) out.byType[t] = [l[0], r3(l[1]), l[2], Math.round(l[3])]; }
  for (const k of Object.keys(b.lines.byPlay).sort()) { const l = b.lines.byPlay[k]!; out.byPlay[k] = [l[0], r3(l[1]), l[2], Math.round(l[3])]; }
  if (b.lines.passes) out.passes = [b.lines.passes[0], b.lines.passes[1], Math.round(b.lines.passes[2])];
  for (const g of LAB_GROUPS) {
    const at = (sign: number): LabPartResult | undefined => results.find((r) => r.part.kind === 'group' && r.part.group === g.id && r.part.sign === sign);
    const s = at(1), w = at(-1);
    if (!s || !w) continue;
    const strong = mean(s.epas), weak = mean(w.epas);
    out.groups[g.id] = { strong: r3(strong), weak: r3(weak), value: r3(g.side === 'offense' ? strong - weak : weak - strong) };
  }
  return out;
}

/** Run the whole lab here, part by part (`onPart` is told after each, for progress). */
export function runLab(rules: DeepPartial<GameConfig> = {}, cfg: LabConfig = DEFAULT_LAB_CONFIG, o: { groups?: readonly LabGroup[]; onPart?: (done: number, of: number) => void } = {}): LabResult {
  const parts = labParts(o.groups);
  return foldLab(parts.map((p, k) => { const r = runLabPart(rules, p, cfg); o.onPart?.(k + 1, parts.length); return r; }));
}


/** EPA a snap of a line. */
export const lineEpa = (l: LabLine | undefined): number => (l && l[0] ? l[1] / l[0] : 0);
/** Success share of a line. */
export const lineSuccess = (l: LabLine | undefined): number => (l && l[0] ? l[2] / l[0] : 0);

let standardMemo: { cfg: LabConfig; result: LabResult } | null = null;
/** The same lab under standard rules (worked out once per config and kept: it never changes). */
export function standardLab(cfg: LabConfig = DEFAULT_LAB_CONFIG): LabResult {
  if (standardMemo?.cfg === cfg) return standardMemo.result;
  const result = runLab({}, cfg);
  standardMemo = { cfg, result };
  return result;
}

/** A lab, what it was run under and against: what the franchise keeps (`extra.lab`). */
export interface LabRecord {
  /** The rules it was run under, as JSON (to know when the rules changed since). */
  rulesKey: string;
  here: LabResult;
  standard: LabResult;
}

/** The rules' key: the same rules always give the same key. */
export const rulesKey = (rules: DeepPartial<GameConfig>): string => JSON.stringify(sortKeys(rules));
function sortKeys(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, sortKeys((v as Record<string, unknown>)[k])]));
  return v;
}

export const labOf = (state: FranchiseState): LabRecord | null => (state.extra?.['lab'] as LabRecord | undefined) ?? null;
export const withLab = (state: FranchiseState, lab: LabRecord | null): FranchiseState => {
  const { lab: _old, ...rest } = state.extra ?? {};
  return { ...state, extra: lab ? { ...rest, lab } : rest };
};

/** Each group's worth relative to the lab's other groups: its value over the mean of every group's absolute value. */
export function relativeWorth(r: LabResult, minScale = DEFAULT_LAB_PREFS.minScale): Record<string, number> {
  const vs = LAB_GROUPS.map((g) => r.groups[g.id]).filter((v): v is LabGroupValue => !!v);
  const scale = Math.max(minScale, mean(vs.map((v) => Math.abs(v.value)))), out: Record<string, number> = {};
  for (const g of LAB_GROUPS) { const v = r.groups[g.id]; if (v) out[g.id] = v.value / scale; }
  return out;
}

/**
 * Each group's preference under these rules: its relative worth here against the same group's under standard rules,
 * clamped. Relative, because a draft board compares positions with each other: a rule that halves what every group
 * is worth changes nobody's place on it.
 */
export function groupPrefs(here: LabResult, standard: LabResult, cfg: LabPrefsConfig = DEFAULT_LAB_PREFS): Record<string, number> {
  const out: Record<string, number> = {}, h = relativeWorth(here, cfg.minScale), s = relativeWorth(standard, cfg.minScale);
  for (const g of LAB_GROUPS) {
    if (h[g.id] === undefined || s[g.id] === undefined) continue;
    const ratio = Math.max(0, h[g.id]! + cfg.prior) / Math.max(cfg.prior / 2, s[g.id]! + cfg.prior);
    const v = Math.max(-cfg.max, Math.min(cfg.max, ratio - 1));
    if (Math.abs(v) >= 0.005) out[g.id] = r3(v);
  }
  return out;
}

/**
 * Every team's position values from a lab: each group's preference spread over its positions, times how much that
 * staff believes the lab (a seeded draw per league and team). Position → multiplier on top of 1.
 */
export function labPrefs(lab: Pick<LabRecord, 'here' | 'standard'>, teams: readonly TeamId[], seed: number, cfg: LabPrefsConfig = DEFAULT_LAB_PREFS): Record<TeamId, Partial<Record<Position, number>>> {
  const g = groupPrefs(lab.here, lab.standard, cfg), out: Record<TeamId, Partial<Record<Position, number>>> = {};
  if (!Object.keys(g).length) return out;
  for (const t of teams) {
    const u = Math.min(1, Math.max(0, 0.5 + hashNormal(seed, 'lab-trust', t) / 6));
    const trust = cfg.trust[0] + (cfg.trust[1] - cfg.trust[0]) * u, mine: Partial<Record<Position, number>> = {};
    for (const grp of LAB_GROUPS) { const v = g[grp.id]; if (v !== undefined) for (const p of grp.positions) mine[p] = r3(v * trust); }
    out[t] = mine;
  }
  return out;
}

/** The engine's config merge, for callers that hold a rulebook part and a sandbox part apart. */
export const mergeRules = (a: DeepPartial<GameConfig>, b: DeepPartial<GameConfig>): DeepPartial<GameConfig> =>
  (Object.keys(b).length ? deepMerge(a as GameConfig, b as GameConfig) : a) as DeepPartial<GameConfig>;

/** One row of the report: a group or a play type, here and under standard rules. */
export interface LabRow { id: string; label: string; here: number; standard: number; note?: string }

/** Each group's worth here and under standard rules, with how the staffs' boards move (`groupPrefs`), groups in order. */
export function groupRows(here: LabResult, standard: LabResult, cfg: LabPrefsConfig = DEFAULT_LAB_PREFS): (LabRow & { pref: number })[] {
  const prefs = groupPrefs(here, standard, cfg);
  return LAB_GROUPS.filter((g) => here.groups[g.id] && standard.groups[g.id]).map((g) => ({ id: g.id, label: g.label, here: here.groups[g.id]!.value, standard: standard.groups[g.id]!.value, pref: prefs[g.id] ?? 0 }));
}

/** EPA a snap per play type here and under standard rules, with the success shares as a note. */
export function typeRows(here: LabResult, standard: LabResult): LabRow[] {
  const pct = (l: LabLine | undefined): string => `${Math.round(100 * lineSuccess(l))}%`;
  return LAB_PLAY_TYPES.filter((t) => here.byType[t] || standard.byType[t]).map((t) => ({
    id: t, label: LAB_TYPE_LABELS[t], here: r3(lineEpa(here.byType[t])), standard: r3(lineEpa(standard.byType[t])),
    note: `success ${pct(here.byType[t])} here, ${pct(standard.byType[t])} standard; ${here.byType[t]?.[0] ?? 0} snaps`,
  }));
}

const signed = (v: number): string => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(2)}`;

/**
 * The headlines, in words, from the counts alone: the play types that gained and lost the most, and the groups the
 * staffs will value more and less. Nothing when the rules are the standard ones.
 */
export function labHeadlines(here: LabResult, standard: LabResult, cfg: LabPrefsConfig = DEFAULT_LAB_PREFS, staffs = true): string[] {
  const out: string[] = [];
  const types = typeRows(here, standard).map((r) => ({ ...r, d: r.here - r.standard })).filter((r) => Math.abs(r.d) >= 0.05).sort((a, b) => b.d - a.d);
  const up = types[0], down = types[types.length - 1];
  if (up && up.d > 0) out.push(`${up.label} gain the most: ${signed(up.here)} EPA a snap here against ${signed(up.standard)} under standard rules.`);
  if (down && down.d < 0) out.push(`${down.label} lose the most: ${signed(down.here)} EPA a snap here against ${signed(down.standard)} under standard rules.`);
  const groups = groupRows(here, standard, cfg).filter((g) => Math.abs(g.pref) >= 0.1).sort((a, b) => b.pref - a.pref);
  const more = groups.filter((g) => g.pref > 0).slice(0, 2), less = groups.filter((g) => g.pref < 0).reverse().slice(0, 2);
  // The share is how far a staff's board moves, so it is only said where the staffs read this lab. More and less are
  // against the other groups (`groupPrefs`), so a group can be worth less while its own number went up.
  const worth = (g: (typeof groups)[number]): string => (staffs ? `Staffs will value ${g.label.toLowerCase()} ${Math.round(100 * Math.abs(g.pref))}% ${g.pref > 0 ? 'more' : 'less'}` : `${g.label}: worth ${g.pref > 0 ? 'more' : 'less'} next to the other positions`);
  for (const g of more) out.push(`${worth(g)}${staffs ? ':' : '.'} ${staffs ? 'strong' : 'Strong'} against weak is worth ${signed(g.here)} EPA a snap here, ${signed(g.standard)} under standard rules.`);
  for (const g of less) out.push(`${worth(g)}${staffs ? ':' : '.'} ${staffs ? 'strong' : 'Strong'} against weak is worth ${signed(g.here)} EPA a snap here, ${signed(g.standard)} under standard rules.`);
  return out;
}
