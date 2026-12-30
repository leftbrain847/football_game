/**
 * Your word, and what teams are known for (J, 2026-12-29: who a man is "impacts decisions - not on field play. And the
 * user should be able to understand the impacts."). While a man's deal is ending you can promise him a job next season,
 * or that you won't trade or cut him. A promise is worth something to him now, by how often your word has held; it is
 * settled by what happened, never by a feeling; and it is remembered for `memoryYears`, by him most. A team is known
 * for the promises it kept and broke and for the men it moved on from with time left on their deals, counted the same
 * way for every team. It shows in what men ask, to stay (stay.ts) and to sign, and in who won't sign at all.
 *
 * Kept in `extra.word`, written only once a promise is made. Pure. Nothing here touches a snap or a rating. Off (as
 * shipped) nothing calls it. docs/decisions/your_word.md.
 */
import { playerCareer } from '../../franchise/career/record';
import { lastYearOf } from '../../franchise/contracts';
import { canPlaySlot, DEPTH_SLOT_SPECS, DEPTH_SLOTS, type DepthSlot } from '../../franchise/depth';
import { pinOf, pinPlayer, pinsOf, unpinPlayer } from '../../franchise/pins';
import type { FranchiseState, PlayerId, TeamId } from '../../franchise/types';
import type { LeagueSeason } from '../season';
import { unpackTx, type Ledger } from '../transactions';
import { withCharts } from '../usage/inseason';
import { DEFAULT_STAY_CONFIG, startersOf, type StayConfig, type StayWord } from './stay';

export interface WordConfig {
  /** The one switch. It also needs men to have a say when their deals end (`StayConfig.enabled`): that is where a promise counts. */
  enabled: boolean;
  /** The most promises a team can make in a year. */
  maxPerYear: number;
  /** Promised a job: kept when he was first in a spot for this share of the weeks he was healthy. */
  startShare: number;
  /** Healthy for fewer weeks than this: nobody can say, and it counts for nothing. */
  minWeeks: number;
  /**
   * How much of a promise a man believes: kept ÷ made, counted as if a team had already kept `priorKept` and broken
   * `priorBroken`. A team with no history is believed three times in four.
   */
  priorKept: number;
  priorBroken: number;
  /** Percent of his price he takes off for being safe from a trade or a cut, at a loyalty of 100 and fully believed. */
  safePoints: number;
  /** Percent of his price for each promise broken to him, and off it for each kept. */
  himBroken: number;
  himKept: number;
  /** What everyone else makes of it: percent for each promise broken to another man, and off for each kept. */
  nameBroken: number;
  nameKept: number;
  /** Percent for each man moved on from with time left on his deal, over the league's average team (under it: off). */
  nameCut: number;
  /** The most a team's name adds or takes off. */
  nameMost: number;
  /** Summers everyone remembers a promise for, from the one it is settled in. The man himself remembers at least until his next deal. */
  memoryYears: number;
}

export const DEFAULT_WORD_CONFIG: WordConfig = {
  enabled: false,
  maxPerYear: 3, startShare: 0.75, minWeeks: 4,
  priorKept: 3, priorBroken: 1,
  safePoints: 6,
  himBroken: 10, himKept: 4,
  nameBroken: 2, nameKept: 0.5, nameCut: 0.5, nameMost: 6,
  memoryYears: 3,
};

/** The promise rules a league runs under; null with either switch off (a promise counts where a man has a say). */
export function wordRules(cfg: { stay?: StayConfig; word?: WordConfig }): WordConfig | null {
  const W = cfg.word ?? DEFAULT_WORD_CONFIG;
  return W.enabled && (cfg.stay ?? DEFAULT_STAY_CONFIG).enabled ? W : null;
}

/** `start`: he'll start next season. `safe`: he won't be traded or cut before next season is over. */
export const PROMISE_KINDS = ['start', 'safe'] as const;
export type PromiseKind = (typeof PROMISE_KINDS)[number];
/** `given`: he hasn't signed yet. `open`: he signed, the season decides. `unsettled`: he was hurt too long to say. */
export type PromiseState = 'given' | 'open' | 'kept' | 'broken' | 'unsettled';

export interface Vow {
  player: PlayerId;
  team: TeamId;
  kind: PromiseKind;
  /** The season it is for: the one after it was made. */
  season: number;
  state: PromiseState;
  /** A job, once settled: weeks he was first in a spot, of the weeks he was healthy. */
  weeks?: [started: number, healthy: number];
  /** Broken because he was gone. */
  gone?: 'traded' | 'cut';
  /** The spot this promise pinned him first in; the pin goes when the season is over, unless the person has moved it. */
  pin?: DepthSlot;
}

const KEY = 'word';
const isVow = (v: unknown): v is Vow => { const x = v as Vow | null; return typeof x === 'object' && x !== null && typeof x.player === 'string' && typeof x.team === 'string' && typeof x.season === 'number' && (x.kind === 'start' || x.kind === 'safe') && typeof x.state === 'string'; };

/** Every promise still remembered, oldest first. */
export function vowsOf(state: FranchiseState): Vow[] {
  const w = state.extra?.[KEY] as { vows?: unknown } | undefined;
  return Array.isArray(w?.vows) ? w.vows.filter(isVow) : [];
}

/** The franchise with these promises (none: as if there had never been any). */
export function withVows(state: FranchiseState, vows: readonly Vow[]): FranchiseState {
  const extra = { ...state.extra };
  if (vows.length) extra[KEY] = { vows: [...vows] };
  else delete extra[KEY];
  return { ...state, extra };
}

const onTeam = (state: FranchiseState, team: TeamId, id: PlayerId): boolean => { const r = state.rosters[team]; return !!r && (r.active.includes(id) || r.practice.includes(id) || r.reserve.includes(id)); };
const settled = (v: Vow): boolean => v.state === 'kept' || v.state === 'broken' || v.state === 'unsettled';

// ---- making one ----

/** The spots that are a position's own. */
const ownSlots = (pos: string): DepthSlot[] => DEPTH_SLOTS.filter((d) => eligibility(d, pos) === 0 && d !== 'KR' && d !== 'PR');
/** The spot a promise pinned him in is still his by that pin. */
const holdsPin = (state: FranchiseState, v: Vow): boolean => { const at = pinOf(state, v.team, v.player); return !!v.pin && at?.slot === v.pin && at.index === 0; };
/** Spots where a man is locked first. */
const lockedFirst = (state: FranchiseState, team: TeamId, but?: PlayerId): Set<string> => new Set(pinsOf(state, team).filter((p) => p.index === 0 && p.id !== but).map((p) => p.slot));

/**
 * Why a team can't promise him this now; null when it can. `dealGoesOn`: his deal does not end after this season.
 * `noSpot`: every spot at his position is locked for another man, or promised to one.
 */
export type NoPromise = 'notHere' | 'dealGoesOn' | 'already' | 'tooMany' | 'noSpot';
export function whyNot(state: FranchiseState, team: TeamId, id: PlayerId, kind: PromiseKind, cfg: WordConfig = DEFAULT_WORD_CONFIG): NoPromise | null {
  const year = state.clock.year, c = state.players[id]?.contract, mine = vowsOf(state).filter((v) => v.team === team && v.season === year + 1 && onTeam(state, team, v.player));
  if (!onTeam(state, team, id)) return 'notHere';
  if (c && lastYearOf(c) > year) return 'dealGoesOn';
  if (mine.some((v) => v.player === id && v.kind === kind)) return 'already';
  if (mine.length >= cfg.maxPerYear) return 'tooMany';
  if (kind === 'safe') return null;
  const pos = state.players[id]!.position, locked = lockedFirst(state, team, id);
  // A spot held for a promise that ends with this season will be free again.
  for (const v of vowsOf(state)) if (v.team === team && v.pin && v.season <= year && holdsPin(state, v)) locked.delete(v.pin);
  const free = ownSlots(pos).filter((d) => !locked.has(d)).length, promised = mine.filter((v) => v.kind === 'start' && state.players[v.player]?.position === pos).length;
  return promised >= free ? 'noSpot' : null;
}

export function promise(state: FranchiseState, team: TeamId, id: PlayerId, kind: PromiseKind, cfg: WordConfig = DEFAULT_WORD_CONFIG): FranchiseState {
  return whyNot(state, team, id, kind, cfg) ? state : withVows(state, [...vowsOf(state), { player: id, team, kind, season: state.clock.year + 1, state: 'given' }]);
}

/** Taken back before he has signed on the strength of it: it bought nothing, so it costs nothing. */
export const takeBack = (state: FranchiseState, team: TeamId, id: PlayerId, kind: PromiseKind): FranchiseState =>
  withVows(state, vowsOf(state).filter((v) => !(v.state === 'given' && v.team === team && v.player === id && v.kind === kind)));

// ---- keeping count ----

/** Weeks each man promised a job was first in a spot, and weeks he was healthy for his team's game (`LeagueSeason.word`). */
export type StartWeeks = Record<PlayerId, [started: number, healthy: number]>;

const openStarts = (state: FranchiseState): Vow[] => vowsOf(state).filter((v) => v.kind === 'start' && v.state === 'open' && v.season === state.clock.year);

/** Is there anyone to count weeks for this season? */
export const countsWeeks = (state: FranchiseState): boolean => openStarts(state).length > 0;

/** The season with its newest finished week counted, on the charts that week was played with. A bye or a week he was hurt is no week. */
export function countWeek(state: FranchiseState, s: LeagueSeason): LeagueSeason {
  const first = startersOf(withCharts(state, s.charts)).any, out = new Set(s.out?.[s.week - 1] ?? []), word: StartWeeks = { ...s.word };
  const played = new Set(s.games.filter((g) => g.week === s.week).flatMap((g) => [g.home, g.away]));
  for (const v of openStarts(state)) {
    if (!played.has(v.team) || out.has(v.player) || !onTeam(state, v.team, v.player)) continue;
    const [a, b] = word[v.player] ?? [0, 0];
    word[v.player] = [a + Number(first.has(v.player)), b + 1];
  }
  return { ...s, word };
}

/** How a promise stands on the facts so far: what it would settle as today, or that it already is broken. One he never signed on is nothing yet. */
export function standing(state: FranchiseState, v: Vow, weeks: StartWeeks = {}, cfg: WordConfig = DEFAULT_WORD_CONFIG): Vow {
  if (settled(v) || v.state === 'given') return v;
  const back = playerCareer(state, v.player).m.some((m) => m.k === 'traded' && m.y === v.season && m.from === v.team);
  if (back || !onTeam(state, v.team, v.player)) {
    const elsewhere = Object.keys(state.rosters).some((t) => t !== v.team && onTeam(state, t, v.player));
    return { ...v, state: 'broken', gone: back || elsewhere ? 'traded' : 'cut' };
  }
  if (v.kind === 'safe') return { ...v, state: 'kept' };
  const w = weeks[v.player] ?? [0, 0];
  return { ...v, weeks: [...w], state: w[1] < cfg.minWeeks ? 'unsettled' : w[0] / w[1] >= cfg.startShare ? 'kept' : 'broken' };
}

/** Everyone still remembers it. */
const lately = (v: Vow, season: number, cfg: WordConfig): boolean => v.season > season - cfg.memoryYears;
/** He is still on the deal he had then, wherever he plays: he has not had his say since, so he remembers. */
const waiting = (state: FranchiseState, v: Vow): boolean => (state.players[v.player]?.contract?.startYear ?? Infinity) <= v.season;

/** The season is over: what was promised for it is settled, spots held for it are let go, and what is too old is forgotten. */
export function settleVows(state: FranchiseState, season: Pick<LeagueSeason, 'year' | 'word'>, cfg: WordConfig = DEFAULT_WORD_CONFIG): FranchiseState {
  const vows = vowsOf(state);
  if (!vows.length) return state;
  let s = state;
  const out = vows.map((v) => {
    if (v.season > season.year) return v;
    const { pin, ...now } = standing(state, v, season.word, cfg);
    if (pin && holdsPin(s, v)) s = unpinPlayer(s, v.team, v.player);
    return now;
  });
  return withVows(s, out.filter((v) => lately(v, season.year, cfg) || waiting(state, v)));
}

/** The franchise as its promises stand: once a champion is crowned the season has decided them, though the summer hasn't run. */
export const asSettled = (state: FranchiseState, season: Pick<LeagueSeason, 'year' | 'word' | 'champion'>, cfg: WordConfig = DEFAULT_WORD_CONFIG): FranchiseState =>
  (season.champion ? settleVows(state, season, cfg) : state);

/** Does everyone still remember it, or only the man himself? */
export const everyoneRemembers = (v: Vow, season: number, cfg: WordConfig = DEFAULT_WORD_CONFIG): boolean => lately(v, season, cfg);

/** The promises worth telling a team about: those that still count with someone, and those to men still here to sign. */
export const vowsToTell = (state: FranchiseState, team: TeamId, season: number, cfg: WordConfig = DEFAULT_WORD_CONFIG): Vow[] =>
  vowsOf(state).filter((v) => v.team === team && (v.state === 'given' ? onTeam(state, team, v.player) : lately(v, season, cfg) || waiting(state, v)));

/** After the summer's re-signings: a promise to a man who signed is on; one to a man who didn't came to nothing. */
export const vowsAfterSigning = (state: FranchiseState): FranchiseState =>
  (vowsOf(state).some((v) => v.state === 'given') ? withVows(state, vowsOf(state).flatMap((v) => (v.state !== 'given' ? [v] : onTeam(state, v.team, v.player) ? [{ ...v, state: 'open' as const }] : []))) : state);

/** Men a team gave its word to for this season: its own staff neither trades nor cuts them. */
export const heldMen = (state: FranchiseState): Set<PlayerId> => new Set(vowsOf(state).filter((v) => v.state === 'open' && v.season === state.clock.year).map((v) => v.player));

/** Each man promised a job, locked first in the spot he is closest to on his team's chart. The caller builds the charts again. */
export function holdSpots(state: FranchiseState): FranchiseState {
  let s = state;
  const pinned = new Map<PlayerId, DepthSlot>();
  for (const v of openStarts(state)) {
    const p = s.players[v.player];
    // A man the person has locked somewhere stays as the person has it.
    if (!p || !s.rosters[v.team]?.active.includes(v.player) || pinOf(s, v.team, v.player)) continue;
    const slots = s.depthCharts[v.team]?.slots, held = lockedFirst(s, v.team);
    const place = (d: DepthSlot): number => { const i = slots?.[d]?.indexOf(v.player) ?? -1; return i >= 0 ? i : canPlaySlot(d, p.position) ? 50 : Infinity; };
    const spot = DEPTH_SLOTS.filter((d) => d !== 'KR' && d !== 'PR' && !held.has(d) && place(d) < Infinity).sort((a, b) => place(a) - place(b) || eligibility(a, p.position) - eligibility(b, p.position) || DEPTH_SLOTS.indexOf(a) - DEPTH_SLOTS.indexOf(b))[0];
    if (!spot) continue;
    s = pinPlayer(s, v.team, v.player, spot, 0);
    pinned.set(v.player, spot);
  }
  if (!pinned.size) return state;
  return withVows(s, vowsOf(s).map((v) => (v.kind === 'start' && v.state === 'open' && pinned.has(v.player) ? { ...v, pin: pinned.get(v.player)! } : v)));
}

/** How natural a slot is for a position (0: it is that position's own). */
const eligibility = (d: DepthSlot, pos: string): number => (DEPTH_SLOT_SPECS[d].eligible as readonly string[]).indexOf(pos);

// ---- what it is worth ----

/** What a team is known for: the counts, and what they come to for a man it never promised anything. */
export interface TeamName {
  kept: number;
  broken: number;
  /** Men moved on from with time left on their deals, and the average team's count over the same years. */
  cut: number;
  usual: number;
}

export interface WordSource {
  /** With the promises as they now stand (settled first, once a season is over). */
  franchise: FranchiseState;
  ledger?: Ledger;
  /** The season just played, or being played. */
  season: number;
}

/** Every team's name, by the same count. */
export function teamNames(src: WordSource, cfg: WordConfig = DEFAULT_WORD_CONFIG): Record<TeamId, TeamName> {
  const teams = src.franchise.league.teams.map((t) => t.id), from = src.season - cfg.memoryYears + 1;
  const out: Record<TeamId, TeamName> = Object.fromEntries(teams.map((t) => [t, { kept: 0, broken: 0, cut: 0, usual: 0 }]));
  const moved = (t: TeamId | null | undefined): void => { if (t && out[t]) out[t].cut++; };
  for (const s of src.ledger?.tx ?? []) {
    if (s.year < from || s.year > src.season) continue;
    // A cut that owes money is a deal broken off; a man on the last of a deal that guarantees nothing was let go for free.
    for (const r of s.rows) { const m = unpackTx(s.year, r); if (m.kind === 'trade' || (m.kind === 'release' && m.dead)) moved(m.from); }
  }
  // A trade the person made is in his career, not among the league's moves.
  for (const id of Object.keys(src.franchise.players)) for (const m of playerCareer(src.franchise, id).m) if (m.k === 'traded' && m.y >= from && m.y <= src.season) moved(m.from);
  const usual = teams.reduce((a, t) => a + out[t]!.cut, 0) / Math.max(1, teams.length);
  for (const t of teams) out[t]!.usual = usual;
  for (const v of remembered(src, cfg)) if (out[v.team] && lately(v, src.season, cfg)) { if (v.state === 'kept') out[v.team]!.kept++; else out[v.team]!.broken++; }
  return out;
}

/** Promises kept or broken that he, or everyone, still remembers, one broken today by a trade or a cut included. */
const remembered = (src: WordSource, cfg: WordConfig): Vow[] =>
  vowsOf(src.franchise).filter((v) => lately(v, src.season, cfg) || waiting(src.franchise, v)).map((v) => (onTeam(src.franchise, v.team, v.player) ? v : standing(src.franchise, v, {}, cfg))).filter((v) => v.state === 'kept' || v.state === 'broken');

/** The share of a promise from this team a man believes. */
export const belief = (n: Pick<TeamName, 'kept' | 'broken'>, cfg: WordConfig = DEFAULT_WORD_CONFIG): number => (cfg.priorKept + n.kept) / (cfg.priorKept + cfg.priorBroken + n.kept + n.broken);

/** What a team's name does to a price, in percent. */
export const namePoints = (n: TeamName, cfg: WordConfig = DEFAULT_WORD_CONFIG): number =>
  Math.min(cfg.nameMost, Math.max(-cfg.nameMost, cfg.nameBroken * n.broken - cfg.nameKept * n.kept + cfg.nameCut * (n.cut - n.usual)));

/** What promises a man was given by this team do to his price, in percent. */
export const himPoints = (kept: number, broken: number, cfg: WordConfig = DEFAULT_WORD_CONFIG): number => cfg.himBroken * broken - cfg.himKept * kept;

/** What one team's word means to one man: the promises it broke or kept to him, its name with everyone else, and what he is being promised now. */
export interface WordRead {
  him: { kept: number; broken: number };
  /** Every promise of the team's that everyone still remembers, his included: what `belief` counts. */
  lately: { kept: number; broken: number };
  name: TeamName;
  belief: number;
  promised: PromiseKind[];
  /** The same as shares of his price, for stay.ts. */
  stay: StayWord;
}

/** Reads any man's word from any team; `also` is a promise not made yet, to see what it would do. */
export function wordReader(src: WordSource, cfg: WordConfig = DEFAULT_WORD_CONFIG): (id: PlayerId, team: TeamId, also?: readonly PromiseKind[]) => WordRead {
  const names = teamNames(src, cfg), past = remembered(src, cfg), given = vowsOf(src.franchise).filter((v) => v.state === 'given');
  const none: TeamName = { kept: 0, broken: 0, cut: 0, usual: 0 };
  return (id, team, also = []) => {
    const own = past.filter((v) => v.player === id && v.team === team), kept = own.filter((v) => v.state === 'kept').length, broken = own.length - kept;
    const all = names[team] ?? none, heard = own.filter((v) => lately(v, src.season, cfg)), name = { ...all, kept: all.kept - heard.filter((v) => v.state === 'kept').length, broken: all.broken - heard.filter((v) => v.state === 'broken').length }, b = belief(all, cfg);
    const promised = [...new Set([...given.filter((v) => v.player === id && v.team === team).map((v) => v.kind), ...also])];
    return {
      him: { kept, broken }, lately: { kept: all.kept, broken: all.broken }, name, belief: b, promised,
      stay: { start: promised.includes('start') ? b : 0, safe: promised.includes('safe') ? b * cfg.safePoints : 0, him: himPoints(kept, broken, cfg), name: namePoints(name, cfg) },
    };
  };
}

/** Free agency: what a man asks of a team over the market (percent), and whether he will sign with it at all. */
export interface WordTerms { points: (team: TeamId, id: PlayerId) => number; refuses: (team: TeamId, id: PlayerId) => boolean }
export function wordTerms(src: WordSource, cfg: WordConfig = DEFAULT_WORD_CONFIG): WordTerms {
  const read = wordReader(src, cfg), names = teamNames(src, cfg), own = new Set(vowsOf(src.franchise).map((v) => `${v.team}|${v.player}`));
  const by = Object.fromEntries(Object.entries(names).map(([t, n]) => [t, namePoints(n, cfg)]));
  return {
    points: (t, id) => { if (!own.has(`${t}|${id}`)) return by[t] ?? 0; const w = read(id, t).stay; return w.him + w.name; },
    refuses: (t, id) => own.has(`${t}|${id}`) && read(id, t).him.broken > 0,
  };
}
