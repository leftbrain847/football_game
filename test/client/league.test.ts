import { describe, expect, it } from 'vitest';
import { generateFranchise } from '../../src/franchise';
import { leagueFor, withLeague } from '../../src/league';
import { faceJob } from '../../src/client/faces/plan';
import { barChart, lineChart, xTicks } from '../../src/client/league/draw';
import { timeLeftWords } from '../../src/client/league/sim';
import { walk } from '../../src/client/teams/svg';

describe('league charts', () => {
  const pts = [{ x: 2030, y: 0.1 }, { x: 2031, y: -0.2 }, { x: 2032, y: 0.3 }];

  it('are data with classes for colour: no style or event attributes, text as text', () => {
    for (const svg of [lineChart(pts, { label: 'EPA', zero: true }), barChart(pts.map((p) => ({ ...p, y: 3 })), { label: 'Teams' }), lineChart([], { label: 'none' })]) {
      for (const n of walk(svg)) for (const k of Object.keys(n.attrs)) expect(k).not.toMatch(/^(style|on)/i);
      expect(walk(svg).filter((n) => n.tag === 'title')[0]?.text).toBeTruthy();
    }
  });

  it('a line with a point per season, a zero line when it crosses zero, every bar from the baseline', () => {
    const l = walk(lineChart(pts, { label: 'x', zero: true }));
    expect(l.filter((n) => n.tag === 'circle')).toHaveLength(3);
    expect(l.some((n) => n.attrs['class'] === 'lg-zero')).toBe(true);
    const b = walk(barChart([{ x: 1, y: 2 }, { x: 2, y: 4 }], { label: 'x' })).filter((n) => n.tag === 'rect');
    expect(b).toHaveLength(2);
    expect(Number(b[0]!.attrs['y']) + Number(b[0]!.attrs['height'])).toBeCloseTo(Number(b[1]!.attrs['y']) + Number(b[1]!.attrs['height']), 5);
    expect(Number(b[1]!.attrs['height'])).toBeCloseTo(2 * Number(b[0]!.attrs['height']), 0);
  });

  it('year labels: first and last always, at most five', () => {
    expect(xTicks([1, 2, 3])).toEqual([1, 2, 3]);
    const t = xTicks([...Array(30)].map((_, i) => 2030 + i));
    expect(t.length).toBeLessThanOrEqual(5);
    expect(t[0]).toBe(2030);
    expect(t[t.length - 1]).toBe(2059);
  });
});

describe('sim words', () => {
  it('time left', () => {
    expect(timeLeftWords(null)).toBe('Working out how long…');
    expect(timeLeftWords(30)).toBe('Under a minute left');
    expect(timeLeftWords(600)).toBe('About 10 min left');
    expect(timeLeftWords(3 * 3600)).toBe('About 3 hours left');
  });
});

describe('hall of fame faces', () => {
  it('a retired player in the hall keeps a face, as he was in his last season, in his last team', () => {
    const f = generateFranchise(5, { league: { conferences: 1, divisionsPerConference: 1, teamsPerDivision: 4 } });
    const team = f.league.teams[2]!;
    const l = { ...leagueFor(f), hall: [{ id: 'p999999', name: 'Old Timer', pos: 'RB' as const, born: 1990, jersey: 33, first: 2012, last: 2024, gp: 190, line: { ry: 9000 }, teams: [f.league.teams[0]!.id, team.id] }] };
    expect(faceJob(f, 'p999999')).toBeNull();
    const job = faceJob(withLeague(f, l), 'p999999')!;
    expect(job.number).toBe(33);
    expect(job.uniformKey).toBe(`${team.id}:${team.version}`);
    // Same face whenever it's drawn, whatever year the franchise is in now.
    const later = withLeague({ ...f, clock: { ...f.clock, year: f.clock.year + 20 } }, l);
    expect(faceJob(later, 'p999999')!.face).toEqual(job.face);
  });
});
