/**
 * The franchise state: create one, check one, bring an old save up to date.
 *
 * Save format: the FranchiseState itself, as JSON (`kind: 'franchise'`, `version`). To change the format, bump
 * FRANCHISE_VERSION and push a step onto FRANCHISE_MIGRATIONS (never edit an old step); `migrateFranchise` runs a
 * save through every step from its version. fr-save wraps this in slots with metadata.
 */
import { RATING_KEYS, type Ratings } from '../../engine/src';
import { validateLeague, type LeagueSpec } from '../teams';
import { startClock } from './clock';
import { draftErrors } from './draft/validate';
import { DEFAULT_FRANCHISE_CONFIG, DEV_CURVES, PERSONALITY_KEYS, PHASES, SANDBOX_PLAYER_BOUNDS, TRAITS, type FranchiseConfig } from './config';
import { isPosition, POSITION_SPECS } from './positions';
import { jumpingOf } from './ratings';
import { emptyDepthChart, emptyRoster, rosterIssues, ROSTER_LISTS, type Issue } from './roster';
import { franchiseIdOf, playerIdOf } from './seeds';
import type { FranchiseState, Player } from './types';
import { withContracts } from './contracts/contracts';
import { DEFAULT_TAPE_SEASONS, trimFilm, type FilmOf } from '../league/film';

export const FRANCHISE_VERSION = 8;

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown, lo: number, hi: number): boolean => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;

/** A franchise with the league's teams and empty rosters (fr-gen fills them). */
export function newFranchise(o: { seed: number; league: LeagueSpec; year?: number; userTeamId?: string | null }, cfg: FranchiseConfig = DEFAULT_FRANCHISE_CONFIG): FranchiseState {
  const rosters: FranchiseState['rosters'] = {}, depthCharts: FranchiseState['depthCharts'] = {};
  for (const t of o.league.teams) { rosters[t.id] = emptyRoster(t.id); depthCharts[t.id] = emptyDepthChart(t.id); }
  return {
    kind: 'franchise', version: FRANCHISE_VERSION, id: franchiseIdOf(o.seed), seed: o.seed >>> 0, league: o.league,
    userTeamId: o.userTeamId ?? null, clock: startClock(o.year ?? o.league.season, cfg.calendar),
    players: {}, rosters, depthCharts, nextPlayerNo: 1,
  };
}

/**
 * MIGRATIONS[v] turns a version v save into version v + 1. Version 0 is an unversioned draft.
 */
export const FRANCHISE_MIGRATIONS: ((s: Json) => Json)[] = [
  (s) => ({ extra: {}, ...s }),
  // v2: the league explorer's saved views live in the save (`extra.explore.views`).
  (s) => {
    const extra = isObj(s['extra']) ? s['extra'] : {};
    return { ...s, extra: { ...extra, explore: isObj(extra['explore']) ? extra['explore'] : { views: [] } } };
  },
  // v3: careers, memory and followed players (`extra.career`, src/franchise/career). Old saves start with none.
  (s) => {
    const extra = isObj(s['extra']) ? s['extra'] : {};
    return { ...s, extra: { ...extra, career: isObj(extra['career']) ? extra['career'] : { games: [], players: {}, follow: [] } } };
  },
  // v4: a draft in progress can be saved and resumed (`extra.draft`, src/franchise/draft). Old saves have none.
  (s) => {
    const extra = isObj(s['extra']) ? s['extra'] : {};
    return { ...s, extra: { ...extra, draft: isObj(extra['draft']) ? extra['draft'] : null } };
  },
  // v5: the league that runs itself (`extra.league`, src/league/saved.ts): history, careers, hall, rulebook, staffs.
  // Old saves have none until their first simmed season.
  (s) => {
    const extra = isObj(s['extra']) ? s['extra'] : {};
    return { ...s, extra: { ...extra, league: isObj(extra['league']) ? extra['league'] : null } };
  },
  // v6: only the newest seasons keep their full film (src/league/film.ts); older ones keep each play's line and how
  // many teams ran it. A league saved before keeps every season's film until this step slims it.
  (s) => {
    const extra = isObj(s['extra']) ? s['extra'] : {}, league = extra['league'];
    if (!isObj(league) || !Array.isArray(league['history'])) return s;
    const history = trimFilm((league['history'] as unknown[]).filter(isFilm), DEFAULT_TAPE_SEASONS);
    return { ...s, extra: { ...extra, league: { ...league, history } } };
  },
  // v7: contracts and the salary cap (src/franchise/contracts): every rostered player without a deal gets one from
  // his value now (some partway through); the cap book (`extra.cap`) starts empty. A save too broken to price keeps
  // no contracts (the validator reports what's wrong).
  (s) => {
    const extra = isObj(s['extra']) ? s['extra'] : {};
    const out: Json = { ...s, extra: { ...extra, cap: isObj(extra['cap']) ? extra['cap'] : { dead: {} } } };
    if (!isObj(s['players']) || !isObj(s['rosters']) || !isObj(s['clock']) || !isObj(s['league'])) return out;
    try { return withContracts(out as unknown as FranchiseState) as unknown as Json; } catch { return out; }
  },
  // v8: jumping is a rating (J, 2026-12-25). Everyone saved without one (players, and prospects wherever the save
  // keeps them) gets it worked out from the rest of him, the way a new player's is (`jumpingOf`).
  (s) => withJumping(s) as Json,
];

/** Every saved person (anything with a position and a ratings table) given the jumping rating he lacks. */
function withJumping(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(withJumping);
  if (!isObj(v)) return v;
  const out: Json = {};
  for (const [k, x] of Object.entries(v)) out[k] = withJumping(x);
  const r = out['ratings'], pos = out['position'];
  if (isObj(r) && typeof r['agility'] === 'number' && typeof r['jumping'] !== 'number' && isPosition(pos)) {
    const spec = POSITION_SPECS[pos], num = (x: unknown, d: number): number => (typeof x === 'number' && Number.isFinite(x) ? x : d);
    out['ratings'] = { ...r, jumping: jumpingOf(pos, r as Partial<Ratings>, { heightIn: num(out['heightIn'], spec.heightIn.mean), weightLb: num(out['weightLb'], spec.weightLb.mean) }) };
  }
  return out;
}

/** A saved season summary with film to slim (anything else in a history is left to the validator). */
const isFilm = (h: unknown): h is FilmOf => isObj(h) && isObj(h['tape']) && isObj(h['tape']['plays']);

/** Bring a save up to the current version. Non-franchises come back unchanged; a newer version throws. */
export function migrateFranchise(raw: unknown): unknown {
  if (!isObj(raw) || raw['kind'] !== 'franchise') return raw;
  let s: Json = { ...raw }, v = Number.isInteger(s['version']) ? (s['version'] as number) : 0;
  if (v > FRANCHISE_VERSION) throw new Error(`this save is from a newer version (${v}) of the game`);
  while (v < FRANCHISE_VERSION) {
    const step = FRANCHISE_MIGRATIONS[v];
    if (!step) throw new Error(`no migration for a franchise from version ${v}`);
    s = step(s); v++; s['version'] = v;
  }
  return s;
}

/** The ranges a player's ratings and body may take: the standard, or a sandboxed league's widest (`SANDBOX_PLAYER_BOUNDS`). */
export interface PlayerBounds { rating: readonly [number, number]; heightIn: readonly [number, number]; weightLb: readonly [number, number] }

export function playerBounds(sandboxed: boolean, cfg: FranchiseConfig = DEFAULT_FRANCHISE_CONFIG): PlayerBounds {
  return sandboxed ? SANDBOX_PLAYER_BOUNDS : { rating: [0, 100], heightIn: [cfg.heightIn.min, cfg.heightIn.max], weightLb: [cfg.weightLb.min, cfg.weightLb.max] };
}

/** Problems with one player's fields (shape and ranges). */
export function playerErrors(p: unknown, path: string, cfg: FranchiseConfig = DEFAULT_FRANCHISE_CONFIG, b: PlayerBounds = playerBounds(false, cfg)): Issue[] {
  const out: Issue[] = [], err = (f: string, message: string): void => { out.push({ level: 'error', path: `${path}.${f}`, message }); };
  if (!isObj(p)) return [{ level: 'error', path, message: 'Not a player.' }];
  if (typeof p['id'] !== 'string' || !p['id']) err('id', 'Missing id.');
  for (const f of ['firstName', 'lastName', 'origin']) if (typeof p[f] !== 'string' || !(p[f] as string).trim()) err(f, `Missing ${f}.`);
  if (!isPosition(p['position'])) err('position', `Unknown position ${String(p['position'])}.`);
  if (p['trainedAt'] !== undefined && !isPosition(p['trainedAt'])) err('trainedAt', `Unknown position ${String(p['trainedAt'])}.`);
  if (!isInt(p['jersey'], 0, 99)) err('jersey', 'Jersey must be 0–99.');
  if (!isInt(p['birthYear'], 1800, 2400)) err('birthYear', 'Bad birth year.');
  if (!isInt(p['experience'], 0, cfg.ages.max)) err('experience', 'Bad experience.');
  if (!isInt(p['heightIn'], b.heightIn[0], b.heightIn[1])) err('heightIn', 'Height out of range.');
  if (!isInt(p['weightLb'], b.weightLb[0], b.weightLb[1])) err('weightLb', 'Weight out of range.');
  if (p['handedness'] !== 'R' && p['handedness'] !== 'L') err('handedness', 'Handedness is R or L.');
  const r = p['ratings'];
  if (!isObj(r)) err('ratings', 'Missing ratings.');
  else for (const k of RATING_KEYS) if (!isInt(r[k], b.rating[0], b.rating[1])) err(`ratings.${k}`, `${k} must be a whole number ${b.rating[0]}–${b.rating[1]}.`);
  if (!isInt(p['potential'], b.rating[0], b.rating[1])) err('potential', `Potential must be ${b.rating[0]}–${b.rating[1]}.`);
  if (typeof p['devCurve'] !== 'string' || !(p['devCurve'] in DEV_CURVES)) err('devCurve', 'Unknown development curve.');
  const pers = p['personality'];
  if (!isObj(pers)) err('personality', 'Missing personality.');
  else for (const k of PERSONALITY_KEYS) if (!isInt(pers[k], 0, 100)) err(`personality.${k}`, `${k} must be 0–100.`);
  if (!Array.isArray(p['traits']) || !(p['traits'] as unknown[]).every((t) => typeof t === 'string' && t in TRAITS)) err('traits', 'Unknown trait.');
  for (const f of ['draft', 'injury', 'contract']) if (p[f] !== null && !isObj(p[f])) err(f, `${f} is an object or null.`);
  if (p['startup'] !== undefined && p['startup'] !== null && !isObj(p['startup'])) err('startup', 'startup is an object or null.');
  return out;
}

/**
 * Check a whole franchise (call it on every load: a save that fails is never used). Errors only; roster
 * thin spots (warnings) are left to the roster screen.
 */
export function validateFranchise(raw: unknown, cfg: FranchiseConfig = DEFAULT_FRANCHISE_CONFIG): { ok: boolean; errors: Issue[] } {
  const errors: Issue[] = [], err = (path: string, message: string): void => { errors.push({ level: 'error', path, message }); };
  if (!isObj(raw) || raw['kind'] !== 'franchise') return { ok: false, errors: [{ level: 'error', path: 'kind', message: 'Not a franchise save.' }] };
  if (raw['version'] !== FRANCHISE_VERSION) err('version', `Version ${String(raw['version'])}; this game reads ${FRANCHISE_VERSION} (migrate first).`);
  if (typeof raw['id'] !== 'string') err('id', 'Missing id.');
  if (!isInt(raw['seed'], 0, 0xffffffff)) err('seed', 'Seed must be a 32-bit whole number.');
  if (!isInt(raw['nextPlayerNo'], 1, Number.MAX_SAFE_INTEGER)) err('nextPlayerNo', 'Bad player counter.');
  const clock = raw['clock'];
  if (!isObj(clock) || !isInt(clock['year'], 1800, 2400) || !(PHASES as readonly unknown[]).includes(clock['phase']) || !isInt(clock['week'], 0, 60)) err('clock', 'Bad season clock.');
  const league = raw['league'];
  if (!isObj(league) || league['kind'] !== 'league' || !Array.isArray(league['teams'])) { err('league', 'Missing league.'); return { ok: false, errors }; }
  for (const e of validateLeague(league as unknown as LeagueSpec).errors) err(`league.${e.path}`, e.message);
  const teamIds = new Set((league['teams'] as Json[]).map((t) => t['id'] as string));
  const players = raw['players'], rosters = raw['rosters'], charts = raw['depthCharts'];
  if (!isObj(players) || !isObj(rosters) || !isObj(charts)) { err('players', 'Missing players, rosters or depth charts.'); return { ok: false, errors }; }
  // A league whose sandbox was ever used (`extra.sandbox`, kept as `{}` once it's all set back) may hold players past the standard ranges.
  const bounds = playerBounds(isObj(raw['extra']) && isObj((raw['extra'] as Json)['sandbox']), cfg);
  for (const [id, p] of Object.entries(players)) {
    errors.push(...playerErrors(p, `players.${id}`, cfg, bounds));
    if (isObj(p) && p['id'] !== id) err(`players.${id}.id`, `Player stored under ${id} has id ${String(p['id'])}.`);
  }
  const user = raw['userTeamId'];
  if (user !== null && !(typeof user === 'string' && teamIds.has(user))) err('userTeamId', 'The user team is not in the league.');
  const seen = new Set<string>();
  for (const t of teamIds) {
    const r = rosters[t], c = charts[t];
    if (!isObj(r) || r['teamId'] !== t || !ROSTER_LISTS.every((l) => Array.isArray(r[l]))) { err(`rosters.${t}`, `Bad roster for ${t}.`); continue; }
    if (!isObj(c) || c['teamId'] !== t || !isObj(c['slots'])) { err(`depthCharts.${t}`, `Bad depth chart for ${t}.`); continue; }
    for (const l of ROSTER_LISTS) for (const id of r[l] as string[]) {
      if (seen.has(id)) err(`rosters.${t}.${l}`, `${id} is on more than one list.`);
      seen.add(id);
    }
  }
  for (const k of Object.keys(rosters)) if (!teamIds.has(k)) err(`rosters.${k}`, `Roster for ${k}, which isn't in the league.`);
  if (errors.length === 0) errors.push(...draftErrors(raw));
  if (errors.length === 0) {
    const s = raw as unknown as FranchiseState;
    for (const t of teamIds) errors.push(...rosterIssues(s, t, cfg.roster).filter((i) => i.level === 'error'));
    const maxNo = Math.max(0, ...Object.keys(s.players).map((id) => Number(id.slice(1))).filter(Number.isFinite));
    if (s.nextPlayerNo <= maxNo) err('nextPlayerNo', 'The player counter is behind an existing player id.');
  }
  return { ok: errors.length === 0, errors };
}

/** Add a player under the next free id; returns the new state and the id given. */
export function addPlayer(state: FranchiseState, p: Omit<Player, 'id'>): { state: FranchiseState; id: string } {
  const id = playerIdOf(state.nextPlayerNo);
  return { id, state: { ...state, players: { ...state.players, [id]: { ...p, id } }, nextPlayerNo: state.nextPlayerNo + 1 } };
}
