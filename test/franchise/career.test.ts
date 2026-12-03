import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG } from '../../engine/src';
import {
  careerOf, careerTotals, DEFAULT_CAREER_CONFIG, executeTrade, generateFranchise, isFollowed, latestMoment, matchLineups, memoryOf, migrateFranchise,
  noteRoleChanges, noteTrade, packLine, picksOwnedBy, pickAsset, placePlayer, playerAsset, playerCareer, readSave, recordGame, repsOf, sentenceOf,
  STAT_KEYS, toggleFollow, unpackLine, validateFranchise, writeSave, DEFAULT_TRADE_CONFIG, FRANCHISE_VERSION,
  type FranchiseState, type GameBox, type Moment, type StatLine,
} from '../../src/franchise';
import { newGame, simTheirDrive, type GameState } from '../../src/game';

const base = generateFranchise(11);
const F: FranchiseState = { ...base, userTeamId: base.league.teams[0]!.id };
const [ME, THEM] = [F.league.teams[0]!.id, F.league.teams[1]!.id];
const AT = '2026-12-02T00:00:00.000Z';

/** A real headless game between ME (team 0) and THEM: every possession simmed by the AI, both rosters on the field. */
function playGame(state: FranchiseState, seed: number): GameState {
  const lineups = matchLineups(state, ME, THEM)!, flow = { drivesPerTeam: 99, maxPlaysPerDrive: 30 };
  let g = newGame(seed, DEFAULT_GAME_CONFIG);
  for (let d = 0; d < 8; d++) {
    // simTheirDrive plays team 1's ball; give each side the ball in turn by swapping the offense (and the lineups).
    const side = d % 2, ls = side === 0 ? ([lineups[1], lineups[0]] as const) : lineups;
    const them = { ...g, series: { ...g.series, drive: { ...g.series.drive, offense: 1 as const } } };
    g = simTheirDrive(them, DEFAULT_GAME_CONFIG, flow, ls).game;
  }
  return g;
}
const sum = (box: GameBox, k: (typeof STAT_KEYS)[number]): number => Object.values(box.lines).reduce((n, l) => n + (l[k] ?? 0), 0);

describe('box score from a played game', () => {
  const g = playGame(F, 7);

  it('credits real franchise players from the engine events, deterministically', () => {
    expect(playGame(F, 7).box).toEqual(g.box);
    const ids = Object.keys(g.box.lines);
    expect(ids.length).toBeGreaterThan(10);
    for (const id of ids) expect(F.players[id]).toBeDefined();
    expect(sum(g.box, 'pa')).toBeGreaterThan(0);
    expect(sum(g.box, 'pc')).toBe(sum(g.box, 'rc'));
    expect(sum(g.box, 'py')).toBe(sum(g.box, 'cy'));
    expect(sum(g.box, 'tk')).toBeGreaterThan(0);
    // passes come from quarterbacks only
    for (const [id, l] of Object.entries(g.box.lines)) if (l.pa) expect(F.players[id]!.position).toBe('QB');
  });

  it('accumulates into careers: games, lines, snaps by position, debut moments', () => {
    const s = recordGame(F, { home: ME, away: THEM, score: [14, 7], box: g.box });
    const c = careerOf(s);
    expect(c.games).toEqual([{ y: F.clock.year, h: ME, a: THEM, s: [14, 7] }]);
    for (const [id, l] of Object.entries(g.box.lines)) expect(careerTotals(playerCareer(s, id)).line).toEqual(unpackLine(packLine(l)));
    const qb = Object.keys(g.box.lines).find((id) => g.box.lines[id]!.pa)!;
    expect(playerCareer(s, qb).sn.QB).toBeGreaterThan(0);
    expect(playerCareer(s, qb).m[0]).toMatchObject({ k: 'debut', g: 0 });
    // snaps reach familiarity as before (playedGame)
    expect(repsOf(s, qb).QB).toBeGreaterThan(repsOf(F, qb).QB ?? 0);
    // a second game: two lines, no second debut
    const s2 = recordGame(s, { home: ME, away: THEM, score: [3, 0], box: g.box });
    expect(careerTotals(playerCareer(s2, qb)).games).toBe(2);
    expect(playerCareer(s2, qb).m.filter((m) => m.k === 'debut')).toHaveLength(1);
    expect(validateFranchise(s2).ok).toBe(true);
  });

  it('remembers the first touchdown with its yards and broken tackles, and a career-best game', () => {
    const rb = F.rosters[ME]!.active.find((id) => F.players[id]!.position === 'RB')!;
    const box: GameBox = { lines: { [rb]: { ra: 12, ry: 131, rt: 1, bt: 3 } }, scores: [{ id: rb, how: 'run', yards: 41, brokenTackles: 3 }] };
    const s = recordGame(F, { home: ME, away: THEM, score: [7, 0], box });
    const words = memoryOf(s, rb).map((m) => m.text).join(' ');
    expect(words).toContain('41-yard run that broke three tackles');
    expect(words).toContain('131 yards');
    expect(words).toContain(F.league.teams[1]!.city);
  });
});

describe('memory: facts to sentences', () => {
  const id = F.rosters[ME]!.active[0]!;
  const ms: Moment[] = [
    { k: 'moved', y: 2026, from: 'TE', to: 'RB' },
    { k: 'traded', y: 2026, from: THEM, to: ME, for: ['a 2027 4th-round pick'] },
    { k: 'learned', y: 2026, pos: 'RB', ovr: 72 },
    { k: 'td', y: 2026, g: 0, vs: THEM, how: 'run', yd: 41, bt: 3, first: true },
  ];

  it('is deterministic and says only the facts', () => {
    const a = ms.map((m) => sentenceOf(F, id, m)), b = ms.map((m) => sentenceOf(F, id, m));
    expect(a).toEqual(b);
    expect(a[0]).toMatch(/TE.*RB/);
    expect(a[1]).toContain(F.league.teams[1]!.city);
    expect(a[1]).toContain('4th-round pick');
    expect(a[2]).toMatch(/RB.*72/);
    expect(a[3]).toMatch(/41-yard run that broke three tackles/);
  });

  it('varies its phrasing by seed', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) seen.add(sentenceOf({ ...F, seed }, id, ms[0]!));
    expect(seen.size).toBeGreaterThan(1);
  });
});

describe('moves and trades become moments', () => {
  it('moving a TE to RB as the starter: moved and named the starter', () => {
    const te = F.rosters[ME]!.active.find((id) => F.players[id]!.position === 'TE')!;
    const after = noteRoleChanges(F, placePlayer(F, ME, 'off_base', 'RB', te, 0), [ME]);
    const kinds = playerCareer(after, te).m.map((m) => m.k);
    expect(kinds).toEqual(expect.arrayContaining(['moved', 'starter']));
    expect(memoryOf(after, te)[0]!.text).toMatch(/TE.*RB/);
    expect(noteRoleChanges(F, F, [ME])).toBe(F);
  });

  it('a trade is remembered with what came back', () => {
    const target = F.rosters[THEM]!.active.find((id) => F.players[id]!.position === 'DE')!;
    const pick = picksOwnedBy(F, ME, DEFAULT_TRADE_CONFIG).find((p) => p.round === 4 && p.originalTeamId === ME)!;
    const sides = { teamId: THEM, otherTeamId: ME, gives: [playerAsset(target)], gets: [pickAsset(pick.year, pick.round, ME)] };
    const s = noteTrade(F, executeTrade(F, sides), sides);
    const text = memoryOf(s, target).map((m) => m.text).join(' ');
    expect(text).toContain(F.league.teams[1]!.city);
    expect(text).toContain(`${pick.year} 4th-round pick`);
  });
});

describe('follow, save and migration', () => {
  const someone = F.rosters[THEM]!.active[3]!;

  it('follows any player in the league, and the follow survives a save round trip', () => {
    const s = toggleFollow(F, someone);
    expect(isFollowed(s, someone)).toBe(true);
    const r = readSave(writeSave(s, 'mine', AT));
    expect(r.ok).toBe(true);
    if (r.ok) { expect(isFollowed(r.state, someone)).toBe(true); expect(r.state.version).toBe(FRANCHISE_VERSION); }
    expect(isFollowed(toggleFollow(s, someone), someone)).toBe(false);
  });

  it('caps how many players are followed', () => {
    let s = F;
    for (const id of F.rosters[ME]!.active.slice(0, DEFAULT_CAREER_CONFIG.maxFollowed + 3)) s = toggleFollow(s, id);
    expect(careerOf(s).follow).toHaveLength(DEFAULT_CAREER_CONFIG.maxFollowed);
  });

  it('migrates a version 2 save to empty careers', () => {
    const { career: _c, ...extra } = (F.extra ?? {}) as Record<string, unknown>;
    const old = { ...F, version: 2, extra };
    const m = migrateFranchise(old) as FranchiseState;
    expect(m.version).toBe(FRANCHISE_VERSION);
    expect(m.extra?.['career']).toEqual({ games: [], players: {}, follow: [] });
    expect(validateFranchise(m).ok).toBe(true);
    expect(latestMoment(m, someone)).toBeNull();
  });
});

describe('save size', () => {
  it(`a season of hub games stays under ${DEFAULT_CAREER_CONFIG.bytesPerGame} bytes of career data per game`, () => {
    const box = playGame(F, 3).box;
    let s = F;
    const games = 17;
    for (let i = 0; i < games; i++) s = recordGame(s, { home: ME, away: THEM, score: [i, 0], box });
    const bytes = JSON.stringify(careerOf(s)).length, save = writeSave(s, 'size', AT).length, start = writeSave(F, 'size', AT).length;
    console.info(`career: ${bytes} B after ${games} games (${Math.round(bytes / games)} B/game); save ${start} → ${save} B`);
    expect(bytes / games).toBeLessThan(DEFAULT_CAREER_CONFIG.bytesPerGame);
    expect(save / start).toBeLessThan(1.05);
  });

  it('stores lines compactly: trailing zeros dropped, round trip exact', () => {
    const l: StatLine = { pa: 30, pc: 20, py: 250 };
    expect(packLine(l)).toEqual([30, 20, 250]);
    expect(unpackLine(packLine(l))).toEqual(l);
    expect(packLine({})).toEqual([]);
  });
});
