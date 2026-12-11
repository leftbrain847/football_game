/**
 * Snaps you play on the game screen in a league game go through the league's stepper too (src/game/league_game.ts
 * `lineUp`/`playYours`, src/league/match.ts `GameRun.peek`/`live`; docs/decisions/one_game_loop.md): the screen runs the
 * lined-up snap on the engine as its frame loop does, taking down each tick's inputs, and the step runs it again from
 * them. Its row is the snap the screen ran, replays bit for bit (`replayPlay`), and carries your layers (you as the
 * passer, your difficulty) in `dim_layer`.
 */
import { describe, expect, it } from 'vitest';
import { applyHumanInputs, applyPresnapInputs, createPlay, step, type DefenseCall, type PlayerInput, type PlayState, type SimEvent } from '../../engine/src';
import { COL, PLAY_KINDS, playJob, replayPlay, startJob, stateCheck, type GameResult } from '../../src/league';
import { isRefused, LeagueGame, TakenInputs, type LayersFor, type YourLineup } from '../../src/game/league_game';
import { axisOfPlay, difficultyLayer } from '../../src/game/difficulty';
import { parityGames, type ParityGame } from '../league/stepper_fixtures';
import { readFileSync } from 'node:fs';

const games = parityGames();
const byName = (n: string): ParityGame => games.find((g) => g.name === n)!;

/**
 * Run a lined-up snap as the screen's frame loop does: the call applied at once (`applyNow`) and handed to the engine
 * at tick 0, then one engine step per tick with whatever was pressed (`script`, by tick), each step's inputs taken down.
 * As on the screen, a route change before the snap (`applyNow`) and a defender taken (`takeDefender`) also go into the
 * state at once, before the engine's step gets them.
 */
function playLocally(l: YourLineup, script: Record<number, PlayerInput[]>): { state: PlayState; events: SimEvent[]; taken: TakenInputs } {
  const cfg = l.snap.config, taken = new TakenInputs();
  taken.begin();
  const call: PlayerInput = { type: 'callPlay', playId: l.snap.playId };
  let curr = applyPresnapInputs(createPlay(cfg, l.snap.setup), [call], cfg).state;
  let pending: PlayerInput[] = [call];
  const events: SimEvent[] = [];
  for (let guard = 0; curr.phase !== 'resolved' && guard < 5000; guard++) {
    for (const input of script[curr.tick] ?? []) {
      if (input.type === 'setRoute' && curr.phase === 'presnap') curr = applyPresnapInputs(curr, [input], cfg).state;
      else if (input.type === 'controlDefender') curr = applyHumanInputs(curr, [input], cfg);
      pending.push(input);
    }
    taken.add(curr.tick, pending);
    curr = step(curr, pending, cfg);
    pending = [];
    events.push(...curr.events);
  }
  return { state: curr, events, taken };
}

let routed = 0;
/** A route change before the snap: the first receiver with a route runs a go (or nothing, on a play with no routes). */
function routeChange(l: YourLineup): PlayerInput[] {
  const s = applyPresnapInputs(createPlay(l.snap.config, l.snap.setup), [{ type: 'callPlay', playId: l.snap.playId }], l.snap.config).state;
  const d = s.disks.find((x) => x.side === 'offense' && x.routeId && x.routeId !== 'go');
  if (!d || !l.snap.config.routes.entries.some((r) => r.id === 'go')) return [];
  routed++;
  return [{ type: 'setRoute', diskId: d.id, routeId: 'go' }];
}

/** Rookie running and passing: a difficulty layer that changes something on both sides of the ball. */
const ROOKIE = { run: 'rookie', pass: 'rookie' } as const;

/** Play team 0's first `upTo` snaps with scripted inputs (rotating calls on offense, a call and a defender on defense); watch the rest. */
function playSome(g: ParityGame, upTo: number): { lg: LeagueGame; result: GameResult; yours: number[]; matched: number; difficulty: string[] } {
  const lg = new LeagueGame(startJob(g.ctx, g.job));
  const base = lg.view().base, ids = base.plays.entries.map((p) => p.id);
  const difficulty: string[] = [];
  const layersFor: LayersFor = (type, side) => {
    const l = type ? difficultyLayer(base, ROOKIE, axisOfPlay(type), side) : {};
    if (Object.keys(l).length) difficulty.push(JSON.stringify(l));
    return [l];
  };
  const yours: number[] = [];
  let matched = 0, k = 0;
  for (let i = 0; i < 3000 && !lg.done; i++) {
    const pre = lg.upcoming();
    if (!pre || pre.kind !== 'snap' || k >= upTo) {
      lg.step();
      continue;
    }
    k++;
    const offense = pre.snap.offense === 0;
    let l: ReturnType<LeagueGame['lineUp']> = null;
    for (let t = 0; t < ids.length; t++) {
      const you = offense ? { play: ids[(k + t) % ids.length]! } : { defense: { packageId: 'nickel', coverage: k % 2 ? 'cover3' : 'cover1', blitzers: k % 3 } as DefenseCall };
      l = lg.lineUp(you, layersFor);
      if (l && !isRefused(l) && 'ov' in l) break;
    }
    if (!l || isRefused(l) || !('ov' in l)) throw new Error('no snap lined up');
    const script: Record<number, PlayerInput[]> = offense
      ? { 3: routeChange(l), 9: [{ type: 'snap' }], 20: [{ type: 'steer', x: 0.4, y: 1 }], 26: [{ type: 'qbMove', x: -0.5, y: -1 }], 45: [{ type: 'throwAway' }], 60: [{ type: 'steer', x: -0.3, y: 1 }] }
      : { 0: [{ type: 'controlDefender', defenderId: 'd5' }], 7: [{ type: 'snap' }], 15: [{ type: 'defSteer', x: 0, y: -1 }], 22: [{ type: 'controlDefender', defenderId: 'd8' }], 30: [{ type: 'defAction' }] };
    const local = playLocally(l, script);
    const scored = lg.yourTouchdown(l, local.state, local.events);
    const r = lg.playYours(l, local.taken.all, local.state, scored ? lg.tryOf(1) : undefined);
    if (isRefused(r)) throw new Error(r.refused);
    if (r.matched) matched++;
    yours.push(r.row!);
  }
  return { lg, result: lg.finish(), yours, matched, difficulty };
}

describe('snaps you play in a league game are rows of the stepper\'s game', () => {
  for (const name of ['standard 2', 'adaptive 3']) {
    it(`${name}: each snap you play is the row the step logs, and every row replays bit for bit`, () => {
      routed = 0;
      const g = byName(name), r = playSome(g, 16), wh = r.result.log!;
      expect(r.yours.length).toBe(16);
      expect(r.matched).toBe(16);
      // Some of your snaps changed a route before the snap (applied at once, as the screen does).
      expect(routed).toBeGreaterThan(0);
      for (const i of wh.plays.keys()) {
        const row = wh.plays[i]!;
        if (!['scrimmage', 'twoPoint'].includes(PLAY_KINDS[row[COL.kind]!]!)) continue;
        const re = replayPlay(wh, i);
        expect(re.state.tick, `row ${i}`).toBe(row[COL.ticks]);
        expect(stateCheck(re.state), `row ${i}`).toBe(row[COL.check]);
      }
      // Your snaps carry your inputs; it is not the game nobody played.
      for (const i of r.yours) expect(wh.plays[i]![COL.inputs], `row ${i}`).toBeGreaterThan(0);
      expect(JSON.stringify(wh.plays)).not.toBe(JSON.stringify(playJob(g.ctx, g.job).log!.plays));
    });
  }

  it('the difficulty layer (and you as the passer) is in your rows\' dim_layer, and nowhere else', () => {
    const r = playSome(byName('standard 2'), 16), wh = r.result.log!;
    expect(r.difficulty.length).toBeGreaterThan(0);
    const layersOf = (i: number): string => { const k = wh.plays[i]![COL.layer]!; return k >= 0 ? wh.layers[k]! : ''; };
    const yours = new Set(r.yours);
    let withDifficulty = 0;
    for (const i of r.yours) {
      const text = layersOf(i);
      if (r.difficulty.some((d) => text.includes(d))) withDifficulty++;
      // On your ball: you as the passer and carrier.
      if (wh.plays[i]![COL.offense] === 0) expect(text).toContain('"policy":"player"');
    }
    expect(withDifficulty).toBe(r.yours.length);
    // Snaps you didn't play carry no layer of yours (a standard league has no lateral layer): nothing, or only the AI's
    // own side of the call (docs/decisions/ai_flip.md).
    wh.plays.forEach((row, i) => { if (!yours.has(i) && PLAY_KINDS[row[COL.kind]!] === 'scrimmage') expect(['', '[{"formation":{"mirror":true}}]'], `row ${i}`).toContain(layersOf(i)); });
  });

  it('lining a snap up changes nothing: a game lined up every snap and never played is playGame\'s', () => {
    const g = byName('adaptive 2'), lg = new LeagueGame(startJob(g.ctx, g.job));
    for (let i = 0; i < 3000 && !lg.done; i++) {
      lg.lineUp({ play: 'inside_zone' }, () => [{ yac: { lateral: { aiChancePerTick: 0.004 } } }]);
      lg.lineUp({ defense: { packageId: 'nickel', coverage: 'cover3', blitzers: 1 } });
      lg.step();
    }
    expect(JSON.stringify(lg.finish())).toBe(JSON.stringify(playJob(g.ctx, g.job)));
  });

  it('a play your staff can\'t run, or inputs the step would refuse, come back as words; the run goes on unchanged', () => {
    const g = byName('adaptive 0'), lg = new LeagueGame(startJob(g.ctx, g.job));
    let l = lg.lineUp({});
    while (!l || isRefused(l) || !('ov' in l) || l.snap.offense !== 0) { lg.step(); l = lg.lineUp({}); }
    expect(lg.lineUp({ play: 'no_such_play' })).toEqual({ refused: "Not in your staff's book this season" });
    expect(isRefused(lg.playYours(l, [{ tick: 0, input: { type: 'callPlay', playId: l.snap.playId } }], createPlay(l.snap.config, l.snap.setup)))).toBe(true);
    expect(isRefused(lg.playYours(l, [{ tick: 0, input: { type: 'callPlay', playId: 'other' } }, { tick: 1, input: { type: 'snap' } }], createPlay(l.snap.config, l.snap.setup)))).toBe(true);
    while (!lg.done) lg.step();
    expect(JSON.stringify(lg.finish())).toBe(JSON.stringify(playJob(g.ctx, g.job)));
  });

  it('your timeout and hurry-up go into the gap before your snap', () => {
    const g = byName('standard full length'), lg = new LeagueGame(startJob(g.ctx, g.job));
    for (let i = 0; i < 400 && !lg.done; i++) {
      const s = lg.state(lg.upcoming());
      if (s.series.drive.offense === 0 && lg.view().clock.running && s.clock!.timeouts[0] > 0 && !s.clockNote?.timeouts.length && !s.clockNote?.ended) break;
      lg.step();
    }
    const before = lg.state(lg.upcoming());
    lg.setHurry(true);
    const hurried = lg.state(lg.upcoming());
    expect(hurried.clock!.secondsLeft).toBeGreaterThan(before.clock!.secondsLeft);
    expect(hurried.hurry).toBe(true);
    lg.callTimeout();
    const after = lg.state(lg.upcoming());
    expect(after.clock!.timeouts[0]).toBe(before.clock!.timeouts[0] - 1);
    expect(after.clockNote!.timeouts).toContain(0);
    lg.step();
    expect(lg.view().clock.timeouts[0]).toBe(before.clock!.timeouts[0] - 1);
  });
});

describe('fourth down, the whistle and your try on a league snap you play', () => {
  it('fourth down is your staff\'s call: when it kicks, lineUp hands back the kick; a go is only put on a snap it was going for', () => {
    let kicks = 0, goes = 0;
    for (const g of games) {
      const lg = new LeagueGame(startJob(g.ctx, g.job));
      for (let i = 0; i < 3000 && !lg.done; i++) {
        const sim = lg.upcoming();
        if (sim && sim.kind !== 'over' && sim.series.drive.offense === 0 && sim.series.drive.down >= lg.view().config.sport.series.downsPerSeries) {
          const l = lg.lineUp({ play: lg.view().base.plays.entries[0]!.id });
          if (sim.kind === 'kick') {
            // Your staff punts or kicks: the same kick, no snap of yours to play.
            expect(l && !isRefused(l) && !('ov' in l) ? l.kind : null).toBe('kick');
            kicks++;
          } else if (l && !isRefused(l) && 'ov' in l) {
            expect(l.ov.fourth).toBe('go');
            goes++;
          }
        }
        lg.step();
      }
    }
    expect(kicks).toBeGreaterThan(0);
    expect(goes).toBeGreaterThan(0);
  });

  it('inputs at or after the whistle\'s tick are not logged: the row is the same as without them', () => {
    const g = byName('standard 2');
    const take = (junk: boolean): string => {
      const lg = new LeagueGame(startJob(g.ctx, g.job));
      let l = lg.lineUp({});
      while (!l || isRefused(l) || !('ov' in l) || l.snap.offense !== 0) { lg.step(); l = lg.lineUp({}); }
      l = lg.lineUp({ play: lg.view().base.plays.entries[0]!.id }) as YourLineup;
      const local = playLocally(l, { 9: [{ type: 'snap' }] });
      const extra = junk ? [{ tick: local.state.tick, input: { type: 'steer', x: 1, y: 0 } as PlayerInput }, { tick: local.state.tick + 30, input: { type: 'defAction' } as PlayerInput }] : [];
      const r = lg.playYours(l, [...local.taken.all, ...extra], local.state);
      if (isRefused(r)) throw new Error(r.refused);
      expect(r.matched).toBe(true);
      const wh = lg.view().log!;
      return JSON.stringify([wh.plays[r.row!], wh.inputs]);
    };
    expect(take(true)).toBe(take(false));
  });

  it('your try pick maps onto the override; a pick the picker doesn\'t have is no try of yours', () => {
    const lg = new LeagueGame(startJob(byName('standard 2').ctx, byName('standard 2').job));
    expect(lg.view().config.specialTeams.tries.mode).toBe('kick');
    expect(lg.tryOf(0)).toBe('kick');
    expect(lg.tryOf(1)).toBe('two');
    expect(lg.tryOf(5)).toBeUndefined();
    const xfl = new LeagueGame(startJob(byName('standard xfl + house rule').ctx, byName('standard xfl + house rule').job));
    expect(xfl.tryOf(2)).toBe(2);
  });

  it('the screen stops the engine while your try picker is up, and redraws the picker after your timeout or hurry-up', () => {
    const src = readFileSync('src/client/game/screen.ts', 'utf8');
    expect(src).toMatch(/if \(lgTryOpen\) return;/);
    expect(src).toMatch(/lgTryOpen = true;\s*return showLeagueTryPicker/);
    expect(src).toMatch(/if \(lgMine && curr\.phase !== 'resolved'\) taken\.add\(curr\.tick, pending\);/);
    expect(src).toMatch(/lg\.callTimeout\(\);[^}]*leagueYours\(true\);/);
    expect(src).toMatch(/lg\.setHurry\(on\);\s*leagueYours\(true\);/);
  });
});
