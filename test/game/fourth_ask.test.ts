/**
 * Your fourth down in a league game (src/game/fourth_ask.ts, `GameRun.fourthDown`, `LeagueGame.yourFourth`/`goForIt`/
 * `yourKick`): the staff's say is the one its step would act on, the odds are the ones it weighed, what you answer is what
 * the step does, and the game you played replays from its log.
 */
import { describe, expect, it } from 'vitest';
import { callContext, type FourthDownCall } from '../../engine/src';
import { COL, isKickRow, kickCheck, PLAY_KINDS, recomputeKick, replayPlay, startJob, stateCheck, type GameContext } from '../../src/league';
import { FOURTH_DECISION, fourthDownView } from '../../src/league/adapt/decisions';
import { DEFAULT_ONE_EP } from '../../src/league/adapt/ep_table';
import { heuristicWp } from '../../src/league/adapt/wp';
import { DEFAULT_FOURTH_ASK, fourthAsk } from '../../src/game/fourth_ask';
import { LeagueGame } from '../../src/game/league_game';
import type { FourthAdvice } from '../../src/league/match';
import { parityGames, type ParityGame } from '../league/stepper_fixtures';

const games = parityGames();
/** A week game of the adaptive league, with a win-probability model that has its film (the tiny league's own has too little). */
const withOdds = (g: ParityGame): ParityGame => ({ ...g, ctx: { ...g.ctx, coaching: { ...g.ctx.coaching!, wp: { ...heuristicWp(), samples: { '0|6|0': [5000, 5000] } } } } as GameContext });
const adaptive = withOdds(games.find((g) => g.name === 'adaptive injuries + rotation')!), standard = games.find((g) => g.name === 'standard full length')!;

/** Step a game in your name; on your fourth downs `answer` says what you do (null: what your staff would). */
function play(g: ParityGame, seat: 0 | 1, answer: (f: FourthAdvice, k: number) => FourthDownCall | null) {
  const lg = new LeagueGame(startJob(g.ctx, g.job), ['YOU', 'THM'], seat);
  const asked: { f: FourthAdvice; did: FourthDownCall; row: number }[] = [];
  for (let i = 0; i < 3000 && !lg.done; i++) {
    const f = lg.yourFourth();
    if (!f) { lg.step(lg.upcoming(true)); continue; }
    const did = answer(f, asked.length) ?? f.call;
    let step;
    if (did === 'go') {
      lg.goForIt();
      const l = lg.lineUp({});
      if (!l || !('ov' in l)) throw new Error('no snap to go for it on');
      step = { rows: lg.run.step(l.ov).rows };
    } else {
      const k = lg.yourKick(did);
      if (!k) throw new Error(`no ${did}`);
      step = lg.step(k)!.step;
    }
    asked.push({ f, did, row: step.rows[0]! });
  }
  return { lg, asked, log: lg.view().log! };
}

const plain = (g: ParityGame, seat: 0 | 1): string => {
  const run = startJob(g.ctx, g.job);
  while (!run.step({ team: seat }).done);
  return JSON.stringify(run.finish().log!.plays);
};

describe('the staff\'s say', () => {
  it.each([['adaptive', adaptive, [1, 2, 3, 4, 6, 7, 8]], ['standard', standard, [1]]] as const)('%s: it is what the staff does when you watch, and asking moves nothing', (_n, g, more) => {
    // Eight short games a seat, or two full-length ones, so the spots a watched step can be compared on are never down to one.
    for (const seat of [0, 1] as const) {
      let same = 0;
      for (const seed of [g.job.seed, ...more]) {
        const at: ParityGame = { ...g, job: { ...g.job, seed } }, run = startJob(at.ctx, at.job);
        while (!run.view().done) {
          const f = run.fourthDown({ team: seat }), p = run.peek({ team: seat }), watched = run.peek({ team: seat, staff: true });
          if (f && f.team === seat) {
            expect(f.allowed).toContain(f.call);
            expect(f.n).toBe(p!.n);
            // A watched gap may use the clock differently; where it doesn't, the call is the one shown.
            if (JSON.stringify([p!.clock, p!.series]) === JSON.stringify([watched!.clock, watched!.series])) {
              same++;
              expect(watched!.kind === 'kick' ? watched!.call : 'go').toBe(f.call);
            }
          } else if (p && p.kind !== 'over' && p.series.drive.offense === seat) expect(p.series.drive.down).toBeLessThan(4);
          run.step({ team: seat });
        }
        expect(JSON.stringify(run.finish().log!.plays)).toBe(plain(at, seat));
      }
      expect(same).toBeGreaterThan(5);
    }
  });

  it('at the end of a half it says what the staff does then: no punt when beaten, the last-second field goal, the knee', () => {
    // The clock's calls, by kind: the staff's own say in your name, and what it does on the same spot and clock when you watch.
    const seen = { noPunt: 0, kick: 0, knee: 0 };
    // Rare spots: seeds that had each come first (2026-12-30), and any others only while a kind is still missing.
    const known = [9, 12, 74, 131, 103];
    for (const seed of [...known, ...Array.from({ length: 60 }, (_, i) => 200 + i)]) {
      if (Object.values(seen).every((k) => k > 0)) break;
      const run = startJob(standard.ctx, { ...standard.job, seed });
      while (!run.view().done) {
        const team = run.view().series.drive.offense, f = run.fourthDown({ team });
        if (f?.team === team) {
          const mine = run.peek({ team })!, theirs = run.peek({ team, staff: true })!, did = (p: typeof mine) => (p.kind === 'kick' ? p.call : p.kind === 'snap' && p.snap.playId === 'kneel' ? 'knee' : 'go');
          if (JSON.stringify([mine.clock, mine.series]) === JSON.stringify([theirs.clock, theirs.series]) && theirs.kind !== 'over') {
            expect(f.kneel ? 'knee' : f.call, `seed ${seed}`).toBe(did(theirs));
            if (did(theirs) === 'knee') seen.knee++;
            else if (did(mine) === 'punt' && did(theirs) === 'go') seen.noPunt++;
            else if (did(mine) === 'go' && did(theirs) === 'fieldGoal') seen.kick++;
          }
        }
        run.step();
      }
    }
    expect(seen.noPunt).toBeGreaterThan(0);
    expect(seen.kick).toBeGreaterThan(0);
    expect(seen.knee).toBeGreaterThan(0);
  });

  it('the odds are the ones the staff weighs on that spot, clock and timeouts', () => {
    // A clear day and the league's plain expected points, so the test can weigh the same spot itself.
    const game = { ...adaptive.ctx.game!, conditions: { enabled: false }, oneEp: { ...DEFAULT_ONE_EP, enabled: false } }, coaching = adaptive.ctx.coaching!;
    // Eight games: one alone gave six spots, then five when the end-of-game rules went on.
    let seen = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const run = startJob({ ...adaptive.ctx, game } as GameContext, { ...adaptive.job, seed });
      while (!run.view().done) {
        const team = run.view().series.drive.offense, f = run.fourthDown({ team }), at = run.peek({ team });
        if (f?.odds && at) {
          const cfg = run.view().config, t = at.clock.timeouts;
          const want = fourthDownView(at.series, cfg, callContext(at.clock, cfg).secondsLeft!, { model: coaching.wp!, ep: coaching.ep, timeouts: [t[f.team], t[f.team === 0 ? 1 : 0]] });
          for (const o of want.options) expect(f.odds.wp[o.option]).toBeCloseTo(o.wp, 12);
          expect(f.odds.tossUp).toBe(want.tossUp);
          seen++;
        }
        run.step();
      }
    }
    expect(seen).toBeGreaterThan(20);
  });

  it('the odds are a chance for every call; none without the film, or without staffs', () => {
    let seen = 0;
    play(adaptive, 0, (f) => {
      if (f.odds) {
        seen++;
        for (const p of Object.values(f.odds.wp)) { expect(p).toBeGreaterThanOrEqual(0); expect(p).toBeLessThanOrEqual(1); }
        const top = f.allowed.map((o) => f.odds!.wp[o]).sort((a, b) => b - a);
        if (f.odds.tossUp) expect(top[0]! - (top[1] ?? 0)).toBeLessThanOrEqual(0.01);
      }
      return null;
    });
    expect(seen).toBeGreaterThan(0);
    play(standard, 0, (f) => { expect(f.odds).toBeNull(); return null; });
    play(games.find((g) => g.name === 'adaptive 0')!, 0, (f) => { expect(f.odds).toBeNull(); return null; });
  });
});

describe('your answer', () => {
  it.each([['adaptive', adaptive], ['standard', standard]] as const)('%s: overruled every time, the step does what you said, and the game replays as it was played', (_n, g) => {
    for (const seat of [0, 1] as const) {
      const r = play(g, seat, (f, k) => { const other = f.allowed.filter((o) => o !== f.call); return other[k % other.length] ?? null; });
      expect(r.asked.some((x) => x.did !== x.f.call)).toBe(true);
      for (const x of r.asked) {
        const row = r.log.plays[x.row]!;
        expect(row[COL.offense]).toBe(seat);
        expect(PLAY_KINDS[row[COL.kind]!]).toBe(x.did === 'go' ? 'scrimmage' : x.did);
      }
      r.log.plays.forEach((row, i) => {
        if (isKickRow(row)) { const k = recomputeKick(r.log, i); expect(kickCheck(k.kick, k.after), `row ${i}`).toBe(row[COL.check]); }
        else expect(stateCheck(replayPlay(r.log, i).state), `row ${i}`).toBe(row[COL.check]);
      });
    }
  });

  it('the film keeps the call you made, not the one your staff would have', () => {
    const count = (call: FourthDownCall) => {
      const { lg, asked } = play(adaptive, 0, (f) => (f.allowed.includes(call) ? call : null)), d = lg.finish().tape.decisions ?? {};
      const rows = lg.view().log!.plays.filter((r) => r[COL.down] === 4 && PLAY_KINDS[r[COL.kind]!] === (call === 'go' ? 'scrimmage' : call));
      const theirs = rows.filter((r) => r[COL.offense] !== 0).length;
      const filmed = Object.entries(d).filter(([k]) => k.startsWith(`${FOURTH_DECISION}@`) && k.endsWith(`|${call}`)).reduce((n, [, l]) => n + l[0]!, 0);
      return { mine: asked.filter((x) => x.did === call).length, filmed: filmed - theirs };
    };
    for (const call of ['go', 'punt'] as const) {
      const c = count(call);
      expect(c.mine).toBeGreaterThan(0);
      // The other team's own are taken out, so each of yours has its line (its clock-forced goes are on no film).
      if (call === 'punt') expect(c.filmed).toBe(c.mine);
      else expect(c.filmed).toBeGreaterThan(0);
    }
  });

  it('going for it holds for that step alone, and a kick you called and left is not kicked', () => {
    const lg = new LeagueGame(startJob(standard.ctx, standard.job));
    let f = lg.yourFourth();
    while (!f || f.call === 'go') { lg.step(lg.upcoming(true)); f = lg.yourFourth(); }
    const theirs = lg.lineUp({});
    expect(theirs && 'kind' in theirs && theirs.kind).toBe('kick');
    lg.goForIt();
    expect(lg.yourKick(f.call)).not.toBeNull();
    // Back out of the kick, then a play.
    const l = lg.lineUp({});
    expect(l && 'ov' in l).toBe(true);
    lg.step();
    while (!lg.done) {
      const g = lg.yourFourth();
      if (g && g.call !== 'go') { const again = lg.lineUp({}); expect(again && 'kind' in again && again.kind).toBe('kick'); break; }
      lg.step(lg.upcoming(true));
    }
  });
});

describe('the words', () => {
  const at = (o: Partial<FourthAdvice>): FourthAdvice => ({ n: 1, team: 0, call: 'punt', allowed: ['go', 'punt', 'fieldGoal'], kick: { yards: 48.2, chance: 0.61 }, odds: { wp: { go: 0.544, punt: 0.48, fieldGoal: 0.535 }, tossUp: true }, ...o });
  it('says the staff\'s call, each choice\'s odds and a toss-up', () => {
    const a = fourthAsk(at({}), false)!;
    expect(a.staff).toBe('Your staff would punt');
    expect(a.odds).toContain('toss-up: go or kick');
    expect(a.buttons.map((b) => [b.label, ...b.lines])).toEqual([['Go for it', '54% to win'], ['Field goal', '54% to win', '48 yd · 61% good'], ['Punt', '48% to win']]);
    expect(a.buttons.filter((b) => b.staff).map((b) => b.call)).toEqual(['punt']);
  });
  it('names the best only among what you can call, and says when there are no odds', () => {
    const a = fourthAsk(at({ allowed: ['go', 'punt'], odds: { wp: { go: 0.4, punt: 0.45, fieldGoal: 0.9 }, tossUp: false } }), false)!;
    expect(a.odds).toBe('Best for an average team: punt');
    expect(a.buttons.map((b) => b.call)).toEqual(['go', 'punt']);
    expect(fourthAsk(at({ odds: null }), false)!.odds).toBe(DEFAULT_FOURTH_ASK.words.noFilm);
    expect(fourthAsk(at({ odds: null }), true)!.odds).toBe(DEFAULT_FOURTH_ASK.words.overtime);
    expect(fourthAsk(at({ call: 'go', kneel: true }), false)!.staff).toBe('Your staff would take a knee');
    expect(fourthAsk(at({ allowed: ['go'], call: 'go' }), false)).toBeNull();
  });
});
