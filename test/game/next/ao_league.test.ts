/** Smarter offense in a league game run by the stepper: the computer's plays on the snaps you defend (`LeagueGame.theirCaller`). */
import { describe, expect, it } from 'vitest';
import { applyPresnapInputs, createPlay, step, type DefenseCall, type PlayerInput, type PlayState } from '../../../engine/src';
import { COL, PLAY_KINDS, playJob, recomputeKick, replayPlay, startJob, stateCheck } from '../../../src/league';
import { isRefused, LeagueGame, TakenInputs, type YourLineup } from '../../../src/game/league_game';
import { biteLayer, leagueCheck, leagueKickNow, smartLeaguePlay } from '../../../src/game/next/ao_calls';
import type { PeekedStep } from '../../../src/league/match';
import { NEXT_AO } from '../../../src/game/next/ao';
import { parityGames, type ParityGame } from '../../league/stepper_fixtures';

const games = parityGames();
const byName = (n: string): ParityGame => games.find((g) => g.name === n)!;
const start = (g: ParityGame, seat: 0 | 1, smart: boolean): LeagueGame => {
  const lg = new LeagueGame(startJob(g.ctx, g.job), ['A', 'B'], seat);
  if (!smart) return lg;
  lg.theirCaller = (p, again) => smartLeaguePlay(lg.view(), p, again);
  lg.theirLayers = (s) => biteLayer(s.playId, s.config, lg.view().base, lg.view().log, s.offense);
  return lg;
};
const COVER3: DefenseCall = { packageId: 'nickel', coverage: 'cover3', blitzers: 0 }, MAN: DefenseCall = { packageId: 'base43', coverage: 'man', blitzers: 2 };
const lined = (lg: LeagueGame, defense: DefenseCall): YourLineup | null => {
  const l = lg.lineUp({ defense, card: true }, () => [NEXT_AO.layer]);
  return l && !isRefused(l) && 'ov' in l && l.snap.offense === 1 ? l : null;
};

/** The snap as the screen runs it: the call at tick 0, the snap, nothing else pressed. */
function playIt(l: YourLineup): { state: PlayState; taken: TakenInputs } {
  const cfg = l.snap.config, taken = new TakenInputs(), call: PlayerInput = { type: 'callPlay', playId: l.snap.playId };
  taken.begin();
  let curr = applyPresnapInputs(createPlay(cfg, l.snap.setup), [call], cfg).state, pending: PlayerInput[] = [call];
  for (let i = 0; curr.phase !== 'resolved' && i < 5000; i++) {
    if (curr.tick === 5) pending.push({ type: 'snap' });
    taken.add(curr.tick, pending);
    curr = step(curr, pending, cfg);
    pending = [];
  }
  return { state: curr, taken };
}

describe('smarter offense in a league game', () => {
  for (const [name, seat] of [['standard 2', 0], ['adaptive 3', 0], ['adaptive 1', 1]] as const) {
    it(`${name}, seat ${seat}: the snap is the row, it replays, and your call never changes their play`, () => {
      const lg = start(byName(name), seat, true), staffPlays: string[] = [], theirs: string[] = [];
      let n = 0;
      for (let i = 0; i < 3000 && !lg.done; i++) {
        const l = n < 14 ? lined(lg, n % 2 ? MAN : COVER3) : null;
        if (!l) { lg.step(); continue; }
        n++;
        expect(lined(lg, n % 2 ? MAN : COVER3)!.snap.playId).toBe(l.snap.playId);
        expect(l.ov.theirPlay).toBe(l.snap.playId);
        const usual = lg.upcoming();
        staffPlays.push(usual?.kind === 'snap' ? usual.snap.playId : '');
        theirs.push(l.snap.playId);
        const local = playIt(l), r = lg.playYours(l, local.taken.all, local.state);
        if (isRefused(r)) throw new Error(r.refused);
        expect(r.matched).toBe(true);
        expect(r.step.override?.applied).toContain('theirPlay');
        const wh = lg.view().log!, re = replayPlay(wh, r.row!);
        expect(stateCheck(re.state)).toBe(wh.plays[r.row!]![COL.check]);
        expect(PLAY_KINDS[wh.plays[r.row!]![COL.kind]!]).toBe('scrimmage');
      }
      // These fixture games are short: at least a drive of theirs.
      expect(n).toBeGreaterThan(4);
      expect(theirs).not.toEqual(staffPlays);
    });
  }
  it('their play action carries its bite into the row', () => {
    const lg = start(byName('standard full length'), 0, true), pa = lg.view().base.plays.entries.find((p) => p.type === 'pass' && p.fake)!.id;
    lg.theirCaller = () => pa;
    let l = lined(lg, COVER3);
    while (!l && !lg.done) { lg.step(); l = lined(lg, COVER3); }
    expect(l!.snap.config.plays.biteMs).toBeLessThan(lg.view().base.plays.biteMs);
    const local = playIt(l!), r = lg.playYours(l!, local.taken.all, local.state);
    if (isRefused(r)) throw new Error(r.refused);
    expect(r.matched).toBe(true);
    const wh = lg.view().log!;
    expect(wh.layers[wh.plays[r.row!]![COL.layer]!]).toContain('biteMs');
    expect(stateCheck(replayPlay(wh, r.row!).state)).toBe(stateCheck(local.state));
  });
  it('a check at the line is the snap you play: only when you line up to play, and it replays', () => {
    const RUN_BLITZ: DefenseCall = { packageId: 'base43', coverage: 'runBlitz', blitzers: 0 };
    let checks = 0;
    for (const name of ['standard full length', 'adaptive 2']) {
      const lg = start(byName(name), 0, true);
      lg.theirChecker = (p, again) => leagueCheck(lg.view(), p, again);
      for (let n = 0; n < 60 && !lg.done; n++) {
        const card = lined(lg, RUN_BLITZ);
        if (!card) { lg.step(); continue; }
        expect(card.checked).toBeUndefined();
        const l = lg.lineUp({ defense: RUN_BLITZ }, () => [NEXT_AO.layer]) as YourLineup;
        if (!l.checked) { expect(l.snap.playId).toBe(card.snap.playId); lg.step(); continue; }
        checks++;
        expect(l.snap.playId).not.toBe(card.snap.playId);
        expect(l.ov.theirPlay).toBe(l.snap.playId);
        const local = playIt(l), r = lg.playYours(l, local.taken.all, local.state);
        if (isRefused(r)) throw new Error(r.refused);
        expect(r.matched).toBe(true);
        expect(stateCheck(replayPlay(lg.view().log!, r.row!).state)).toBe(stateCheck(local.state));
      }
    }
    expect(checks).toBeGreaterThan(2);
  });
  it('changing your defense after they have looked gets a fresh call, the same on every card until they look again', () => {
    const RUN_BLITZ: DefenseCall = { packageId: 'base43', coverage: 'runBlitz', blitzers: 0 };
    const lg = start(byName('standard full length'), 0, true), asked: number[] = [];
    let looked = 0, seen = -1;
    lg.theirCaller = (p, again) => { asked.push(again); return smartLeaguePlay(lg.view(), p, again); };
    lg.theirChecker = (p, again) => { looked++; seen = again; return leagueCheck(lg.view(), p, again); };
    while (!lined(lg, COVER3)) lg.step();
    const line = (d: DefenseCall, check = false): string => { asked.length = 0; const l = lg.lineUp({ defense: d, card: !check }) as YourLineup; return l.ov.theirPlay!; };
    expect(line(COVER3, true)).toBe(line(COVER3));
    expect(asked).toEqual([0]);
    // Nothing seen by the picker's own look at the snap, before any defense is on it.
    looked = 0;
    lg.lineUp({}, () => [NEXT_AO.layer]);
    lined(lg, RUN_BLITZ);
    expect(looked).toBe(0);
    line(RUN_BLITZ, true);
    const next = line(COVER3);
    expect(asked).toEqual([1]);
    expect(line(MAN)).toBe(next);
    line(RUN_BLITZ, true);
    line(COVER3);
    expect(asked).toEqual([2]);
    while (lg.lineUp({}) && !lined(lg, COVER3)) lg.step();
    lg.step();
    while (!lg.done && !lined(lg, COVER3)) lg.step();
    line(COVER3);
    expect(asked).toEqual([0]);
    // The next snap: nothing seen on it yet, by the caller or the checker.
    line(RUN_BLITZ, true);
    expect([asked, seen]).toEqual([[0], 0]);
  });
  it('checks to a pass from the same formation, and never with a late lead to protect', () => {
    const RUN_BLITZ: DefenseCall = { packageId: 'base43', coverage: 'runBlitz', blitzers: 0 };
    let checks = 0, moved = 0;
    // Every adaptive fixture: their staffs call few runs into a loaded box (5 of 83 snaps here since main's #512), so two games no longer show one.
    // The conditions are stated off (on by default since 2026-12-27; of these fixtures only `standard full length`, on the
    // league's default config, reads them). Under that fixture's sky the game goes another way and their caller calls 5
    // runs in it, not 18, so 5 checks, not 12, and the six games together fall under the count asked for below. On the
    // same snap the sky and the tired men change neither the call nor the check (measured: docs/decisions/switch_on_2.md).
    for (const name of ['adaptive 0', 'adaptive 1', 'adaptive 2', 'adaptive 3', 'adaptive injuries + rotation', 'standard full length']) {
      const g = byName(name), lg = start({ ...g, ctx: { ...g.ctx, game: { ...g.ctx.game, conditions: { enabled: false } } } }, 0, true);
      for (let n = 0; n < 400 && !lg.done; n++) {
        const card = lined(lg, RUN_BLITZ), v = lg.view();
        const to = card && leagueCheck(v, card.peeked).play;
        if (card && to) {
          checks++;
          const p = card.peeked as PeekedStep & { kind: 'snap' }, team = p.series.drive.offense, book = v.staffs?.[team].staff.book;
          if (book) {
            // The pass it picked now comes from another formation: it must pick a different one.
            const staffs = v.staffs!.map((t, i) => (i !== team ? t : { ...t, staff: { ...t.staff, book: book.map((e) => (e.program.id !== to ? e : { ...e, program: { ...e.program, formation: { ...(e.program.formation as object), moved: true } } })) } }));
            expect(leagueCheck({ ...v, staffs } as unknown as typeof v, p).play).not.toBe(to);
            moved++;
          }
          const late = { ...p, series: { ...p.series, score: team === 0 ? [14, 7] : [7, 14] }, clock: { ...p.clock, quarter: 4, secondsLeft: 60 } } as unknown as PeekedStep;
          expect(leagueCheck(v, late)).toEqual({ saw: true, play: null });
        }
        lg.step();
      }
    }
    expect(checks).toBeGreaterThan(8);
    expect(moved).toBeGreaterThan(0);
  });
  it('off, or watched, the game is the sim’s', () => {
    const g = byName('adaptive 2'), want = JSON.stringify(playJob(g.ctx, g.job));
    for (const smart of [false, true]) {
      const lg = start(g, 0, smart);
      while (!lg.done) { lg.lineUp({ defense: COVER3 }); lg.step(); }
      expect(JSON.stringify(lg.finish())).toBe(want);
    }
    const off = lined(start(g, 0, false), COVER3);
    expect(off?.ov.theirPlay).toBeUndefined();
  });
  it('a field goal before the last down is the step’s kick, once, and recomputes from the log', () => {
    const g = byName('standard 2'), lg = start(g, 0, false);
    let asked = 0;
    lg.theirKicker = () => { asked++; return true; };
    let l = lg.lineUp({ defense: COVER3 });
    // Until they have the ball: your snaps line up as ever.
    for (let i = 0; i < 300 && !lg.done && asked === 0; i++) { lg.step(); l = lg.lineUp({ defense: COVER3 }); }
    expect(asked).toBe(1);
    if (!l || isRefused(l) || 'ov' in l) throw new Error('no kick');
    expect(l.kind).toBe('kick');
    const wh = lg.view().log!, n = wh.plays.length, offense = l.series.drive.offense;
    lg.step(l);
    const row = wh.plays[n]!;
    expect(PLAY_KINDS[row[COL.kind]!]).toBe('fieldGoal');
    expect(row[COL.offense]).toBe(offense);
    expect(recomputeKick(wh, n).kick.distanceYds).toBeCloseTo(row[COL.kickYds]! / 100, 1);
    while (!lg.done) lg.step();
  });
  it('a kick asked for and not taken is forgotten: switched off, watched or simmed on, the game is the sim’s', () => {
    const g = byName('standard 2'), want = JSON.stringify(playJob(g.ctx, g.job)), lg = start(g, 0, false);
    lg.theirKicker = () => true;
    let kicks = 0;
    while (!lg.done) {
      const l = lg.lineUp({ defense: COVER3 });
      if (l && !isRefused(l) && !('ov' in l) && l.kind === 'kick') kicks++;
      if (kicks % 2) lg.simDrive(); else lg.step();
    }
    expect(kicks).toBeGreaterThan(2);
    expect(JSON.stringify(lg.finish())).toBe(want);
  });
  it('the kicker’s decision reads the snap’s own clock, score and kicker', () => {
    const lg = start(byName('standard full length'), 0, false), v = lg.view();
    let p = lg.upcoming();
    while (p && p.kind !== 'snap') { lg.step(); p = lg.upcoming(); }
    if (p?.kind !== 'snap') throw new Error('no snap');
    const snap = p, at = (secondsLeft: number, yardsToGoal: number, quarter = 2): PeekedStep => ({ ...snap, series: { ...snap.series, drive: { ...snap.series.drive, yardsToGoal } }, clock: { ...snap.clock, quarter, secondsLeft } });
    expect(leagueKickNow(v, at(5, 15))).toBe(true);
    expect(leagueKickNow(v, at(50, 15))).toBe(false);
    expect(leagueKickNow(v, at(5, 80))).toBe(false);
    expect(leagueKickNow(v, at(5, 15, 3))).toBe(false);
    expect(leagueKickNow(v, { n: 1, series: snap.series, clock: snap.clock, timeouts: [], kind: 'over' })).toBe(false);
  });
  it('a play not in their book is refused before anything moves', () => {
    const g = byName('adaptive 0'), run = startJob(g.ctx, g.job), before = run.view().n;
    expect(() => run.step({ team: 0, theirPlay: 'no_such_play' })).toThrow(/theirPlay/);
    expect(run.view().n).toBe(before);
  });
});
