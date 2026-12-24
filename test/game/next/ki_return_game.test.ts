/** A punt return played in a game (lane KI): the same punts, the game after it, and both rows play again. */
import { describe, expect, it } from 'vitest';
import { createPlay, DEFAULT_GAME_CONFIG, resolveConfig, step, type DeepPartial, type LayeredConfig, type PlayState, type SimEvent } from '../../../engine/src';
import { generateFranchise, matchLineups } from '../../../src/franchise';
import { DEFAULT_SCREEN, kickDown, LiveLog, newGame, type GameState, type Lineups } from '../../../src/game';
import { finishReturn, kickoffDue, kickoffToReturn, puntToReturn, returnPlay, type KickToReturn } from '../../../src/game/next/ki_return_game';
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
      expect(log.wh.plays.map((x) => PLAY_KINDS[x[COL.kind]!])).toEqual(['punt', 'scrimmage']);
      const k = recomputeKick(log.wh, 0);
      expect(kickCheck(k.kick, k.after)).toBe(log.wh.plays[0]![COL.check]);
      expect(k.after.drive.yardsToGoal).toBeCloseTo(p.spec.catchYardsToGoal);
      expect(stateCheck(replayPlay(log.wh, r.row!).state)).toBe(stateCheck(end));
    }
    expect(n).toBeGreaterThan(10);
  });
});

describe('a kickoff run back', () => {
  const opened = (seed: number) => newGame(seed, base, true);
  it('is due at the start of a drive a kickoff gave, and only then', () => {
    const g = opened(3), d = g.series.drive, rec = { offense: 1 as const, playId: 'mesh', outcome: 'continue' as const, yards: 0, headline: '', detail: '' };
    expect(kickoffDue(g)).toBe(true);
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
