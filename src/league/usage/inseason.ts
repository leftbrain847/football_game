/**
 * Depth charts changed in season (pure; J, 2026-12-06: "staffs change depth charts during the season, not only in the
 * offseason"). After each regular-season week of an adaptive league every staff reads its usage film again, its career
 * plus the season so far (`learnUsage` over the season's `Tape.usage`, as the offseason will), and may change its chart
 * for the next week by the offseason's rules (`usageScore`, `teamMoves`) held to `UsageConfig.inSeason`'s stricter
 * numbers: a backup whose score at his slot (ratings plus his production plus his body's) beats the starter's by
 * `margin`, both with `minOwnSnaps` of film there, takes the job; a man of another position may start at a slot when
 * the position-weighted gain clears the margin with enough film (`minOwnSnaps`, `bodyMinSnaps`); now and then
 * (`trialChance`) a trial. At most `maxPerWeek` changes a team a week. Pins always win (no pinned man or slot moves);
 * a hurt man is never promoted, and a hurt starter keeps his place (the injury ledger sits him, as before).
 *
 * The season carries the charts (`LeagueSeason.charts`, only teams that changed) and each change
 * (`LeagueSeason.depth`), so a checkpointed season resumes with them and every host (this thread, workers) plays the
 * same games: `GameContext.charts` puts them on the franchise a game is played with (`withCharts`).
 * With no film, nothing changes: a team's chart is the one the season opened with.
 */
import type { TraitState } from './traits';
import { CHART_SLOTS } from '../../franchise/chart/config';
import { DEPTH_SLOT_SPECS, DEPTH_SLOTS, type DepthSlot } from '../../franchise/depth';
import { DEFAULT_GEN } from '../../franchise/genconfig';
import { pinsOf, placePinned } from '../../franchise/pins';
import type { Position } from '../../franchise/positions';
import type { DepthChart, FranchiseState, Player, PlayerId, TeamId } from '../../franchise/types';
import { withInjuries, type SeasonInjury } from '../injury';
import type { UsageTape } from './record';
import { DEFAULT_USAGE_CONFIG, type UsageConfig } from './config';
import { teamMoves, usageScore } from './depth';
import { learnUsage, type UsageState } from './learn';
import { usageModel, type UsageModel } from './model';

/**
 * One in-season change, taking effect from `week` (the first week it plays). `promote`: `id` takes the starting job at
 * `slot` from `benched` (a backup in that slot). `move`: `id` (listed at `from`) starts at `slot`, another position's,
 * `benched` the man who started there; `trial` when the staff tried him without the film to back it. `gain` in overall
 * points; `lists` the chart's lists as the change left them (the ledger replays the weekly charts from them).
 */
export interface DepthChange {
  week: number;
  team: TeamId;
  kind: 'promote' | 'move';
  id: PlayerId;
  slot: DepthSlot;
  from: Position;
  benched: PlayerId | null;
  trial?: boolean;
  gain: number;
  lists: Partial<Record<DepthSlot, PlayerId[]>>;
}

/** What the in-season step reads besides the season: the franchise the year began with, the career film, each staff's trust. */
export interface InSeasonInput {
  franchise: FranchiseState;
  usage: UsageState | undefined;
  trust?: Readonly<Record<TeamId, number>>;
  /** What practice says the house rules pay for (./traits.ts). */
  traits?: TraitState | undefined;
  /** And the physics the league changed. */
  physicsTraits?: TraitState | undefined;
  /** The team whose chart is the person's to set (src/league/decide): its staff changes nothing; `ask`: what it would do is kept for him (`asked`). */
  his?: { team: TeamId; ask: boolean } | undefined;
}

/** The parts of a season the step reads and writes (a `LeagueSeason`; kept structural so season.ts needn't be imported). */
export interface DepthSeasonPart {
  year: number;
  week: number;
  schedule: { weeks: number };
  injuries: SeasonInjury[];
  tape: { usage?: UsageTape };
  charts?: Record<TeamId, DepthChart>;
  depth?: DepthChange[];
  asked?: DepthChange[];
}

const SCRIMMAGE = (s: DepthSlot): boolean => DEPTH_SLOT_SPECS[s].side !== 'special';

/** The franchise with the season's charts on it (teams that changed; their stored package charts give way to them). */
export function withCharts(state: FranchiseState, charts: Readonly<Record<TeamId, DepthChart>> | undefined): FranchiseState {
  if (!charts) return state;
  const teams = Object.keys(charts);
  if (!teams.length) return state;
  const depth = state.extra?.['depth'] as { teams?: Record<TeamId, unknown> } | undefined;
  let extra = state.extra;
  if (depth?.teams && teams.some((t) => t in depth.teams!)) {
    const kept = { ...depth.teams };
    for (const t of teams) delete kept[t];
    extra = { ...state.extra, depth: { ...depth, teams: kept } };
  }
  return { ...state, depthCharts: { ...state.depthCharts, ...onRoster(state, charts) }, ...(extra ? { extra } : {}) };
}

/** The season's charts without men who left since (a trade, a release): they'd go on playing for their old team. */
function onRoster(state: FranchiseState, charts: Readonly<Record<TeamId, DepthChart>>): Record<TeamId, DepthChart> {
  const out: Record<TeamId, DepthChart> = { ...charts };
  for (const [t, c] of Object.entries(charts)) {
    const active = new Set(state.rosters[t]?.active ?? []);
    if (Object.values(c.slots).every((ids) => ids.every((id) => active.has(id)))) continue;
    out[t] = { ...c, slots: Object.fromEntries(Object.entries(c.slots).map(([s, ids]) => [s, ids.filter((id) => active.has(id))])) as DepthChart['slots'] };
  }
  return out;
}

/** The usage settings an in-season staff decides with: the offseason's, held to `inSeason`'s numbers. */
export function inSeasonConfig(cfg: UsageConfig): UsageConfig {
  const I = cfg.inSeason;
  return {
    ...cfg,
    moves: { ...cfg.moves, margin: I.margin, minOwnSnaps: I.minOwnSnaps, maxPerTeam: I.maxPerWeek },
    bodies: { ...cfg.bodies, minSnaps: I.bodyMinSnaps },
    explore: { ...cfg.explore, chance: I.trialChance },
  };
}

/** The staffs' model after `week`'s games: the career film with the season's so far folded in, at the in-season numbers. */
export function weekModel(input: InSeasonInput, film: UsageTape | undefined, cfg: UsageConfig = DEFAULT_USAGE_CONFIG): UsageModel {
  const learned = learnUsage(input.usage, film, input.franchise, input.franchise, cfg);
  return usageModel(learned, { ...(input.trust ? { trust: input.trust } : {}), ...(input.traits ? { traits: input.traits } : {}), ...(input.physicsTraits ? { physicsTraits: input.physicsTraits } : {}), franchise: input.franchise }, inSeasonConfig(cfg));
}

const lists = (c: DepthChart): Record<DepthSlot, PlayerId[]> => ({ ...c.slots });

/** Pinned men back at their places (as `autoDepthChart` leaves them). */
function repin(state: FranchiseState, team: TeamId, slots: Record<DepthSlot, PlayerId[]>): void {
  for (const p of pinsOf(state, team)) if (p.slot in slots) slots[p.slot as DepthSlot] = placePinned(slots[p.slot as DepthSlot], p.id, p.index, DEFAULT_GEN.depthPerSlot);
}

/** The lists that differ between two charts. */
function changed(a: Record<DepthSlot, PlayerId[]>, b: Record<DepthSlot, PlayerId[]>): Partial<Record<DepthSlot, PlayerId[]>> {
  const out: Partial<Record<DepthSlot, PlayerId[]>> = {};
  for (const s of DEPTH_SLOTS) { const x = a[s] ?? [], y = b[s] ?? []; if (x.length !== y.length || x.some((id, i) => id !== y[i])) out[s] = [...y]; }
  return out;
}

/**
 * One team's changes for the coming week, on `state` (the week's: the season's charts and who is hurt). The new chart
 * and the changes (none: the same chart).
 */
export function teamWeek(state: FranchiseState, team: TeamId, model: UsageModel, year: number, week: number, cfg: UsageConfig = DEFAULT_USAGE_CONFIG, held: ReadonlySet<string> = new Set(), lost: ReadonlySet<string> = new Set()): { chart: DepthChart; changes: DepthChange[] } {
  const cur = state.depthCharts[team], I = cfg.inSeason;
  if (!cur || model.seasons === 0) return { chart: cur!, changes: [] };
  const pins = pinsOf(state, team), pinned = new Set(pins.map((p) => p.id)), pinnedSlots = new Set(pins.filter((p) => p.index === 0).map((p) => p.slot));
  const out = (id: PlayerId): boolean => (state.players[id]?.injury?.weeksOut ?? 0) > 0;
  let slots = lists(cur);
  // Men and slots of a recent change (`holdWeeks`) stand as they are this week.
  const changes: DepthChange[] = [], touched = new Set<string>(held);
  // A man who lost a slot earlier this season gets it back only on `undoMargin` (`lost`: `<slot>|<id>`).
  const need = (slot: DepthSlot, id: PlayerId): number => (lost.has(`${slot}|${id}`) ? I.undoMargin : I.margin);
  const startsOn = (id: PlayerId, side: string, but: DepthSlot): boolean => DEPTH_SLOTS.some((s) => s !== but && SCRIMMAGE(s) && DEPTH_SLOT_SPECS[s].side === side && slots[s]?.[0] === id);

  // Moves across positions, by the offseason's rule on this week's chart (capped at the week's budget).
  for (const m of teamMoves(state, team, model, year, { chart: cur, key: ['week', week] })) {
    if (changes.length >= I.maxPerWeek) break;
    const to = m.to as DepthSlot, before = slots, next = { ...slots };
    // A hurt starter there keeps his place (the ledger sits him); held men and slots stand.
    const inc0 = slots[to]?.[0];
    if (out(m.id) || touched.has(m.id) || touched.has(to) || (inc0 !== undefined && (touched.has(inc0) || out(inc0))) || (lost.has(`${to}|${m.id}`) && m.gain <= I.undoMargin)) continue;
    // He leaves every other scrimmage list; a list he was alone in keeps him (no move).
    let alone = false;
    for (const s of DEPTH_SLOTS) {
      if (s === to || !SCRIMMAGE(s) || !next[s]?.includes(m.id)) continue;
      const left = next[s].filter((x) => x !== m.id);
      if (!left.length) alone = true;
      next[s] = left;
    }
    if (alone) continue;
    const incumbent = next[to]?.[0] ?? null;
    next[to] = [m.id, ...(next[to] ?? []).filter((x) => x !== m.id)].slice(0, DEFAULT_GEN.depthPerSlot);
    repin(state, team, next);
    if (next[to][0] !== m.id) continue;
    slots = next;
    touched.add(to); touched.add(m.id); if (incumbent) touched.add(incumbent);
    changes.push({ week, team, kind: 'move', id: m.id, slot: to, from: m.from, benched: incumbent === m.id ? null : incumbent, ...(m.trial ? { trial: true } : {}), gain: m.gain, lists: changed(before, slots) });
  }

  // Promotions within a slot: a backup whose score beats the starter's by the margin, both with the film to show it.
  const offers: { slot: DepthSlot; a: PlayerId; b: PlayerId; gain: number }[] = [];
  for (const s of DEFAULT_GEN.fillOrder) {
    if (!SCRIMMAGE(s) || pinnedSlots.has(s) || touched.has(s)) continue;
    const list = slots[s] ?? [], a = list[0];
    if (!a || pinned.has(a) || out(a) || touched.has(a) || model.ownSnaps(a, s) < I.minOwnSnaps) continue;
    const pa = state.players[a];
    if (!pa) continue;
    const sa = usageScore(model, team, pa, s);
    // The first `promoteDepth` backups who start nowhere else on this side (a chart lists other starters as backups too).
    const backups = list.slice(1).filter((id) => !startsOn(id, DEPTH_SLOT_SPECS[s].side, s)).slice(0, I.promoteDepth);
    for (const b of backups) {
      const pb = state.players[b];
      if (!pb || pinned.has(b) || out(b) || touched.has(b) || model.ownSnaps(b, s) < I.minOwnSnaps) continue;
      const gain = usageScore(model, team, pb, s) - sa;
      if (gain > need(s, b)) offers.push({ slot: s, a, b, gain: Math.round(gain * 10) / 10 });
    }
  }
  offers.sort((x, y) => y.gain - x.gain || (x.slot < y.slot ? -1 : x.slot > y.slot ? 1 : x.b < y.b ? -1 : 1));
  for (const o of offers) {
    if (changes.length >= I.maxPerWeek) break;
    if (touched.has(o.slot) || touched.has(o.a) || touched.has(o.b)) continue;
    const before = slots, next = { ...slots };
    next[o.slot] = [o.b, o.a, ...(next[o.slot] ?? []).filter((x) => x !== o.a && x !== o.b)];
    repin(state, team, next);
    if (next[o.slot][0] !== o.b) continue;
    slots = next;
    touched.add(o.slot); touched.add(o.a); touched.add(o.b);
    changes.push({ week, team, kind: 'promote', id: o.b, slot: o.slot, from: (state.players[o.b] as Player).position, benched: o.a, gain: o.gain, lists: changed(before, slots) });
  }
  return { chart: changes.length ? { teamId: team, slots } : cur, changes };
}

/**
 * The season after a finished regular-season week, with each staff's changes for the next week (a new season object
 * only when a chart changed). Off, too early, past the regular season or with no film: the season as it was.
 */
export function inSeasonDepth<S extends DepthSeasonPart>(input: InSeasonInput, s: S, cfg: UsageConfig = DEFAULT_USAGE_CONFIG): S {
  const I = cfg.inSeason;
  if (!cfg.enabled || !I.enabled || s.week < I.fromWeek || s.week >= s.schedule.weeks || !s.tape.usage) return s;
  const model = weekModel(input, s.tape.usage, cfg);
  if (model.seasons === 0) return s;
  const now = withInjuries(withCharts(input.franchise, s.charts), s.injuries);
  const charts = { ...(s.charts ?? {}) }, depth = [...(s.depth ?? [])];
  let any = false, asked: DepthChange[] | undefined;
  for (const t of input.franchise.league.teams) {
    if (input.his?.team === t.id && !input.his.ask) continue;
    const held = new Set<string>(), lost = new Set<string>();
    for (const c of depth) {
      if (c.team !== t.id) continue;
      if (c.week > s.week + 1 - I.holdWeeks) { held.add(c.id); held.add(c.slot); if (c.benched) held.add(c.benched); }
      if (c.benched) lost.add(`${c.slot}|${c.benched}`);
    }
    const r = teamWeek(now, t.id, model, s.year, s.week + 1, cfg, held, lost);
    if (!r.changes.length) continue;
    if (input.his?.team === t.id) { asked = r.changes; continue; }
    charts[t.id] = r.chart;
    depth.push(...r.changes);
    any = true;
  }
  // Last week's idea goes when this week's staff no longer has it.
  const out = any ? { ...s, charts, depth } : s;
  if (!asked && !s.asked) return out;
  const { asked: _was, ...rest } = out;
  return { ...rest, ...(asked ? { asked } : {}) } as S;
}

/** The position a change put a man at, in words the moments use. */
export const slotPosition = (slot: DepthSlot): Position => CHART_SLOTS[slot].position;
