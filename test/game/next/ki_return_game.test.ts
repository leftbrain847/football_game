/** A punt return played in a game (lane KI): the same punts, the game after it, and both rows play again. */
import { describe, expect, it } from 'vitest';
import { createPlay, DEFAULT_GAME_CONFIG, resolveConfig, step, type DeepPartial, type LayeredConfig, type PlayState, type SimEvent } from '../../../engine/src';
import { generateFranchise, matchLineups } from '../../../src/franchise';
import { DEFAULT_SCREEN, kickDown, LiveLog, newGame, type GameState, type Lineups } from '../../../src/game';
import { finishReturn, kickoffDue, kickoffToReturn, puntToReturn, returnPlay, type KickToReturn } from '../../../src/game/next/ki_return_game';
import { pbpLine } from '../../../src/game/pause_menu';
import { recomputeKick, replayPlay, stateCheck } from '../../../src/league';
import { COL, kickCheck, PLAY_KINDS } from '../../../src/league/playlog';

const base = DEFAULT_GAME_CONFIG, flow = { ...DEFAULT_SCREEN.flow, drivesPerTeam: 50 };
const f = generateFranchise(11);
const [you, them] = f.league.teams.map((t) => t.id) as [string, string];
const lineups: Lineups = matchLineups(f, you, them);
const on: DeepPartial<LayeredConfig>[] = [{ next: { ki: { enabled: true } } }];
const fourth = (seed: number, offense: 0 | 1, ytg = 75, tries = false): GameState => {
  const g = newGame(seed, base, true, tries);
  return { ...g, series: { ...g.series, drive: { offense, down: 4, distance: 9, yardsToGoal: ytg, spotX: 24, plays: 3 } } };
};
/** Run it to the whistle, the log told of every input as the screen tells it. */
function run(p: KickToReturn, watch: boolean, log?: LiveLog) {
  const np = returnPlay(p, base, lineups, [], watch);
  let s: PlayState = createPlay(np.config, np.setup);
  const events: SimEvent[] = [];
  log?.begin();
  for (let i = 0; i < 4000 && s.phase !== 'resolved'; i++) {
    const inputs = !watch && np.offense === 0 && i % 40 === 0 ? [{ type: 'steer' as const, x: Math.sin(i), y: 1 }] : [];
    log?.inputs(s.tick, inputs);
    s = step(s, inputs, np.config);
    events.push(...s.events);
  }
  return { np, s, events };
}
const seeds = Array.from({ length: 60 }, (_, i) => i + 1);

describe('a punt return in a game', () => {
  it('off: no punt is played', () => {
    for (const s of seeds) expect(puntToReturn(fourth(s, 1), base, lineups)).toBeNull();
  });
  it('exactly the punts the engine returns are played, caught where they come down', () => {
    let n = 0;
    for (const s of seeds) {
      const g = fourth(s, 1), p = puntToReturn(g, base, lineups, on), k = kickDown(g, base, flow, 'punt', lineups, undefined, on);
      expect(!!p).toBe(k.kick.returnYds > 0 || k.kick.returnTd);
      if (!p) continue;
      n++;
      expect(p.kick.distanceYds).toBe(k.kick.distanceYds);
      expect(p.spec.catchX + p.struck.landX).toBeCloseTo(resolveConfig(base).sport.field.widthYds);
      expect(p.spec.catchYardsToGoal).toBeCloseTo(100 - (75 - k.kick.distanceYds));
    }
    expect(n).toBeGreaterThan(15);
  });
  it('starts live with the returner carrying at the catch, and the game goes on from where he goes down', () => {
    let tds = 0;
    for (const s of seeds) for (const offense of [0, 1] as const) {
      const g = fourth(s, offense), p = puntToReturn(g, base, lineups, on);
      if (!p) continue;
      const { np, s: end, events } = run(p, true);
      expect(np.offense).toBe(offense === 0 ? 1 : 0);
      expect(np.config.next.ki.press).toBeNull();
      expect(Object.keys(np.onField)).toHaveLength(22);
      const r = finishReturn(p, np, end, events, base, flow, lineups), d = r.game.series.drive;
      expect(r.game.log).toHaveLength(1);
      // Run back or not, the punt is on the punter's line, once.
      const yds = Math.round(p.kick.distanceYds);
      expect(r.game.box.lines).toEqual({ [lineups![offense].slots.P[0]!.id]: { pn: 1, pny: yds, pnl: yds } });
      expect(r.game.clock!.secondsLeft).toBeLessThan(g.clock!.secondsLeft);
      expect(r.game.series.plays).toBe(g.series.plays + 1);
      if (r.record.outcome === 'touchdown') { tds++; expect(r.game.series.score[np.offense]).toBe(6); } else if (r.record.outcome === 'continue' && !r.game.series.score.some(Boolean)) {
        expect(d.offense).toBe(np.offense);
        expect(d.yardsToGoal).toBeCloseTo(p.spec.catchYardsToGoal - r.record.yards, 5);
      }
    }
    expect(tds).toBeLessThan(8);
  });
  it('both rows play again from the log: the punt to the catch, the return bit for bit', () => {
    let n = 0;
    for (const s of seeds.slice(0, 30)) for (const offense of [0, 1] as const) {
      const g = fourth(s, offense), press: DeepPartial<LayeredConfig>[] = offense === 0 ? [...on, { next: { ki: { press: { power: 1, aim: 0.2 } } } }] : on;
      const p = puntToReturn(g, base, lineups, press);
      if (!p) continue;
      n++;
      const log = new LiveLog({ seed: s, home: you, away: them, engine: [{}] });
      const { np, s: end, events } = run(p, false, log);
      const r = finishReturn(p, np, end, events, base, flow, lineups, log);
      expect(log.wh.plays.map((x) => PLAY_KINDS[x[COL.kind]!])).toEqual(['punt', 'return']);
      const k = recomputeKick(log.wh, 0);
      expect(kickCheck(k.kick, k.after)).toBe(log.wh.plays[0]![COL.check]);
      expect(k.after.drive.yardsToGoal).toBeCloseTo(p.spec.catchYardsToGoal);
      expect(stateCheck(replayPlay(log.wh, r.row!).state)).toBe(stateCheck(end));
    }
    expect(n).toBeGreaterThan(10);
  });
});

describe('a kickoff run back', () => {
  const opened = (seed: number): GameState => ({ ...newGame(seed, base, true), log: [{ offense: 1, playId: 'fieldGoal', outcome: 'continue', yards: 0, headline: 'Field goal good', detail: '' }] });
  it('is due at the start of a drive a kickoff gave, and only then', () => {
    const g = opened(3), d = g.series.drive, rec = { offense: 1 as const, playId: 'mesh', outcome: 'continue' as const, yards: 0, headline: '', detail: '' };
    expect(kickoffDue(g)).toBe(true);
    // The game opens straight on the first call.
    expect(kickoffDue({ ...g, log: [] })).toBe(false);
    expect(kickoffDue({ ...g, log: [rec], clockNote: { timeouts: [], ended: 'half' } })).toBe(true);
    expect(kickoffDue({ ...g, series: { ...g.series, drive: { ...d, plays: 1 } } })).toBe(false);
    expect(kickoffDue({ ...g, log: [rec] })).toBe(false);
    expect(kickoffDue({ ...g, log: [{ ...rec, outcome: 'touchdown' }] })).toBe(true);
    expect(kickoffDue({ ...g, log: [{ ...rec, playId: 'fieldGoal', headline: 'Field goal good' }] })).toBe(true);
    expect(kickoffDue({ ...g, log: [{ ...rec, playId: 'fieldGoal', headline: 'Field goal no good' }] })).toBe(false);
    expect(kickoffDue({ ...g, log: [{ ...rec, playId: 'extraPoint' }] })).toBe(true);
    expect(kickoffDue({ ...g, log: [{ ...rec, playId: 'kickReturn' }] })).toBe(false);
    expect(kickoffDue({ ...g, log: [{ ...rec, playId: 'kickReturn', outcome: 'touchdown' }] })).toBe(true);
  });
  it('about the configured share are run back, none with it off', () => {
    const many = Array.from({ length: 400 }, (_, i) => i), share = many.filter((s) => kickoffToReturn(opened(s), base, on)).length / 400;
    expect(share).toBeGreaterThan(0.5);
    expect(share).toBeLessThan(0.7);
    expect(many.some((s) => kickoffToReturn(opened(s), base))).toBe(false);
  });
  it('the drive goes on from where he goes down, about the 27, and its row plays again', () => {
    const starts: number[] = [];
    for (const s of seeds) {
      const g = opened(s), p = kickoffToReturn(g, base, on);
      if (!p) continue;
      const log = new LiveLog({ seed: s, home: you, away: them, engine: [{}] });
      const { np, s: end, events } = run(p, true, log);
      expect(np.offense).toBe(g.series.drive.offense);
      const r = finishReturn(p, np, end, events, base, flow, lineups, log);
      expect(stateCheck(replayPlay(log.wh, r.row!).state)).toBe(stateCheck(end));
      expect(kickoffDue(r.game)).toBe(r.record.outcome === 'touchdown');
      if (r.record.outcome === 'continue') {
        expect(r.game.series.drive.offense).toBe(np.offense);
        starts.push(100 - r.game.series.drive.yardsToGoal);
      }
    }
    const mean = starts.reduce((a, b) => a + b, 0) / starts.length;
    expect(mean).toBeGreaterThan(20);
    expect(mean).toBeLessThan(36);
  });
});

describe('the game after a return', () => {
  const opened = (seed: number) => newGame(seed, base, true);
  /** A finished return made up by its result, so the rare ends can be checked. */
  const ending = (p: KickToReturn, how: 'touchdown' | 'fumble' | 'safety') => {
    const { np, s } = run(p, true), len = 120, r = s.result!;
    const at = how === 'touchdown' ? 111 : how === 'safety' ? 5 : 40;
    const play: PlayState = { ...s, ball: { ...s.ball, status: 'dead', pos: { x: 26, y: at } } as PlayState['ball'], result: { ...r, yards: at - s.losY, ...(how === 'touchdown' ? { outcome: 'touchdown', reason: 'touchdown' } : how === 'fumble' ? { kind: 'fumbleLost' } : { outcome: 'complete' }) } as PlayState['result'] };
    expect(len).toBe(120);
    return { np, play };
  };
  it('one kickoff\'s seed is not the next one\'s, so a touchdown cannot repeat itself for ever', () => {
    const g = opened(244), rec = { offense: 0 as const, playId: 'kickReturn', outcome: 'touchdown' as const, yards: 98, headline: '', detail: '' };
    const all = Array.from({ length: 12 }, (_, n) => kickoffToReturn({ ...g, log: Array.from({ length: n + 1 }, () => rec) }, base, on)?.seed).filter((x) => x !== undefined);
    expect(all.length).toBeGreaterThan(3);
    expect(new Set(all).size).toBe(all.length);
  });
  const overtime = (score: [number, number], possessions: [number, number]): KickToReturn => {
    for (let s = 1; ; s++) {
      const g = opened(s), t: GameState = { ...g, log: [{ offense: 0, playId: 'fieldGoal', outcome: 'continue', yards: 0, headline: 'Field goal good', detail: '' }], series: { ...g.series, score, drive: { ...g.series.drive, offense: 1 } }, clock: { ...g.clock!, quarter: 5, overtime: { possessions } } };
      const p = kickoffToReturn(t, base, on);
      if (p) return p;
    }
  };
  it('overtime: a lost fumble is their possession, so the game you lead is over; a return to go ahead ends it too', () => {
    const p = overtime([3, 0], [1, 0]), f = ending(p, 'fumble');
    const lost = finishReturn(p, f.np, f.play, [], base, flow, lineups).game;
    expect(lost.clock!.overtime!.possessions).toEqual([1, 1]);
    expect(lost.over).toBe(true);
    const t = ending(p, 'touchdown'), won = finishReturn(p, t.np, t.play, [], base, flow, lineups).game;
    expect(won.series.score[1]).toBe(6);
    expect(won.clock!.phase).toBe('final');
    expect(won.over).toBe(true);
    // Brought down in the field: their drive, still to play.
    const { np, s, events } = run(p, true), on1 = finishReturn(p, np, s, events, base, flow, lineups).game;
    if (on1.series.drive.offense === 1 && on1.series.score[1] === 0) expect(on1.over).toBe(false);
  });
  it('a kickoff return takes the league\'s time for one, and can be the last thing in a quarter, a half or the game', () => {
    const took = resolveConfig(base).clock.kickSeconds.kickoffReturn;
    const at = (quarter: number, secondsLeft: number) => {
      for (let s = 1; ; s++) {
        const g = opened(s), t: GameState = { ...g, log: [{ offense: 0, playId: 'fieldGoal', outcome: 'continue', yards: 0, headline: 'Field goal good', detail: '' }], series: { ...g.series, score: [3, 0], drive: { ...g.series.drive, offense: 1 } }, clock: { ...g.clock!, quarter, secondsLeft, twoMinuteWarned: true } };
        const p = kickoffToReturn(t, base, on);
        if (!p) continue;
        const { np, s: end, events } = run(p, true), r = finishReturn(p, np, end, events, base, flow, lineups);
        if (r.record.outcome === 'continue') return r.game;
      }
    };
    const early = at(1, 300), quarter = at(1, 3), half = at(2, 3), over = at(4, 3);
    expect(early.clock!.secondsLeft).toBe(300 - took);
    expect(early.clock!.running).toBe(false);
    expect(early.series.drive.offense).toBe(1);
    expect(kickoffDue(early)).toBe(false);
    expect(quarter.clock).toMatchObject({ quarter: 2, secondsLeft: resolveConfig(base).clock.quarterSeconds });
    expect(quarter.clockNote!.ended).toBe('quarter');
    expect(quarter.series.drive.offense).toBe(1);
    expect(kickoffDue(quarter)).toBe(false);
    // The second half opens with a kickoff of its own.
    expect(half.clockNote!.ended).toBe('half');
    expect(half.clock!.quarter).toBe(3);
    expect(kickoffDue(half)).toBe(true);
    expect(over.clockNote!.ended).toBe('game');
    expect(over.over).toBe(true);
  });
  it('a safety is called one', () => {
    for (const s of seeds) {
      const g = fourth(s, 1, 60), p = puntToReturn(g, base, lineups, on);
      if (!p) continue;
      const e = ending(p, 'safety'), r = finishReturn(p, e.np, e.play, [], base, flow, lineups);
      expect(r.record).toMatchObject({ outcome: 'safety', headline: 'Safety' });
      expect(r.game.series.score).toEqual([0, 2]);
      return;
    }
    throw new Error('no punt was returned');
  });
  it('the play-by-play says what it was', () => {
    const p = overtime([3, 0], [1, 0]), log = new LiveLog({ seed: 1, home: you, away: them, engine: [{}] }), { np, s, events } = run(p, true, log);
    finishReturn(p, np, s, events, base, flow, lineups, log);
    expect(pbpLine(log.wh, 0, ['YOU', 'THM'], 100)).toMatchObject({ situation: expect.stringMatching(/^THM · fielded at own \d$/), text: expect.stringMatching(/^Kick return · /) });
  });
});
