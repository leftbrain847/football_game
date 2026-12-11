/**
 * Your staff on the game screen (J, 2026-12-11): while you watch or Sim drive a franchise game, BOTH staffs call
 * everything: your plays (programs and all), your defenses, your fourth downs and your tries come from your staff
 * (src/game/staff_calls.ts), as in a simmed league game. The snaps are built the way screen.ts builds a watched one:
 * `aiPlayOf` with the offense's caller, then `nextPlay` with `aiSnapOf(callers)`. Without your staff nothing changes.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, callDefense, deepMerge, resolveConfig, runPlay, type CustomRule, type GameConfig } from '../../engine/src';
import { generateFranchise, matchLineups } from '../../src/franchise';
import { DEFAULT_SCREEN, LiveLog, aiKick, aiPlayOf, aiSnapOf, aiTry, finishPlay, kickTry, newGame, nextPlay, playSeed, simTheirDrive, theirCall, type AiCaller, type AiCallers, type GameState, type Lineups } from '../../src/game';
import { staffCaller, staffDefense, staffPlay, type LiveStaff } from '../../src/game/staff_calls';
import { COL, PLAY_KINDS, replayPlay, stateCheck } from '../../src/league';
import { newAdaptState } from '../../src/league/adapt/learn';
import type { TeamStaff } from '../../src/league/adapt/staff';

// An adapted league under a house rule that changes calling: no forward passes, and staffs whose film has learned it.
const NO_PASS: CustomRule = { name: 'No forward passes', when: [{ id: 'forwardPass' }], then: { id: 'incomplete' } };
const base = deepMerge(DEFAULT_GAME_CONFIG, { customRules: { list: [NO_PASS] } }) as GameConfig;
const cfg = resolveConfig(base);
const flow = DEFAULT_SCREEN.flow;
const f = generateFranchise(11);
const [you, them] = f.league.teams.map((t) => t.id) as [string, string];
const lineups: Lineups = matchLineups(f, you, them);
const adapt = newAdaptState(f);
const SITS = ['early-short', 'early-medium', 'early-long', 'late-short', 'late-medium', 'late-long'];
/** Every pass on film at -0.8 EPA a snap (the rule kills them), every run at 0: an adapted staff. */
function adapted(st: TeamStaff): TeamStaff {
  const beliefs: Record<string, [number, number]> = {};
  for (const e of st.book) {
    const epa = e.program.kind === 'pass' ? -0.8 : 0;
    beliefs[e.program.id] = [400, epa * 400];
    for (const sk of SITS) beliefs[`${e.program.id}@${sk}`] = [400, epa * 400];
  }
  return { ...st, beliefs };
}
const yours = (): LiveStaff => ({ staff: adapted(adapt.staffs[you]!), opponentMix: {} });
const theirs = (): LiveStaff => ({ staff: adapted(adapt.staffs[them]!), opponentMix: {} });
const kindOf = (s: LiveStaff, id: string) => s.staff.book.find((e) => e.program.id === id)?.program.kind;

/** One watched snap as screen.ts builds it: the try and fourth down by the offense's caller, then its play and the defense's call. */
function watchedSnap(g0: GameState, callers: AiCallers, log?: LiveLog) {
  const off = g0.try ? g0.try.team : g0.series.drive.offense;
  const g = aiTry(g0, base, callers[off]);
  const kicked = kickTry(g, base, flow, lineups, log) ?? aiKick(g, base, flow, callers[off], lineups, log);
  if (kicked) return { g, game: kicked.game, kicked: true as const };
  const play = aiPlayOf(g, base, callers[off]);
  const np = nextPlay(g, base, null, lineups, [], true, aiSnapOf(g, base, callers, play));
  const r = runPlay({ config: np.config, setup: np.setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId: play.playId } }, { tick: 1, input: { type: 'snap' } }], log: false });
  const done = finishPlay(g, r.state, play.playId, np.config, flow, { events: [...r.state.events], onField: np.onField });
  log?.snap(g, np, play.playId, r.state, [...r.state.events], done.game, g.try ? 'twoPoint' : 'scrimmage');
  return { g, game: done.game, kicked: false as const, play, np };
}

describe('your staff calls your side while you watch', () => {
  it('your watched calls are your staff\'s (staffPlay, staffDefense), not the engine\'s (callOffense, callDefense)', () => {
    const callers: AiCallers = [staffCaller(yours()), staffCaller(theirs())];
    let ours = 0, runs = 0, engineRuns = 0, defended = 0, notEngineD = 0;
    for (let seed = 21; seed < 25; seed++) for (let g = newGame(seed, base, true, true), i = 0; i < 200 && !g.over; i++) {
      const s = watchedSnap(g, callers);
      if (!s.kicked && !s.g.try) {
        const off = s.g.series.drive.offense;
        if (off === 0) {
          const want = staffPlay(yours(), s.g, base);
          expect(s.play.playId).toBe(want.playId);
          expect(s.np.program?.entry.program.id).toBe(want.playId);
          expect(s.np.program?.layerSeed).toBe(want.layerSeed);
          ours++;
          if (kindOf(yours(), want.playId) === 'run') runs++;
          if (cfg.plays.entries.find((p) => p.id === theirCall(s.g, base))?.type === 'run') engineRuns++;
        } else {
          // Your defense reads their staff's play as it lines up (its layer), as a league game's counter does.
          expect(s.np.call).toEqual(staffDefense(yours(), s.g, base, s.play.layer));
          defended++;
          if (JSON.stringify(s.np.call) !== JSON.stringify(callDefense(s.np.setup, base, playSeed(s.g)))) notEngineD++;
        }
      }
      g = s.game;
    }
    expect(ours).toBeGreaterThan(40);
    expect(defended).toBeGreaterThan(40);
    // The rule changed how your staff calls: it runs, where the engine's caller would still pass about half the time.
    expect(runs / ours).toBeGreaterThan(0.8);
    expect(engineRuns / ours).toBeLessThan(0.7);
    expect(notEngineD).toBeGreaterThan(defended / 3);
  });

  it('your fourth down and your try are your staff\'s too (a punt is kicked; every program snap replays from the log)', () => {
    const y = staffCaller(yours());
    const g = newGame(22, base, true, true);
    const yourFourth: GameState = { ...g, series: { ...g.series, drive: { offense: 0, down: 4, distance: 12, yardsToGoal: 75, spotX: 26.65, plays: 0 } } };
    const k = aiKick(yourFourth, base, flow, y, lineups)!;
    expect(k.call).toBe('punt');
    expect(k.game.series.drive.offense).toBe(1);
    const log = new LiveLog({ seed: 23, home: you, away: them, engine: [{ customRules: { list: [NO_PASS] } }] });
    const callers: AiCallers = [y, staffCaller(theirs())];
    let w = newGame(23, base, true, true);
    for (let i = 0; i < 40 && !w.over; i++) w = watchedSnap(w, callers, log).game;
    const snaps = log.wh.plays.map((r, i) => [r, i] as const).filter(([r]) => PLAY_KINDS[r[COL.kind]!] === 'scrimmage' && r[COL.offense] === 0);
    expect(snaps.length).toBeGreaterThan(5);
    for (const [r, i] of snaps) {
      expect(log.wh.programs[r[COL.program]!]!.kind).toBe('program');
      expect(stateCheck(replayPlay(log.wh, i).state)).toBe(r[COL.check]);
    }
  });

  it('Sim drive: your staff calls your defense; without it the engine\'s caller, exactly as before', () => {
    const ai = staffCaller(theirs());
    const g0 = newGame(24, base, true);
    const g: GameState = { ...g0, series: { ...g0.series, drive: { ...g0.series.drive, offense: 1 } } };
    const play = aiPlayOf(g, base, ai);
    expect(aiSnapOf(g, base, [staffCaller(yours()), ai], play).defense).toEqual(staffDefense(yours(), g, base, play.layer));
    expect(aiSnapOf(g, base, [null, ai], play).defense).toBeUndefined();
    const a = simTheirDrive(g, base, flow, lineups, undefined, ai);
    const b = simTheirDrive(g, base, flow, lineups, undefined, ai, null);
    expect(JSON.stringify(b.game)).toBe(JSON.stringify(a.game));
    const c = simTheirDrive(g, base, flow, lineups, undefined, ai, staffCaller(yours()));
    expect(c.records.length).toBeGreaterThan(0);
  });

  it('no staff of yours: your watched snap is the engine\'s, as before (and their staff reads your play\'s layer, none)', () => {
    const ai: AiCaller = staffCaller(theirs());
    const g = newGame(25, base, true);
    const play = aiPlayOf(g, base, null);
    expect(play).toEqual({ playId: theirCall(g, base) });
    const snap = aiSnapOf(g, base, [null, ai], play);
    expect(snap.offense).toBeUndefined();
    expect(snap.defense).toEqual(staffDefense(theirs(), g, base, {}));
    expect(aiSnapOf(g, base, [null, null], play)).toEqual({});
  });
});
