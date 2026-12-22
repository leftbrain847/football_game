/**
 * The league: fictional teams in conferences and divisions, as plain JSON. generateLeague(seed) builds one: same
 * seed, same league, in every JavaScript engine. Settings live in DEFAULT_LEAGUE_CONFIG.
 *
 *   league = { kind: 'league', version, id, name, seed, season,
 *              conferences: [{ id, name, abbreviation, divisions: [{ id, name, teams: [teamId] }] }],
 *              teams: [TeamSpec] }
 */
import { CITIES, LEAGUE_NAMES, NICKNAMES, REGIONS, STADIUM_FORMS, STADIUM_WORDS, type City, type Region } from './names';
import { abbreviate, randomTeam, slug } from './generate';
import { hueGap } from './colors';
import { choose, seeded, shuffle } from './rng';
import { TEAM_GEN } from './generate';
import { validateTeam, teamName } from './spec';
import type { SpecError, TeamSpec } from './types';

export interface Division { id: string; name: string; teams: string[] }
export interface Conference { id: string; name: string; abbreviation: string; divisions: Division[] }
export interface LeagueSpec {
  kind: 'league';
  version: number;
  id: string;
  name: string;
  seed: number;
  season: number;
  conferences: Conference[];
  teams: TeamSpec[];
  extra?: Record<string, unknown>;
}

export const LEAGUE_VERSION = 1;

export interface LeagueConfig {
  conferences: number;
  divisionsPerConference: number;
  teamsPerDivision: number;
  season: number;
  conferenceNames: [string, string][];  // [name, abbreviation]
  divisionNames: string[];
  /** Divisions named after regions (North, South...) take their cities from that region when they can. */
  regional: boolean;
  /** Teams in one division keep primaries at least this far apart in hue (degrees) when the pool allows. */
  divisionHueGap: number;
}

/** Ranges for LeagueConfig (a settings form reads these). Teams in all can't exceed the name lists. */
export const LEAGUE_LIMITS = {
  conferences: { min: 1, max: 4 },
  divisionsPerConference: { min: 1, max: 4 },
  teamsPerDivision: { min: 2, max: 8 },
  season: { min: 1900, max: 2200 },
  maxTeams: Math.min(CITIES.length, NICKNAMES.length),
};

export const DEFAULT_LEAGUE_CONFIG: LeagueConfig = {
  conferences: 2,
  divisionsPerConference: 4,
  teamsPerDivision: 4,
  season: 2027,
  conferenceNames: [['Liberty Conference', 'LC'], ['Frontier Conference', 'FC'], ['Harbor Conference', 'HC'], ['Summit Conference', 'SC']],
  divisionNames: ['East', 'North', 'South', 'West'],
  regional: true,
  divisionHueGap: 30,
};

const clampInt = (v: number, r: { min: number; max: number }): number => Math.min(r.max, Math.max(r.min, Math.round(v)));

/** The config with counts in range and the total within the name lists. */
export function clampLeagueConfig(c: Partial<LeagueConfig> = {}): LeagueConfig {
  const out = { ...DEFAULT_LEAGUE_CONFIG, ...c };
  out.conferences = clampInt(out.conferences, LEAGUE_LIMITS.conferences);
  out.divisionsPerConference = clampInt(out.divisionsPerConference, LEAGUE_LIMITS.divisionsPerConference);
  out.teamsPerDivision = clampInt(out.teamsPerDivision, LEAGUE_LIMITS.teamsPerDivision);
  out.season = clampInt(out.season, LEAGUE_LIMITS.season);
  while (out.conferences * out.divisionsPerConference * out.teamsPerDivision > LEAGUE_LIMITS.maxTeams) out.teamsPerDivision--;
  return out;
}

/** A league from a seed. Same seed and config, same league. */
export function generateLeague(seed: number, config: Partial<LeagueConfig> = {}): LeagueSpec {
  const C = clampLeagueConfig(config), rand = seeded(seed);
  const nicknames = shuffle(rand, [...NICKNAMES]);
  const byRegion = new Map<Region, City[]>(REGIONS.map((r) => [r, shuffle(rand, CITIES.filter((c) => c.region === r))]));
  const used = new Set<string>();
  const takeCity = (region: Region | null): City => {
    const pool = (region && byRegion.get(region)?.filter((c) => !used.has(c.name))) || [];
    const c = pool.length ? pool[0]! : shuffle(rand, CITIES.filter((x) => !used.has(x.name)))[0]!;
    used.add(c.name);
    return c;
  };
  const abbrs = new Set<string>(), stadiums = new Set<string>(), teams: TeamSpec[] = [], conferences: Conference[] = [];
  for (let ci = 0; ci < C.conferences; ci++) {
    const [cname, cabbr] = C.conferenceNames[ci] ?? [`Conference ${ci + 1}`, `C${ci + 1}`];
    const conf: Conference = { id: slug(cname), name: cname, abbreviation: cabbr, divisions: [] };
    for (let di = 0; di < C.divisionsPerConference; di++) {
      const dname = C.divisionNames[di] ?? `Division ${di + 1}`;
      const region = C.regional && (REGIONS as readonly string[]).includes(dname.toLowerCase()) ? (dname.toLowerCase() as Region) : null;
      const div: Division = { id: slug(`${cabbr}_${dname}`), name: `${cabbr} ${dname}`, teams: [] };
      const primaries: string[] = [];
      for (let ti = 0; ti < C.teamsPerDivision; ti++) {
        const city = takeCity(region), [nickname, emblem] = nicknames[teams.length]!;
        const abbreviation = abbreviate(city.name, nickname, abbrs);
        abbrs.add(abbreviation);
        const spread = TEAM_GEN.primaries.filter((p) => primaries.every((q) => p !== q && (hueGap(p, q) >= C.divisionHueGap || Number.isNaN(hueGap(p, q)))));
        const primary = choose(rand, spread.length ? spread : TEAM_GEN.primaries.filter((p) => !primaries.includes(p)));
        primaries.push(primary);
        let stadiumName = '';
        for (let k = 0; k < 8 && (!stadiumName || stadiums.has(stadiumName)); k++) stadiumName = choose(rand, STADIUM_FORMS).replace('{city}', city.name).replace('{word}', choose(rand, STADIUM_WORDS));
        if (stadiums.has(stadiumName)) stadiumName = `${city.name} ${nickname} Stadium`;
        stadiums.add(stadiumName);
        const team = randomTeam(rand, { city: city.name, nickname, emblem, primary, abbreviation, stadiumName });
        teams.push(team);
        div.teams.push(team.id);
      }
      conf.divisions.push(div);
    }
    conferences.push(conf);
  }
  const name = choose(rand, LEAGUE_NAMES);
  return { kind: 'league', version: LEAGUE_VERSION, id: slug(name), name, seed, season: C.season, conferences, teams };
}

/** Check a league: every team valid, ids, abbreviations and names unique, each team in exactly one division. */
export function validateLeague(league: LeagueSpec): { ok: boolean; errors: SpecError[] } {
  const errors: SpecError[] = [];
  if (league?.kind !== 'league') return { ok: false, errors: [{ path: 'kind', message: 'A league has "kind": "league".' }] };
  const ids = new Map<string, number>(), seen = (m: Map<string, number>, k: string): number => { m.set(k, (m.get(k) ?? 0) + 1); return m.get(k)!; };
  const abbrs = new Map<string, number>(), names = new Map<string, number>();
  league.teams.forEach((t, i) => {
    for (const e of validateTeam(t).errors) errors.push({ path: `teams.${i}.${e.path}`, message: `${teamName(t)}: ${e.message}` });
    if (seen(ids, t.id) === 2) errors.push({ path: `teams.${i}.id`, message: `Two teams share the id "${t.id}".` });
    if (seen(abbrs, t.abbreviation) === 2) errors.push({ path: `teams.${i}.abbreviation`, message: `Two teams share the abbreviation ${t.abbreviation}.` });
    if (seen(names, teamName(t).toLowerCase()) === 2) errors.push({ path: `teams.${i}.nickname`, message: `Two teams are both called ${teamName(t)}.` });
  });
  const placed = new Map<string, number>();
  for (const c of league.conferences) for (const d of c.divisions) for (const id of d.teams) {
    if (!ids.has(id)) errors.push({ path: `conferences.${c.id}.${d.id}`, message: `The ${d.name} division lists "${id}", which isn't a team in this league.` });
    if (seen(placed, id) === 2) errors.push({ path: `conferences.${c.id}.${d.id}`, message: `"${id}" is in more than one division.` });
  }
  for (const t of league.teams) if (!placed.has(t.id)) errors.push({ path: 'conferences', message: `${teamName(t)} isn't in any division.` });
  return { ok: errors.length === 0, errors };
}

/**
 * A league with one of its teams replaced by a team of your own: yours keeps its name, colours, uniforms and stadium
 * and takes the other's place (its id, so the divisions and schedule stand). Your abbreviation stays yours: another
 * team already using it gets a new one. A league may not hold two teams of one name, so that's an error, in words. Pure.
 */
export function withTeamIn(league: LeagueSpec, replaced: string, mine: TeamSpec): { ok: true; league: LeagueSpec; team: TeamSpec } | { ok: false; error: string } {
  if (!league.teams.some((t) => t.id === replaced)) return { ok: false, error: 'That team isn’t in this league.' };
  const others = league.teams.filter((t) => t.id !== replaced), name = teamName(mine).toLowerCase();
  const twin = others.find((t) => teamName(t).toLowerCase() === name);
  if (twin) return { ok: false, error: `This league already has the ${teamName(twin)}. Take their place, or rename your team.` };
  const team: TeamSpec = { ...mine, id: replaced };
  const taken = new Set([team.abbreviation, ...others.map((t) => t.abbreviation)]);
  const teams = league.teams.map((t) => {
    if (t.id === replaced) return team;
    return t.abbreviation === team.abbreviation ? { ...t, abbreviation: abbreviate(t.city, t.nickname, taken) } : t;
  });
  return { ok: true, league: { ...league, teams }, team };
}
