// The fictional league is safe by construction: the shipped word lists (src/teams/names.ts) hold no real team's
// nickname, so no seed can make one. The real names live only in the test fixture, which is never bundled.
import { describe, expect, it } from 'vitest';
import { CITIES, generateLeague, LEAGUE_LIMITS, NICKNAMES, TEAM_OPTIONS, withDefaults } from '../../src/teams';
import { nicknameKeys, REAL_TEAMS } from './fixtures/real_teams';

const realKeys = new Map<string, string[]>();
for (const t of REAL_TEAMS) for (const k of nicknameKeys(t.nickname)) realKeys.set(k, [...(realKeys.get(k) ?? []), `${t.place} ${t.nickname} (${t.league})`]);
const realMatches = (nickname: string): string[] => [...new Set(nicknameKeys(nickname).flatMap((k) => realKeys.get(k) ?? []))];
const shipped = NICKNAMES.map(([n]) => n);
const words = (s: string): string => ` ${s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;
/** A real team's place names a shipped city: "Tampa Bay" and "Tampa", "Kansas City" and "Kansas City". */
const sameCity = (place: string, city: string): boolean => words(place).includes(words(city)) || words(city).includes(words(place));

describe('real team names (test-only fixture)', () => {
  it('covers the major and notable leagues', () => {
    expect(REAL_TEAMS.length).toBeGreaterThan(1000);
    const leagues = new Set(REAL_TEAMS.map((t) => t.league));
    for (const l of ['NFL', 'CFL', 'USFL', 'XFL', 'UFL', 'AAF', 'WLAF', 'NBA', 'WNBA', 'MLB', 'NHL', 'MLS', 'NCAA FBS', 'NCAA FCS', 'Minor league baseball']) expect(leagues).toContain(l);
    for (const t of REAL_TEAMS) { expect(t.place, JSON.stringify(t)).toBeTruthy(); expect(t.nickname, JSON.stringify(t)).toBeTruthy(); }
  });

  it('matches across case, spacing and plurals', () => {
    for (const n of ['Bears', 'packers', ' 49ERS ', 'Tiger-Cats', 'Blue  Bombers', 'Commanders', 'Redskins', 'Oilers', 'Tornado', 'Dynamos']) expect(realMatches(n), n).not.toEqual([]);
  });

  it('lives under test/: nothing shipped imports it or carries the old block list', () => {
    const sources = import.meta.glob<string>('../../src/**/*', { query: '?raw', import: 'default', eager: true });
    expect(Object.keys(sources).length).toBeGreaterThan(20);
    for (const [f, text] of Object.entries(sources)) expect(text, f).not.toMatch(/real_teams|real_names|REAL_PRO_NICKNAMES|isRealNickname|from ['"][./]*test\//);
  });
});

describe('shipped text', () => {
  it('carries no league, event or brand marks outside code comments', () => {
    const files = {
      ...import.meta.glob<string>('../../src/**/*.{ts,css,html}', { query: '?raw', import: 'default', eager: true }),
      ...import.meta.glob<string>('../../licences/*.json', { query: '?raw', import: 'default', eager: true }),
      ...import.meta.glob<string>('../../index.html', { query: '?raw', import: 'default', eager: true }),
    };
    const marks = /\bNFL\b|\bNCAA\b|super ?bowl|pro ?bowl|monday night|red ?zone|colou?r ?rush|retro bowl/i;
    for (const [f, text] of Object.entries(files)) {
      // Code comments aren't shipped text; nor are the vendored data package's theme token names (`--nfl-bg`…, its API).
      const code = f.endsWith('.ts') ? text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/ .*$/gm, '')
        : f.endsWith('.css') ? text.replace(/--nfl-[\w-]+/g, '') : text;
      expect(code.match(marks)?.[0], f).toBeUndefined();
    }
  });
});

describe('shipped word lists', () => {
  it('(a) no nickname belongs to a real team in a city the league can use', () => {
    const clashes = REAL_TEAMS.filter((t) => CITIES.some((c) => sameCity(t.place, c.name)) && shipped.some((n) => nicknameKeys(n).some((k) => nicknameKeys(t.nickname).includes(k))));
    expect(clashes).toEqual([]);
  });

  it('(b) no nickname is any real team nickname in the fixture, anywhere', () => {
    expect(shipped.map((n) => [n, realMatches(n)] as const).filter(([, m]) => m.length)).toEqual([]);
  });

  it('the team form\'s default nickname is not a real one either', () => {
    expect(realMatches(withDefaults({}).nickname)).toEqual([]);
  });

  it('a generated league never names a real team, across many seeds', () => {
    for (let seed = 1; seed <= 60; seed++) for (const t of generateLeague(seed).teams) expect(realMatches(t.nickname), `${t.city} ${t.nickname}`).toEqual([]);
    // 60 leagues against ~2,000 real names: slow on a loaded runner.
  }, 30_000);

  it('has enough distinct names for the largest league, each with a known emblem', () => {
    expect(new Set(shipped.map((n) => n.toLowerCase())).size).toBe(NICKNAMES.length);
    expect(new Set(CITIES.map((c) => c.name)).size).toBe(CITIES.length);
    expect(LEAGUE_LIMITS.maxTeams).toBeGreaterThanOrEqual(64);
    for (const [, emblem] of NICKNAMES) expect(TEAM_OPTIONS.emblems).toContain(emblem);
  });
});
