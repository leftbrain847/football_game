/**
 * The AI's staff on the game screen (src/game/staff_calls.ts): a franchise game's AI opponent calls its plays,
 * defenses, fourth downs and tries through its own adaptive staff, the same chooser and film as a simmed league game,
 * and every such snap and kick replays from the play log. Without a staff, nothing changes.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, defenseLayer, resolveConfig, type GameConfig } from '../../engine/src';
import { generateFranchise, matchLineups } from '../../src/franchise';
import { DEFAULT_SCREEN, LiveLog, aiKick, playSeed, newGame, nextPlay, simTheirDrive, type GameState, type Lineups } from '../../src/game';
import { liveStaffOf, staffCaller, staffDefense, staffFourth, staffPlay, type LiveStaff } from '../../src/game/staff_calls';
import { COL, PLAY_KINDS, recomputeKick, replayPlay, stateCheck } from '../../src/league';
import { newAdaptState } from '../../src/league/adapt/learn';
import { callProgram } from '../../src/league/adapt/staff';
import { situationOf } from '../../src/league/adapt/epa';

const base: GameConfig = DEFAULT_GAME_CONFIG;
const cfg = resolveConfig(base);
const f = generateFranchise(11);
const [you, them] = f.league.teams.map((t) => t.id) as [string, string];
const lineups: Lineups = matchLineups(f, you, them);
const adapt = newAdaptState(f);
const live = (): LiveStaff => ({ staff: adapt.staffs[them]!, opponentMix: {} });
const theirBall = (g: GameState, down = 1, distance = 10, ytg = 70): GameState => ({ ...g, series: { ...g.series, drive: { offense: 1, down, distance, yardsToGoal: ytg, spotX: 26.65, plays: 0 } } });

describe('the AI staff on the game screen', () => {
  it('calls its play from its book as a league game does (callProgram), and its program runs under the defense call', () => {
    const g = theirBall(newGame(4, base, true));
    const sp = staffPlay(live(), g, base);
    expect(adapt.staffs[them]!.book.map((e) => e.program.id)).toContain(sp.playId);
    const n = nextPlay(g, base, null, lineups, [], false, { offense: sp });
    expect(n.config.plays.entries.some((p) => p.id === sp.playId)).toBe(true);
    expect(n.program?.entry.program.id).toBe(sp.playId);
    // The same layer a league game compiles: the same config under the same defense call.
    const want = resolveConfig(base, sp.layer, defenseLayer(n.call!));
    expect(JSON.stringify(n.config.plays)).toBe(JSON.stringify(want.plays));
  });

  it('its film moves its calls: a play the film loves gets called more in that situation', () => {
    const s = live(), g0 = theirBall(newGame(5, base));
    const pick = s.staff.book[3]!.program.id, sk = situationOf(g0.series.drive, base);
    // Every play on film at 0 EPA a snap, but this one at +0.6 (the chooser shrinks a play toward the book's mean).
    const beliefs: Record<string, [number, number]> = {};
    for (const e of s.staff.book) { beliefs[e.program.id] = [200, 0]; beliefs[`${e.program.id}@${sk}`] = [200, 0]; }
    beliefs[pick] = [200, 120];
    beliefs[`${pick}@${sk}`] = [200, 120];
    const loved: LiveStaff = { ...s, staff: { ...s.staff, beliefs } };
    let before = 0, after = 0;
    for (let i = 0; i < 200; i++) {
      const g = { ...g0, seed: i + 1 };
      if (staffPlay(s, g, base).playId === pick) before++;
      if (staffPlay(loved, g, base).playId === pick) after++;
    }
    expect(after).toBeGreaterThan(before * 3);
    // The same chooser the league calls with, on the snap's own seed.
    for (let i = 0; i < 20; i++) {
      const g = { ...g0, seed: i + 1 };
      expect(staffPlay(loved, g, base).playId).toBe(callProgram(loved.staff, g.series.drive, base, Math.imul(playSeed(g), 13) >>> 0).entry.program.id);
    }
  });

  it('defends with its own call (callCounter), and goes, punts or kicks on fourth down by its chart and film', () => {
    const g = newGame(6, base, true);
    const c = staffDefense(live(), g, base);
    expect(c.coverage).toBeTruthy();
    expect(nextPlay(g, base, null, lineups, [], false, { defense: c }).call).toEqual(c);
    expect(staffFourth(live(), theirBall(g, 4, 12, 75), cfg)).toBe('punt');
    expect(staffFourth(live(), theirBall(g, 4, 1, 50), cfg)).toBe('go');
    expect(staffFourth(live(), theirBall(g, 4, 9, 12), cfg)).toBe('fieldGoal');
  });

  it('kicks on the screen as in the league: a punt turns the ball over, the clock runs, and the kick row recomputes from the log', () => {
    const log = new LiveLog({ seed: 7, home: you, away: them, engine: [{}] });
    const g = theirBall(newGame(7, base, true), 4, 12, 75);
    const k = aiKick(g, base, DEFAULT_SCREEN.flow, staffCaller(live()), lineups, log)!;
    expect(k.call).toBe('punt');
    expect(k.game.series.drive.offense).toBe(0);
    expect(k.game.clock!.secondsLeft).toBeLessThan(g.clock!.secondsLeft);
    const row = log.wh.plays[0]!;
    expect(PLAY_KINDS[row[COL.kind]!]).toBe('punt');
    expect(recomputeKick(log.wh, 0).after.drive.yardsToGoal).toBe(k.game.series.drive.yardsToGoal);
    // Going for it is a snap like any other: no kick.
    expect(aiKick(theirBall(g, 4, 1, 50), base, DEFAULT_SCREEN.flow, staffCaller(live()), lineups)).toBeNull();
    expect(aiKick(theirBall(g, 4, 12, 75), base, DEFAULT_SCREEN.flow, null, lineups)).toBeNull();
  });

  it('Sim drive with the staff: every snap of its program replays bit for bit from the play log', () => {
    const log = new LiveLog({ seed: 8, home: you, away: them, engine: [{}] });
    let g = theirBall(newGame(8, base, true));
    const ai = staffCaller(live());
    for (let i = 0; i < 4 && !g.over; i++) g = simTheirDrive(theirBall(g), base, DEFAULT_SCREEN.flow, lineups, log, ai).game;
    const snaps = log.wh.plays.map((r, i) => [r, i] as const).filter(([r]) => PLAY_KINDS[r[COL.kind]!] === 'scrimmage');
    expect(snaps.length).toBeGreaterThan(3);
    for (const [r, i] of snaps) {
      expect(log.wh.programs[r[COL.program]!]!.kind).toBe('program');
      expect(stateCheck(replayPlay(log.wh, i).state)).toBe(r[COL.check]);
    }
  });

  it('without a staff the AI plays exactly as before', () => {
    const g = theirBall(newGame(9, base));
    const a = simTheirDrive(g, base, DEFAULT_SCREEN.flow, lineups);
    const b = simTheirDrive(g, base, DEFAULT_SCREEN.flow, lineups, undefined, null);
    expect(JSON.stringify(b.game)).toBe(JSON.stringify(a.game));
  });

  it('a franchise game finds its opponent staff in the league world', () => {
    const s = liveStaffOf(f, you, them);
    expect(s?.staff.teamId).toBe(them);
  });
});
