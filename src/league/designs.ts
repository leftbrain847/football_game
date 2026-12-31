/**
 * The user's designed plays in the franchise, and giving them to teams. Designs live in `extra.designs`
 * (`{ v: 1, next, plays }`; no save version bump: an absent or broken key reads as none). Giving a play puts its program
 * in a team's book (origin `user`, the staff runs it like any play, and a play the user gave stays in that book until
 * the user takes it back) and in the league's lore marked as the user's, so every staff sees it on film, can copy it
 * (a copy keeps the program and its id) and grow new plays from it (`BookEntry.parent` names it). Pure.
 */
import { DEFAULT_GAME_CONFIG, deepMerge, type DeepPartial, type GameConfig } from '../../engine/src';
import type { FranchiseState, TeamId } from '../franchise/types';
import { programLegal, programViolations } from './adapt/legality/view';
import { DEFAULT_ADAPT_CONFIG, type AdaptConfig, type AdaptState } from './adapt/learn';
import { legalityOf, programOf, type PlayDesign } from './adapt/design';
import type { PlayProgram } from './adapt/program';
import type { BookEntry } from './adapt/staff';
import { adaptNow, inBothMemories, leagueFor, leagueOf, withLeague } from './saved';
import { sandboxEngine, sandboxOf } from './sandbox';
import { DEFAULT_SPREAD_CONFIG } from './spread_config';

export const DESIGNS_VERSION = 1;

export interface DesignBook {
  v: typeof DESIGNS_VERSION;
  /** The next design number (`user.<next>`): ids are never reused. */
  next: number;
  plays: PlayDesign[];
  /** Each design's revision given to the league (a design edited after it was given gets a new program id). */
  revs?: Record<string, number>;
  /**
   * The teams each play was given to and the season (by program id), so a team that dropped a play it copied isn't taken
   * for one you gave it to (`insight/spread.ts`). `whole`: kept since the play (or this version of it) was new, so no team is missing.
   * Written only with `DesignBookConfig.keepGiven` on; absent in older saves.
   */
  given?: Record<string, GivenRecord>;
}

export interface GivenRecord { whole: boolean; teams: Record<TeamId, number> }

export interface DesignBookConfig {
  /** Most designs kept. */
  max: number;
  /** How cleanly a staff runs a play the user just gave it (0–1). */
  mastery: number;
  /** Keep who each play was given to (`DesignBook.given`). Follows Your play spreads' switch; off, the save is as it was. */
  keepGiven?: boolean;
}

export const DEFAULT_DESIGN_BOOK: DesignBookConfig = { max: 60, mastery: 0.5, keepGiven: DEFAULT_SPREAD_CONFIG.enabled };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

const looksLikeDesign = (d: unknown): d is PlayDesign =>
  isObj(d) && typeof d['id'] === 'string' && typeof d['name'] === 'string' && (d['kind'] === 'pass' || d['kind'] === 'run') && Array.isArray(d['men']) && isObj(d['qb']) && isObj(d['pass']) && isObj(d['run']);

/** The franchise's designs (empty when it has none, or the key is from a format this build doesn't know). */
export function designsOf(state: FranchiseState): DesignBook {
  const raw = state.extra?.['designs'];
  if (!isObj(raw) || raw['v'] !== DESIGNS_VERSION || !Array.isArray(raw['plays'])) return { v: DESIGNS_VERSION, next: 1, plays: [] };
  const plays = (raw['plays'] as unknown[]).filter(looksLikeDesign);
  const next = typeof raw['next'] === 'number' && raw['next'] >= 1 ? Math.floor(raw['next']) : plays.length + 1;
  return { v: DESIGNS_VERSION, next, plays, ...(isObj(raw['revs']) ? { revs: raw['revs'] as Record<string, number> } : {}), ...(isObj(raw['given']) ? { given: raw['given'] as Record<string, GivenRecord> } : {}) };
}

const withDesigns = (state: FranchiseState, book: DesignBook): FranchiseState => ({ ...state, extra: { ...state.extra, designs: book } });

/** A fresh id for a new design (`user.<n>`), and the franchise with the counter moved on. */
export function newDesignId(state: FranchiseState): { id: string; state: FranchiseState } {
  const b = designsOf(state);
  return { id: `user.${b.next}`, state: withDesigns(state, { ...b, next: b.next + 1 }) };
}

/** Save (add or replace by id) a design. Past `max` designs a new one is refused (same state back). */
export function saveDesign(state: FranchiseState, d: PlayDesign, cfg: DesignBookConfig = DEFAULT_DESIGN_BOOK): FranchiseState {
  const b = designsOf(state);
  const at = b.plays.findIndex((p) => p.id === d.id);
  if (at < 0 && b.plays.length >= cfg.max) return state;
  // A play new to the save has been given to nobody: from here on its list is whole.
  const given = at < 0 && cfg.keepGiven && !b.given?.[d.id] ? { given: { ...(b.given ?? {}), [d.id]: { whole: true, teams: {} } } } : {};
  const plays = at < 0 ? [...b.plays, d] : b.plays.map((p, i) => (i === at ? d : p));
  const n = Number(d.id.slice('user.'.length));
  return withDesigns(state, { ...b, ...given, plays, next: Number.isFinite(n) ? Math.max(b.next, n + 1) : b.next });
}

/** Delete a design (teams that have it keep running it: it's in their books). */
export function deleteDesign(state: FranchiseState, id: string): FranchiseState {
  const b = designsOf(state);
  return withDesigns(state, { ...b, plays: b.plays.filter((p) => p.id !== id) });
}

export const designOf = (state: FranchiseState, id: string): PlayDesign | null => designsOf(state).plays.find((p) => p.id === id) ?? null;

/** The program a design goes into the league as: `user.<n>`, or `user.<n>-<rev>` once it has been edited after it was given. */
export function leagueProgramOf(state: FranchiseState, d: PlayDesign): PlayProgram {
  const rev = designsOf(state).revs?.[d.id] ?? 0;
  const p = programOf(d);
  return rev ? { ...p, id: `${d.id}-${rev}` } : p;
}

/** The teams whose books hold any version of this design. */
export function teamsWith(state: FranchiseState, id: string): TeamId[] {
  const a = adaptNow(state) ?? leagueFor(state).adapt;
  if (!a) return [];
  const mine = (pid: string): boolean => pid === id || pid.startsWith(`${id}-`);
  return Object.values(a.staffs).filter((s) => s.book.some((e) => mine(e.program.id))).map((s) => s.teamId).sort();
}

/**
 * A book without the user's giving of these programs. A play the team had copied before it was given (`from`) is the
 * team's own again, never lost: copies other staffs made stay theirs.
 */
const withoutMine = (book: readonly BookEntry[], mine: (pid: string) => boolean): BookEntry[] =>
  book.flatMap((e) => (e.origin !== 'user' || !mine(e.program.id) ? [e] : e.from ? [{ ...e, origin: 'copied' as const }] : []));

/**
 * The teams running this design as it was before its last edit: a book keeps the play it was given (`giveDesign`)
 * until it's given again.
 */
export function teamsBehind(state: FranchiseState, d: PlayDesign): TeamId[] {
  const a = adaptNow(state) ?? leagueFor(state).adapt;
  if (!a) return [];
  const drawn = ({ id: _id, ...rest }: PlayProgram): string => JSON.stringify(rest), now = drawn(programOf(d));
  const mine = (pid: string): boolean => pid === d.id || pid.startsWith(`${d.id}-`);
  return Object.values(a.staffs).filter((s) => { const e = s.book.filter((x) => x.origin === 'user' && mine(x.program.id)).at(-1); return !!e && drawn(e.program) !== now; }).map((s) => s.teamId).sort();
}

export type GiveResult = { ok: true; state: FranchiseState; teams: TeamId[] } | { ok: false; reasons: string[] };

/**
 * Put a design in these teams' books (replacing an earlier version of it there). Only a legal design goes in. A
 * design whose drawing changed since it was last given goes in under a new id, so film of the old version stays the
 * old version's (and copies other teams made of it keep running what they copied).
 */
export function giveDesign(state: FranchiseState, id: string, teams: readonly TeamId[], cfg: DesignBookConfig = DEFAULT_DESIGN_BOOK, acfg: AdaptConfig = DEFAULT_ADAPT_CONFIG): GiveResult {
  const d = designOf(state, id);
  if (!d) return { ok: false, reasons: ['That play is gone.'] };
  let league = leagueFor(state, acfg);
  const reasons = legalityOf(d, leagueRulesOf(state));
  if (reasons.length) return { ok: false, reasons };
  if (!league.adapt) return { ok: false, reasons: ['The league plays the standard book (the adaptive league is off), so it has no playbooks to add to.'] };
  let s = state;
  let program = leagueProgramOf(s, d);
  const known = [league.adapt.lore[program.id], league.adaptNew?.lore[program.id]];
  let newRev = false;
  if (known.some((k) => k && JSON.stringify(k.program) !== JSON.stringify(program))) {
    // Edited since it was given: a new revision.
    const b = designsOf(s), rev = (b.revs?.[id] ?? 0) + 1;
    s = withDesigns(s, { ...b, revs: { ...(b.revs ?? {}), [id]: rev } });
    program = leagueProgramOf(s, d);
    newRev = true;
  }
  const valid = teams.filter((t) => league.adapt!.staffs[t]);
  const year = s.clock.year;
  const given = (a: AdaptState): AdaptState => {
    const staffs = { ...a.staffs };
    for (const t of valid) {
      const st = staffs[t]!;
      const mine = (pid: string): boolean => pid === id || pid.startsWith(`${id}-`);
      // A team that already runs this very play (given before, or copied) keeps its one entry, now yours to it: how well
      // it runs it, since when and from whom stay. "Add to playbook" starts with every team that has the play ticked, so
      // a second entry had a copier's staff call it about twice as often, and a second giving undid the practice.
      // (A save from before may hold two: the earliest season, the best practice and the team it came from are kept.)
      const has = st.book.filter((e) => e.program.id === program.id), from = has.find((e) => e.from)?.from;
      const entry: BookEntry = { program, mastery: Math.max(cfg.mastery, ...has.map((e) => e.mastery)), since: Math.min(year, ...has.map((e) => e.since)), origin: 'user', ...(from ? { from } : {}) };
      staffs[t] = { ...st, book: [...withoutMine(st.book.filter((e) => e.program.id !== program.id), mine), entry] };
    }
    const lore = { ...a.lore };
    const prior = lore[program.id];
    const holding = Object.values(staffs).filter((st) => st.book.some((e) => e.program.id === program.id)).length;
    lore[program.id] = prior
      ? { ...prior, teams: holding, peakTeams: Math.max(prior.peakTeams, holding), died: null }
      : { program, by: s.userTeamId ?? valid[0] ?? null, user: true, born: year, died: null, teams: holding, peakTeams: holding, snaps: 0 };
    return { ...a, staffs, lore };
  };
  // A list once begun is kept up, switch or no switch: a gap in it would make a team you gave the play to look like one that took it.
  if ((cfg.keepGiven || designsOf(s).given?.[program.id]) && valid.length) {
    const b = designsOf(s), rec = b.given?.[program.id] ?? { whole: newRev, teams: {} };
    s = withDesigns(s, { ...b, given: { ...(b.given ?? {}), [program.id]: { ...rec, teams: { ...Object.fromEntries(valid.map((t) => [t, year])), ...rec.teams } } } });
  }
  league = inBothMemories(league, given);
  return { ok: true, state: withLeague(s, league), teams: valid };
}

/** Take a design (every version of it the user gave) back out of these teams' books. Copies other staffs made stay theirs. */
export function takeBack(state: FranchiseState, id: string, teams: readonly TeamId[]): FranchiseState {
  const league = leagueFor(state);
  if (!league.adapt) return state;
  const mine = (pid: string): boolean => pid === id || pid.startsWith(`${id}-`);
  return withLeague(state, inBothMemories(league, (a) => {
    const staffs = { ...a.staffs };
    for (const t of teams) {
      const st = staffs[t];
      if (st) staffs[t] = { ...st, book: withoutMine(st.book, mine) };
    }
    return { ...a, staffs };
  }));
}

/** The game the league plays under its commissioner's rules (formation rules included): what designs are held to. */
/**
 * The league's rules as a layer, for a game the franchise plays on the screen (Exhibition or a season game): the
 * league's `rules` (the commissioner's rulebook, the sandbox's physics and house rules, tries), else, before a league
 * is saved, its sandbox as set. Every league game on the screen plays these, never the device's own settings.
 */
export const leagueLayerOf = (state: FranchiseState): DeepPartial<GameConfig> => leagueOf(state)?.rules ?? sandboxEngine(sandboxOf(state));

export function leagueRulesOf(state: FranchiseState): GameConfig {
  const rules = leagueOf(state)?.rules;
  return rules ? deepMerge(DEFAULT_GAME_CONFIG, rules) : DEFAULT_GAME_CONFIG;
}

export interface Benched { id: string; name: string; teams: TeamId[]; reasons: string[] }

/**
 * Plays the user gave that the league's formation rules now make illegal: still in the books (and on file), never
 * called (`playPriors` benches them), each with why. Empty when every given play is legal.
 */
export function benchedDesigns(state: FranchiseState): Benched[] {
  const a = adaptNow(state);
  if (!a) return [];
  const base = leagueRulesOf(state);
  const byId = new Map<string, Benched>();
  for (const st of Object.values(a.staffs)) {
    for (const e of st.book) {
      if (e.origin !== 'user') continue;
      const v = programViolations(e.program, base);
      if (!v.length) continue;
      const b = byId.get(e.program.id) ?? { id: e.program.id, name: e.program.name, teams: [], reasons: v.map((x) => x.text) };
      b.teams.push(st.teamId);
      byId.set(e.program.id, b);
    }
  }
  return [...byId.values()].map((b) => ({ ...b, teams: b.teams.sort() })).sort((x, y) => (x.id < y.id ? -1 : 1));
}

/**
 * A team's designed plays as its book holds them (program and mastery): what the game screen's play picker adds. Only
 * plays legal under the league's rules now: a benched one (`benchedDesigns`) stays in the book but isn't offered, as
 * staffs never call it.
 */
export function bookDesigns(state: FranchiseState, teamId: TeamId): { program: PlayProgram; mastery: number }[] {
  const st = adaptNow(state)?.staffs[teamId];
  if (!st) return [];
  const base = leagueRulesOf(state);
  return st.book.filter((e) => e.origin === 'user' && programLegal(e.program, base)).map((e) => ({ program: e.program, mastery: e.mastery }));
}
