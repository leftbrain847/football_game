import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG } from '../../engine/src';
import {
  careerStart, DEFAULT_MILESTONE_CONFIG, gameMilestones, generateFranchise, markCrossed, matchLineups, milestoneText, ordinalWords,
  pickMilestone, playerCareer, recordGame, sentenceOf, snapMilestones, withLongs,
  type CareerStart, type FranchiseState, type GameBox, type Milestone, type StatLine,
} from '../../src/franchise';
import { newGame, simTheirDrive, type GameState } from '../../src/game';

const base = generateFranchise(11);
const F: FranchiseState = { ...base, userTeamId: base.league.teams[0]!.id };
const [ME, THEM] = [F.league.teams[0]!.id, F.league.teams[1]!.id];
const rb = F.rosters[ME]!.active.find((id) => F.players[id]!.position === 'RB')!;
const de = F.rosters[THEM]!.active.find((id) => F.players[id]!.position === 'DE')!;

/** A career start with these totals; best and long known unless given null. */
const start = (totals: StatLine, o: Partial<CareerStart> = {}): CareerStart => ({ totals, games: 10, best: {}, long: [15, 12], ...o });
const box = (lines: Record<string, StatLine>, long?: GameBox['long']): GameBox => ({ lines, scores: [], ...(long ? { long } : {}) });
const kinds = (ms: readonly Milestone[]): string[] => ms.map((m) => `${m.kind}:${m.st}:${m.n}`);

describe('milestones on a snap', () => {
  it('a first career touchdown, run or catch, and a first touchdown pass', () => {
    const s = (id: string) => (id === 'qb' ? start({ pa: 40 }) : start({ ra: 30, ry: 120 }));
    const before = box({ a: { ra: 3, ry: 10 } }), after = box({ a: { ra: 4, ry: 18, rt: 1 } });
    expect(kinds(snapMilestones(s, before, after))).toEqual(['firstTd:rt:8']);
    const pass = snapMilestones(s, box({}), box({ qb: { pa: 1, pc: 1, py: 22, pt: 1 }, wr: { rc: 1, cy: 22, ct: 1 } }));
    expect(kinds(pass)).toEqual(['firstTdPass:pt:22', 'firstTd:ct:22']);
    // A man who has scored before: none.
    expect(snapMilestones(() => start({ rt: 1 }), before, after)).toEqual([]);
  });

  it('a career long only past his longest, from the floor, after enough carries, and only when known', () => {
    const before = box({ a: { ra: 2, ry: 4 } }), after = box({ a: { ra: 3, ry: 30 } });
    expect(kinds(snapMilestones(() => start({ ra: 40, ry: 160 }), before, after))).toEqual(['long:ry:26']);
    // Not past his career long (30 before), unknown, too few carries before, under the floor.
    expect(snapMilestones(() => start({ ra: 40 }, { long: [30, null] }), before, after)).toEqual([]);
    expect(snapMilestones(() => start({ ra: 40 }, { long: null }), before, after)).toEqual([]);
    expect(snapMilestones(() => start({ ra: 5 }), before, after)).toEqual([]);
    expect(snapMilestones(() => start({ ra: 40 }, { long: [5, null] }), before, box({ a: { ra: 3, ry: 19 } }))).toEqual([]);
    // Today's long counts too: a 26 after a 28 earlier this game isn't one.
    expect(snapMilestones(() => start({ ra: 40 }), box({ a: { ra: 2, ry: 4 } }, { a: [28, null] }), after)).toEqual([]);
    // A catch's long reads the catch column.
    expect(kinds(snapMilestones(() => start({ rc: 20 }), box({}), box({ w: { rc: 1, cy: 41 } })))).toEqual(['long:cy:41']);
  });

  it('a 100-yard game: his first when every game is known and none reached it, else a big game', () => {
    const before = box({ a: { ra: 15, ry: 95 } }), after = box({ a: { ra: 16, ry: 101 } });
    expect(kinds(snapMilestones(() => start({ ra: 5 }, { best: { ry: 80 } }), before, after))).toEqual(['firstBig:ry:100']);
    expect(kinds(snapMilestones(() => start({ ra: 5 }, { best: { ry: 130 } }), before, after))).toEqual(['bigGame:ry:100']);
    expect(kinds(snapMilestones(() => start({ ra: 5 }, { best: null }), before, after))).toEqual(['bigGame:ry:100']);
    // Already past 100 before the snap: nothing new.
    expect(snapMilestones(() => start({ ra: 5 }), box({ a: { ra: 15, ry: 101 } }), box({ a: { ra: 16, ry: 105 } }))).toEqual([]);
  });

  it('career marks: the 1,000th rushing yard, the 10th sack', () => {
    const hits = snapMilestones(() => start({ ra: 200, ry: 990 }), box({ a: { ra: 1, ry: 3 } }), box({ a: { ra: 2, ry: 12 } }));
    expect(kinds(hits)).toEqual(['mark:ry:1000']);
    expect(kinds(snapMilestones(() => start({ sk: 9 }), box({}), box({ d: { sk: 1, tk: 1 } })))).toEqual(['mark:sk:10']);
    expect(markCrossed(1000, 990, 2010)).toBe(2000);
    expect(markCrossed(1000, 1001, 1500)).toBe(0);
    expect(markCrossed(1000, 1005, 990)).toBe(0);
  });

  it('counts today: the second sack and the third touchdown', () => {
    expect(kinds(snapMilestones(() => start({ sk: 3 }), box({ d: { sk: 1 } }), box({ d: { sk: 2 } })))).toEqual(['today:sk:2']);
    expect(kinds(snapMilestones(() => start({ rt: 4, ct: 1 }), box({ a: { rt: 1, ct: 1 } }), box({ a: { rt: 2, ct: 1 } })))).toEqual(['today:td:3']);
    expect(snapMilestones(() => start({ sk: 3 }), box({}), box({ d: { sk: 1 } }))).toEqual([]);
  });

  it('never says one twice in a game, and skips men with no career or no change', () => {
    const s = () => start({ ra: 200, ry: 990 });
    const first = snapMilestones(s, box({}), box({ a: { ra: 1, ry: 12 } }));
    // A loss under the mark and back over it: the same mark, not said again.
    expect(snapMilestones(s, box({ a: { ra: 2, ry: 5 } }), box({ a: { ra: 3, ry: 15 } }), first)).toEqual([]);
    expect(snapMilestones(() => undefined, box({}), box({ a: { ra: 1, ry: 50, rt: 1 } }))).toEqual([]);
    expect(snapMilestones(s, box({ a: { ra: 1, ry: 12 } }), box({ a: { ra: 1, ry: 12 } }))).toEqual([]);
  });
});

describe('one caption a snap', () => {
  const hits: Milestone[] = [
    { id: 'b', kind: 'mark', st: 'ry', n: 1000 },
    { id: 'c', kind: 'today', st: 'sk', n: 3 },
    { id: 'a', kind: 'long', st: 'ry', n: 41 },
    { id: 'd', kind: 'firstTd', st: 'rt', n: 41 },
  ];
  it('followed players first, any kind; others only the big kinds, by rank', () => {
    expect(pickMilestone(hits, new Set())).toMatchObject({ id: 'd', kind: 'firstTd' });
    expect(pickMilestone(hits, new Set(['c']))).toMatchObject({ id: 'c', kind: 'today' });
    expect(pickMilestone(hits.filter((h) => !DEFAULT_MILESTONE_CONFIG.big[h.kind]), new Set())).toBeNull();
    expect(pickMilestone(hits.slice(0, 3), new Set())).toMatchObject({ id: 'a', kind: 'long' });
  });

  it('in words, the same every time, with the facts only', () => {
    const say = (m: Milestone): string => milestoneText(m, 'Jo Rivers', 7);
    expect(say({ id: 'x', kind: 'mark', st: 'ry', n: 1000 })).toMatch(/1,000th career rushing yard/);
    expect(say({ id: 'x', kind: 'today', st: 'sk', n: 3 })).toMatch(/[Tt]hird sack today/);
    expect(say({ id: 'x', kind: 'long', st: 'ry', n: 64 })).toMatch(/[Cc]areer-long 64/);
    expect(say({ id: 'x', kind: 'firstBig', st: 'ry', n: 100 })).toMatch(/[Ff]irst 100-yard rushing game/);
    expect(say({ id: 'x', kind: 'firstTd', st: 'ct', n: 12 })).toMatch(/Jo Rivers/);
    expect(say({ id: 'x', kind: 'today', st: 'td', n: 2 })).toMatch(/[Ss]econd touchdown today/);
    for (const m of hits) expect(milestoneText(m, 'A', 3)).toBe(milestoneText(m, 'A', 3));
    expect(ordinalWords(3)).toBe('third');
    expect(ordinalWords(11)).toBe('11th');
    expect(ordinalWords(22)).toBe('22nd');
    expect(ordinalWords(5000)).toBe('5,000th');
  });
});

describe('longs in the box and careers', () => {
  it('withLongs keeps each man\'s longest run and catch from the snaps', () => {
    let b = box({});
    b = withLongs(b, box({ a: { ra: 1, ry: 7 } }));
    b = withLongs(b, box({ a: { ra: 2, ry: 5 }, w: { rc: 1, cy: 18 } }, b.long));
    b = withLongs(b, box({ a: { ra: 3, ry: 30 }, w: { rc: 1, cy: 18 } }, b.long));
    expect(b.long).toEqual({ a: [25, null], w: [null, 18] });
  });

  it('a real headless game keeps a long for every man who carried or caught', () => {
    const lineups = matchLineups(F, ME, THEM)!, flow = { drivesPerTeam: 99, maxPlaysPerDrive: 30 };
    let g: GameState = newGame(5, DEFAULT_GAME_CONFIG);
    for (let d = 0; d < 6; d++) {
      const ls = d % 2 === 0 ? ([lineups[1], lineups[0]] as const) : lineups;
      g = simTheirDrive({ ...g, series: { ...g.series, drive: { ...g.series.drive, offense: 1 as const } } }, DEFAULT_GAME_CONFIG, flow, ls).game;
    }
    const carriers = Object.entries(g.box.lines).filter(([, l]) => l.ra || l.rc);
    expect(carriers.length).toBeGreaterThan(2);
    for (const [id, l] of carriers) {
      const lg = g.box.long?.[id];
      expect(lg).toBeDefined();
      if (l.ra) expect(lg![0]).not.toBeNull(); else expect(lg![0]).toBeNull();
      // His longest catch is at least his average one (not at most his total: a catch can lose yards, so a 17-yard long
      // and a loss of one make 16).
      if (l.rc) expect(lg![1]!).toBeGreaterThanOrEqual(l.cy! / l.rc); else expect(lg![1]).toBeNull();
    }
  });

  it('careers keep longs, and a game writes career marks and a career long as moments', () => {
    const g1 = box({ [rb]: { ra: 12, ry: 60 } }, { [rb]: [14, null] });
    const s1 = recordGame(F, { home: ME, away: THEM, score: [7, 0], box: g1 });
    expect(playerCareer(s1, rb).lg).toEqual([14, null, 0]);
    expect(careerStart(s1, rb)).toMatchObject({ totals: { ra: 12, ry: 60 }, games: 1, best: { ra: 12, ry: 60 }, long: [14, null] });
    // Game two: past 1,000 career yards with a league line, and a 52-yard run past his 14.
    const league = { gp: 0, line: { ra: 150, ry: 900 } };
    const st = careerStart(s1, rb, league);
    const g2 = box({ [rb]: { ra: 20, ry: 140 } }, { [rb]: [52, null] });
    const s2 = recordGame(s1, { home: ME, away: THEM, score: [14, 7], box: g2, start: (id) => (id === rb ? st : undefined) });
    const miles = playerCareer(s2, rb).m.filter((m) => m.k === 'mile');
    expect(miles).toEqual([
      expect.objectContaining({ k: 'mile', st: 'ry', n: 1000 }),
      expect.objectContaining({ k: 'mile', st: 'ry', n: 52, lg: 1 }),
    ]);
    const words = miles.map((m) => sentenceOf(s2, rb, m));
    expect(words[0]).toMatch(/1,000 career rushing yards/);
    expect(words[1]).toMatch(/52-yard run|52 yards/);
    expect(playerCareer(s2, rb).lg).toEqual([52, null, 0]);
    // The big game is a `big` moment already: no mile moment repeats it.
    expect(playerCareer(s2, rb).m.some((m) => m.k === 'big' && m.st === 'ry' && m.n === 140)).toBe(true);
  });

  it('a long is claimed only when every carry is known', () => {
    // A game with carries but no longs (recorded before the box kept them): his career long is unknown from then on.
    const s1 = recordGame(F, { home: ME, away: THEM, score: [7, 0], box: box({ [rb]: { ra: 12, ry: 60 } }) });
    expect(playerCareer(s1, rb).lg).toBeUndefined();
    const s2 = recordGame(s1, { home: ME, away: THEM, score: [7, 0], box: box({ [rb]: { ra: 10, ry: 40 } }, { [rb]: [9, null] }) });
    expect(playerCareer(s2, rb).lg).toEqual([9, null, 1]);
    expect(careerStart(s2, rb).long).toBeNull();
    // A defensive end with no carries ever: known (none), so his first carry can't be a career long.
    const s3 = recordGame(s2, { home: ME, away: THEM, score: [7, 0], box: box({ [de]: { tk: 4 } }) });
    expect(careerStart(s3, de).long).toEqual([null, null]);
    // League games beyond the hub's: best and long unknown.
    expect(careerStart(s2, rb, { gp: 5, line: { ra: 50 } })).toMatchObject({ best: null, long: null, games: 7 });
  });

  it('gameMilestones: careers as the game began, follows, names', () => {
    const followed = { ...F, extra: { ...F.extra, career: { games: [], players: {}, follow: [rb] } } };
    const m = gameMilestones(followed, { line: (id) => (id === rb ? { gp: 3, line: { ry: 300 } } : null), skip: () => false });
    expect(m.followed.has(rb)).toBe(true);
    expect(m.start(rb)).toMatchObject({ totals: { ry: 300 }, games: 3 });
    expect(m.start('nobody')).toBeUndefined();
    expect(m.name(rb)).toContain(F.players[rb]!.lastName);
  });
});
