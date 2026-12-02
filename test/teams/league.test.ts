import { describe, expect, it } from 'vitest';
import {
  abbreviate, CITIES, clampLeagueConfig, contrast, generateLeague, isRealNickname, LEAGUE_LIMITS, NICKNAMES, randomPalette,
  randomTeam, REAL_PRO_NICKNAMES, resolveColor, resolveUniform, seeded, TEAM_GEN, TEAM_OPTIONS, validateLeague, validateTeam,
} from '../../src/teams';

describe('fictional names', () => {
  it('ships no real pro football nickname', () => {
    const real = NICKNAMES.map(([n]) => n).filter(isRealNickname);
    expect(real).toEqual([]);
  });

  it('the block list catches the real names, whatever the case', () => {
    for (const n of ['Bears', 'packers', ' 49ERS ', 'Tiger-Cats', 'Blue  Bombers', 'Commanders', 'Redskins', 'Oilers']) expect(isRealNickname(n)).toBe(true);
    expect(REAL_PRO_NICKNAMES.length).toBeGreaterThan(32);
    expect(isRealNickname('Otters')).toBe(false);
  });

  it('a generated league never uses a real nickname, across many seeds', () => {
    for (let seed = 1; seed <= 40; seed++) for (const t of generateLeague(seed).teams) expect(isRealNickname(t.nickname)).toBe(false);
  });

  it('has enough distinct names for the largest league', () => {
    expect(new Set(NICKNAMES.map(([n]) => n)).size).toBe(NICKNAMES.length);
    expect(new Set(CITIES.map((c) => c.name)).size).toBe(CITIES.length);
    expect(LEAGUE_LIMITS.maxTeams).toBeGreaterThanOrEqual(64);
    for (const [, emblem] of NICKNAMES) expect(TEAM_OPTIONS.emblems).toContain(emblem);
  });
});

describe('league generator', () => {
  it('is deterministic: same seed, same league', () => {
    expect(generateLeague(2027)).toEqual(generateLeague(2027));
    expect(generateLeague(1)).not.toEqual(generateLeague(2));
  });

  it('makes 32 valid teams in 2 conferences of 4 divisions of 4', () => {
    const L = generateLeague(7);
    expect(L.teams).toHaveLength(32);
    expect(L.conferences).toHaveLength(2);
    for (const c of L.conferences) { expect(c.divisions).toHaveLength(4); for (const d of c.divisions) expect(d.teams).toHaveLength(4); }
    expect(validateLeague(L)).toEqual({ ok: true, errors: [] });
    expect(JSON.parse(JSON.stringify(L))).toEqual(L);
  });

  it('keeps every team valid and unique across many seeds and sizes', () => {
    for (let seed = 100; seed < 130; seed++) expect(validateLeague(generateLeague(seed)).errors).toEqual([]);
    const big = generateLeague(3, { conferences: 4, divisionsPerConference: 4, teamsPerDivision: 4 });
    expect(big.teams).toHaveLength(64);
    expect(validateLeague(big).ok).toBe(true);
    const small = generateLeague(3, { conferences: 1, divisionsPerConference: 1, teamsPerDivision: 2 });
    expect(small.teams).toHaveLength(2);
  });

  it('regional divisions take cities from their region', () => {
    const L = generateLeague(11);
    for (const c of L.conferences) for (const d of c.divisions) {
      const region = d.name.split(' ').pop()!.toLowerCase();
      for (const id of d.teams) {
        const t = L.teams.find((x) => x.id === id)!;
        expect(CITIES.find((x) => x.name === t.city)?.region).toBe(region);
      }
    }
  });

  it('clamps its config to the limits', () => {
    const c = clampLeagueConfig({ conferences: 9, divisionsPerConference: 9, teamsPerDivision: 99 });
    expect(c.conferences * c.divisionsPerConference * c.teamsPerDivision).toBeLessThanOrEqual(LEAGUE_LIMITS.maxTeams);
  });

  it('validateLeague catches duplicates and teams outside any division', () => {
    const L = generateLeague(5);
    const dup = { ...L, teams: [...L.teams, L.teams[0]!] };
    expect(validateLeague(dup).ok).toBe(false);
    const missing = { ...L, conferences: L.conferences.map((c) => ({ ...c, divisions: c.divisions.map((d) => ({ ...d, teams: d.teams.slice(1) })) })) };
    expect(validateLeague(missing).errors.some((e) => /isn't in any division/.test(e.message))).toBe(true);
  });
});

describe('coherent colours', () => {
  it('palettes have a secondary that stands apart from the primary', () => {
    for (let s = 1; s < 200; s++) {
      const p = randomPalette(seeded(s));
      for (const c of Object.values(p)) expect(c).toMatch(/^#[0-9a-f]{6}$/);
      expect(contrast(p.primary, p.secondary)).toBeGreaterThanOrEqual(TEAM_GEN.minSecondaryContrast);
    }
  });

  it('jersey numbers read against the jersey in every generated uniform', () => {
    for (let seed = 1; seed <= 10; seed++) for (const t of generateLeague(seed).teams) for (const set of TEAM_OPTIONS.uniformSets) {
      const u = resolveUniform(t, set);
      expect(contrast(u.jersey.number.fill, u.jersey.body)).toBeGreaterThanOrEqual(TEAM_GEN.minNumberContrast);
      expect(u.helmet.stripe.colors.length).toBeGreaterThan(0);
    }
  });

  it('teams in one division have different primaries', () => {
    const L = generateLeague(9);
    for (const c of L.conferences) for (const d of c.divisions) {
      const prim = d.teams.map((id) => L.teams.find((t) => t.id === id)!.palette.primary);
      expect(new Set(prim).size).toBe(prim.length);
    }
  });

  it('a random team is valid with its own abbreviation', () => {
    const t = randomTeam(seeded(4), { city: 'Harbor Bay', nickname: 'Otters' });
    expect(validateTeam(t).ok).toBe(true);
    expect(t.abbreviation).toBe('HB');
    expect(resolveColor(t.uniforms.home.jersey.body, t.palette)).toBeTruthy();
  });

  it('abbreviate avoids ones already taken', () => {
    expect(abbreviate('Omaha', 'Owls')).toBe('OMA');
    expect(abbreviate('Kansas City', 'Comets')).toBe('KC');
    const taken = new Set(['KC', 'KCI']);
    expect(taken.has(abbreviate('Kansas City', 'Comets', taken))).toBe(false);
    expect(abbreviate('St. Louis', 'Stags')).toMatch(/^[A-Z]{2,4}$/);
  });
});
