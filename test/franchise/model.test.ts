import { describe, expect, it } from 'vitest';
import { DEFAULT_RATINGS, RATING_KEYS } from '../../engine/src';
import { generateLeague } from '../../src/teams';
import {
  addPlayer, ageOf, assignPlayer, baselineOf, baselineRatings, canPlaySlot, careerAges, DEFAULT_ROSTER_CONFIG, DEPTH_SLOT_SPECS,
  DEPTH_SLOTS, deriveSeed, devPhase, FRANCHISE_VERSION, migrateFranchise, newFranchise, nextPhase, nextWeek, overallOf, PHASES,
  POSITION_SPECS, POSITIONS, releasePlayer, rosterIssues, setDepthSlot, startClock, toEngineRatings, validateFranchise, whereIs,
  type FranchiseState,
} from '../../src/franchise';
import { testPlayer } from './helpers';

const league = generateLeague(7);
const fresh = (): FranchiseState => newFranchise({ seed: 42, league });
const json = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

describe('positions and ratings', () => {
  it('every position has a body, numbers, an overall and an engine role or special teams', () => {
    for (const p of POSITIONS) {
      const s = POSITION_SPECS[p];
      expect(s.heightIn.mean).toBeGreaterThan(60);
      expect(s.numbers.length).toBeGreaterThan(0);
      expect(Object.keys(s.overall).length).toBeGreaterThan(0);
      if (s.side === 'special') expect(s.engineRole).toBeNull(); else expect(s.engineRole).not.toBeNull();
      for (const k of RATING_KEYS) expect(baselineOf(p, k)).toBeGreaterThanOrEqual(0);
    }
  });

  it('positions read as their bodies and skills: linemen big and strong, corners fast', () => {
    expect(POSITION_SPECS.OG.weightLb.mean).toBeGreaterThan(POSITION_SPECS.CB.weightLb.mean + 100);
    expect(baselineOf('OT', 'strength')).toBeGreaterThan(baselineOf('WR', 'strength'));
    expect(baselineOf('CB', 'speed')).toBeGreaterThan(baselineOf('OG', 'speed') + 30);
    expect(baselineOf('QB', 'throwPower')).toBeGreaterThan(baselineOf('WR', 'throwPower'));
  });

  it('a league-average starter maps to the engine neutral on every key', () => {
    for (const p of POSITIONS) for (const k of RATING_KEYS) expect(toEngineRatings(p, baselineRatings(p))[k]).toBe(DEFAULT_RATINGS.neutral);
  });

  it('maps relative to the position baseline, scaled and clamped', () => {
    const r = { ...baselineRatings('CB'), speed: baselineOf('CB', 'speed') + 6, coverage: 0 };
    const e = toEngineRatings('CB', r);
    expect(e.speed).toBe(56);
    expect(e.coverage).toBe(0);
    expect(toEngineRatings('CB', r, { scale: 2, neutral: 50, max: 100 }).speed).toBe(62);
    expect(toEngineRatings('OT', { ...baselineRatings('OT'), passBlock: 100 }, { scale: 5, neutral: 50, max: 100 }).passBlock).toBe(100);
  });

  it('overall is the weighted mean of the position weights', () => {
    expect(overallOf('K', { ...baselineRatings('K'), kickPower: 70, kickAccuracy: 90 })).toBe(82);
    expect(overallOf('CB', baselineRatings('CB'))).toBeGreaterThan(overallOf('OT', baselineRatings('CB')));
  });
});

describe('depth chart slots', () => {
  it('every slot has eligible positions; the engine receiver letters are slots', () => {
    for (const s of DEPTH_SLOTS) expect(DEPTH_SLOT_SPECS[s].eligible.length).toBeGreaterThan(0);
    for (const s of ['X', 'Z', 'Y', 'H', 'RB', 'QB', 'LT', 'C', 'K', 'P']) expect(DEPTH_SLOTS).toContain(s);
    expect(canPlaySlot('LT', 'OT')).toBe(true);
    expect(canPlaySlot('LT', 'CB')).toBe(false);
  });
});

describe('players', () => {
  it('age comes from the birth year; careers shift by position', () => {
    expect(ageOf({ birthYear: 2001 }, 2027)).toBe(26);
    expect(careerAges({ devCurve: 'standard', position: 'QB' }).peakAge).toBeGreaterThan(careerAges({ devCurve: 'standard', position: 'RB' }).peakAge);
    expect(devPhase({ devCurve: 'standard', position: 'WR', birthYear: 2005 }, 2027)).toBe('growing');
    expect(devPhase({ devCurve: 'standard', position: 'WR', birthYear: 1999 }, 2027)).toBe('peak');
    expect(devPhase({ devCurve: 'standard', position: 'WR', birthYear: 1994 }, 2027)).toBe('declining');
  });
});

describe('seeds', () => {
  it('derived seeds are stable, 32-bit and differ by label', () => {
    expect(deriveSeed(1, 'roster', 'a')).toBe(deriveSeed(1, 'roster', 'a'));
    expect(deriveSeed(1, 'roster', 'a')).not.toBe(deriveSeed(1, 'roster', 'b'));
    expect(deriveSeed(1, 'roster')).not.toBe(deriveSeed(2, 'roster'));
    expect(deriveSeed(99, 'x')).toBeGreaterThanOrEqual(0);
    expect(deriveSeed(99, 'x')).toBeLessThan(2 ** 32);
  });
});

describe('season clock', () => {
  it('walks the year in order and turns over after free agency', () => {
    let c = startClock(2027);
    expect(c).toEqual({ year: 2027, phase: 'preseason', week: 1 });
    const seen: string[] = [];
    for (let i = 0; i < 200 && !(c.year === 2028 && c.phase === 'preseason'); i++) { seen.push(c.phase); c = nextWeek(c); }
    expect([...new Set(seen)]).toEqual([...PHASES]);
    expect(seen.filter((p) => p === 'regular_season').length).toBe(18);
    expect(nextPhase({ year: 2030, phase: 'free_agency', week: 0 })).toEqual({ year: 2031, phase: 'preseason', week: 1 });
  });
});

describe('franchise state', () => {
  it('a new franchise has a roster and depth chart per team and validates', () => {
    const s = fresh();
    expect(Object.keys(s.rosters)).toHaveLength(league.teams.length);
    expect(s.version).toBe(FRANCHISE_VERSION);
    expect(validateFranchise(json(s))).toEqual({ ok: true, errors: [] });
  });

  it('addPlayer gives increasing ids; assign and release keep a player on one list only', () => {
    const team = league.teams[0]!.id, other = league.teams[1]!.id;
    let s = fresh();
    const a = addPlayer(s, testPlayer('QB')); s = a.state;
    const b = addPlayer(s, testPlayer('WR')); s = b.state;
    expect([a.id, b.id]).toEqual(['p000001', 'p000002']);
    const before = json(s);
    s = assignPlayer(s, a.id, team);
    expect(json(before)).toEqual(before);
    s = setDepthSlot(s, team, 'QB', [a.id]);
    s = assignPlayer(s, a.id, other, 'practice');
    expect(whereIs(s, a.id)).toEqual({ teamId: other, list: 'practice' });
    expect(s.rosters[team]!.active).toEqual([]);
    expect(s.depthCharts[team]!.slots.QB).toEqual([]);
    s = releasePlayer(s, a.id);
    expect(whereIs(s, a.id)).toBeNull();
    expect(validateFranchise(json(s)).ok).toBe(true);
  });

  it('depth chart slots take only active players; out of position is allowed, as a warning', () => {
    const team = league.teams[0]!.id;
    let s = fresh();
    const a = addPlayer(s, testPlayer('CB')); s = assignPlayer(a.state, a.id, team);
    expect(rosterIssues(setDepthSlot(s, team, 'QB', [a.id]), team).some((i) => i.level === 'warning' && i.message.includes('out of position'))).toBe(true);
    expect(() => setDepthSlot(s, team, 'QB', ['p999999'])).toThrow();
    expect(() => setDepthSlot(s, team, 'CB1', [a.id, a.id])).toThrow();
    s = setDepthSlot(s, team, 'CB1', [a.id]);
    s = assignPlayer(s, a.id, team, 'reserve');
    expect(s.depthCharts[team]!.slots.CB1).toEqual([]);
  });

  it('roster checks: too many players is an error, thin positions a warning', () => {
    const team = league.teams[0]!.id;
    let s = fresh();
    for (let i = 0; i < DEFAULT_ROSTER_CONFIG.activeMax + 1; i++) { const a = addPlayer(s, testPlayer('LB')); s = assignPlayer(a.state, a.id, team); }
    const issues = rosterIssues(s, team);
    expect(issues.some((i) => i.level === 'error' && i.path.endsWith('.active'))).toBe(true);
    expect(issues.some((i) => i.level === 'warning' && i.message.includes('QB'))).toBe(true);
    expect(validateFranchise(json(s)).ok).toBe(false);
  });

  it('validation catches bad players, double listing and a stale id counter', () => {
    const team = league.teams[0]!.id;
    const a = addPlayer(fresh(), testPlayer('RB'));
    let s = assignPlayer(a.state, a.id, team);
    const bad = json(s); bad.players[a.id]!.ratings.speed = 140;
    expect(validateFranchise(bad).errors.map((e) => e.path)).toContain(`players.${a.id}.ratings.speed`);
    const twice = json(s); twice.rosters[league.teams[1]!.id]!.active.push(a.id);
    expect(validateFranchise(twice).ok).toBe(false);
    const stale = json(s); stale.nextPlayerNo = 1;
    expect(validateFranchise(stale).ok).toBe(false);
    expect(validateFranchise({ kind: 'team' }).ok).toBe(false);
    expect(validateFranchise(null).ok).toBe(false);
    s = releasePlayer(s, a.id);
    expect(validateFranchise(json(s)).ok).toBe(true);
  });

  it('migrate brings an unversioned draft up to date and refuses a newer save', () => {
    const { version: _v, extra: _e, ...draft } = fresh();
    const m = migrateFranchise(json(draft)) as FranchiseState;
    expect(m.version).toBe(FRANCHISE_VERSION);
    expect(m.extra).toEqual({ explore: { views: [] }, career: { games: [], players: {}, follow: [] }, draft: null, league: null, cap: { dead: {} } });
    expect(validateFranchise(m).ok).toBe(true);
    expect(() => migrateFranchise({ ...fresh(), version: FRANCHISE_VERSION + 1 })).toThrow();
    expect(migrateFranchise({ kind: 'league' })).toEqual({ kind: 'league' });
  });

  it('is deterministic and JSON round-trips', () => {
    expect(json(fresh())).toEqual(fresh());
  });
});
