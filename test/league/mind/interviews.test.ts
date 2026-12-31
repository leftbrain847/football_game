import { beforeAll, describe, expect, it } from 'vitest';
import { availablePlayers, draftOf, makePick, PERSONALITY_KEYS, simRest, startFranchise, type FranchiseState, type PlayerId } from '../../../src/franchise';
import { DEV_CURVE_IDS } from '../../../src/franchise/config';
import { DEFAULT_GEN } from '../../../src/franchise/genconfig';
import { basisOf, characterOf, surenessOf } from '../../../src/franchise/mind/character';
import { canInterview, DEFAULT_INTERVIEW_CONFIG as C, guessType, interview, interviewsNow, interviewsOf, wasInterviewed } from '../../../src/franchise/mind/interviews';
import { careerAges } from '../../../src/franchise/player';
import { DEFAULT_LEAGUE_SIM_CONFIG } from '../../../src/league/config';
import { growthRate, growthShown, overallChange } from '../../../src/league/develop';
import { characterIn, looksAt } from '../../../src/league/mind/know';
import { summersLeft, typeRead } from '../../../src/league/mind/growth_type';

let pre: FranchiseState, pool: PlayerId[];
beforeAll(() => {
  pre = startFranchise(41, 'pre_draft', { year: 2026 });
  pre = { ...pre, userTeamId: pre.league.teams[3]!.id };
  pool = [...draftOf(pre)!.pool];
});
const all = (s: FranchiseState, ids: readonly PlayerId[]): FranchiseState => ids.reduce((x, id) => interview(x, id), s);

describe('ten interviews a year', () => {
  it('are spent one a man, on men still there, and then there are none', () => {
    expect(C.perYear).toBe(10);
    expect(interviewsNow(pre)).toEqual({ held: [], left: 10 });
    const s = all(pre, pool.slice(0, 10));
    expect(interviewsNow(s)).toEqual({ held: pool.slice(0, 10), left: 0 });
    expect(canInterview(s, pool[10]!)).toBe(false);
    expect(interview(s, pool[10]!)).toBe(s);
    const one = interview(pre, pool[0]!);
    expect(interview(one, pool[0]!)).toBe(one);
    expect(wasInterviewed(one, pool[0]!)).toBe(true);
    expect(wasInterviewed(one, pool[1]!)).toBe(false);
    const gone = makePick(pre, pool[2]!);
    expect(availablePlayers(draftOf(gone)!)).not.toContain(pool[2]);
    expect(interview(gone, pool[2]!)).toBe(gone);
    expect(interview(pre, 'nobody')).toBe(pre);
    expect(interview(pre, pre.rosters[pre.userTeamId!]!.active[0]!)).toBe(pre);
  });
  it('are for a rookie draft and a team of yours only', () => {
    const full = startFranchise(41, 'full_draft', { year: 2026 });
    const mine = { ...full, userTeamId: full.league.teams[0]!.id };
    expect(interviewsNow(mine)).toBeNull();
    expect(interview(mine, draftOf(mine)!.pool[0]!)).toBe(mine);
    expect(interviewsNow({ ...pre, userTeamId: null })).toBeNull();
    expect(interviewsNow(startFranchise(41, 'post_draft', { year: 2026 }))).toBeNull();
  });
  it('start again the next year, and last year’s are kept', () => {
    const s = all(pre, pool.slice(0, 10)), d = draftOf(s)!;
    const next: FranchiseState = { ...s, extra: { ...s.extra, draft: { ...d, year: d.year + 1, seasonYear: d.seasonYear + 1 } } };
    expect(interviewsNow(next)!.left).toBe(10);
    const t = interview(next, pool[20]!);
    expect(interviewsOf(t)).toEqual({ [d.year]: pool.slice(0, 10), [d.year + 1]: [pool[20]] });
  });
  it('a broken list in a save reads as none', () => {
    for (const bad of ['junk', 3, null, ['p1'], { 2025: 'x' }, { 2025: [4, 'nobody'] }]) {
      expect(interviewsOf({ ...pre, extra: { ...pre.extra, interviews: bad } })).toEqual({});
    }
  });
});

describe('what an interview tells you', () => {
  it('who he is, more surely, and still not for certain', () => {
    const id = pool[0]!, s = interview(pre, id), was = characterIn(pre, id)!.character, now = characterIn(s, id)!;
    for (const k of PERSONALITY_KEYS) {
      expect(now.character[k].sd).toBeLessThan(was[k].sd * 0.7);
      expect(surenessOf(was[k])).toBe('guess');
      expect(surenessOf(now.character[k])).toBe('likely');
    }
    expect(basisOf(now.looks)).toBe('A first look and your interview before the draft');
    expect(basisOf({ seasons: [1, 2], own: [2], interviewed: true })).toBe('A first look and your interview before the draft, then 2 seasons in the league, 1 of them on your team');
    // Nobody else is any clearer, and he is as he was to you without it.
    expect(characterIn(s, pool[1]!)).toEqual(characterIn(pre, pool[1]!));
    expect(looksAt(pre, id).interviewed).toBeUndefined();
  });
  it('is as good as it says it is over a whole class', () => {
    let miss = 0, sd = 0, n = 0;
    for (const id of pool) for (const k of PERSONALITY_KEYS) {
      const p = pre.players[id]!, e = characterOf(pre.seed, p, { seasons: [], own: [], interviewed: true })[k];
      miss += (e.mean - p.personality[k]) ** 2; sd = e.sd; n++;
    }
    expect(Math.abs(Math.sqrt(miss / n) / sd - 1)).toBeLessThan(0.1);
  });
  it('a growth type that is right as often as it says, and wrong some of the time', () => {
    const N = 20000, said = new Map<string, { n: number; right: number; chance: number }>();
    const total = DEV_CURVE_IDS.reduce((a, t) => a + DEFAULT_GEN.devCurves[t], 0);
    let i = 0;
    for (const t of DEV_CURVE_IDS) for (let k = 0; k < (N * DEFAULT_GEN.devCurves[t]) / total; k++) {
      const g = guessType(9, { id: `m${i++}`, devCurve: t }), r = said.get(g.type) ?? { n: 0, right: 0, chance: g.chance };
      r.n++; r.right += Number(g.type === t);
      said.set(g.type, r);
      expect(g.chance).toBe(r.chance);
    }
    for (const r of said.values()) {
      expect(Math.abs(r.right / r.n - r.chance)).toBeLessThan(0.03);
      expect(r.chance).toBeGreaterThan(0.55);
      expect(r.chance).toBeLessThan(0.85);
    }
    expect(said.size).toBe(DEV_CURVE_IDS.length);
  });
  it('and what it would mean, only for a prospect you have seen', () => {
    // A man who comes across as the wrong type: every word must follow the guess, none the truth.
    const id = pool.find((x) => { const p = pre.players[x]!, g = guessType(pre.seed, p); return g.type !== p.devCurve && summersLeft(p, g.type, 2026) > 1; })!;
    const s = interview(pre, id), r = typeRead(s, id)!, p = s.players[id]!, as = { devCurve: guessType(s.seed, p).type, position: p.position };
    expect(typeRead(pre, id)).toBeNull();
    expect(typeRead(s, pool.find((x) => x !== id)!)).toBeNull();
    expect(r.type).toBe(as.devCurve);
    expect(r.odds).toMatch(/^Right about [5-9] times in 10\.$/);
    const aging = DEFAULT_LEAGUE_SIM_CONFIG.aging, each = growthRate(as, characterIn(s, id)!.character.workEthic.mean, aging) * growthShown(p, aging);
    expect(r.means).toBe(`If so, he grows for ${summersLeft(p, as.devCurve, 2026)} more summers, about ${each.toFixed(1)} overall points each and never past his ceiling, and fades from ${careerAges(as).declineAge}.`);
    // With his true type and work ethic the number would be another one.
    expect(each).not.toBeCloseTo(growthRate(p, p.personality.workEthic, aging) * growthShown(p, aging), 2);
    // Once he is in the league his type is known, so there is nothing left to guess.
    const { draft: _over, ...extra } = s.extra as Record<string, unknown>;
    expect(typeRead({ ...s, extra }, id)).toBeNull();
  });
});

describe('the summers he has left', () => {
  it('are the ones the league really grows him in, on every type', () => {
    // No luck in it: he moves by his growth alone, which is a rise while he grows, nothing at his peak and a fall after.
    const aging = { ...DEFAULT_LEAGUE_SIM_CONFIG.aging, peakSd: 0, growth: { ...DEFAULT_LEAGUE_SIM_CONFIG.aging.growth, sd: 0 }, decline: { ...DEFAULT_LEAGUE_SIM_CONFIG.aging.decline, sd: 0 } };
    for (const id of pool.slice(0, 40)) for (const devCurve of DEV_CURVE_IDS) {
      const p = { ...pre.players[id]!, devCurve };
      let n = 0;
      for (let y = 2027; y < 2050; y++) n += Number(overallChange(p, y, () => 0.5, aging) > 0.01);
      expect(summersLeft(p, devCurve, 2026)).toBe(n);
    }
  });
});

describe('computer teams', () => {
  it('pick the same men whoever you talked to', () => {
    const s = all(pre, pool.slice(0, 10));
    expect(draftOf(simRest(s))!.picks).toEqual(draftOf(simRest(pre))!.picks);
  });
});
