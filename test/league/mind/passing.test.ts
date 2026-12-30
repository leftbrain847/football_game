/** Passing it down in words (src/league/mind/passing.ts, impacts.ts): what you can see before, by what you know, and what is told after. */
import { describe, expect, it } from 'vitest';
import { overall } from '../../../src/franchise';
import { DEFAULT_LEAGUE_SIM_CONFIG, newSeason, newWorld, offseason, type LeagueSimConfig } from '../../../src/league';
import { franchiseOf } from '../../../src/league/saved';
import { IMPACTS, idleLabels, idleScores, impactsOf } from '../../../src/league/mind/impacts';
import { characterIn } from '../../../src/league/mind/know';
import { DEFAULT_MENTOR_CONFIG as M } from '../../../src/league/mind/mentor';
import { coachingNow, gaveWords, passingDown, taughtBy, taughtLine, taughtSummary, worthWords } from '../../../src/league/mind/passing';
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

  it('says it to the nearest half point', () => {
    expect([0.2, 0.4, 1, 1.6, 3].map(gaveWords)).toEqual(['a little', 'about half a point', 'about a point', 'about 1.5 points', 'about 3 points']);
    expect(taughtLine(['x', 'Sam Hill', 1, 5, 2030])).toBe('Sam Hill: about half a point over one offseason');
    expect(taughtSummary([['x', 'Sam Hill', 1, 5, 2030], ['y', 'Joe Dunn', 3, 21, 2031]])).toBe('Taught 2 men at his position: about 2.5 points in all.');
    expect(taughtSummary([])).toBeNull();
    expect([worthWords({ lo: 0.31, hi: 0.62 }), worthWords({ lo: 0, hi: 0.4 }), worthWords({ lo: 0, hi: 0.02 }), worthWords({ lo: 1, hi: 1 })]).toEqual(['0.3 to 0.6 points a year', 'up to 0.4 points a year', null, '1.0 point a year']);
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
