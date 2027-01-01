/**
 * The offseason of an adaptive league: every staff re-reads the rulebook, studies the season's film (all of it public,
 * every snap real), gets better at what it ran, copies what it has seen work (if its players fit the play and it has
 * the proof), and invents: it recombines and mutates its own plays and tries each idea in a small, noisy practice test
 * (real engine snaps against its own defense). Most ideas fail. Survivors get a name and a history. Plays nobody runs
 * any more die. Pure and seeded.
 */
import {
  DEFAULT_GAME_CONFIG,
  callDefense,
  deepMerge,
  defenseLayer,
  resolveConfig,
  startSeries,
  type DeepPartial,
  type GameConfig,
  type PlaySetup,
  type ResolvedConfig,
} from '../../../engine/src';
import { lineupFor, matchLineups, withPersonnel } from '../../franchise';
import { overall } from '../../franchise/player';
import { deriveSeed } from '../../franchise/seeds';
import { hashNormal, hashUnit } from '../../franchise/trade';
import type { FranchiseState, TeamId } from '../../franchise/types';
import { seeded } from '../../teams';
import { withoutClock } from '../clock_presets';
import { DEFAULT_LEAGUE_SIM_CONFIG, type GameSimConfig } from '../config';
import { type Tape, type TapeLine } from '../match';
import { DEFAULT_PREFS_CONFIG, type PrefsConfig } from './prefs';
import { refitWp, type WpModel } from './wp';
import { conversionsOf } from './decisions';
import { DEFAULT_EPA_CONFIG, refitEp, type EpaConfig, type EpModel } from './epa';
import { DEFAULT_ONE_EP, epRulesKey } from './ep_table';
import { repEpa } from './practice_rep';
import { DEFAULT_MUTATE_CONFIG, ideaFrom, type MutateConfig } from './mutate';
import { playName } from './names';
import { programLegal } from './legality/view';
import { baseBook, callInputs, carrierIdOf, compileProgram, motionsOf, type PlayProgram } from './program';
import { defenseBookOf, defenseOffseason, type DefenseBook, type DefenseLore } from './defense_book';
import { DEFAULT_DEFENSE_IDEAS } from './defense_ideas';
import { baseLore, evolveDefenses, facedPlays, forgetOthers, type FacedPlay } from './defense_evo';
import { defensesSeen, evoIn, playsFaced } from '../learning/defenses';
import { tryoutSummer, type StaffTries } from '../learning/tryouts';
import { learnDefenses } from './defense_learn';
import { DEFAULT_LANDING_CONFIG, hitSpots } from './landing';
import { DEFAULT_SCHEME_CONFIG, type SchemeConfig } from './scheme';
import { NORMAL_RATES, keepAt, ratesOf, sideOfDecision, type AdaptRates } from './speed';
import { fadedMix } from '../learning/fade';
import { DEFAULT_FILM, copyProof, gamesOver, metBy, ownFilmOn, plusSeen, scoutedPlays, seenBefore, staleAt, teamTape, type TeamTape } from '../learning/film';
import { putRight } from '../learning/trial_film';
import { inventNew } from '../learning/practice';
import { withLearning, withoutLearning, type LearningNow } from '../learning/state';
import { DEFAULT_CALLER_CONFIG, DEFAULT_WATCHED, withWatched, bookMean, scoreOf, type Belief, type BookEntry, type CallerConfig, type Style, type TeamStaff, type WatchedConfig } from './staff';

export interface AdaptConfig {
  /** Share of last year's beliefs kept before this season's film is added (old film fades). */
  keep: number;
  /** Share kept when the rulebook changed (old film says little about the new game). */
  keepOnRuleChange: number;
  /** Beliefs with less film than this (snaps, after fading) are forgotten. */
  forgetSnaps: number;
  /** In season, each week's league film is added to what a staff knows, at this weight (0 = staffs learn only between seasons). */
  inSeasonFilm: number;
  /** Decimal places kept in stored film: snaps and EPA sums. */
  round: { snaps: number; epa: number };
  /** A dead play is struck from the lore after this many seasons unless it was ever in this many books. */
  lore: { forgetAfter: number; notableTeams: number };
  /** A staff counts its own snaps this many times (it knows its own plays best). */
  ownWeight: number;
  /** Film study is noisy: each staff misreads a play's EPA per snap by about this much / √(snaps/100). */
  filmSd: number;
  mastery: {
    /** Gain a season just from practice, plus `perShare` × the play's share of the team's snaps. */
    practice: number; perShare: number;
    /** Mastery a copied play and an invented play start at. */
    copied: number; invented: number;
  };
  copy: {
    /** League film a play needs before anyone copies it: this share of the season's snaps (at least `minProof`). */
    proofShare: number;
    minProof: number;
    /** It must beat the staff's own median play of its kind by this much (EPA per snap). */
    margin: number;
    /**
     * Most plays a staff copies in one offseason. A copycat past 1 (only the sandbox sets one) copies up to that many
     * times this, and needs that much less film to believe a play.
     */
    max: number;
    /** A deep pass needs top receivers at least this close (speed points) to the league's median to fit. */
    speedFit: number;
  };
  invent: {
    /** Ideas a staff with curiosity 1 tries in an offseason. */
    maxIdeas: number;
    /**
     * The most ideas one staff practices in an offseason, whatever its curiosity (the sandbox can set curiosity far past
     * 1): each costs practice snaps, so this keeps a season's sim time bounded. Never reached at today's curiosity.
     */
    maxTried: number;
    /** Extra ideas (multiplier) in the offseason after a rule change. */
    ruleChangeBoost: number;
    /** Practice snaps per idea (and for the yardstick play it's paired with). */
    snaps: number;
    /** An idea is kept when its practice EPA per snap beats the yardstick's by this much. */
    keepMargin: number;
    /**
     * The quick cut (J, 2026-12-06: "I don't want to cut innovation but would love to speed up sims"): every idea first
     * runs the first `snaps` of its practice; one whose EPA per snap there falls more than `margin` short of the keep bar
     * (the yardstick + `keepMargin`) is dropped, and only the rest run the remaining practice snaps. The screen's snaps
     * are the full practice's first ones (same seeds, same situations, the sum carried on), so an idea that passes the
     * screen gets exactly the score full practice gives it. `snaps` 0 (or at least `invent.snaps`) turns it off.
     */
    screen: { snaps: number; margin: number };
  };
  book: {
    /**
     * Most plays a staff keeps; the worst by the same film scores it calls them by (`scoreOf`) go first, runs and
     * passes alike. The only floor: the last `keepKind` plays of a kind are never dropped, because the chooser's
     * exploration floor can only explore what is in the book (a league that stopped passing must keep a pass to find
     * passing again when the rules change back).
     */
    max: number;
    keepKind: number;
  };
  /** Staff leanings drawn per team (uniform ranges). */
  style: { runLeanSd: number; trust: [number, number]; curiosity: [number, number]; copycat: [number, number] };
  caller: CallerConfig;
  /** How defensive schemes grow each offseason (`scheme.ts`). */
  scheme: SchemeConfig;
  mutate: MutateConfig;
  epa: EpaConfig;
  prefs: PrefsConfig;
}

export const DEFAULT_ADAPT_CONFIG: AdaptConfig = {
  keep: 0.5,
  keepOnRuleChange: 0.15,
  forgetSnaps: 3,
  round: { snaps: 1, epa: 2 },
  inSeasonFilm: 1,
  lore: { forgetAfter: 3, notableTeams: 3 },
  ownWeight: 2,
  filmSd: 0.1,
  mastery: { practice: 0.15, perShare: 1.5, copied: 0.35, invented: 0.5 },
  copy: { proofShare: 0.002, minProof: 15, margin: 0.05, max: 2, speedFit: 4 },
  invent: { maxIdeas: 4, maxTried: 24, ruleChangeBoost: 2, snaps: 32, keepMargin: 0.1, screen: { snaps: 12, margin: 0.5 } },
  book: { max: 20, keepKind: 2 },
  style: { runLeanSd: 0.06, trust: [0.5, 2], curiosity: [0.2, 1], copycat: [0.2, 0.9] },
  caller: DEFAULT_CALLER_CONFIG,
  scheme: DEFAULT_SCHEME_CONFIG,
  mutate: DEFAULT_MUTATE_CONFIG,
  epa: DEFAULT_EPA_CONFIG,
  prefs: DEFAULT_PREFS_CONFIG,
};

/** A play's life in the league: who drew it up, when, how far it spread, and when the last team dropped it. */
export interface PlayLore {
  program: PlayProgram;
  by: TeamId | null;
  /** The program it grew from (`BookEntry.parent`); absent for an original. */
  parent?: string;
  /** Drawn up by the user (the original stays the user's, whoever runs it). */
  user?: true;
  born: number;
  died: number | null;
  /** Teams with it in their book now, and the most ever. */
  teams: number;
  peakTeams: number;
  /** League snaps run with it, all time. */
  snaps: number;
}

export interface AdaptState {
  staffs: Record<TeamId, TeamStaff>;
  lore: Record<string, PlayLore>;
  /** Each team's play mix last season (public film: what a defense prepares for). */
  mix: Record<TeamId, Record<string, number>>;
  /** Expected points as the league's film has shown them (refit every offseason). */
  ep: EpModel;
  /**
   * Win probability as the league's film has shown it (./wp.ts: refit every offseason from `Tape.wp`, fourth-down
   * conversions from `Tape.decisions`). Absent until the first offseason; fourth down is valued on EPA until it's ready.
   */
  wp?: WpModel;
  /** The defense designs in the league and their lives (./defense_book.ts). Absent until one is given. */
  defenses?: DefenseBook;
  /** Rules the staffs last studied (a change resets what they know, the clock alone aside: `sameFootball`). */
  rulesKey: string;
  /** One expected-points source (./ep_table.ts): the game `ep`'s film is about (`epRulesKey`). Absent: never kept with it on. */
  epKey?: string;
}

/** A staff's mutation size (the sandbox's coaches): more edits per idea and bigger bends (at least one edit). */
const scaledMutate = (m: MutateConfig, k: number): MutateConfig => ({ ...m, maxEdits: Math.max(1, Math.round(m.maxEdits * k)), bendYds: m.bendYds * k });

const between = (seed: number, [lo, hi]: [number, number], ...labels: (string | number)[]): number => lo + (hi - lo) * hashUnit(seed, ...labels);

/** The style the league gives a staff when it starts (a stable seeded draw). */
export function leagueStyle(seed: number, team: TeamId, cfg: AdaptConfig = DEFAULT_ADAPT_CONFIG): Style {
  const style: Style = {
    runLean: hashNormal(seed, 'style-run', team) * cfg.style.runLeanSd,
    trust: between(seed, cfg.style.trust, 'style-trust', team),
    curiosity: between(seed, cfg.style.curiosity, 'style-curiosity', team),
    copycat: between(seed, cfg.style.copycat, 'style-copy', team),
  };
  const schemes = Object.keys(cfg.caller.schemes).sort();
  if (schemes.length) style.scheme = schemes[Math.floor(hashUnit(seed, 'style-scheme', team) * schemes.length) % schemes.length]!;
  return style;
}

export function newAdaptState(state: FranchiseState, cfg: AdaptConfig = DEFAULT_ADAPT_CONFIG): AdaptState {
  const year = state.clock.year, book = baseBook(), staffs: Record<TeamId, TeamStaff> = {}, lore: Record<string, PlayLore> = {};
  for (const t of state.league.teams) {
    const style = leagueStyle(state.seed, t.id, cfg);
    staffs[t.id] = { teamId: t.id, style, book: book.map((program) => ({ program, mastery: 1, since: year, origin: 'base' })), beliefs: {}, defense: {} };
  }
  for (const p of book) lore[p.id] = { program: p, by: null, born: year, died: null, teams: state.league.teams.length, peakTeams: state.league.teams.length, snaps: 0 };
  return { staffs, lore, mix: {}, ep: {}, rulesKey: '{}' };
}

const fade = (b: readonly number[], k: number): number[] => b.map((x) => x * k);
const add = (a: readonly number[], b: readonly number[], w = 1): number[] => a.map((x, i) => x + (b[i] ?? 0) * w);

/** Snaps of each play a staff's defense has on film before its two sides learned at different speeds: the plays' own film. */
const snapsKnown = (staff: Pick<TeamStaff, 'beliefs' | 'known'>): Record<string, number> =>
  staff.known ?? Object.fromEntries(Object.entries(staff.beliefs).filter(([k]) => !k.includes('@')).map(([k, b]) => [k, b[0]]));

/**
 * A staff studies the film: old beliefs fade, the season's snaps are added (its own count double), read with a little noise.
 * `rates` (./speed.ts): how fast each side learns. What its offense makes of plays, carriers and its own decisions goes
 * at the offense's, what its calls allowed, its packages and how well it knows a play (`TeamStaff.known`) at the defense's.
 */
export function studyFilm(seed: number, year: number, staff: TeamStaff, tape: Tape, keepAll: number, cfg: AdaptConfig = DEFAULT_ADAPT_CONFIG, rates: AdaptRates = NORMAL_RATES): TeamStaff {
  const now = ownFilmOn(staff);
  if (!now) {
    const out = watchedAfter(studiedFilm(seed, year, staff, tape, keepAll, cfg, rates), tape, keepAll, cfg, rates);
    // The new system's memory while classic makes the calls: the season's film is everyone's, so it knows its plays by one team's share.
    return staff.seen && rates.defense ? { ...out, seen: seenAfter(staff.seen, Object.fromEntries(Object.entries(tape.plays).map(([pid, l]) => [pid, l[0] / Math.max(1, Object.keys(tape.teams).length)])), keepAll, cfg, rates.defense) } : out;
  }
  // The new system: this staff's own film (../learning/film.ts), every snap counted by whose it was, none twice.
  const mine = teamTape(tape, staff.teamId, now, staleAt(cfg.keepOnRuleChange, rates)), was = seenBefore(staff, (now.teams ?? 1));
  const seen = rates.defense ? seenAfter(was, mine.seen, keepAll, cfg, rates.defense) : was;
  return { ...watchedAfter(studiedFilm(seed, year, putRight(staff, now, rates), mine, keepAll, { ...cfg, ownWeight: 1 }, rates), tape, keepAll, cfg, rates), seen };
}

/** How well a defense knows each play a year on (`TeamStaff.seen`): what it knew faded, the season's added. */
function seenAfter(was: Readonly<Record<string, number>>, season: Readonly<Record<string, number>>, keepAll: number, cfg: AdaptConfig, rate: number): Record<string, number> {
  const k = keepAt(keepAll, rate), f = Math.pow(10, cfg.round.snaps), kept = Object.fromEntries(Object.entries(was).flatMap(([pid, n]) => (n * k >= 1 ? [[pid, n * k]] : [])));
  return Object.fromEntries(Object.entries(plusSeen(kept, season, rate)).map(([pid, n]) => [pid, Math.round(n * f) / f]));
}

/** What a game a person played adds to how well a defense knows a play, on top of its film: the new system's film has each snap faced once already, and all the next opponent has shown. */
export const watchedMore = (staff: Pick<TeamStaff, 'learning'>): WatchedConfig => (ownFilmOn(staff) ? { faced: Math.max(0, DEFAULT_WATCHED.faced - 1), scouted: Math.max(0, DEFAULT_WATCHED.scouted - DEFAULT_FILM.scouted) } : DEFAULT_WATCHED);

/** What a defense faced in games a person played, after a season: last year's faded like the rest of its film, this year's added. */
function watchedAfter(staff: TeamStaff, tape: Tape, keepAll: number, cfg: AdaptConfig, rates: AdaptRates): TeamStaff {
  if (!rates.defense || (!staff.watched && !tape.live)) return staff;
  const { watched: was, ...rest } = staff, k = keepAt(keepAll, rates.defense), kept: Record<string, number> = {}, f = Math.pow(10, cfg.round.snaps);
  for (const [pid, n] of Object.entries(was ?? {})) if (n * k >= 1) kept[pid] = n * k;
  let out: TeamStaff = Object.keys(kept).length ? { ...rest, watched: kept } : rest;
  for (const by of Object.values(tape.live ?? {})) out = withWatched(out, by[staff.teamId], watchedMore(staff).faced * rates.defense);
  if (out.watched) out = { ...out, watched: Object.fromEntries(Object.entries(out.watched).map(([p, n]) => [p, Math.round(n * f) / f])) };
  return out;
}

function studiedFilm(seed: number, year: number, staff: TeamStaff, tape: Tape, keepAll: number, cfg: AdaptConfig, rates: AdaptRates): TeamStaff {
  const both = studied(seed, year, staff, tape, keepAll, cfg, rates);
  // Apart, the offense keeps its own film of what each call allows (one that isn't learning reads nothing, but learns on from there once it does again).
  const calls = (tape as Partial<TeamTape>).offenseCalls, apart = rates.offense !== rates.defense || !!calls, tidied = (m: Record<string, Belief>): Record<string, Belief> => tidy(m, cfg);
  const callsWere = staff.callFilm ?? (apart ? staff.defense : undefined);
  let callFilm = callsWere && (rates.offense > 0 ? tidied(callsStudied(callsWere, calls ? { ...tape, ...calls } : tape, keepAll, rates.offense, cfg)) : { ...callsWere });
  if (callFilm && !apart && rates.offense > 0 && sameFilm(callFilm, both.defense)) callFilm = undefined;
  // A side that isn't learning keeps what it has, to the snap.
  const { callFilm: _c, ...rest } = both;
  const out: TeamStaff = { ...rest, ...(callFilm ? { callFilm } : {}), ...(rates.offense ? {} : { beliefs: { ...staff.beliefs }, bodies: { ...staff.bodies } }), ...(rates.defense ? {} : { defense: { ...staff.defense } }) };
  if (!staff.known && rates.offense === rates.defense) return out;
  const was = snapsKnown(staff), k = keepAt(keepAll, rates.defense), own = tape.teams[staff.teamId] ?? {};
  if (!rates.defense) return { ...out, known: { ...was } };
  const known: Record<string, number> = {}, f = Math.pow(10, cfg.round.snaps);
  for (const [pid, n] of Object.entries(was)) if (n * k >= cfg.forgetSnaps) known[pid] = n * k;
  for (const [pid, l] of Object.entries(tape.plays)) known[pid] = (known[pid] ?? 0) + rates.defense * (l[0] + (cfg.ownWeight - 1) * (own[pid]?.[0] ?? 0));
  for (const pid of Object.keys(known)) known[pid] = Math.round(known[pid]! * f) / f;
  // Both sides at one speed again, and the two counts have met: one count will do.
  if (rates.offense === rates.defense && Object.keys(known).every((pid) => known[pid] === out.beliefs[pid]?.[0])) { const { known: _k, ...one } = out; return one; }
  return { ...out, known };
}

/** The film of what each call allowed, a year on: the old faded, the season's added, at a rate. */
function callsStudied(was: Readonly<Record<string, Belief>>, tape: Tape, keepAll: number, rate: number, cfg: AdaptConfig): Record<string, Belief> {
  const out: Record<string, Belief> = {}, keep = keepAt(keepAll, rate);
  for (const [k, b] of Object.entries(was)) if (b[0] * keep >= cfg.forgetSnaps) out[k] = fade(b, keep) as Belief;
  for (const src of [tape.matchups, tape.defSits ?? {}]) for (const [k, l] of Object.entries(src)) out[k] = add(out[k] ?? [0, 0], [l[0], l[5] / 100], rate) as Belief;
  return out;
}
const sameFilm = (a: Readonly<Record<string, Belief>>, b: Readonly<Record<string, Belief>>): boolean => {
  const ks = Object.keys(a);
  return ks.length === Object.keys(b).length && ks.every((k) => b[k]?.[0] === a[k]![0] && b[k]![1] === a[k]![1]);
};

function studied(seed: number, year: number, staff: TeamStaff, tape: Tape, keepAll: number, cfg: AdaptConfig, rates: AdaptRates): TeamStaff {
  const beliefs: TeamStaff['beliefs'] = {}, { offense: ro, defense: rd } = rates, defense = callsStudied(staff.defense, tape, keepAll, rd, cfg);
  const keep = keepAt(keepAll, ro);
  // Film too old to matter (under `forgetSnaps` left after fading) is forgotten: a save doesn't grow forever.
  for (const [k, b] of Object.entries(staff.beliefs)) if (b[0] * keep >= cfg.forgetSnaps) beliefs[k] = fade(b, keep) as TeamStaff['beliefs'][string];
  const own = tape.teams[staff.teamId] ?? {};
  for (const [pid, l] of Object.entries(tape.plays)) {
    const mine = own[pid];
    // Their misreading: a seeded error on EPA per snap, smaller the more film there is.
    const err = hashNormal(seed, 'film', year, staff.teamId, pid) * cfg.filmSd / Math.sqrt(Math.max(1, l[0] / 100));
    const w = cfg.ownWeight - 1, n = l[0] + w * (mine?.[0] ?? 0);
    beliefs[pid] = add(beliefs[pid] ?? [0, 0], [n, (l[5] + w * (mine?.[5] ?? 0)) / 100 + err * n], ro) as Belief;
  }
  for (const [k, l] of Object.entries(tape.sits ?? {})) beliefs[k] = add(beliefs[k] ?? [0, 0], [l[0], l[5] / 100], ro) as Belief;
  const bodies: Record<string, Belief> = {};
  for (const [k, b] of Object.entries(staff.bodies ?? {})) if (b[0] * keep >= cfg.forgetSnaps) bodies[k] = fade(b, keep) as Belief;
  for (const [k, l] of Object.entries(tape.carriers)) bodies[k] = add(bodies[k] ?? [0, 0], [l[0], l[5] / 100], ro) as Belief;
  // The situational decisions' film (fourth down, the try, the package): faded and added the same way.
  const decisions: Record<string, Belief> = {};
  for (const [k, b] of Object.entries(staff.decisions ?? {})) { const r = rates[sideOfDecision(k)], kept = keepAt(keepAll, r); if (!r || b[0] * kept >= cfg.forgetSnaps) decisions[k] = fade(b, kept) as Belief; }
  for (const [k, l] of Object.entries(tape.decisions ?? {})) { const r = rates[sideOfDecision(k)]; if (r) decisions[k] = add(decisions[k] ?? [0, 0], [l[0], l[5] / 100], r) as Belief; }
  const out: TeamStaff = { ...staff, beliefs: tidy(beliefs, cfg), defense: tidy(defense, cfg), bodies: tidy(bodies, cfg) };
  if (Object.keys(decisions).length) out.decisions = tidy(decisions, cfg);
  return out;
}

/** Stored film is rounded (snaps to `round.snaps`, EPA sums to `round.epa` places): long float tails only bloat a save. */
function tidy<T extends Record<string, readonly number[]>>(m: T, cfg: AdaptConfig): T {
  const r = (x: number, d: number) => { const f = Math.pow(10, d); return Math.round(x * f) / f; };
  for (const k of Object.keys(m)) { const b = m[k]!; (m as unknown as Record<string, number[]>)[k] = [r(b[0]!, cfg.round.snaps), r(b[1]!, cfg.round.epa)]; }
  return m;
}

/** The program a film entry is about (`pid`, `pid@sit`, `call|pid`, `call|pid@sit`), or null for one about a call alone (`call@sit`). */
export function programOfKey(key: string, defense: boolean): string | null {
  if (defense) { const bar = key.indexOf('|'); if (bar < 0) return null; key = key.slice(bar + 1); }
  const at = key.indexOf('@');
  return at < 0 ? key : key.slice(0, at);
}

/**
 * Drops every staff's film on programs no team runs any more: a dead play can't be called, copied or faced. A defense
 * that isn't learning keeps its own: what a call allowed against a dead play is still part of what it thinks of the call.
 */
export function pruneDeadFilm(staffs: Record<string, TeamStaff>, live: ReadonlySet<string>, rates: AdaptRates = NORMAL_RATES): void {
  for (const st of Object.values(staffs)) {
    for (const k of Object.keys(st.beliefs)) { const p = programOfKey(k, false); if (p !== null && !live.has(p)) delete st.beliefs[k]; }
    for (const k of Object.keys(st.known ?? {})) if (!live.has(k)) delete st.known![k];
    if (st.seen) st.seen = Object.fromEntries(Object.entries(st.seen).filter(([k]) => live.has(k)));
    if (st.watched) st.watched = Object.fromEntries(Object.entries(st.watched).filter(([k]) => live.has(k)));
    if (rates.offense) for (const k of Object.keys(st.callFilm ?? {})) { const p = programOfKey(k, true); if (p !== null && !live.has(p)) delete st.callFilm![k]; }
    if (rates.defense) for (const k of Object.keys(st.defense)) { const p = programOfKey(k, true); if (p !== null && !live.has(p)) delete st.defense[k]; }
  }
}

/**
 * A staff during the season: what it knew on opening day plus the league's film so far (`film`, every game played this
 * season). A play nobody has run in a game isn't on it, so a staff can't prepare for an idea before it's been shown, and
 * its read of a new play builds with every rep it sees. Each side's film counts at its own rate (`rates`, ./speed.ts):
 * at 0 it plays the season as it opened it.
 */
export function withSeasonFilm(staff: TeamStaff, film: Tape, cfg: AdaptConfig = DEFAULT_ADAPT_CONFIG, rates: AdaptRates = NORMAL_RATES): TeamStaff {
  const w = cfg.inSeasonFilm * rates.offense, wd = cfg.inSeasonFilm * rates.defense;
  if ((w <= 0 && wd <= 0) || (!Object.keys(film.plays).length && !film.decisions)) return staff;
  const beliefs: TeamStaff['beliefs'] = { ...staff.beliefs }, defense: TeamStaff['defense'] = { ...staff.defense };
  if (w > 0) for (const src of [film.plays, film.sits]) for (const [k, l] of Object.entries(src)) beliefs[k] = add(beliefs[k] ?? [0, 0], [l[0], l[5] / 100], w) as Belief;
  if (wd > 0) for (const src of [film.matchups, film.defSits]) for (const [k, l] of Object.entries(src)) defense[k] = add(defense[k] ?? [0, 0], [l[0], l[5] / 100], wd) as Belief;
  // How well its defense knows each play is counted apart once the two sides learn at different speeds.
  let seen: Pick<TeamStaff, 'known' | 'callFilm'> = {};
  if (staff.known || w !== wd) {
    const known = { ...snapsKnown(staff) };
    if (wd > 0) for (const [pid, l] of Object.entries(film.plays)) known[pid] = (known[pid] ?? 0) + l[0] * wd;
    seen = { known };
  }
  // And so is what its offense knows of the calls it meets.
  const calls = (film as Partial<TeamTape>).offenseCalls ?? film;
  if (w > 0 && (staff.callFilm || w !== wd || calls !== film)) {
    const callFilm = { ...(staff.callFilm ?? staff.defense) };
    for (const src of [calls.matchups, calls.defSits]) for (const [k, l] of Object.entries(src)) callFilm[k] = add(callFilm[k] ?? [0, 0], [l[0], l[5] / 100], w) as Belief;
    seen.callFilm = callFilm;
  }
  if (!film.decisions) return { ...staff, beliefs, defense, ...seen };
  const decisions: Record<string, Belief> = { ...(staff.decisions ?? {}) };
  for (const [k, l] of Object.entries(film.decisions)) { const by = sideOfDecision(k) === 'defense' ? wd : w; if (by > 0) decisions[k] = add(decisions[k] ?? [0, 0], [l[0], l[5] / 100], by) as Belief; }
  return { ...staff, beliefs, defense, decisions, ...seen };
}

/**
 * A staff before a game against `them` (none: as it stands): what it knew on opening day, the season's film so far as it counts it, and what
 * `them` has shown. Classic: the league's film (`withSeasonFilm`), and close watching of games a person played
 * (`readyFor`). The new system: its own film and what the next opponent has run (../learning/film.ts); after a rule
 * change what it remembers from before counts as little as it will the summer after.
 */
export function staffBefore(staff: TeamStaff, film: Tape, them?: TeamId, rates: AdaptRates = NORMAL_RATES, cfg: AdaptConfig = DEFAULT_ADAPT_CONFIG): TeamStaff {
  const now = ownFilmOn(staff);
  if (!now) return readyFor(withSeasonFilm(staff, film, cfg, rates), film, them, rates.defense);
  const stale = staleAt(cfg.keepOnRuleChange, rates), st = now.oldRules ? remembered(putRight(staff, now, rates), stale, (now.teams ?? 1)) : staff, mine = teamTape(film, staff.teamId, now, stale), rate = cfg.inSeasonFilm * rates.defense;
  const seen = plusSeen(plusSeen(seenBefore(st, (now.teams ?? 1)), mine.seen, rate), them === undefined ? {} : scoutedPlays(film, them, now, stale.defense), rate);
  return readyFor({ ...withSeasonFilm(st, mine, cfg, rates), seen }, film, them, rates.defense);
}

/** A staff with only this share of its film left, by side. */
function remembered(staff: TeamStaff, left: AdaptRates, teams: number): TeamStaff {
  const all = (m: Readonly<Record<string, Belief>>, k: (key: string) => number): Record<string, Belief> => Object.fromEntries(Object.entries(m).map(([key, b]) => [key, fade(b, k(key)) as Belief])), o = (): number => left.offense, d = (): number => left.defense;
  const n = (m: Readonly<Record<string, number>>): Record<string, number> => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, v * left.defense]));
  return {
    ...staff, beliefs: all(staff.beliefs, o), defense: all(staff.defense, d),
    ...(staff.callFilm ? { callFilm: all(staff.callFilm, o) } : left.offense !== left.defense ? { callFilm: all(staff.defense, o) } : {}),
    ...(staff.decisions ? { decisions: all(staff.decisions, (k) => left[sideOfDecision(k)]) } : {}), ...(staff.known ? { known: n(staff.known) } : {}), seen: n(seenBefore(staff, teams)), ...(staff.watched ? { watched: n(staff.watched) } : {}),
  };
}

/** A staff before a game against `them`: what its defense faced in games a person played this season, and what `them` has shown in them (`WatchedConfig`), at the rate defenses learn. */
export function readyFor(staff: TeamStaff, film: Pick<Tape, 'live'>, them?: TeamId, rate = 1): TeamStaff {
  if (!film.live || rate <= 0) return staff;
  const by = watchedMore(staff);
  let out = staff;
  for (const plays of Object.values(film.live)) out = withWatched(out, plays[staff.teamId], by.faced * rate);
  for (const plays of Object.values((them !== undefined && film.live[them]) || {})) out = withWatched(out, plays, by.scouted * rate);
  return out;
}

/** An opponent's tendencies as a staff knows them in season: last season's mix plus every snap he has shown this season (`rate`: how fast its defense learns; `learning`: the new system's own way, ../learning/fade.ts). */
export function mixInSeason(lastSeason: Readonly<Record<string, number>> | undefined, film: Tape, team: TeamId, cfg: AdaptConfig = DEFAULT_ADAPT_CONFIG, rate = 1, learning?: LearningNow): Record<string, number> {
  const out: Record<string, number> = { ...(lastSeason ?? {}) }, w = cfg.inSeasonFilm * rate;
  if (w > 0 && learning?.config.fade.enabled) {
    const faded = fadedMix(learning, out, Object.fromEntries(Object.entries(film.teams[team] ?? {}).map(([pid, l]) => [pid, (l as TapeLine)[0] * w])));
    if (faded) return faded;
  }
  if (w > 0) for (const [pid, l] of Object.entries(film.teams[team] ?? {})) out[pid] = (out[pid] ?? 0) + (l as TapeLine)[0] * w;
  return out;
}

/**
 * What a defense expects of a team next season: what it ran in this one (counts). One that learns slowly still leans on
 * what it expected before; one that doesn't learn expects nothing else.
 */
export function mixAfter(before: Readonly<Record<string, number>> | undefined, now: Record<string, number>, rate: number): Record<string, number> {
  if (rate >= 1) return now;
  if (rate <= 0) return { ...before };
  const sum = (m: Readonly<Record<string, number>>): number => Object.values(m).reduce((x, y) => x + y, 0), n = sum(now), old = sum(before ?? {});
  if (!before || !n || !old) return now;
  const out: Record<string, number> = {};
  for (const k of [...new Set([...Object.keys(now), ...Object.keys(before)])]) { const v = Math.round(10 * (rate * (now[k] ?? 0) + ((1 - rate) * n * (before[k] ?? 0)) / old)) / 10; if (v) out[k] = v; }
  return out;
}

/** Practice: the EPA per snap of `program` over a fixed set of practice snaps against the team's own defense. */
export function practiceScore(state: FranchiseState, teamId: TeamId, program: PlayProgram, mastery: number, seed: number, rules: DeepPartial<GameConfig>, game: GameSimConfig, ep: EpModel = {}, cfg: AdaptConfig = DEFAULT_ADAPT_CONFIG): number {
  return practiceTotal(state, teamId, program, mastery, seed, rules, game, ep, cfg) / cfg.invent.snaps;
}

/**
 * Practice snaps `from` to `to` (end excluded; the whole practice by default), their EPA added onto `total`: the running
 * sum of the snaps before `from`. Snap i is the same whatever the range, so the screen's first snaps carried on to the
 * end give exactly the full practice's sum.
 */
export function practiceTotal(state: FranchiseState, teamId: TeamId, program: PlayProgram, mastery: number, seed: number, rules: DeepPartial<GameConfig>, game: GameSimConfig, ep: EpModel = {}, cfg: AdaptConfig = DEFAULT_ADAPT_CONFIG, from = 0, to = cfg.invent.snaps, total = 0, prep: PracticePrep = practicePrep(state, teamId, rules, game)): number {
  const { base, rc, lineups } = prep;
  if (!lineups) return 0;
  for (let i = from; i < to; i++) {
    const s = deriveSeed(seed, 'practice', i);
    // Situations cycle through the downs and distances a play gets called on.
    const down = 1 + (i % 3), distance = [10, 7, 4, 2][i % 4]!, ytg = 20 + ((i * 17) % 60);
    const series0 = startSeries(rc);
    const setup: PlaySetup = { seed: s, down, distance: Math.min(distance, ytg), yardsToGoal: ytg, spotX: series0.drive.spotX };
    const layer = compileProgram(program, mastery, s ^ 0x2545f491, cfg.caller.mastery);
    const pc = resolveConfig(base, layer, defenseLayer(callDefense(setup, base, s * 7)));
    const pkg = pc.formation.defensePackageId;
    const p = withPersonnel(pc, setup, lineupFor(lineups[0], 'offense', setup, pkg), lineupFor(lineups[1], 'defense', setup, pkg));
    total += repEpa({ drive: rc, config: pc, setup: p.setup, inputs: callInputs(program.id, carrierIdOf(program), motionsOf(program)) }, ep, cfg.epa);
  }
  return total;
}

/**
 * What every practice snap of one team shares (the rules merged and resolved, the team's lineups against itself): about
 * 10 ms to build, so the offseason builds it once per staff instead of once per practice.
 */
export interface PracticePrep { base: GameConfig; rc: ResolvedConfig; lineups: ReturnType<typeof matchLineups> }
export function practicePrep(state: FranchiseState, teamId: TeamId, rules: DeepPartial<GameConfig>, game: GameSimConfig): PracticePrep {
  const base = deepMerge(deepMerge(DEFAULT_GAME_CONFIG, game.engine), rules);
  return { base, rc: resolveConfig(base), lineups: matchLineups(state, teamId, teamId) };
}

/** The screen's snaps for this config, or 0 when the quick cut is off. */
export const screenSnaps = (cfg: AdaptConfig = DEFAULT_ADAPT_CONFIG): number => {
  const n = cfg.invent.screen?.snaps ?? 0;
  return n > 0 && n < cfg.invent.snaps ? Math.floor(n) : 0;
};

/** Does a team's roster fit a program? Its formation's backs and tight ends exist, and a deep pass has the speed. */
export function fits(state: FranchiseState, teamId: TeamId, p: PlayProgram, speedMedian: number, cfg: AdaptConfig = DEFAULT_ADAPT_CONFIG): boolean {
  const roster = (state.rosters[teamId]?.active ?? []).map((id) => state.players[id]!);
  const count = (pos: string): number => roster.filter((x) => x.position === pos).length;
  const need = (role: string): number => p.formation.receivers.filter((r) => r === role).length;
  if (need('TE') > count('TE') || need('RB') > count('RB') + count('TE')) return false;
  if (p.kind === 'pass' && p.pass?.depth === 'deep') return topSpeed(state, teamId) >= speedMedian - cfg.copy.speedFit;
  return true;
}

/** The mean speed of a team's three best receivers. */
export function topSpeed(state: FranchiseState, teamId: TeamId): number {
  const wrs = (state.rosters[teamId]?.active ?? []).map((id) => state.players[id]!).filter((x) => x.position === 'WR').sort((a, b) => overall(b) - overall(a)).slice(0, 3);
  return wrs.length ? wrs.reduce((a, x) => a + x.ratings.speed, 0) / wrs.length : 0;
}

export interface OffseasonReport {
  invented: number; tried: number; copied: number; dropped: number; born: string[]; died: string[];
  /** Ideas dropped at the quick cut's screen, before full practice (only while the screen is on). */
  cut?: number;
  /** Defenses its staffs drew up: ideas tried, and those kept (only with `GameSimConfig.defenseIdeas` on). */
  defenses?: { tried: number; kept: number; /** With `GameSimConfig.defenseEvo` on: cut early in practice, copied, dropped. */ cut?: number; copied?: number; dropped?: number };
}

/**
 * Practice scores already worked out for this offseason (`practiceScore` is pure: the same team, play, mastery and
 * seed against the same franchise, rules and EP model give the same score). Keyed by `practiceKey`. A host fills one
 * ahead of time in other threads (`practiceAhead` in ../world.ts) so the offseason itself only looks the scores up;
 * a score missing from it is worked out on the spot, so the offseason is the same with or without it. Only valid for
 * the one offseason it was filled for.
 */
export type PracticeMemo = Map<string, number>;

/**
 * A practice entry's key in a `PracticeMemo`: the team, the seed, the mastery, the play as data and the snaps it covers
 * (the entry is the running EPA sum through snap `to`; one from a later `from` carries on from the screen's sum).
 */
export const practiceKey = (teamId: TeamId, program: PlayProgram, mastery: number, seed: number, from = 0, to?: number): string => `${teamId}|${seed}|${mastery}|${from}-${to ?? ''}|${JSON.stringify(program)}`;

/** Options for `adaptOffseason`: a practice memo to read and fill, and (filling one ahead) the teams to work through. */
export interface AdaptOffseasonOptions {
  practice?: PracticeMemo;
  /** Only these staffs (the rest are left out of the result): a host working out practice scores ahead, a share per thread. */
  teams?: readonly TeamId[];
  /** The new system (../learning/state.ts), when this is its summer. Absent: classic's. */
  learning?: LearningNow;
}

/** The same settings in one key order: a rulebook put together again holds them in another, and nothing changed. */
const inOrder = (v: unknown): unknown => (Array.isArray(v) ? v.map(inOrder) : typeof v === 'object' && v !== null ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, inOrder(x)])) : v);

/**
 * Do two rulebooks (as `AdaptState.rulesKey` keeps them) play the same football? A change to the clock alone is not a
 * new game: what beats what on a snap is what it was, so the staffs keep what they know (J's hidden parts list, 2026-12-30).
 */
export function sameFootball(a: string, b: string): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  const [x, y] = [a, b].map((k) => JSON.stringify(inOrder(withoutClock(JSON.parse(k) as DeepPartial<GameConfig>))));
  return x === y;
}

/**
 * The adaptive offseason for every staff, after `tape` (the season's film) and before next season's games.
 * `rules` is the rulebook in force next season; a change from what the staffs studied (the clock alone aside) fades their beliefs harder and
 * sends them back to the drawing board. How fast each side does any of it is the league's (`ratesOf(state)`, ./speed.ts).
 */
export function adaptOffseason(state: FranchiseState, a: AdaptState, tape: Tape, year: number, rules: DeepPartial<GameConfig>, game: GameSimConfig = DEFAULT_LEAGUE_SIM_CONFIG.game, cfg: AdaptConfig = DEFAULT_ADAPT_CONFIG, o: AdaptOffseasonOptions = {}): { adapt: AdaptState; report: OffseasonReport } {
  const rulesKey = JSON.stringify(rules), changed = !sameFootball(rulesKey, a.rulesKey);
  const keep = changed ? cfg.keepOnRuleChange : cfg.keep, seed = state.seed, rates = ratesOf(state), ro = rates.offense, rd = rates.defense;
  // How much of the game is left, and what points are worth by then, are the clock's own: those fade on any change.
  const keepTimed = rulesKey !== a.rulesKey ? cfg.keepOnRuleChange : cfg.keep;
  // What situations are worth, refit from this season's snaps (old film fades like the beliefs do).
  // One expected-points source (./ep_table.ts): only film of this game counts (`epRulesKey` of `game.engine`: rules,
  // physics, clock, engine version). Older film under another key is dropped, not faded, and of the season just played
  // only the games played under this key are added (`Tape.epBy`: a rulebook changed part-way leaves the rest out).
  const oneEp = (game.oneEp ?? DEFAULT_ONE_EP).enabled, epKey = oneEp ? epRulesKey(game.engine) : undefined;
  const ep = epKey !== undefined ? refitEp(a.epKey === epKey ? a.ep : {}, tape.epBy?.[epKey] ?? {}, cfg.keep) : refitEp(a.ep, tape.ep ?? {}, keepTimed);
  const wp = tape.wp || a.wp ? refitWp(a.wp, tape.wp, conversionsOf(tape.decisions), keepTimed) : undefined;
  const lore: Record<string, PlayLore> = {};
  for (const [k, v] of Object.entries(a.lore)) lore[k] = { ...v, snaps: v.snaps + (tape.plays[k]?.[0] ?? 0) };
  const names = new Set(Object.values(lore).map((l) => l.program.name));
  const speeds = state.league.teams.map((t) => topSpeed(state, t.id)).sort((x, y) => x - y), speedMedian = speeds[Math.floor(speeds.length / 2)] ?? 0;
  const leagueSnaps = Object.values(tape.plays).reduce((x, l) => x + l[0], 0);
  const proof = Math.max(cfg.copy.minProof, cfg.copy.proofShare * leagueSnaps);
  const report: OffseasonReport = { invented: 0, tried: 0, copied: 0, dropped: 0, born: [], died: [], ...(screenSnaps(cfg) ? { cut: 0 } : {}) };
  const staffs: Record<TeamId, TeamStaff> = {};
  const memo = o.practice;
  // Practice sums (snaps `from` to `to`, carried on from `total`, the sum of the snaps before), looked up when a host
  // worked them out ahead. A later range's entry is keyed on the same play and seed, so its `total` is always the same.
  const preps = new Map<TeamId, PracticePrep>();
  const prepOf = (t: TeamId): PracticePrep => { let p = preps.get(t); if (!p) preps.set(t, p = practicePrep(state, t, rules, game)); return p; };
  const practiced = (t: TeamId, program: PlayProgram, mastery: number, pseed: number, ep: EpModel, from: number, to: number, total: number): number => {
    if (!memo) return practiceTotal(state, t, program, mastery, pseed, rules, game, ep, cfg, from, to, total, prepOf(t));
    const k = practiceKey(t, program, mastery, pseed, from, to), hit = memo.get(k);
    if (hit !== undefined) return hit;
    const v = practiceTotal(state, t, program, mastery, pseed, rules, game, ep, cfg, from, to, total, prepOf(t));
    memo.set(k, v);
    return v;
  };
  const full = cfg.invent.snaps, screen = screenSnaps(cfg);
  const practice = (t: TeamId, program: PlayProgram, mastery: number, pseed: number, ep: EpModel): number => practiced(t, program, mastery, pseed, ep, 0, full, 0) / full;
  // The staffs' own defenses (./defense_learn.ts): off, no draw is made and nothing below moves.
  const DI = game.defenseIdeas ?? DEFAULT_DEFENSE_IDEAS, bornDefenses: Record<string, DefenseLore> = {};
  // Whole defenses that evolve (./defense_evo.ts): the same, and it stands in for the ideas above.
  const EVO = evoIn(game, o.learning), evoLore = EVO.enabled ? { ...baseLore(year - 1, deepMerge(deepMerge(DEFAULT_GAME_CONFIG, game.engine), rules)), ...defenseBookOf(a).lore } : {}, defenseNames = new Set(Object.values(evoLore).map((l) => l.design.name));
  let ran: FacedPlay[] | null = null;
  const tries: Record<TeamId, StaffTries> = {};
  const only = o.teams ? new Set(o.teams) : null;
  const teamIds = state.league.teams.map((t) => t.id).filter((t) => !only || only.has(t));
  for (const t of teamIds) {
    let st = studyFilm(seed, year, withLearning(a.staffs[t]!, o.learning), tape, keep, cfg, rates);
    const own = tape.teams[t] ?? {}, ownTotal = Object.values(own).reduce((x, l) => x + l[0], 0) || 1;
    // Mastery: practice plus reps.
    let book: BookEntry[] = st.book.map((e) => ({ ...e, mastery: Math.min(1, e.mastery + ro * cfg.mastery.practice + ro * cfg.mastery.perShare * ((own[e.program.id]?.[0] ?? 0) / ownTotal)) }));
    // Plays are scored as the chooser scores them: each one's film shrunk toward the book's mean (`bookMean`).
    const bm = bookMean(st, cfg.caller);
    const score = (pid: string): number => scoreOf(st, pid, null, cfg.caller, bm);
    const median = (kind: 'run' | 'pass'): number => { const s = book.filter((e) => e.program.kind === kind).map((e) => score(e.program.id)).sort((x, y) => x - y); return s[Math.floor(s.length / 2)] ?? 0; };
    // Copy: proven plays from the film this staff doesn't have, that its roster fits.
    const have = new Set(book.map((e) => e.program.id));
    // The league's formation rules (as of next season): a play they make illegal is never copied or invented.
    const legalBase = deepMerge(deepMerge(DEFAULT_GAME_CONFIG, game.engine), rules);
    const copycat = st.style.copycat * ro, eager = Math.max(1, copycat), needs = eager > 1 ? proof / eager : proof;
    // The new system copies what its own film shows it (../learning/film.ts): plays it has met, until the slider lets it see everyone's.
    const now = ownFilmOn(st), mine = now && teamTape(tape, t, { ...now, trial: undefined }, NORMAL_RATES), shown = mine ? mine.plays : tape.plays, enough = now ? copyProof(now.config.coaches, gamesOver(tape, t, (now.teams ?? 1)), needs) : needs;
    // (A season played on classic is everyone's film, so a play on it needs classic's proof.)
    const proven = (pid: string, n: number): boolean => { const all = mine?.shared?.[pid] ?? 0; return n - all >= enough || (all > 0 && n >= needs); };
    const candidates = Object.entries(shown).filter(([pid, l]) => !have.has(pid) && lore[pid] && proven(pid, l[0]))
      .map(([pid]) => pid).filter((pid) => score(pid) > median(lore[pid]!.program.kind) + cfg.copy.margin && fits(state, t, lore[pid]!.program, speedMedian, cfg) && programLegal(lore[pid]!.program, legalBase))
      .sort((x, y) => score(y) - score(x) || (x < y ? -1 : 1));
    const met = now ? metBy(tape, t, now.config.coaches) : null;
    let copied = 0;
    for (const pid of candidates) {
      if (copied >= (eager > 1 ? Math.round(cfg.copy.max * eager) : cfg.copy.max)) break;
      if (hashUnit(seed, 'copy', year, t, pid) >= copycat) continue;
      const from = Object.entries(tape.teams).filter(([x, m]) => m[pid] && (!met || met.has(x) || !!mine?.shared?.[pid])).sort((x, y) => (y[1][pid]![0] - x[1][pid]![0]) || (x[0] < y[0] ? -1 : 1))[0]?.[0];
      const parent = lore[pid]!.parent;
      book.push({ program: lore[pid]!.program, mastery: cfg.mastery.copied, since: year, origin: 'copied', ...(from ? { from } : {}), ...(parent ? { parent } : {}) });
      copied++;
    }
    report.copied += copied;
    // Invent: ideas from its own book, each tried in practice against a yardstick of the same kind.
    const ideasAt = (rate: number): number => Math.min(cfg.invent.maxTried ?? Infinity, Math.round(cfg.invent.maxIdeas * st.style.curiosity * (changed ? cfg.invent.ruleChangeBoost : 1) * rate));
    const ideas = ideasAt(ro);
    const rand = seeded(deriveSeed(seed, 'ideas', year, t));
    const fieldBase = deepMerge(deepMerge(DEFAULT_GAME_CONFIG, game.engine), rules);
    const yard: Partial<Record<'run' | 'pass', number>> = {};
    const drawnUp = o.learning?.config.practice.enabled ? inventNew(o.learning, { state, team: t, year, seed, staff: st, book, tape, ep, rules, game, cfg, base: fieldBase, ideas, changed, score, prep: () => prepOf(t), ...(memo ? { memo } : {}), lore, names, report }) : null;
    if (drawnUp) { st = drawnUp.staff; book = drawnUp.book; }
    for (let i = 0; i < (drawnUp ? 0 : ideas); i++) {
      const parents = [...book].sort((x, y) => score(y.program.id) - score(x.program.id)).slice(0, Math.max(4, Math.ceil(book.length / 2))).map((e) => e.program);
      // The idea keeps its first parent's id until it's renamed: that's its lineage. A user's design stays the user's:
      // what a staff grows from it is the staff's own.
      // An idea off the field (a route past the sideline margin that can't be pulled back) isn't a play: none this time.
      const made = ideaFrom(parents, rand, st.style.mutation === undefined ? cfg.mutate : scaledMutate(cfg.mutate, st.style.mutation), fieldBase);
      if (!made || !programLegal(made, legalBase)) continue;
      const { origin: _user, ...raw } = made;
      const parent = raw.id, id = `${t}.${year}.${i}`;
      const idea: PlayProgram = { ...raw, id, name: '' };
      const pseed = deriveSeed(seed, 'practice', year, t, i);
      const kind = idea.kind;
      if (yard[kind] === undefined) {
        const best = book.filter((e) => e.program.kind === kind).sort((x, y) => score(y.program.id) - score(x.program.id))[0];
        yard[kind] = best ? practice(t, best.program, best.mastery, pseed, ep) : 0;
      }
      report.tried++;
      const bar = yard[kind]! + cfg.invent.keepMargin;
      let mine: number;
      if (screen) {
        // The quick cut: the first `screen` snaps; a clear loser goes now, the rest carry the same sum on to the end.
        const first = practiced(t, idea, cfg.mastery.invented, pseed, ep, 0, screen, 0);
        if (first / screen < bar - cfg.invent.screen.margin) { report.cut = (report.cut ?? 0) + 1; continue; }
        mine = practiced(t, idea, cfg.mastery.invented, pseed, ep, screen, full, first) / full;
      } else mine = practice(t, idea, cfg.mastery.invented, pseed, ep);
      if (mine < bar) continue;
      idea.name = playName(rand, names);
      names.add(idea.name);
      book.push({ program: idea, mastery: cfg.mastery.invented, since: year, origin: 'invented', parent });
      lore[id] = { program: idea, by: t, parent, born: year, died: null, teams: 0, peakTeams: 0, snaps: 0 };
      report.invented++;
      report.born.push(id);
      // A new play is believed in as much as its practice showed: a little film of its own.
      st = { ...st, beliefs: { ...st.beliefs, [id]: [cfg.invent.snaps, mine * cfg.invent.snaps] }, ...(st.known && rd ? { known: { ...st.known, [id]: cfg.invent.snaps } } : {}) };
    }
    // Trim the book: the worst by the film go first, runs and passes alike, but never a kind's last `keepKind` (what
    // the exploration floor needs). A play the user gave the team stays until the user takes it back. An offense that
    // isn't learning drops nothing.
    while (ro > 0 && book.length > cfg.book.max) {
      const runs = book.filter((e) => e.program.kind === 'run').length, passes = book.length - runs;
      const droppable = book.filter((e) => (e.program.kind === 'run' ? runs : passes) > cfg.book.keepKind && e.since < year && e.origin !== 'user');
      if (!droppable.length) break;
      const worst = droppable.sort((x, y) => score(x.program.id) - score(y.program.id) || (x.program.id < y.program.id ? -1 : 1))[0]!;
      book = book.filter((e) => e !== worst);
      report.dropped++;
    }
    if (EVO.enabled && EVO.tryouts) {
      // All the staffs' defenses are tried together, once every staff is done here (below).
      if (rd > 0) tries[t] = { seen: mine ? defensesSeen(mine) : (id) => Object.values(tape.defDesigns ?? {}).reduce((n, m) => n + (m[id]?.[0] ?? 0), 0), proof: mine && o.learning ? copyProof(o.learning.config.coaches, gamesOver(tape, t, o.learning.teams ?? 1), proof / Math.max(1, st.style.copycat * rd)) : proof };
    } else if (EVO.enabled && rd > 0) {
      const playsOf = (snaps: readonly (readonly [string, number])[]): FacedPlay[] => facedPlays(snaps.flatMap(([pid, n]) => (a.lore[pid] && programLegal(a.lore[pid]!.program, legalBase) ? [{ program: a.lore[pid]!.program, snaps: n }] : [])));
      // By its own film (../learning/defenses.ts): what it has faced, and the defenses it has met.
      const film = mine && o.learning?.config.defenses.enabled ? { plays: playsOf(Object.entries(playsFaced(tape, t, o.learning))), seen: defensesSeen(mine), proof: copyProof(o.learning.config.coaches, gamesOver(tape, t, o.learning.teams ?? 1), proof / Math.max(1, st.style.copycat * rd)), played: met ? Object.fromEntries(Object.entries(tape.defDesigns ?? {}).filter(([x]) => met.has(x))) : tape.defDesigns } : { played: tape.defDesigns, plays: (ran ??= playsOf(Object.entries(tape.plays).map(([pid, l]) => [pid, l[0]]))) };
      const d = evolveDefenses({ staff: st, prep: prepOf(t), faced: tape.faced?.[t], hits: hitSpots(tape.landings?.[t], game.landing ?? DEFAULT_LANDING_CONFIG), ...film, lore: evoLore, leagueSnaps, year, seed, rate: rd, ruleChange: changed, ep, ecfg: cfg.epa, mastery: cfg.mastery.copied + (1 - cfg.mastery.copied) / 2, names: defenseNames, ...(memo ? { memo } : {}) }, EVO, cfg.caller);
      st = forgetOthers({ ...st, defenseBook: d.book });
      for (const l of d.born) bornDefenses[l.design.id] = l;
      const r = (report.defenses ??= { tried: 0, kept: 0, cut: 0, copied: 0, dropped: 0 });
      r.tried += d.report.tried; r.kept += d.report.kept; r.cut! += d.report.cut; r.copied! += d.report.copied; r.dropped! += d.report.dropped;
    } else if (!EVO.enabled && DI.enabled && rd > 0) {
      const plays = Object.entries(tape.plays).flatMap(([pid, l]) => (a.lore[pid] && programLegal(a.lore[pid]!.program, legalBase) ? [{ program: a.lore[pid]!.program, snaps: l[0] }] : []));
      const d = learnDefenses({ staff: st, hits: hitSpots(tape.landings?.[t], game.landing ?? DEFAULT_LANDING_CONFIG), plays, prep: prepOf(t), ideas: ideasAt(rd), year, seed, ep, ecfg: cfg.epa, mastery: cfg.mastery.copied + (1 - cfg.mastery.copied) / 2, ...(memo ? { memo } : {}) }, DI, cfg.caller);
      if (d.book.length || st.defenseBook) st = { ...st, defenseBook: d.book };
      for (const e of d.born) bornDefenses[e.design.id] = { design: e.design, by: t, born: year, died: null, teams: 1, peakTeams: 1, snaps: 0, turns: true };
      const r = (report.defenses ??= { tried: 0, kept: 0 });
      r.tried += d.tried;
      r.kept += d.born.length;
    }
    staffs[t] = { ...st, book };
  }
  // (Threads working ahead on a few staffs each play some defenses' first round of it, which needs everyone's film.)
  if (EVO.enabled && EVO.tryouts && rd > 0) {
    const all = only ? Object.fromEntries(state.league.teams.map(({ id: t }) => [t, staffs[t] ?? studyFilm(seed, year, withLearning(a.staffs[t]!, o.learning), tape, keep, cfg, rates)])) : staffs;
    const legal = deepMerge(deepMerge(DEFAULT_GAME_CONFIG, game.engine), rules);
    const d = tryoutSummer({
      state, staffs: all, tries, ...(memo ? { memo } : {}), ...(only ? { only } : {}), prep: practicePrep(state, teamIds[0]!, rules, game), tape, year, seed, rate: rd, changed, ep, ecfg: cfg.epa, caller: cfg.caller, lore: evoLore, names: defenseNames,
      plays: facedPlays(Object.entries(tape.plays).flatMap(([pid, l]) => (a.lore[pid] && programLegal(a.lore[pid]!.program, legal) ? [{ program: a.lore[pid]!.program, snaps: l[0] }] : []))),
    }, EVO.tryouts, EVO);
    for (const t of only ? [] : teamIds) staffs[t] = forgetOthers(d.staffs[t]!);
    for (const l of d.born) bornDefenses[l.design.id] = l;
    report.defenses = d.report;
  }
  // Lore: who runs what now; a play no team keeps has died.
  for (const l of Object.values(lore)) l.teams = 0;
  for (const st of Object.values(staffs)) for (const e of st.book) if (lore[e.program.id]) lore[e.program.id]!.teams++;
  for (const [id, l] of Object.entries(lore)) {
    l.peakTeams = Math.max(l.peakTeams, l.teams);
    if (l.teams === 0 && l.died === null) { l.died = year; report.died.push(id); }
    if (l.died !== null && year - l.died >= cfg.lore.forgetAfter && l.peakTeams < cfg.lore.notableTeams) delete lore[id];
  }
  const live = new Set<string>();
  for (const st of Object.values(staffs)) for (const e of st.book) live.add(e.program.id);
  pruneDeadFilm(staffs, live, rates);
  const mix: AdaptState['mix'] = {};
  for (const [t, m] of Object.entries(tape.teams)) mix[t] = mixAfter(a.mix[t], Object.fromEntries(Object.entries(m).map(([k, l]) => [k, (l as TapeLine)[0]])), rd);
  // The defense book: designs on film are picked up (nothing happens for a league with no defense designs).
  const shelf = defenseBookOf(a), held: AdaptState = (EVO.enabled && rd > 0) || Object.keys(bornDefenses).length ? { ...a, defenses: { ...shelf, lore: { ...shelf.lore, ...evoLore, ...bornDefenses } } } : a;
  const dd = held.defenses ? defenseOffseason(held, staffs, tape, year, seed, teamIds, deepMerge(deepMerge(DEFAULT_GAME_CONFIG, game.engine), rules), proof, cfg, undefined, rd) : null;
  const after = dd ? dd.staffs : staffs;
  return { adapt: { staffs: o.learning ? withoutLearning(after) : after, lore, mix, ep, ...(wp ? { wp } : {}), ...(dd ? { defenses: dd.defenses } : {}), rulesKey, ...(epKey !== undefined ? { epKey } : {}) }, report };
}
