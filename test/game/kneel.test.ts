/** Your kneel: when the picker offers it and what its card says (src/game/kneel.ts), then the screen run headless in both loops. */
import { describe, expect, it } from 'vitest';
import { hooks, key, rec, start, stop, wait } from './tap_screen_harness';
import { DEFAULT_KNEEL as K, finishPlay, kneelOffer, newGame, nextPlay, resultTone, setHurry, yourTimeout, type GameState } from '../../src/game';
import { clockPlaySnap, DEFAULT_GAME_CONFIG, resolveConfig, runPlay, startClock, type PlayerInput, type PlayState } from '../../engine/src';
import { COL, DEFAULT_LEAGUE_SIM_CONFIG, replayPlay, startJob, stateCheck } from '../../src/league';
import { isRefused, LeagueGame } from '../../src/game/league_game';
import { smallFranchise } from '../league/fixtures';

const cfg = resolveConfig(DEFAULT_GAME_CONFIG);
function late(o: { quarter?: number; left: number; you?: number; them?: number; down?: number; ytg?: number; theirTimeouts?: number; offense?: 0 | 1 }): GameState {
  const g = newGame(3, DEFAULT_GAME_CONFIG), clock = { ...startClock(g.series, cfg), quarter: o.quarter ?? 4, secondsLeft: o.left, running: false, twoMinuteWarned: o.left <= 120, timeouts: [0, o.theirTimeouts ?? 0] as [number, number] };
  return { ...g, clock, series: { ...g.series, score: [o.you ?? 7, o.them ?? 3], drive: { ...g.series.drive, offense: o.offense ?? 0, down: o.down ?? 1, yardsToGoal: o.ytg ?? 60 } } };
}
const note = (g: GameState): string | null => kneelOffer(g, cfg)?.note ?? null;

describe('when it is offered, and what it says', () => {
  it('ahead late: how many win it, whatever timeouts they have', () => {
    expect(note(late({ left: 1.5 }))).toBe(K.words.wins(1));
    expect(note(late({ left: 30 }))).toBe(K.words.wins(1));
    expect(note(late({ left: 100 }))).toBe(K.words.wins(3));
    expect(note(late({ left: 100, theirTimeouts: 3 }))).toBe(K.words.costs);
    expect(note(late({ left: 200, down: 4 }))).toBe(K.words.lastDown);
    // In a league game fourth down is your staff's: a count that needs a kneel there is not promised; one now is.
    const third = late({ left: 41, down: 3 }), fourth = late({ left: 1.5, down: 4 });
    expect([kneelOffer(third, cfg)?.note, kneelOffer(third, cfg, true)?.note, kneelOffer(fourth, cfg, true)?.note]).toEqual([K.words.wins(2), K.words.costs, K.words.wins(1)]);
  });
  it('before halftime whatever the score', () => {
    expect(note(late({ quarter: 2, left: 30, you: 0, them: 14 }))).toBe(K.words.half(1));
    expect(note(late({ quarter: 2, left: 300, you: 0, them: 14 }))).toBeNull();
  });
  it('not behind or level late, early, on their ball, with no clock, or from your own goal line', () => {
    expect(note(late({ left: 30, you: 3 }))).toBeNull();
    expect(note(late({ left: 300 }))).toBeNull();
    expect(note(late({ left: 30, offense: 1 }))).toBeNull();
    expect(note(late({ left: 30, ytg: 99.3 }))).toBeNull();
    expect(note({ ...late({ left: 30 }), clock: null })).toBeNull();
  });
  it('a kneel is nobody\'s stop; giving the ball away on one still is', () => {
    expect(resultTone({ offense: 0, outcome: 'continue', yards: -1, playId: 'kneel' })).toBe('plain');
    expect(resultTone({ offense: 0, outcome: 'turnoverOnDowns', yards: -1, playId: 'kneel' })).toBe('bad');
  });
});

describe('what the card says comes true', () => {
  const said = (note: string | undefined, half: boolean): number | null => { for (let n = 1; n <= 4; n++) if (note === (half ? K.words.half(n) : K.words.wins(n))) return n; return null; };

  it('a quick game: every count it gives, before halftime and at the end, behind or ahead, whatever timeouts either side has', () => {
    let told = 0, never = 0;
    for (const quarter of [2, 4]) for (let left = 1; left <= 240; left += 3) for (const down of [1, 2, 3, 4]) for (const theirs of [0, 1, 3]) for (const running of [true, false]) for (const you of quarter === 2 ? [0, 14] : [14]) {
      let g = late({ quarter, left, down, theirTimeouts: theirs, you, them: 7 });
      g = { ...g, hurry: true, clock: { ...g.clock!, running, timeouts: [3, theirs] } };
      const n = said(kneelOffer(g, cfg)?.note, quarter === 2);
      if (n === null) { never++; continue; }
      told++;
      // `n` is the most it takes: the other team may not spend its timeouts as well as it could.
      const ended = (): boolean => g.over || g.clock!.quarter !== quarter;
      for (let k = 1; k <= n && !ended(); k++) {
        expect([g.over, g.clock!.quarter, g.series.drive.offense], `${quarter} ${left} ${down} ${theirs}: kneel ${k} of ${n}`).toEqual([false, quarter, 0]);
        const np = nextPlay(g, DEFAULT_GAME_CONFIG, null, null, [clockPlaySnap('kneel', cfg).layer]);
        const { state } = runPlay({ config: np.config, setup: np.setup, inputs: [{ tick: 0, input: { type: 'snap' } }], log: false });
        g = finishPlay(g, state, 'kneel', np.config, { drivesPerTeam: 99 }).game;
      }
      expect(quarter === 2 ? g.clock!.quarter > 2 : g.over && g.clock!.winner === 0, `${quarter} ${left} ${down} ${theirs}: after ${n}`).toBe(true);
    }
    expect(told).toBeGreaterThan(500);
    expect(never).toBeGreaterThan(100);
  });

  it('a league game, from either seat: kneeling on ends it as the card said', () => {
    const franchise = smallFranchise(11), teams = franchise.league.teams;
    // Five-minute quarters: the same finishes, sooner.
    const G = DEFAULT_LEAGUE_SIM_CONFIG.game, game = { ...G, engine: { ...G.engine, clock: { ...G.engine.clock, quarterSeconds: 300 } } };
    let told = 0, halves = 0;
    for (let seed = 1; seed <= 8; seed++) for (const seat of [0, 1] as const) {
      const run = startJob({ franchise, game, log: true }, { home: teams[0]!.id, away: teams[1]!.id, seed, injuries: [] }), lg = new LeagueGame(run, ['YOU', 'THM'], seat);
      while (!lg.done) {
        // Nowhere near the end of a half: nothing to line up for.
        const c = run.view().clock;
        if (c.quarter % 2 === 1 || c.secondsLeft > 280) { lg.step(); continue; }
        // As the picker sees it: the snap lined up, after the gap.
        const at = lg.lineUp({}), g = at && !isRefused(at) && 'ov' in at ? lg.state(at.peeked) : null, half = !!g && g.clock!.quarter <= 2;
        const n = g && g.series.drive.offense === 0 ? said(kneelOffer(g, run.view().config, true)?.note, half) : null;
        if (n === null) { lg.step(); continue; }
        told++;
        if (half) halves++;
        const ended = (): boolean => { const u = lg.upcoming(); return !u || u.kind === 'over' || (half && u.clock.quarter > 2); };
        for (let k = 1; k <= n && !ended(); k++) {
          const l = lg.lineUp({ clockPlay: 'kneel' });
          if (!l || isRefused(l) || !('ov' in l)) throw new Error(`seed ${seed}: no kneel ${k} of ${n}`);
          const inputs = [{ tick: 0, input: { type: 'callPlay' as const, playId: 'kneel' } }, { tick: 1, input: { type: 'snap' as const } }];
          const r = lg.playYours(l, inputs, runPlay({ config: l.snap.config, setup: l.snap.setup, inputs, log: false }).state);
          if (isRefused(r)) throw new Error(r.refused);
          expect(r.matched).toBe(true);
        }
        expect(ended(), `seed ${seed} seat ${seat}: after ${n}`).toBe(true);
      }
    }
    expect(told).toBeGreaterThan(8);
    expect(halves).toBeGreaterThan(2);
  }, 120_000);

  it('a house rule that would fire on one of them is what it says', () => {
    const rule = (when: object[]) => resolveConfig(DEFAULT_GAME_CONFIG, { customRules: { list: [{ name: 'r', when, then: { id: 'turnover' } }] } } as never);
    expect(kneelOffer(late({ left: 100 }), rule([{ id: 'run' }, { id: 'lossOfYards' }]))?.note).toBe(K.words.ruled);
    // Only on third down: three kneels reach it, one does not.
    const third = rule([{ id: 'run' }, { id: 'down', n: 3 }]);
    expect(kneelOffer(late({ left: 100 }), third)?.note).toBe(K.words.ruled);
    expect(kneelOffer(late({ left: 30 }), third)?.note).toBe(K.words.wins(1));
  });

  it('after a kneel, a timeout or the hurry-up you press still wins', () => {
    const g0 = late({ quarter: 2, left: 100, you: 0, them: 7 }), g = { ...g0, clock: { ...g0.clock!, timeouts: [2, 0] as [number, number] } };
    const np = nextPlay(g, DEFAULT_GAME_CONFIG, null, null, [clockPlaySnap('kneel', cfg).layer]);
    const { state } = runPlay({ config: np.config, setup: np.setup, inputs: [{ tick: 0, input: { type: 'snap' } }], log: false });
    const after = finishPlay(g, state, 'kneel', np.config, { drivesPerTeam: 99 }).game;
    expect([after.clock!.secondsLeft, after.clock!.timeouts[0]]).toEqual([60, 2]);
    expect(yourTimeout(after, cfg).clock).toMatchObject({ secondsLeft: 98, timeouts: [1, 0] });
    expect(setHurry(after, cfg, true).clock!.secondsLeft).toBe(90);
  });
});

type H = { play: () => PlayState; game: () => GameState; stage: () => { kind: string } };
const h = () => hooks as unknown as H;
describe('the screen', () => {
  it('a league game: called from your runs, hiked, one row of the log, and it replays', async () => {
    const franchise = smallFranchise(11), [a, b] = franchise.league.teams, run = startJob({ franchise, game: DEFAULT_LEAGUE_SIM_CONFIG.game, log: true }, { home: a!.id, away: b!.id, seed: 5, injuries: [] });
    const v = () => run.view();
    // Your ball with the first half nearly gone: the kneel is on offer whatever the score.
    for (let i = 0; i < 400 && !(v().clock.quarter === 2 && v().clock.secondsLeft < 110 && v().series.drive.offense === 0 && v().series.drive.down < 4); i++) run.step();
    expect(v().clock.quarter).toBe(2);
    await start({ run });
    expect(h().stage().kind).toBe('call');
    const n = v().log!.plays.length, before = v().series.drive;
    (hooks as unknown as { kneel: () => void }).kneel();
    expect([h().stage().kind, h().play().playId, h().play().call.type]).toEqual(['presnap', 'kneel', 'run']);
    expect(rec.hints).toContain(K.words.hike);
    // Nothing changes it at the line: no audible, no call, no hot route.
    for (const k of ['1', '2', 'j', 'x', 'z']) key(k);
    expect([h().stage().kind, h().play().playId]).toEqual(['presnap', 'kneel']);
    rec.sent.length = 0;
    key(' ');
    await wait(1600);
    expect((rec.sent as PlayerInput[]).map((i) => i.type)).toEqual(['callPlay', 'snap']);
    expect(h().play().result).toMatchObject({ reason: 'kneel', outcome: 'run' });
    const row = v().log!.plays[n]!;
    expect([v().log!.plays.length, row[COL.yards]]).toEqual([n + 1, -100]);
    if (v().series.drive.offense === 0 && v().clock.quarter === 2) expect(v().series.drive).toMatchObject({ down: before.down + 1 });
    expect(row[COL.check]).toBe(stateCheck(h().play()));
    expect(stateCheck(replayPlay(v().log!, n).state)).toBe(row[COL.check]);
    stop();
  });
  it('a quick game: the same, a yard lost and a down used', async () => {
    await start({ clocked: true, seed: 2 });
    const { down, yardsToGoal } = h().game().series.drive;
    (hooks as unknown as { kneel: () => void }).kneel();
    key(' ');
    await wait(1600);
    expect(h().play().result).toMatchObject({ reason: 'kneel' });
    expect(h().game().series.drive).toMatchObject({ offense: 0, down: down + 1, yardsToGoal: yardsToGoal + 1 });
    expect(rec.banners[rec.banners.length - 1]).toEqual(['Takes a knee', 'Loss of 1', 'plain']);
  });
});
