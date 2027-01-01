/**
 * Each team's own film, and the coaches slider (docs/decisions/new_learning.md). Classic pours every game into one
 * league-wide tape that all staffs study alike. Here a game's snaps are also kept by who was there (`Tape.own`): each
 * team's with the ball, and each team's without it, apart for every rulebook the season was played under. A staff
 * studies `teamTape`: the same kind of tape, each snap counted by whose it was.
 *
 * - **Own side:** always whole. An offense's own plays; a defense's own calls.
 * - **Other side of its own games:** by the slider up to 1 (`near`). What was run at its defense; what was called at its offense.
 * - **Everyone else's games:** nothing up to 1, then `far` = (G^(c-1) - 1) / (G - 1) of a snap, G the league's games over its own.
 * - **Games nobody filmed that way** (part of the season was on classic): whole for everyone, as classic has them (`unowned`).
 * - **Snaps under rules no longer in force:** a rule change's share of all that (`stale`), from the day it is made.
 *
 * How well a defense knows a play (`TeamStaff.seen`) is counted in its own snaps, not shared out over the league: 30
 * times faced is 30. Pure.
 */
import type { TeamId } from '../../franchise/types';
import { epRulesKey } from '../adapt/ep_table';
import { keepAt, sideOfDecision, type AdaptRates } from '../adapt/speed';
import type { TeamStaff } from '../adapt/staff';
import { withoutClock } from '../clock_presets';
import type { Tape, TapeLine } from '../match';
import type { LearningNow } from './state';
import { TRIAL_WEIGHT } from './trial_film';

/** Snaps and their EPA (summed, hundredths). */
export type OwnLine = [number, number];
/** The tape's kinds of lines a staff learns its calls from, by the tape's own keys. */
export const OWN_KINDS = ['plays', 'sits', 'carriers', 'matchups', 'defSits', 'decisions'] as const;
export type OwnKind = (typeof OWN_KINDS)[number];
export type HalfFilm = Record<OwnKind, Record<string, OwnLine>>;
export interface OwnFilm {
  /** Games on it, and against whom. */
  games: number; met: TeamId[];
  /** Its snaps with the ball, and without. */
  ball: HalfFilm; without: HalfFilm;
}
/** By the football played (`filmKey`), then by team. */
export type OwnTape = Record<string, Record<TeamId, OwnFilm>>;

export interface FilmConfig {
  /** A snap its next opponent has run this season, on how well a defense knows the play (1: as if faced). At every setting. */
  scouted: number;
  /** Film a play needs before a staff that sees only its own games may copy it (snaps, as the slider counts them). */
  copyProof: number;
}
export const DEFAULT_FILM: FilmConfig = { scouted: 1, copyProof: 6 };

const emptyHalf = (): HalfFilm => ({ plays: {}, sits: {}, carriers: {}, matchups: {}, defSits: {}, decisions: {} });

/** The football film is about: the rules and physics in force, their clock aside (a clock change makes no snap old: `sameFootball`, ../adapt/learn.ts; nor does a new engine version, which is not in it). */
export const filmKey = (engine: unknown): string => epRulesKey(withoutClock((engine ?? {}) as Parameters<typeof withoutClock>[0]) ?? {}, 'film');

// --- filming (../match.ts) --------------------------------------------------------------------------------------------

/** Films one game: `snap` puts a line on both teams' film, `ball` the team that had it. */
export interface OwnCamera { tape: OwnTape; snap: (ball: TeamId, kind: OwnKind, key: string, line: Readonly<TapeLine>) => void }
export function ownCamera(home: TeamId, away: TeamId, engine: unknown): OwnCamera {
  const film: Record<TeamId, OwnFilm> = {};
  for (const [t, met] of [[home, away], [away, home]] as const) film[t] = { games: 1, met: [met], ball: emptyHalf(), without: emptyHalf() };
  const put = (m: Record<string, OwnLine>, k: string, l: Readonly<TapeLine>): void => { const c = m[k]; m[k] = c ? [c[0] + l[0], c[1] + l[5]] : [l[0], l[5]]; };
  return { tape: { [filmKey(engine)]: film }, snap: (ball, kind, key, line) => { put(film[ball]!.ball[kind], key, line); put(film[ball === home ? away : home]!.without[kind], key, line); } };
}

function mergeHalf(a: HalfFilm, b: HalfFilm): HalfFilm {
  const out = emptyHalf();
  for (const kind of OWN_KINDS) {
    const to = (out[kind] = { ...a[kind] });
    for (const [k, l] of Object.entries(b[kind])) { const c = to[k]; to[k] = c ? [c[0] + l[0], c[1] + l[1]] : l; }
  }
  return out;
}

/** Two tapes' own film, added up (neither changed). */
export function mergeOwn(a: OwnTape = {}, b: OwnTape = {}): OwnTape {
  const out: OwnTape = { ...a };
  for (const [key, teams] of Object.entries(b)) {
    const to = (out[key] = { ...(out[key] ?? {}) });
    for (const [t, f] of Object.entries(teams)) { const c = to[t]; to[t] = c ? { games: c.games + f.games, met: [...new Set([...c.met, ...f.met])].sort(), ball: mergeHalf(c.ball, f.ball), without: mergeHalf(c.without, f.without) } : f; }
  }
  return out;
}

/** The film without who carried it and the decisions: what staffs take from a game a person played (../myseason/played.ts `filmOf`). */
export const callsOnly = (own: OwnTape): OwnTape => {
  const half = (h: HalfFilm): HalfFilm => ({ ...h, carriers: {}, decisions: {} });
  return Object.fromEntries(Object.entries(own).map(([key, teams]) => [key, Object.fromEntries(Object.entries(teams).map(([t, f]) => [t, { ...f, ball: half(f.ball), without: half(f.without) }]))]));
};

/** The film with nothing on it but one play's own line (how often each team ran it and faced it). */
export const onlyPlay = (own: OwnTape, pid: string): OwnTape => {
  const half = (h: HalfFilm): HalfFilm => ({ ...emptyHalf(), ...(h.plays[pid] ? { plays: { [pid]: h.plays[pid]! } } : {}) });
  return Object.fromEntries(Object.entries(own).map(([key, teams]) => [key, Object.fromEntries(Object.entries(teams).map(([t, f]) => [t, { ...f, ball: half(f.ball), without: half(f.without) }]))]));
};

// --- studying ---------------------------------------------------------------------------------------------------------

/** What the slider makes of a snap: of the other side of a team's own games, and of a game it wasn't in (`games`: the league's over its own). */
export function weightsAt(coaches: number, games: number): { near: number; far: number } {
  const over = Math.max(0, Math.min(1, coaches - 1));
  return { near: Math.max(0, Math.min(1, coaches)), far: over === 0 ? 0 : games > 1 ? (Math.pow(games, over) - 1) / (games - 1) : over };
}

/** A tape as one staff sees it: the league's, each line counted by whose snaps they were. */
export interface TeamTape extends Tape {
  /** What its offense makes of the calls, when that isn't what its defense does (under 1 on the slider: each counts its own side whole). */
  offenseCalls?: Pick<Tape, 'matchups' | 'defSits'>;
  /** Snaps of each play this season, as its defense knows them (`TeamStaff.seen`). */
  seen: Record<string, number>;
  /** Snaps of each play from games played on classic, which are everyone's (`unowned`). Absent: none. */
  shared?: Record<string, number>;
}

/** Everyone's snaps with the ball, added up: each snap once. Kept while the film is (it changes once a week). */
const leagues = new WeakMap<Record<TeamId, OwnFilm>, HalfFilm>();
function leagueOfFilm(teams: Record<TeamId, OwnFilm>): HalfFilm {
  let out = leagues.get(teams);
  if (!out) {
    out = emptyHalf();
    for (const f of Object.values(teams)) for (const kind of OWN_KINDS) for (const [k, l] of Object.entries(f.ball[kind])) { const c = out[kind][k]; if (c) { c[0] += l[0]; c[1] += l[1]; } else out[kind][k] = [l[0], l[1]]; }
    leagues.set(teams, out);
  }
  return out;
}

/** The season's film no team's own has: the games played on classic, when a league came to the new system part-way. Null: none. Kept like `leagues`. */
const rests = new WeakMap<Tape, Pick<Tape, OwnKind> | null>();
function unowned(film: Tape): Pick<Tape, OwnKind> | null {
  const had = rests.get(film);
  if (had !== undefined) return had;
  const parts = Object.values(film.own ?? {}).map(leagueOfFilm), snaps = (m: Readonly<Record<string, readonly number[]>>): number => Object.values(m).reduce((n, l) => n + l[0]!, 0);
  let out: Pick<Tape, OwnKind> | null = null;
  if (!parts.length) out = film;
  else if (snaps(film.plays) !== parts.reduce((n, p) => n + snaps(p.plays), 0)) {
    out = { plays: {}, sits: {}, carriers: {}, matchups: {}, defSits: {}, decisions: {} };
    for (const kind of OWN_KINDS) for (const [k, l] of Object.entries(film[kind] ?? {})) {
      const n = parts.reduce((x, p) => x - (p[kind][k]?.[0] ?? 0), l[0]);
      if (n > 0) out[kind]![k] = [n, 0, 0, 0, 0, parts.reduce((x, p) => x - (p[kind][k]?.[1] ?? 0), l[5])];
    }
  }
  rests.set(film, out);
  return out;
}

/** How much a rule change leaves of the film before it, by side (../adapt/speed.ts: a side that doesn't learn forgets nothing). */
export const staleAt = (keepOnRuleChange: number, rates: AdaptRates): AdaptRates => ({ offense: keepAt(keepOnRuleChange, rates.offense), defense: keepAt(keepOnRuleChange, rates.defense) });

/**
 * The season's film as `team`'s staff counts it. `stale`: what is left of film from other rules than the ones in force
 * (`now.filmKey`; not known: all of it is about these). The games its league tried itself out in (./trial.ts) are on it too:
 * what plays and calls came to in them, not as plays faced, so a new idea still surprises the first time it counts.
 */
export function teamTape(film: Tape, team: TeamId, now: LearningNow, stale: AdaptRates): TeamTape {
  const out: TeamTape = { ...film, plays: {}, sits: {}, carriers: {}, matchups: {}, defSits: {}, decisions: {}, seen: {} };
  const own = film.own ?? {}, parts = [...Object.entries(own).map(([k, t]) => [k, t, 1] as const), ...Object.entries(now.trial?.film ?? {}).map(([k, t]) => [k, t, TRIAL_WEIGHT] as const)];
  const { near, far } = weightsAt(now.config.coaches, gamesOver(film, team, (now.teams ?? 1)));
  const calls: Pick<Tape, 'matchups' | 'defSits'> | null = near < 1 ? { matchups: {}, defSits: {} } : null;
  const put = (m: Record<string, TapeLine>, lines: Readonly<Record<string, OwnLine>> | undefined, w: number): void => {
    if (!lines || !w) return;
    for (const k in lines) { const l = lines[k]!, c = m[k]; if (c) { c[0] += l[0] * w; c[5] += l[1] * w; } else m[k] = [l[0] * w, 0, 0, 0, 0, l[1] * w]; }
  };
  const count = (lines: Readonly<Record<string, OwnLine>> | undefined, w: number): void => { if (lines && w) for (const k in lines) out.seen[k] = (out.seen[k] ?? 0) + lines[k]![0] * w; };
  const byside = (lines: Readonly<Record<string, OwnLine>> | undefined, w: AdaptRates): void => {
    for (const [k, l] of Object.entries(lines ?? {})) put(out.decisions!, { [k]: l }, w[sideOfDecision(k)]);
  };
  for (const [i, [key, teams, each]] of parts.entries()) {
    const old = now.filmKey !== undefined && key !== now.filmKey, o = each * (old ? stale.offense : 1), d = each * (old ? stale.defense : 1), me = teams[team], all = far ? leagueOfFilm(teams) : undefined;
    // Everyone's games less its own: its own snaps come in at their own weight.
    const mine = 1 - far, other = near - far;
    for (const kind of ['plays', 'sits', 'carriers'] as const) { put(out[kind], all?.[kind], o * far); put(out[kind], me?.ball[kind], o * mine); put(out[kind], me?.without[kind], o * other); }
    for (const kind of ['matchups', 'defSits'] as const) {
      put(out[kind], all?.[kind], d * far); put(out[kind], me?.without[kind], d * mine); put(out[kind], me?.ball[kind], d * other);
      if (calls) { put(calls[kind], me?.ball[kind], o); put(calls[kind], me?.without[kind], o * near); }
    }
    byside(all?.decisions, { offense: o * far, defense: d * far });
    byside(me?.ball.decisions, { offense: o * mine, defense: d * other });
    byside(me?.without.decisions, { offense: o * other, defense: d * mine });
    // Knowing a play: every snap faced, its own offense's by the slider, and of everyone else's what a staff can take in (one team's share).
    if (i >= Object.keys(own).length) continue;
    const shared = far / Math.max(1, (now.teams ?? 1));
    count(me?.without.plays, d * (1 - shared)); count(me?.ball.plays, d * (near - shared)); count(all?.plays, d * shared);
  }
  const rest = unowned(film);
  if (rest) {
    const lines = (kind: OwnKind): Record<string, OwnLine> => Object.fromEntries(Object.entries(rest[kind] ?? {}).map(([k, l]) => [k, [l[0], l[5]]]));
    for (const kind of OWN_KINDS) put(out[kind]!, lines(kind), 1);
    if (calls) for (const kind of ['matchups', 'defSits'] as const) put(calls[kind], lines(kind), 1);
    count(lines('plays'), 1 / Math.max(1, (now.teams ?? 1)));
    out.shared = Object.fromEntries(Object.entries(rest.plays).map(([k, l]) => [k, l[0]]));
  }
  if (calls) out.offenseCalls = calls;
  return out;
}

/** Each play the next opponent has run this season (`scouted` a snap): watched before the game, at every setting. */
export function scoutedPlays(film: Tape, them: TeamId, now: LearningNow, stale: number, cfg: FilmConfig = DEFAULT_FILM): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [key, teams] of Object.entries(film.own ?? {})) for (const [k, l] of Object.entries(teams[them]?.ball.plays ?? {})) out[k] = (out[k] ?? 0) + l[0] * cfg.scouted * (now.filmKey !== undefined && key !== now.filmKey ? stale : 1);
  return out;
}

/** Does this staff study its own film (the new system, with this part on)? */
export const ownFilmOn = (staff: Pick<TeamStaff, 'learning'>): LearningNow | undefined => (staff.learning?.config.film.enabled ? staff.learning : undefined);

/** Snaps of each play a defense knows, in its own count: kept (`seen`), or for a staff that comes from classic its share of the league's. */
export function seenBefore(staff: Pick<TeamStaff, 'seen' | 'known' | 'beliefs'>, teams: number): Record<string, number> {
  if (staff.seen) return staff.seen;
  const out: Record<string, number> = {};
  for (const [k, n] of Object.entries(staff.known ?? {})) out[k] = n / Math.max(1, teams);
  if (!staff.known) for (const [k, b] of Object.entries(staff.beliefs)) if (!k.includes('@')) out[k] = b[0] / Math.max(1, teams);
  return out;
}

/** `a` with `b`'s counts added, `rate` each. */
export function plusSeen(a: Readonly<Record<string, number>>, b: Readonly<Record<string, number>>, rate = 1): Record<string, number> {
  const out = { ...a };
  if (rate) for (const [k, n] of Object.entries(b)) out[k] = (out[k] ?? 0) + n * rate;
  return out;
}

/** The league's games over a team's own this season (before it has played: half the teams). */
export function gamesOver(film: Tape, team: TeamId, teams: number): number {
  let mine = 0, sides = 0;
  for (const by of Object.values(film.own ?? {})) for (const [t, f] of Object.entries(by)) { sides += f.games; if (t === team) mine += f.games; }
  return mine ? sides / 2 / mine : teams / 2;
}

/** The film a play needs before a staff may copy it: a few snaps while it sees only its own games, classic's `proof` once it sees everyone's. */
export function copyProof(coaches: number, games: number, proof: number, cfg: FilmConfig = DEFAULT_FILM): number {
  return cfg.copyProof + weightsAt(coaches, games).far * Math.max(0, proof - cfg.copyProof);
}
/** The teams whose defenses' ways a staff has seen for itself this season; null: everyone's (past 1 on the slider, or a season played on classic). None at 0. */
export function metBy(film: Tape, team: TeamId, coaches: number): ReadonlySet<TeamId> | null {
  if (coaches > 1 || !film.own) return null;
  const out = new Set<TeamId>();
  if (coaches > 0) for (const teams of Object.values(film.own ?? {})) for (const t of teams[team]?.met ?? []) out.add(t);
  return out;
}
