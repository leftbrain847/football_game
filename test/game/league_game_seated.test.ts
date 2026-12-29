/**
 * You as the run's team 1 (an away game: a job's team 0 is its home team; src/game/league_game.ts `seat`): the run, its
 * play log and its result stay the league's own (home first), while everything `LeagueGame` hands the screen has team 0
 * as you, as the screen's own loop always had it. Watched, lined up and played snaps all go through the same stepper.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { applyPresnapInputs, createPlay, step, type DefenseCall, type PlayerInput, type PlayState, type SimEvent } from '../../engine/src';
import { COL, PLAY_KINDS, playJob, replayPlay, startJob, stateCheck } from '../../src/league';
import { isRefused, LeagueGame, TakenInputs, type YourLineup } from '../../src/game/league_game';
import { parityGames, type ParityGame } from '../league/stepper_fixtures';

const games = parityGames();
const byName = (n: string): ParityGame => games.find((g) => g.name === n)!;

/** Run a lined-up snap as the screen's frame loop does (the call at tick 0, then one engine step per tick with `script`). */
function playLocally(l: YourLineup, script: Record<number, PlayerInput[]>): { state: PlayState; events: SimEvent[]; taken: TakenInputs } {
  const cfg = l.snap.config, taken = new TakenInputs();
  taken.begin();
  const call: PlayerInput = { type: 'callPlay', playId: l.snap.playId };
  let curr = applyPresnapInputs(createPlay(cfg, l.snap.setup), [call], cfg).state;
  let pending: PlayerInput[] = [call];
  const events: SimEvent[] = [];
  for (let guard = 0; curr.phase !== 'resolved' && guard < 5000; guard++) {
    pending.push(...(script[curr.tick] ?? []));
    taken.add(curr.tick, pending);
    curr = step(curr, pending, cfg);
    pending = [];
    events.push(...curr.events);
  }
  return { state: curr, events, taken };
}

describe('seated as the away team (team 1 of the run)', () => {
  // 'adaptive 1' (was 'adaptive 0', 18 snaps with contact physics on; before that 'adaptive 2', both tests below): once defenses learn the offense's side
  // (docs/decisions/side_tendency.md), the fixture world's 'adaptive 2' game is 21 rows, too short for these claims.
  it('watched to the end: playGame\'s game; snaps, records, score, clock and drives come to the screen with you as team 0', () => {
    const g = byName('adaptive 1'), lg = new LeagueGame(startJob(g.ctx, g.job), ['YOU', 'HOM'], 1);
    expect(lg.side(0)).toBe(1);
    expect(lg.seated(['h', 'a'] as const)).toEqual(['a', 'h']);
    let snaps = 0, yourBall = 0;
    for (let i = 0; i < 3000; i++) {
      const v = lg.view(), s = lg.state();
      expect(s.series.score).toEqual([v.series.score[1], v.series.score[0]]);
      expect(s.series.drive.offense).toBe(v.series.drive.offense === 1 ? 0 : 1);
      expect(s.clock!.timeouts).toEqual([v.clock.timeouts[1], v.clock.timeouts[0]]);
      expect(s.clock!.openingReceiver).toBe(v.clock.openingReceiver === 1 ? 0 : 1);
      const d = lg.next();
      if (d.kind === 'over') break;
      if (d.kind !== 'snap') continue;
      snaps++;
      const real = lg.view().log!.plays[d.snap.row]![COL.offense];
      expect(d.snap.offense).toBe(real === 1 ? 0 : 1);
      expect(d.snap.next.offense).toBe(d.snap.offense);
      expect(d.stage.kind).toBe(d.snap.offense === 0 ? 'call' : 'theirs');
      if (d.snap.offense === 0) yourBall++;
      expect(lg.whistle().record?.offense).toBe(d.snap.offense);
    }
    expect(snaps).toBeGreaterThan(20);
    expect(yourBall).toBeGreaterThan(0);
    expect(yourBall).toBeLessThan(snaps);
    const res = lg.finish(), sim = playJob(g.ctx, g.job);
    expect(JSON.stringify(res)).toBe(JSON.stringify(sim));
    // The final as the screen hands it on (`onFinal`): yours first.
    expect(lg.seated(res.score)).toEqual([sim.score[1], sim.score[0]]);
    // Drives: counted by the screen's sides, the home seat's turned round.
    const home = new LeagueGame(startJob(g.ctx, g.job), ['HOM', 'YOU'], 0);
    while (!home.done) home.step();
    expect(lg.state().drives).toEqual([home.state().drives[1], home.state().drives[0]]);
  });

  // 'adaptive injuries + rotation' (was 'adaptive 0'; AW-7, J's OK 2026-12-19): the adaptive fixture with the full
  // 300 s quarter, so it lines up 34 snaps with the spot rule off and 33 with it on, well over the guard of 10. 'adaptive 0'
  // lined up 14 (off) and 10 (on, not over the guard); the short adaptive games line up 5–18 across the two settings.
  it('lining a snap up as team 1 changes nothing: a game lined up every snap and never played is playGame\'s', () => {
    const g = byName('adaptive injuries + rotation'), lg = new LeagueGame(startJob(g.ctx, g.job), ['YOU', 'HOM'], 1);
    let lined = 0;
    for (let i = 0; i < 3000 && !lg.done; i++) {
      const l = lg.lineUp({ play: 'inside_zone' });
      if (l && !isRefused(l) && 'ov' in l) {
        lined++;
        expect(l.ov.team).toBe(1);
        expect(l.next.offense).toBe(l.snap.offense);
        expect(l.snap.offense).toBe(l.peeked.series.drive.offense === 1 ? 0 : 1);
      }
      lg.step();
    }
    expect(lined).toBeGreaterThan(10);
    expect(JSON.stringify(lg.finish())).toBe(JSON.stringify(playJob(g.ctx, g.job)));
  });

  for (const name of ['standard 2', 'adaptive 3']) {
    it(`${name}: snaps you play as team 1 are the run's rows, for the away team, and replay bit for bit`, () => {
      const g = byName(name), lg = new LeagueGame(startJob(g.ctx, g.job), ['YOU', 'HOM'], 1);
      const ids = lg.view().base.plays.entries.map((p) => p.id);
      const yours: number[] = [];
      let matched = 0, onBall = 0, k = 0;
      for (let i = 0; i < 3000 && !lg.done && yours.length < 14; i++) {
        const pre = lg.upcoming();
        if (!pre || pre.kind !== 'snap') { lg.step(); continue; }
        k++;
        const offense = pre.snap.offense === 1;
        let l: ReturnType<LeagueGame['lineUp']> = null;
        for (let t = 0; t < ids.length; t++) {
          const you = offense ? { play: ids[(k + t) % ids.length]! } : { defense: { packageId: 'nickel', coverage: k % 2 ? 'cover3' : 'cover1', blitzers: k % 3 } as DefenseCall };
          l = lg.lineUp(you);
          if (l && !isRefused(l) && 'ov' in l) break;
        }
        if (!l || isRefused(l) || !('ov' in l)) { lg.step(); continue; }
        // The screen sees its own ball as team 0.
        expect(l.snap.offense).toBe(offense ? 0 : 1);
        const script: Record<number, PlayerInput[]> = offense
          ? { 9: [{ type: 'snap' }], 20: [{ type: 'steer', x: 0.4, y: 1 }], 45: [{ type: 'throwAway' }] }
          : { 0: [{ type: 'controlDefender', defenderId: 'd5' }], 7: [{ type: 'snap' }], 15: [{ type: 'defSteer', x: 0, y: -1 }] };
        const local = playLocally(l, script);
        const scored = lg.yourTouchdown(l, local.state, local.events);
        // Your picker's id is kept for the rows of your ball only (the screen's log names your play as you picked it).
        const r = lg.playYours(l, local.taken.all, local.state, scored ? lg.tryOf(0) : undefined, `pick_${k}`);
        if (isRefused(r)) throw new Error(r.refused);
        const rec = r.records.find((x) => x.offense === l.snap.offense && x.headline !== 'Kickoff');
        if (offense) expect(rec?.playId).toBe(`pick_${k}`);
        else expect(rec?.playId).not.toBe(`pick_${k}`);
        if (r.matched) matched++;
        if (offense) onBall++;
        yours.push(r.row!);
      }
      expect(yours.length).toBe(14);
      expect(matched).toBe(14);
      expect(onBall).toBeGreaterThan(0);
      while (!lg.done) lg.step();
      const res = lg.finish(), wh = res.log!;
      expect(res.home).toBe(g.job.home);
      expect(res.away).toBe(g.job.away);
      for (const i of yours) {
        const row = wh.plays[i]!;
        expect(row[COL.inputs], `row ${i}`).toBeGreaterThan(0);
        // On the away team's ball: the away team (1) is the offense, and you are its passer and carrier.
        const layer = row[COL.layer]! >= 0 ? wh.layers[row[COL.layer]!]! : '';
        if (row[COL.offense] === 1) expect(layer).toContain('"policy":"player"');
        else expect(layer).not.toContain('"policy":"player"');
      }
      for (const i of wh.plays.keys()) {
        const row = wh.plays[i]!;
        if (!['scrimmage', 'twoPoint'].includes(PLAY_KINDS[row[COL.kind]!]!)) continue;
        const re = replayPlay(wh, i);
        expect(stateCheck(re.state), `row ${i}`).toBe(row[COL.check]);
      }
    });
  }

  /** Step a team-1 seat to a gap on your ball with the clock running, a timeout left and nothing else in the gap. */
  function yourBallRunning(): LeagueGame {
    const g = byName('standard full length'), lg = new LeagueGame(startJob(g.ctx, g.job), ['YOU', 'HOM'], 1);
    let found = false;
    for (let i = 0; i < 400 && !lg.done; i++) {
      const s = lg.state(lg.upcoming());
      if (s.series.drive.offense === 0 && lg.view().clock.running && s.clock!.timeouts[0] > 0 && !s.clockNote?.timeouts.length && !s.clockNote?.ended) { found = true; break; }
      lg.step();
    }
    expect(found).toBe(true);
    // The run's ball is the away team's: you (team 1).
    expect(lg.view().series.drive.offense).toBe(1);
    return lg;
  }

  it('your timeout as team 1 is the away team\'s', () => {
    const lg = yourBallRunning();
    const before = lg.view().clock.timeouts;
    lg.callTimeout();
    const after = lg.state(lg.upcoming());
    expect(after.clockNote!.timeouts).toContain(0);
    lg.step();
    expect(lg.view().clock.timeouts[1]).toBe(before[1] - 1);
    expect(lg.view().clock.timeouts[0]).toBe(before[0]);
  });

  it('your hurry-up as team 1 goes on the away team\'s ball only', () => {
    const lg = yourBallRunning();
    const before = lg.state(lg.upcoming());
    lg.setHurry(true);
    const hurried = lg.state(lg.upcoming());
    expect(hurried.clock!.secondsLeft).toBeGreaterThan(before.clock!.secondsLeft);
    expect(hurried.hurry).toBe(true);
    // On their ball (the home team's) the hurry-up is not asked for: the gap runs as without it.
    let theirs = false;
    for (let i = 0; i < 400 && !lg.done; i++) {
      lg.step();
      const v = lg.view();
      if (v.series.drive.offense === 0 && v.clock.running) { theirs = true; break; }
    }
    expect(theirs).toBe(true);
    lg.setHurry(true);
    const on = JSON.stringify(lg.upcoming());
    const off = new LeagueGame(lg.run, ['YOU', 'HOM'], 1);
    expect(on).toBe(JSON.stringify(off.upcoming()));
  });

  it('your touchdown is the away team\'s: yourTouchdown reads score[seat]', () => {
    let yours = 0, theirs = 0;
    for (const g of games) {
      const away = new LeagueGame(startJob(g.ctx, g.job), ['YOU', 'HOM'], 1), home = new LeagueGame(startJob(g.ctx, g.job), ['YOU', 'AWY'], 0);
      for (let i = 0; i < 3000 && !away.done; i++) {
        const p = away.upcoming();
        if (p && p.kind === 'snap' && p.snap.kind === 'scrimmage') {
          // The sim's own snap, run locally from its inputs: the state and events the screen would have.
          const local = playLocally({ snap: p.snap } as YourLineup, Object.fromEntries(p.snap.inputs.filter((x) => x.tick > 0).map((x) => [x.tick, [x.input]])));
          const l = { snap: p.snap, peeked: p } as YourLineup;
          const a = away.yourTouchdown(l, local.state, local.events), h = home.yourTouchdown(l, local.state, local.events);
          expect(a && h).toBe(false);
          if (a) { yours++; expect(p.snap.offense).toBe(1); }
          if (h) { theirs++; expect(p.snap.offense).toBe(0); }
        }
        away.step();
        home.step();
      }
      if (yours && theirs) break;
    }
    expect(yours).toBeGreaterThan(0);
    expect(theirs).toBeGreaterThan(0);
  });

  it('the pause menu\'s 3D replay is drawn as the field drew it live: a seated reel\'s offense turned round, you as team 0', () => {
    const src = readFileSync('src/client/game/screen.ts', 'utf8');
    expect(src).toMatch(/seatedReel = \(reel: ReplayReel\): ReplayReel => \(lg && lg\.seat !== 0 \? \{ \.\.\.reel, offense: lg\.side\(reel\.offense\) \} : reel\)/);
    expect(src).toContain('openReplay3d(seatedReel(r.reel), { home, away,');
  });
});

