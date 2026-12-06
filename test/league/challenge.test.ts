/**
 * The Monthly Challenge (src/league/challenge): the month seeds the same bent league and question for everyone; the
 * bends go in through the League setup's `applySetup`; every question's answer is counted from a real simmed league's
 * history; the history and share text hold up.
 */
import { describe, expect, it } from 'vitest';
import { finishDraft, simRest, type FranchiseState } from '../../src/franchise';
import { franchiseOf, simYears, worldOf } from '../../src/league';
import {
  challengeOf, challengeStats, challengeStatus, choicesOf, DEFAULT_CHALLENGE, emptyChallengeHistory, measureChallenge, monthlyChallenge, monthName,
  readChallengeHistory, recordChallenge, setupOf, shareText, startChallenge, type ChallengeConfig, type ChallengeQuestion,
} from '../../src/league/challenge';
import { setupRules } from '../../src/league/lab/setup';
import { leagueOf } from '../../src/league/saved';
import { generateLeague, teamName } from '../../src/teams';
import { SMALL } from './fixtures';

const drafted = (s: FranchiseState): FranchiseState => finishDraft(simRest(s));
const months = (from: number, years: number): string[] => Array.from({ length: years * 12 }, (_, i) => `${from + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`);

describe('the month picks the challenge', () => {
  it('same month, same challenge; months differ', () => {
    expect(monthlyChallenge('2026-12')).toEqual(monthlyChallenge('2026-12'));
    const year = months(2027, 1).map((m) => monthlyChallenge(m));
    const keys = new Set(year.map((c) => `${c.bends.map((b) => b.id).join('+')}|${c.question.id}`));
    expect(keys.size).toBeGreaterThan(6);
    expect(() => monthlyChallenge('2026-13')).toThrow();
    expect(() => monthlyChallenge('2026-1')).toThrow();
    expect(monthName('2026-12')).toBe('Dec 2026');
  });
  it('bends from different groups, never a foregone question, and every bend and question comes up', () => {
    const all = months(2026, 10).map((m) => monthlyChallenge(m));
    const bends = new Set<string>(), qs = new Set<string>();
    for (const c of all) {
      expect(c.bends).toHaveLength(DEFAULT_CHALLENGE.bendsPerMonth);
      expect(new Set(c.bends.map((b) => b.group)).size).toBe(c.bends.length);
      for (const b of c.bends) { bends.add(b.id); expect(c.question.obviousWith ?? []).not.toContain(b.id); }
      qs.add(c.question.id);
      expect(c.text).not.toContain('{n}');
      expect(c.choices).toEqual(choicesOf(c.question.measure));
    }
    expect(bends.size).toBe(DEFAULT_CHALLENGE.bends.length);
    expect(qs.size).toBe(DEFAULT_CHALLENGE.questions.length);
  });
  it('every bend is a real setup (a preset it names, or rules of its own)', () => {
    for (const b of DEFAULT_CHALLENGE.bends) {
      const s = setupOf([b]);
      expect(Object.keys(s.sandbox).length + Object.keys(s.rulebook).length).toBeGreaterThan(0);
    }
  });
  it('shipped words never name a real league', () => {
    const marks = /\bNFL\b|\bNCAA\b|\bXFL\b|super ?bowl/i;
    const words = [DEFAULT_CHALLENGE.title, ...DEFAULT_CHALLENGE.bends.flatMap((b) => [b.title, b.blurb]), ...DEFAULT_CHALLENGE.questions.flatMap((q) => [q.text, ...choicesOf(q.measure).map((c) => c.label)])];
    for (const w of words) expect(w).not.toMatch(marks);
  });
});

/** The month's league, but small: 8 teams, so it sims in a test. */
const smallLeague = (seed: number) => generateLeague(seed, { conferences: 1, divisionsPerConference: 2, teamsPerDivision: 4 });
/** Every question answered after `n` seasons. */
const after = (n: number): ChallengeConfig => ({ ...DEFAULT_CHALLENGE, questions: DEFAULT_CHALLENGE.questions.map((q) => ({ ...q, seasons: n })) });

describe('a challenge league, simmed', () => {
  // A month with a body bend and a rule bend: giants and 4 downs to go 15 among its bends or not, the setup goes in.
  const ch = monthlyChallenge('2027-03');
  const guess = ch.choices[0]!.id;
  const s0 = startChallenge(ch, guess, smallLeague(ch.franchiseSeed));
  const played = (() => {
    const w = simYears(worldOf(drafted(s0)), 2, SMALL);
    return franchiseOf(w, s0.userTeamId);
  })();

  it('starts before the draft with the bends applied from season 1 and the call kept', () => {
    const rec = challengeOf(s0)!;
    expect(rec).toMatchObject({ month: '2027-03', question: ch.question.id, bends: ch.bends.map((b) => b.id), guess });
    expect(setupRules(s0)).not.toEqual({});
    expect(() => startChallenge(ch, 'nonsense', smallLeague(ch.franchiseSeed))).toThrow();
    const st = challengeStatus(s0)!;
    expect(st.played).toBe(0);
    expect(st.answer).toBeNull();
    expect(st.right).toBeNull();
  });

  it('every question is answered from the history, counted', () => {
    const h = leagueOf(played)!.history;
    expect(h).toHaveLength(2);
    for (const q of after(2).questions) {
      const a = measureChallenge(q, h)!;
      expect(a, q.id).not.toBeNull();
      expect(choicesOf(q.measure).map((c) => c.id)).toContain(a.choice);
      expect(a.line.length).toBeGreaterThan(0);
      expect(measureChallenge({ ...q, seasons: 3 }, h)).toBeNull();
      // Brute force, by kind.
      const m = q.measure;
      if (m.kind === 'reaches') expect(a.choice).toBe(h.some((s) => (m.dir === 'above' ? s.averages[m.stat] > m.value : s.averages[m.stat] < m.value)) ? 'yes' : 'no');
      if (m.kind === 'champions') {
        const k = new Set(h.map((s) => s.champion)).size;
        expect(a.line).toContain(`${k} different`);
      }
      if (m.kind === 'starterWeight') expect(a.line).toContain(`${Math.round(h[0]!.archetypes[m.pos]!.weightLb)} lb`);
      if (m.kind === 'change') expect(a.line).toContain(`${(Math.round(h[1]!.averages[m.stat] * 10) / 10).toFixed(1)}`);
      if (m.kind === 'leaderGroup') expect(a.line).toContain(String(h[1]!.leaders[m.stat]![0]!.value));
    }
    // A question that can't be reached says No with the peak.
    const never: ChallengeQuestion = { id: 'x', text: '', seasons: 2, measure: { kind: 'reaches', stat: 'points', dir: 'above', value: 1000, unit: '' } };
    expect(measureChallenge(never, h)!.choice).toBe('no');
  });

  it('the file knows where it stands: on the challenge’s rules, and off them once a rule changes', () => {
    const st = challengeStatus(played, after(2))!;
    expect(st.answer).not.toBeNull();
    expect(st.right).toBe(st.answer!.choice === guess);
    expect(st.onScript).toBe(true);
    // A rule changed after season 1 (the commissioner or the sandbox): season 2 played it, so the file is off the challenge.
    const lg = leagueOf(played)!;
    const history = lg.history.map((x, i) => (i === 1 ? { ...x, rules: { ...x.rules, sport: { series: { downsPerSeries: 5 } } } } : x));
    const bent = { ...played, extra: { ...played.extra, league: { ...lg, history } } };
    expect(challengeStatus(bent, after(2))!.onScript).toBe(false);
    expect(challengeStatus(bent, after(1))!.onScript).toBe(true);
  });

  it('history: the first answered file of a month counts; malformed history is dropped; the share text has no names or links', () => {
    const st = challengeStatus(played, after(2))!;
    const first = recordChallenge(emptyChallengeHistory(), st);
    expect(first.counted).toBe(true);
    expect(recordChallenge(first.history, st).counted).toBe(false);
    expect(recordChallenge(emptyChallengeHistory(), challengeStatus(s0)!).counted).toBe(false);
    expect(readChallengeHistory(JSON.stringify(first.history))).toEqual(first.history);
    expect(readChallengeHistory('{"months":{"2027-13":{},"2027-01":{"question":1}}}')).toEqual(emptyChallengeHistory());
    expect(readChallengeHistory('nope')).toEqual(emptyChallengeHistory());
    expect(challengeStats(first.history)).toEqual({ played: 1, right: st.right ? 1 : 0 });
    const text = shareText(ch.month, ch.bends, ch.text, ch.choices[0]!.label, st);
    expect(text).toContain('Monthly Challenge · Mar 2027');
    expect(text).not.toMatch(/https?:|www\.|\bNFL\b/);
    for (const t of played.league.teams) expect(text).not.toContain(teamName(t));
  });
});
