/**
 * Your coach learns (src/league/livefilm.ts) and suggests (src/game/coach_suggest.ts): your snaps in franchise games
 * become your staff's film, which the league's sims call from (`coachingOf`), and the play picker's suggestion reads
 * the same chooser with one counted line of why.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, runPlay, type GameConfig } from '../../engine/src';
import { generateFranchise, matchLineups } from '../../src/franchise';
import { DEFAULT_SCREEN, LiveLog, finishPlay, newGame, nextPlay, theirCall, type GameState } from '../../src/game';
import { coachSuggestions, pickerIdOf, reasonOf, situationWords } from '../../src/game/coach_suggest';
import { yourCoachOf } from '../../src/game/staff_calls';
import { COL, newWorld } from '../../src/league';
import { coachingOf } from '../../src/league/world';
import { playWeights } from '../../src/league/adapt/staff';
import { situationOf, snapEpa } from '../../src/league/adapt/epa';
import { addLiveFilm, LIVE_FILM, liveFilmOf, liveFilmsOf, withLiveFilm, type LiveFilm } from '../../src/league/livefilm';

const base: GameConfig = DEFAULT_GAME_CONFIG;
const f = generateFranchise(12);
const [you, them] = f.league.teams.map((t) => t.id) as [string, string];
const ENGINE_RUNS = [{ qb: { policy: base.qb.policy }, yac: { carrier: { control: base.yac.carrier.control } } }];

/** A headless live game (the engine plays both sides), logged as the screen logs one. */
function liveGame(seed: number, snaps = 60): { log: LiveLog; game: GameState } {
  const lineups = matchLineups(f, you, them);
  const log = new LiveLog({ seed, home: you, away: them, engine: [{}] });
  let g = newGame(seed, base);
  for (let i = 0; i < snaps && !g.over; i++) {
    const n = nextPlay(g, base, null, lineups, ENGINE_RUNS);
    const id = theirCall(g, base);
    const events: never[] = [];
    const r = runPlay({ config: n.config, setup: n.setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId: id } }, { tick: 1, input: { type: 'snap' } }], log: false });
    const done = finishPlay(g, r.state, id, n.config, { ...DEFAULT_SCREEN.flow, drivesPerTeam: 20 }, { events: [...events, ...r.state.events], onField: n.onField });
    log.snap(g, n, id, r.state, r.state.events, done.game);
    g = done.game;
  }
  return { log, game: g };
}

describe('your coach learns from your snaps', () => {
  const { log } = liveGame(3);

  it('the live log measures each snap’s EPA as a league game does', () => {
    const rows = log.wh.plays;
    expect(rows.some((r) => r[COL.epa] !== 0)).toBe(true);
    // The first row: a snap from the opening spot.
    const r = rows[0]!;
    expect(Number.isInteger(r[COL.epa])).toBe(true);
    expect(Math.abs(r[COL.epa]!)).toBeLessThan(800);
    expect(snapEpa({}, { down: 1, distance: 10, yardsToGoal: 75 }, 'touchdown', { down: 1, distance: 10, yardsToGoal: 75, sameOffense: false })).toBeGreaterThan(0);
  });

  it('your snaps become your staff’s film: plays by situation on offense, calls against plays on defense', () => {
    const film = liveFilmOf(log.wh, 0, base);
    const mine = log.wh.plays.filter((r) => r[COL.offense] === 0);
    const total = Object.entries(film.plays).filter(([k]) => !k.includes('@')).reduce((n, [, b]) => n + b[0], 0);
    expect(total).toBe(mine.length);
    expect(Object.keys(film.plays).every((k) => k.startsWith('base.'))).toBe(true);
    const epa = mine.reduce((x, r) => x + r[COL.epa]! / 100, 0);
    expect(Object.entries(film.plays).filter(([k]) => !k.includes('@')).reduce((x, [, b]) => x + b[1], 0)).toBeCloseTo(epa, 6);
    expect(Object.keys(film.defense).some((k) => k.includes('|base.'))).toBe(true);
  });

  it('kept by team and year, fading with the seasons; the newest years only', () => {
    const film = liveFilmOf(log.wh, 0, base);
    let s = addLiveFilm(f, you, film);
    s = addLiveFilm(s, you, film);
    const y = String(f.clock.year);
    expect(liveFilmsOf(s)![you]![y]!.games).toBe(2);
    for (let k = 1; k <= LIVE_FILM.maxYears + 1; k++) s = addLiveFilm({ ...s, clock: { ...s.clock, year: f.clock.year + k } }, you, film);
    expect(Object.keys(liveFilmsOf(s)![you]!).length).toBe(LIVE_FILM.maxYears);
    const pid = Object.keys(film.plays)[0]!;
    const staff = { teamId: you, style: { runLean: 0, trust: 1, curiosity: 0, copycat: 0 }, book: [], beliefs: {}, defense: {} };
    const one: Record<string, LiveFilm> = { [y]: film };
    expect(withLiveFilm(staff, one, f.clock.year).beliefs[pid]![0]).toBe(film.plays[pid]![0]);
    expect(withLiveFilm(staff, one, f.clock.year + 1).beliefs[pid]![0]).toBeCloseTo(film.plays[pid]![0] * LIVE_FILM.keep, 9);
  });

  it('the league’s sims call from it: coachingOf gives your staff your film, and leaves a league without any as it was', () => {
    const w = newWorld(f, { adaptive: true });
    expect(coachingOf(w)!.staffs).toBe(w.adapt!.staffs);
    const sk = situationOf({ down: 1, distance: 10 }, base);
    const good = w.adapt!.staffs[you]!.book[2]!.program.id;
    // You played one play a lot on first and ten, and it paid.
    const film: LiveFilm = { games: 3, plays: { [good]: [60, 30], [`${good}@${sk}`]: [60, 30] }, defense: {} };
    const w2 = { ...w, franchise: addLiveFilm(w.franchise, you, film) };
    const c = coachingOf(w2)!;
    expect(c.staffs[them]).toBe(w.adapt!.staffs[them]);
    const sit = { down: 1, distance: 10, yardsToGoal: 70 };
    const i = c.staffs[you]!.book.findIndex((e) => e.program.id === good);
    expect(playWeights(c.staffs[you]!, sit, base)[i]!).toBeGreaterThan(playWeights(w.adapt!.staffs[you]!, sit, base)[i]! * 1.5);
  });
});

describe("the Coach's suggestion", () => {
  const w = newWorld(f, { adaptive: true });
  const staff = w.adapt!.staffs[you]!;
  const engine = new Set(base.plays.entries.map((p) => p.id));
  const callable = (pid: string) => pickerIdOf(pid, engine, new Set());

  it('situations read in words', () => {
    expect(situationWords('late-medium', base)).toBe('3rd–4th and medium');
    expect(situationWords('early-long', base)).toBe('1st–2nd and long');
  });

  it('with no film: the staff’s top 1–3 by today’s rule, each saying so', () => {
    const s = coachSuggestions(staff, { down: 3, distance: 5, yardsToGoal: 60 }, base, callable);
    expect(s.length).toBeGreaterThan(0);
    expect(s.length).toBeLessThanOrEqual(3);
    for (let k = 1; k < s.length; k++) expect(s[k - 1]!.share).toBeGreaterThanOrEqual(s[k]!.share);
    expect(s.every((x) => engine.has(x.playId))).toBe(true);
    expect(s[0]!.reason).toMatch(/No film yet/);
  });

  it('with film: what worked comes first, with its counted reason', () => {
    const sit = { down: 3, distance: 5, yardsToGoal: 60 }, sk = situationOf(sit, base);
    const good = staff.book[4]!.program.id;
    const film: LiveFilm = { games: 4, plays: { [good]: [48, 10.08], [`${good}@${sk}`]: [48, 10.08] }, defense: {} };
    const s2 = addLiveFilm(w.franchise, you, film);
    const coach = withLiveFilm(staff, liveFilmsOf(s2)![you], s2.clock.year);
    const s = coachSuggestions(coach, sit, base, callable);
    expect(s[0]!.playId).toBe(good.slice('base.'.length));
    expect(s[0]!.reason).toBe('+0.21 EPA a snap on 3rd–4th and medium, 48 snaps');
    expect(reasonOf(coach, good, 'early-long', base)).toBe('+0.21 EPA a snap overall, 48 snaps');
    expect(reasonOf({ beliefs: { x: [1, 0.71] } }, 'x', 'early-long', base)).toBe('+0.71 EPA a snap overall, 1 snap');
  });

  it('only plays you can call: invented and copied programs are left out', () => {
    expect(pickerIdOf('base.slant', new Set(['slant']), new Set())).toBe('slant');
    expect(pickerIdOf('inv.3', new Set(['slant']), new Set())).toBeNull();
    expect(pickerIdOf('user.1', new Set(), new Set(['user.1']))).toBe('user.1');
  });

  it('a franchise game finds your coach with your film', () => {
    const coach = yourCoachOf(f, you, them);
    expect(coach?.teamId).toBe(you);
  });
});
