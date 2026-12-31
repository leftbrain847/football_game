/**
 * The draft engine: pure and seeded. Start a draft, make the person's picks, let the AI pick (one, a round, up to the
 * person's next pick, or the rest), and finish it: drafted players join their teams, rosters are cut to the limits,
 * depth charts are built and the clock moves to the preseason.
 *
 * The draft lives in `state.extra.draft` (types.ts) between calls, so it can be saved, left and resumed at any pick.
 * Same franchise, same picks by the person = the same draft, every time.
 */
import { seeded } from '../../teams';
import { depthDataOf } from '../chart';
import { startClock } from '../clock';
import { DEFAULT_FRANCHISE_CONFIG, type FranchiseConfig } from '../config';
import { autoDepthChart, pickJersey } from '../generate';
import { DEFAULT_GEN, type GenConfig } from '../genconfig';
import { overall } from '../player';
import { POSITIONS, type Position } from '../positions';
import { emptyDepthChart, emptyRoster } from '../roster';
import { deriveSeed } from '../seeds';
import { DEFAULT_TRADE_CONFIG, pickOwner, tradeContext, type TradeConfig } from '../trade';
import type { FranchiseState, PlayerId, Roster, TeamId } from '../types';
import { chooseFor } from './board';
import { addDraftClass } from './class';
import { DEFAULT_DRAFT_CONFIG, type DraftConfig, type DraftKind } from './config';
import type { DraftPick, DraftState } from './types';

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The draft in progress, or null. */
export function draftOf(state: FranchiseState): DraftState | null {
  const d = state.extra?.['draft'];
  return isObj(d) && Array.isArray(d['order']) ? (d as unknown as DraftState) : null;
}

const withDraft = (state: FranchiseState, d: DraftState | null): FranchiseState => ({ ...state, extra: { ...state.extra, draft: d } });

/** The draft in progress with teams' position preferences set (`undefined`: none). No draft: the franchise as is. */
export function withPosPrefs(state: FranchiseState, posPrefs: DraftState['posPrefs']): FranchiseState {
  const d = draftOf(state);
  if (!d) return state;
  const { posPrefs: _old, ...rest } = d;
  return withDraft(state, posPrefs && Object.keys(posPrefs).length ? { ...rest, posPrefs } : rest);
}

/** The draft in progress with teams' height preferences set (`undefined` or empty: none). No draft: the franchise as is. */
export function withHeightPrefs(state: FranchiseState, heightPrefs: DraftState['heightPrefs'], heightBinIn: number): FranchiseState {
  const d = draftOf(state);
  if (!d) return state;
  const { heightPrefs: _old, heightBinIn: _bin, ...rest } = d;
  return withDraft(state, heightPrefs && Object.values(heightPrefs).some((p) => Object.keys(p).length) ? { ...rest, heightPrefs, heightBinIn } : rest);
}

/** The draft in progress with each team's film points per man set (`DraftState.usagePoints`; `undefined` or empty: none) and the most they move a price (`usagePointsMax`). */
export function withUsagePoints(state: FranchiseState, usagePoints: DraftState['usagePoints'], usagePointsMax?: number): FranchiseState {
  const d = draftOf(state);
  if (!d) return state;
  const { usagePoints: _old, usagePointsMax: _max, ...rest } = d;
  return withDraft(state, usagePoints && Object.values(usagePoints).some((p) => Object.keys(p).length) ? { ...rest, usagePoints, ...(usagePointsMax !== undefined ? { usagePointsMax } : {}) } : rest);
}

/** The draft in progress with each team's style set (`DraftState.schemes`). No draft: the franchise as is. */
export function withSchemes(state: FranchiseState, schemes: Record<TeamId, string>): FranchiseState {
  const d = draftOf(state);
  return d ? withDraft(state, { ...d, schemes }) : state;
}

/** The draft in progress with teams' rating preferences set (`undefined` or empty: none). No draft: the franchise as is. */
export function withRatingPrefs(state: FranchiseState, ratingPrefs: DraftState['ratingPrefs']): FranchiseState {
  const d = draftOf(state);
  if (!d) return state;
  const { ratingPrefs: _old, ...rest } = d;
  return withDraft(state, ratingPrefs && Object.values(ratingPrefs).some((p) => Object.keys(p).length) ? { ...rest, ratingPrefs } : rest);
}

export const isDraftDone = (d: DraftState): boolean => d.picks.length >= d.order.length;
export const teamsPerRound = (d: DraftState): number => d.order.length / d.rounds;
export const roundOf = (d: DraftState, no: number): number => Math.floor((no - 1) / teamsPerRound(d)) + 1;

/** Who is on the clock: the pick number, its round and the team; null once every pick is made. */
export function onTheClock(d: DraftState): { no: number; round: number; teamId: TeamId } | null {
  if (isDraftDone(d)) return null;
  const no = d.picks.length + 1;
  return { no, round: roundOf(d, no), teamId: d.order[no - 1]! };
}

/** Pool players nobody has taken yet, in pool order. */
export function availablePlayers(d: DraftState): PlayerId[] {
  const taken = new Set(d.picks.map((p) => p.playerId));
  return d.pool.filter((id) => !taken.has(id));
}

/**
 * Who the draft room lists: the players still available, the team's own picks in this draft, and its roster from
 * before the draft only when `showRoster` is on. A rookie draft's room sorts everyone by overall, so a roster listed
 * by default put the team's veterans (aged 25 to 34) among the prospects, where they read as 27- to 29-year-old
 * rookies (J, 2026-12-06).
 */
export function roomListed(d: DraftState, teamId: TeamId | null, roster: Iterable<PlayerId>, showRoster: boolean): Set<PlayerId> {
  const out = new Set(availablePlayers(d));
  if (teamId) for (const p of d.picks) if (p.teamId === teamId) out.add(p.playerId);
  if (showRoster) for (const id of roster) out.add(id);
  return out;
}

/** A team's picks so far. */
export const picksOf = (d: DraftState, teamId: TeamId): DraftPick[] => d.picks.filter((p) => p.teamId === teamId);

/** Pick numbers a team still has, soonest first. */
export function picksLeft(d: DraftState, teamId: TeamId): number[] {
  const out: number[] = [];
  for (let i = d.picks.length; i < d.order.length; i++) if (d.order[i] === teamId) out.push(i + 1);
  return out;
}

/**
 * The order of a draft: each round's teams, snake (every other round reversed) if `snake`.
 * Rookie draft: weakest team first (the trade model's team strength), and a traded pick goes to its owner.
 * Full draft: a seeded shuffle.
 */
export function draftOrder(state: FranchiseState, kind: DraftKind, year: number, rounds: number, snake: boolean, tcfg: TradeConfig = DEFAULT_TRADE_CONFIG, teamOrder?: readonly TeamId[]): TeamId[] {
  const ids = state.league.teams.map((t) => t.id);
  let first: TeamId[];
  if (teamOrder) first = [...teamOrder];
  else if (kind === 'rookie') {
    const slot = tradeContext(state, tcfg).draftSlot;
    first = [...ids].sort((a, b) => slot[a]! - slot[b]!);
  } else {
    const rand = seeded(deriveSeed(state.seed, 'draft-order', year));
    first = [...ids];
    for (let i = first.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [first[i], first[j]] = [first[j]!, first[i]!]; }
  }
  const out: TeamId[] = [];
  for (let round = 1; round <= rounds; round++) {
    const teams = snake && round % 2 === 0 ? [...first].reverse() : first;
    for (const t of teams) out.push(kind === 'rookie' ? pickOwner(state, { year, round, originalTeamId: t }) : t);
  }
  return out;
}

/**
 * Start a draft before the season of `state.clock.year`. The clock moves to the draft phase of the year before.
 * - rookie: rosters stay; a new class of prospects is the pool.
 * - full: every player leaves his team (rosters and depth charts empty) and everyone is in the pool.
 * `o.pool`: a rookie class already in the franchise as free agents (the league's scouting class) instead of a new one.
 * `o.teamOrder`: each round's order (e.g. worst record first) instead of the trade model's team strength.
 */
export interface StartDraftOptions { pool?: readonly PlayerId[]; teamOrder?: readonly TeamId[]; prefs?: DraftState['prefs']; prefBinLb?: number }

export function startDraft(state: FranchiseState, kind: DraftKind, cfg: DraftConfig = DEFAULT_DRAFT_CONFIG, gen: GenConfig = DEFAULT_GEN, fcfg: FranchiseConfig = DEFAULT_FRANCHISE_CONFIG, o: StartDraftOptions = {}): FranchiseState {
  const seasonYear = state.clock.year, year = seasonYear - 1, nTeams = state.league.teams.length;
  const rounds = kind === 'rookie' ? cfg.rookieRounds : cfg.fullRounds;
  let s: FranchiseState = { ...state, clock: { year, phase: 'draft', week: 0 } };
  let pool: PlayerId[];
  if (kind === 'rookie' && o.pool) pool = [...o.pool];
  else if (kind === 'rookie') {
    const added = addDraftClass(s, Math.round(rounds * nTeams * cfg.draftClass.perPick), year, seasonYear, cfg, gen, fcfg);
    s = added.state;
    pool = added.ids;
  } else {
    const rosters: FranchiseState['rosters'] = {}, depthCharts: FranchiseState['depthCharts'] = {};
    for (const t of s.league.teams) {
      rosters[t.id] = emptyRoster(t.id);
      depthCharts[t.id] = emptyDepthChart(t.id);
    }
    s = { ...s, rosters, depthCharts };
    if (s.extra?.['depth']) s = { ...s, extra: { ...s.extra, depth: { ...depthDataOf(s), teams: {} } } };
    pool = Object.keys(s.players).sort();
  }
  const order = draftOrder(s, kind, year, rounds, cfg.snake[kind], DEFAULT_TRADE_CONFIG, o.teamOrder);
  return withDraft(s, { kind, year, seasonYear, rounds, order, pool, picks: [], ...(o.prefs ? { prefs: o.prefs, prefBinLb: o.prefBinLb ?? 10 } : {}) });
}

/** The person (or a sim) takes a player for the team on the clock. Throws if the draft is over or he isn't available. */
export function makePick(state: FranchiseState, playerId: PlayerId, by: DraftPick['by'] = 'user'): FranchiseState {
  const d = draftOf(state);
  if (!d) throw new Error('no draft in progress');
  const clock = onTheClock(d);
  if (!clock) throw new Error('the draft is over');
  if (!d.pool.includes(playerId) || d.picks.some((p) => p.playerId === playerId)) throw new Error(`${playerId} is not available`);
  return withDraft(state, { ...d, picks: [...d.picks, { no: clock.no, round: clock.round, teamId: clock.teamId, playerId, by }] });
}

export interface SimOptions {
  /** Stop when the person's team is on the clock (before it picks). */
  stopAtUser?: boolean;
}

/** Let the AI make up to `n` picks (the person's team's too, unless `stopAtUser`). */
export function simPicks(state: FranchiseState, n: number, o: SimOptions = {}, cfg: DraftConfig = DEFAULT_DRAFT_CONFIG, tcfg: TradeConfig = DEFAULT_TRADE_CONFIG, fcfg: FranchiseConfig = DEFAULT_FRANCHISE_CONFIG): FranchiseState {
  const d0 = draftOf(state);
  if (!d0) throw new Error('no draft in progress');
  // Picks are appended to one working list, then saved as one new draft (no copy per pick).
  const picks = [...d0.picks], d: DraftState = { ...d0, picks }, taken = new Set(picks.map((p) => p.playerId));
  for (let i = 0; i < n && picks.length < d.order.length; i++) {
    const teamId = d.order[picks.length]!;
    if (o.stopAtUser && teamId === state.userTeamId) break;
    const choice = chooseFor(state, d, teamId, taken, cfg, tcfg, fcfg.roster);
    if (!choice) break;
    const no = picks.length + 1;
    picks.push({ no, round: roundOf(d, no), teamId, playerId: choice.playerId, by: 'ai' });
    taken.add(choice.playerId);
  }
  return withDraft(state, d);
}

/** Sim to the person's next pick (none left: to the end). */
export const simToUserPick = (state: FranchiseState, cfg: DraftConfig = DEFAULT_DRAFT_CONFIG): FranchiseState =>
  simPicks(state, Number.MAX_SAFE_INTEGER, { stopAtUser: true }, cfg);

/** Sim to the end of the current round. */
export function simRound(state: FranchiseState, cfg: DraftConfig = DEFAULT_DRAFT_CONFIG): FranchiseState {
  const d = draftOf(state), c = d && onTheClock(d);
  if (!d || !c) return state;
  return simPicks(state, c.round * teamsPerRound(d) - d.picks.length, {}, cfg);
}

/** Sim every pick left, the person's included. */
export const simRest = (state: FranchiseState, cfg: DraftConfig = DEFAULT_DRAFT_CONFIG): FranchiseState => simPicks(state, Number.MAX_SAFE_INTEGER, {}, cfg);

/** The AI's pick for the team on the clock, without making it (the draft room's suggestion). */
export function suggestPick(state: FranchiseState, cfg: DraftConfig = DEFAULT_DRAFT_CONFIG): PlayerId | null {
  const d = draftOf(state), c = d && onTheClock(d);
  if (!d || !c) return null;
  return chooseFor(state, d, c.teamId, new Set(d.picks.map((p) => p.playerId)), cfg)?.playerId ?? null;
}

/**
 * Get a team back within the roster limits after the draft: the lowest keep score (overall, plus the team's film
 * points for him when the draft carries them, plus a share of his room to grow) goes first, never below a position's minimum. Young players go to the practice squad when it has room,
 * the rest are released (free agents). Lists are changed in place (the caller's fresh copies).
 */
export function cutDown(state: FranchiseState, r: Roster, cfg: DraftConfig, fcfg: FranchiseConfig, points?: Record<PlayerId, number>, hold: ReadonlySet<PlayerId> = new Set()): void {
  // With film points (`DraftState.usagePoints`) he is kept by the overall the board drafted him on; none: his overall.
  const keep = (id: PlayerId): number => { const p = state.players[id]!, o = overall(p); return o + (points?.[id] ?? 0) + cfg.cut.potentialWeight * Math.max(0, p.potential - o); };
  const lowestFirst = (ids: PlayerId[]): PlayerId[] => [...ids].sort((a, b) => keep(a) - keep(b) || (a < b ? 1 : -1));
  while (r.active.length > fcfg.roster.activeMax) {
    const count = {} as Record<Position, number>;
    for (const pos of POSITIONS) count[pos] = 0;
    for (const id of r.active) count[state.players[id]!.position]++;
    const cut = lowestFirst(r.active).find((id) => { if (hold.has(id)) return false; const pos = state.players[id]!.position; return count[pos] > (fcfg.roster.positionMins[pos] ?? 0); }) ?? lowestFirst(r.active).find((id) => !hold.has(id)) ?? lowestFirst(r.active)[0]!;
    r.active = r.active.filter((id) => id !== cut);
    if (state.players[cut]!.experience <= cfg.cut.practiceMaxExperience && r.practice.length < fcfg.roster.practiceMax) r.practice.push(cut);
  }
  if (r.practice.length > fcfg.roster.practiceMax) {
    const drop = new Set(lowestFirst(r.practice).slice(0, r.practice.length - fcfg.roster.practiceMax));
    r.practice = r.practice.filter((id) => !drop.has(id));
  }
}

/**
 * Who a team would let go if the draft ended with the picks it has now (`finishDraft`'s own cut, on a copy): moved to
 * the practice squad, and released. A rookie draft only (a full draft fills empty rosters).
 */
export function draftCuts(state: FranchiseState, teamId: TeamId, cfg: DraftConfig = DEFAULT_DRAFT_CONFIG, fcfg: FranchiseConfig = DEFAULT_FRANCHISE_CONFIG): { practice: PlayerId[]; released: PlayerId[] } {
  const d = draftOf(state), was = state.rosters[teamId];
  if (!d || !was || d.kind !== 'rookie') return { practice: [], released: [] };
  const r: Roster = { ...was, active: [...was.active, ...picksOf(d, teamId).map((p) => p.playerId)], practice: [...was.practice], reserve: [...was.reserve] };
  const all = [...r.active, ...r.practice];
  cutDown(state, r, cfg, fcfg, d.usagePoints?.[teamId], new Set(d.hold));
  return { practice: r.practice.filter((id) => !was.practice.includes(id)), released: all.filter((id) => !r.active.includes(id) && !r.practice.includes(id)) };
}

/**
 * End the draft (every pick made): drafted players join their teams (active roster, then the practice squad), a
 * rookie gets his draft record (in a full draft, `Player.startup`) and a free jersey number, teams over the limits cut down, every team gets an auto
 * depth chart, and the clock moves to the preseason. The draft is cleared from the save. `trim`: sees each team's roster (a fresh
 * copy it may change) with its picks on it, before it is cut down (the person's own cuts: src/league/decide).
 */
export function finishDraft(state: FranchiseState, cfg: DraftConfig = DEFAULT_DRAFT_CONFIG, gen: GenConfig = DEFAULT_GEN, fcfg: FranchiseConfig = DEFAULT_FRANCHISE_CONFIG, trim?: (s: FranchiseState, team: TeamId, r: Roster, points?: Record<PlayerId, number>) => void): FranchiseState {
  const d = draftOf(state);
  if (!d) throw new Error('no draft in progress');
  if (!isDraftDone(d)) throw new Error('the draft is not over');
  const players = { ...state.players }, rosters: FranchiseState['rosters'] = {};
  for (const [id, r] of Object.entries(state.rosters)) rosters[id] = { ...r, active: [...r.active], practice: [...r.practice], reserve: [...r.reserve] };
  if (d.kind === 'full') for (const id of d.pool) players[id] = { ...players[id]!, startup: null }; // until a team below took him
  const s: FranchiseState = { ...state, players, rosters };
  for (const t of state.league.teams) {
    const r = rosters[t.id]!, mine = picksOf(d, t.id);
    const rand = seeded(deriveSeed(state.seed, 'draft-jersey', d.year, t.id));
    const jerseys = new Set([...r.active, ...r.practice, ...r.reserve].map((id) => players[id]!.jersey));
    for (const pick of mine) {
      const p = players[pick.playerId]!;
      let jersey = p.jersey;
      if (jerseys.has(jersey)) jersey = pickJersey(rand, p.position, jerseys); else jerseys.add(jersey);
      players[pick.playerId] = { ...p, jersey, [d.kind === 'rookie' ? 'draft' : 'startup']: { year: d.year, round: pick.round, pick: pick.no, teamId: t.id } };
      if (d.kind === 'rookie' || r.active.length < fcfg.roster.activeMax) r.active.push(pick.playerId);
      else if (r.practice.length < fcfg.roster.practiceMax) r.practice.push(pick.playerId);
    }
    trim?.(s, t.id, r, d.usagePoints?.[t.id]);
    cutDown(s, r, cfg, fcfg, d.usagePoints?.[t.id], new Set(d.hold));
  }
  const depthCharts = { ...state.depthCharts };
  for (const t of state.league.teams) depthCharts[t.id] = autoDepthChart(s, t.id, gen);
  // Stored depth charts were made for the old rosters: drop them (each team derives its chart again).
  const extra = { ...state.extra, draft: null, ...(state.extra?.['depth'] ? { depth: { ...depthDataOf(state), teams: {} } } : {}) };
  return { ...s, depthCharts, clock: startClock(d.seasonYear, fcfg.calendar), extra };
}
