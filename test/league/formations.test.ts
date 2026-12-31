import { describe, expect, it } from 'vitest';
import { baseBook, type PlayProgram } from '../../src/league/adapt/program';
import { firstsOf, formationOfPlay, formationsOf, unnamedPlays, type FormationInput } from '../../src/league/insight';
import type { AlmanacSource } from '../../src/league/almanac';
import type { InsightSource } from '../../src/league/insight';
import { emptyTape, type TapeLine } from '../../src/league/match';
import { leagueBase } from '../../src/league/playview';
import { FORMATIONS_UI, originWords, readFormations } from '../../src/client/league/formations';

const book = baseBook(), [std] = book;
const play = (id: string, receivers: PlayProgram['formation']['receivers']): PlayProgram => ({ ...std!, id, name: `Play ${id}`, formation: { ...std!.formation, receivers } });
const twoBacks = play('a.1', ['WR', 'WR', 'RB', 'RB', 'WR'] as never), alsoTwoBacks = play('b.1', ['WR', 'WR', 'RB', 'RB', 'WR'] as never);
const line = (snaps: number, epa = 0): TapeLine => [snaps, 0, 0, 0, 0, epa];
const season = (year: number, plays: Record<string, TapeLine>): FormationInput['history'][number] => ({ year, tape: { ...emptyTape(), plays } });
const input = (o: Partial<FormationInput> = {}): FormationInput => ({
  programs: { 'a.1': twoBacks, 'b.1': alsoTwoBacks },
  history: [season(2030, { [std!.id]: line(100) }), season(2031, { [std!.id]: line(75), 'a.1': line(25, 500) }), season(2032, { [std!.id]: line(50), 'a.1': line(20, 100), 'b.1': line(30, 150) })],
  rollups: [
    { season: 2030, programTeams: {} },
    // Rows say which came first in a season, whatever order the plays are listed in.
    { season: 2032, programTeams: { 'p:b.1': [['kudus', 1, 0, 9], ['aces', 3, 5, 400]], 'p:a.1': [['aces', 1, 0, 2], ['rams', 1, 1, 60]] } },
    { season: 2031, programTeams: { 'p:a.1': [['aces', 4, 9, 700]] } },
  ],
  ...o,
});

describe('formations: who ran one first, and who took it up', () => {
  const { rows, unknown } = formationsOf(input()), [first, second] = rows;

  it('every play of the standard book lines up in a formation nobody invented', () => {
    for (const p of book) expect(formationOfPlay(p, leagueBase())).not.toBeNull();
    expect(first).toMatchObject({ standard: true, users: [], snaps: 225 });
    expect(first!.spots).toHaveLength(11);
    expect(first!.seasons.map((s) => s.teams)).toEqual([null, null, null]);
  });

  it('plays from one line-up are one formation, its teams in the order they first ran it', () => {
    expect(rows).toHaveLength(2);
    expect(second!.name).toContain('Two Backs');
    expect(second!.standard).toBe(false);
    expect(second!.users).toEqual([{ team: 'aces', season: 2031, week: 4 }, { team: 'kudus', season: 2032, week: 1 }, { team: 'rams', season: 2032, week: 1 }]);
    expect(second!.plays.map((p) => [p.id, p.snaps])).toEqual([['a.1', 45], ['b.1', 30]]);
  });

  it('counts its share of each season, nothing in the years before it, and its points a snap', () => {
    expect(second!.seasons).toEqual([{ season: 2030, snaps: 0, share: 0, teams: 0 }, { season: 2031, snaps: 25, share: 0.25, teams: 1 }, { season: 2032, snaps: 50, share: 0.5, teams: 3 }]);
    expect(second!.epa).toBeCloseTo(7.5 / 75, 9);
    expect(unknown).toBe(0);
  });

  it('a play nobody can name is counted as missing, never guessed at', () => {
    const o = input({ programs: { 'b.1': alsoTwoBacks } }), f = formationsOf(o);
    expect([...unnamedPlays(o)]).toEqual([['a.1', [2031, 2032]]]);
    expect(f.unknown).toBe(1);
    expect(f.rows.find((r) => !r.standard)!.users.map((u) => u.team)).toEqual(['kudus', 'aces']);
  });

  it('two teams that first ran it the same week share it, and the words say so', () => {
    const o = input({ rollups: [{ season: 2031, programTeams: { 'p:a.1': [['aces', 4, 9, 700], ['rams', 4, 11, 900], ['kudus', 5, 20, 1500]] } }] }), f = formationsOf(o).rows[1]!;
    expect(firstsOf(f).map((u) => u.team)).toEqual(['aces', 'rams']);
    expect(originWords(f, (t) => t)).toBe('aces and rams first, 2031 · 1 team after');
    expect(originWords(second!, (t) => t)).toBe('aces first, 2031 · 2 teams after');
    expect(originWords(first!, (t) => t)).toBe(FORMATIONS_UI.words.standard);
  });

  it('seasons whose plays are not on the device are said, and an invented formation is never called standard', () => {
    const f = formationsOf(input({ rollups: [] }));
    expect(f.unread).toEqual([2030, 2031, 2032]);
    expect(originWords(f.rows[1]!, (t) => t)).toBe(FORMATIONS_UI.words.lost);
    expect(formationsOf(input()).unread).toEqual([]);
  });

  it('a forgotten play is read back from one season that ran it, no more seasons than it takes', async () => {
    const asked: number[] = [], o = input();
    const src = { franchise: {}, hall: [], history: o.history, adapt: { lore: { 'b.1': { program: alsoTwoBacks } } } } as unknown as AlmanacSource;
    const source = (has: number[]): InsightSource => ({ rollups: () => o.rollups, names: async (s: number) => { asked.push(s); return has.includes(s) ? { games: [], programs: [{ kind: 'program', program: twoBacks, inventor: 'aces' }] } : null; } }) as unknown as InsightSource;
    expect((await readFormations(src, source([2031, 2032]))).rows).toEqual(rows);
    expect(asked).toEqual([2031]);
    // The first season's rows are gone: the next one is tried, then it is a note.
    asked.length = 0;
    expect((await readFormations(src, source([2032]))).unknown).toBe(0);
    expect(asked).toEqual([2031, 2032]);
    expect((await readFormations(src, source([]))).unknown).toBe(1);
  });
});
