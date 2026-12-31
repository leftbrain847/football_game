/** Passing it down in words (src/league/mind/passing.ts, impacts.ts): what you can see before, by what you know, and what is told after. */
import { describe, expect, it } from 'vitest';
import { overall } from '../../../src/franchise';
import { DEFAULT_LEAGUE_SIM_CONFIG, newSeason, newWorld, offseason, type LeagueSimConfig } from '../../../src/league';
import { franchiseOf } from '../../../src/league/saved';
import { IMPACTS, idleLabels, idleScores, impactsOf } from '../../../src/league/mind/impacts';
import { characterIn } from '../../../src/league/mind/know';
import { DEFAULT_MENTOR_CONFIG as M, sureGiven, withLessons, type Lesson, type Taught } from '../../../src/league/mind/mentor';
import { coachingNow, gaveWords, passingDown, taughtBy, taughtLine, taughtMost, taughtSummary, teachersOf, passingWords, worthWords } from '../../../src/league/mind/passing';
import { smallFranchise } from '../fixtures';

const ON: LeagueSimConfig = { ...DEFAULT_LEAGUE_SIM_CONFIG, mentor: { ...M, enabled: true } };
const OFF: LeagueSimConfig = { ...ON, mentor: { ...ON.mentor!, enabled: false } };
let w = newWorld(smallFranchise(), { adaptive: false });
for (let i = 0; i < 8; i++) w = offseason(w, { ...newSeason(w.franchise), champion: null }, ON).world;
const team = w.franchise.league.teams[0]!.id, s = franchiseOf(w, team);
const standing = (on: boolean) => IMPACTS.map((i) => (i.id === 'teaching' ? { ...i, on: () => on } : i)), said = standing(true);

describe('before', () => {
  const views = s.league.teams.flatMap((t) => passingDown(s, t.id, ON).map((v) => ({ ...v, team: t.id })));

  it('nothing to say while the switch is off', () => expect(passingDown(s, team, OFF)).toEqual([]));

  it('every pupil has one teacher on his own team at his own position, and a size', () => {
    const pupils = views.flatMap((v) => v.pupils.map((p) => p.id));
    expect(pupils.length).toBeGreaterThan(20);
    expect(new Set(pupils).size).toBe(pupils.length);
    for (const v of views) for (const p of v.pupils) {
      expect(p.worth.hi).toBeGreaterThanOrEqual(p.worth.lo);
      const pos = v.coach ? w.coaches![v.team]!.find((c) => c.id === v.id)!.pos : s.players[v.id]!.position;
      expect(s.players[p.id]!.position).toBe(pos);
      expect(p.instead).not.toBe(v.name);
    }
  });

  it('a coach is told as a range that holds what he adds, not as his exact share', () => {
    const coached = views.filter((v) => v.coach && v.pupils.some((p) => p.worth.hi > 0.05));
    expect(coached.length).toBeGreaterThan(0);
    for (const v of coached) for (const p of v.pupils) if (s.players[p.id]!.potential > overall(s.players[p.id]!) + 1) expect(p.worth.hi).toBeGreaterThan(p.worth.lo);
  });

  it('goes by what you know of a man, not his true score', () => {
    const teachers = new Set(views.filter((v) => !v.coach).map((v) => v.id)), read = (id: string): number => characterIn(s, id)!.character.leadership.mean;
    for (const id of teachers) expect(s.players[id]!.traits.includes('mentor') || read(id) > M.from).toBe(true);
    // Better leaders than they look: they are not given away.
    const hidden = Object.values(s.players).filter((p) => p.experience + 1 >= M.minSeasons && p.personality.leadership > M.from && read(p.id) <= M.from && !p.traits.includes('mentor'));
    expect(hidden.length).toBeGreaterThan(0);
    for (const p of hidden) expect(teachers.has(p.id)).toBe(false);
  });
});

describe('after', () => {
  it('who he taught, most first, and a coach has his job', () => {
    const [id] = Object.entries(w.taught!).sort((a, b) => b[1].length - a[1].length)[0]!, rows = taughtBy(s, id);
    expect(rows.length).toBeGreaterThan(1);
    expect(rows.map((r) => r[3])).toEqual([...rows.map((r) => r[3])].sort((a, b) => b - a));
    expect(taughtBy(s, 'nobody')).toEqual([]);
    const [t, cs] = Object.entries(w.coaches!).find(([, x]) => x.length)!;
    expect(coachingNow(s, cs[0]!.id)).toMatchObject({ team: t, name: cs[0]!.name });
    expect(coachingNow(s, 'nobody')).toBeNull();
  });

  it('a man\'s page says both sides: his teacher and his pupils name each other', () => {
    expect(passingWords(s, Object.keys(w.taught!)[0]!, OFF)).toBeNull();
    let seen = 0;
    for (const v of passingDown(s, team, ON).filter((x) => !x.coach)) for (const p of v.pupils) if (worthWords(p.worth)) {
      seen++;
      const him = s.players[p.id]!, mine = passingWords(s, v.id, ON)!;
      expect(passingWords(s, p.id, ON)!.learns).toContain(v.name);
      expect(mine.teaches.some((t) => t.includes(him.lastName))).toBe(true);
      expect(mine.teaches.at(-1)).toMatch(/^If he left, .* would teach /);
    }
    expect(seen).toBeGreaterThan(0);
    const t = Object.keys(w.taught!).find((x) => s.players[x] && w.taught![x]!.some((r) => s.players[r[0]]))!, pupil = w.taught![t]!.find((r) => s.players[r[0]])!;
    expect(teachersOf(s, pupil[0]).some((x) => x.times === pupil[2] && x.points === pupil[3] / 10)).toBe(true);
  });

  it('says the half point it has reached', () => {
    expect([0.2, 0.4, 1, 1.6, 3].map(gaveWords)).toEqual(['less than half an overall point', 'less than half an overall point', 'at least one overall point', 'at least 1.5 overall points', 'at least 3 overall points']);
    expect(taughtLine(['x', 'Sam Hill', 1, 5, 2030])).toBe('Sam Hill: at least half an overall point, from one offseason');
    expect(taughtSummary([['x', 'Sam Hill', 1, 5, 2030], ['y', 'Joe Dunn', 3, 21, 2031]])).toBe('Taught 2 men at his position: at least 2.5 overall points in all.');
    expect(taughtSummary([['x', 'Sam Hill', 1, 5, 2030]])).toBe('Taught Sam Hill: at least half an overall point, from one offseason.');
    expect(taughtMost([['x', 'Sam Hill', 1, 5, 2030]])).toEqual([]);
    expect(taughtMost([['x', 'A', 1, 5, 2030], ['y', 'B', 1, 15, 2030], ['z', 'C', 1, 9, 2030]], 2)).toEqual(['B: at least 1.5 overall points, from one offseason', 'C: at least half an overall point, from one offseason', 'and 1 more']);
    expect(taughtSummary([])).toBeNull();
    // The two that read wrong before: 0.3 and 0.4 of a point said "about half" each and "about half" together.
    expect(taughtMost([['x', 'A', 1, 3, 2030], ['y', 'B', 1, 4, 2030]])).toEqual(['B: less than half an overall point, from one offseason', 'A: less than half an overall point, from one offseason']);
    expect(taughtSummary([['x', 'A', 1, 3, 2030], ['y', 'B', 1, 4, 2030]])).toBe('Taught 2 men at his position: at least half an overall point in all.');
    expect([worthWords({ lo: 0.31, hi: 0.62 }), worthWords({ lo: 0, hi: 0.4 }), worthWords({ lo: 0, hi: 0.02 }), worthWords({ lo: 1, hi: 1 })]).toEqual(['0.3 to 0.6 overall points a year', 'up to 0.4 overall points a year', null, '1.0 overall point a year']);
  });

  it('many small summers never add up to more than they gave', () => {
    // 0.176 a summer is stored as 0.2: five of them claimed a whole point for 0.88.
    const kid = Object.values(s.players)[0]!, lesson = new Map<string, Lesson>([[kid.id, { teacher: 't', name: 'T', team, share: 1 }]]);
    let t: Taught = {};
    for (let y = 0; y < 5; y++) t = withLessons(t, s.players, lesson, new Map([[kid.id, 0.176]]), 2030 + y);
    expect(sureGiven(t['t']!)).toBeCloseTo(0.88, 9);
    expect(taughtSummary(t['t']!)).toMatch(/: at least half an overall point, from 5 offseasons\.$/);
  });
});

describe('on the list of what he changes', () => {
  const line = (id: string, from: string): string | undefined => impactsOf({ player: s.players[id]!, year: s.clock.year, character: characterIn(s, id)!.character, known: null }, said).find((x) => x.impact === 'teaching' && x.from === from)?.text;
  const vet = Object.values(s.players).find((p) => p.experience >= 8 && p.traits.includes('mentor'))!.id, rookie = Object.values(s.players).find((p) => p.experience === 0)!.id;

  it('off: leadership and the label still do nothing, and the card says so', () => {
    expect(idleScores(standing(false))).toContain('leadership');
    expect(idleLabels(standing(false))).toContain('mentor');
    expect(idleScores(said)).not.toContain('leadership');
    expect(idleLabels(said)).not.toContain('mentor');
  });

  it('a veteran teaches now, a rookie from his fifth season', () => {
    expect(line(vet, 'leadership')).toMatch(/^Young men at his position .* faster with him on the team, unless someone there teaches better\.$|^Not enough/);
    expect(line(vet, 'mentor')).toMatch(/grow another 0\.\d overall points a year faster/);
    const r = line(rookie, 'leadership')!;
    expect(r.startsWith(`From season ${M.minSeasons} of his career: `) || r.startsWith('Not enough')).toBe(true);
  });
});
