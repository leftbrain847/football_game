import { describe, expect, it } from 'vitest';
import { renderView, type PlayState } from '../../engine/src';
import { COL, DEFAULT_LEAGUE_SIM_CONFIG, gameSeed, isKickRow, newSeason, newWorld, nextWeekGames, packWarehouse, playGame, replayPlay, stateCheck, unpackWarehouse, type Warehouse } from '../../src/league';
import { pickPlays } from '../../src/league/store/digest';
import { DEFAULT_REPLAY_3D, throwAhead, reelAt, reelClock, reelLengthMs, reelRestart, reelStep, reelToggle, replayReel } from '../../src/game/replay_reel';
import { smallFranchise } from '../league/fixtures';
import { SnapPlayback } from '../../src/game/league_game';
import { throwWithin } from '../../src/game/passer_facing';

/** One logged league game, and a "kept" warehouse of a few of its snaps (as the keep chunk holds them: packed and unpacked). */
function logged(): { wh: Warehouse; kept: Warehouse; rows: number[]; state: ReturnType<typeof smallFranchise> } {
  const w = newWorld(smallFranchise(31));
  const s = newSeason(w.franchise, DEFAULT_LEAGUE_SIM_CONFIG);
  const g = nextWeekGames(s)[0]!;
  const r = playGame(w.franchise, g.home, g.away, gameSeed(w.franchise, s.year, g.id), { config: DEFAULT_LEAGUE_SIM_CONFIG.game, log: { season: s.year, week: 1 } });
  const wh = r.log!;
  const snaps = wh.plays.map((p, i) => (isKickRow(p) ? -1 : i)).filter((i) => i >= 0);
  // A run and a pass and the snap with most yards, as a keep chunk might hold them.
  const byYds = [...snaps].sort((a, b) => wh.plays[b]![COL.yards]! - wh.plays[a]![COL.yards]!);
  const rows = [...new Set([snaps[0]!, snaps[5]!, byYds[0]!])].sort((a, b) => a - b);
  return { wh, kept: unpackWarehouse(packWarehouse(pickPlays(wh, rows))), rows, state: w.franchise };
}

describe('Watch in 3D: the replay reel', () => {
  const { wh, kept, rows, state } = logged();

  it('a kept play\'s reel is replayPlay\'s states, tick for tick, ending on the logged final state', () => {
    rows.forEach((row, k) => {
      const seen: PlayState[] = [];
      replayPlay(wh, row, { each: (s) => seen.push(s) });
      const reel = replayReel(kept, k);
      expect(reel.states.length).toBe(seen.length);
      expect(JSON.stringify(reel.states)).toBe(JSON.stringify(seen));
      reel.states.forEach((s, i) => expect(reel.views[i]).toEqual(renderView(s, reel.config)));
      const last = reel.states[reel.states.length - 1]!;
      expect(last.phase).toBe('resolved');
      expect(stateCheck(last)).toBe(wh.plays[row]![COL.check]);
      expect(last.tick).toBe(wh.plays[row]![COL.ticks]);
    });
  });

  it('starts lined up just before the snap, with the offense and teams of the row', () => {
    const reel = replayReel(kept, 0);
    expect(reel.states[reel.start]!.phase).toBe('presnap');
    expect(reel.states[reel.snap]!.phase).not.toBe('presnap');
    expect(reel.snap).toBe(reel.start + 1);
    const g = kept.games[kept.plays[0]![COL.game]!]!;
    expect([reel.home, reel.away]).toEqual([g.home, g.away]);
    expect(reel.offense).toBe(kept.plays[0]![COL.offense] === 0 ? 0 : 1);
  });

  it('each figure gets the body the engine plays the snap with, and his position and jersey from the host', () => {
    const plain = replayReel(kept, 0);
    for (const [spot, b] of Object.entries(plain.setup.bodies ?? {})) expect(plain.bodies[spot]).toEqual({ heightIn: b.heightIn, weightLb: b.weightLb });
    expect(Object.keys(plain.bodies).length).toBe(22);
    expect(plain.numbers).toEqual({});
    const known = replayReel(kept, 0, (id) => { const p = state.players[id]; return p ? { position: p.position, jersey: p.jersey } : undefined; });
    for (const [spot, id] of Object.entries(known.players)) {
      const p = state.players[id]!;
      expect(known.bodies[spot]!.position).toBe(p.position);
      expect(known.numbers[spot]).toBe(p.jersey);
    }
  });

  it('the clock: lead-in, speed, pause, the hold at the end, restart', () => {
    const reel = replayReel(kept, 0);
    const tick = reel.config.sim.tickMs;
    let c = reelClock();
    expect(reelAt(c, reel)).toEqual({ prev: reel.start, curr: reel.start + 1, alpha: 0 });
    c = reelStep(c, DEFAULT_REPLAY_3D.leadInMs / 1000, reel);
    expect(c.at).toBeCloseTo(0);
    c = reelStep({ ...c, speed: 0.25 }, (tick * 6) / 1000, reel);
    const at = reelAt(c, reel);
    expect(at.prev).toBe(reel.start + 1);
    expect(at.alpha).toBeCloseTo(0.5);
    const paused = reelToggle(c, reel);
    expect(reelStep(paused, 5, reel)).toEqual(paused);
    let end = reelStep({ ...c, speed: 1 }, 1e4, reel);
    expect(end.playing).toBe(false);
    expect(end.at).toBe(reelLengthMs(reel) + DEFAULT_REPLAY_3D.holdEndMs);
    expect(reelAt(end, reel)).toEqual({ prev: reel.states.length - 1, curr: reel.states.length - 1, alpha: 1 });
    end = reelToggle(end, reel);
    expect(end.playing).toBe(true);
    expect(end.at).toBe(-DEFAULT_REPLAY_3D.leadInMs);
    expect(reelRestart({ ...c, speed: 0.5 }).speed).toBe(0.5);
  });

  it('a kick row has no reel', () => {
    const k = wh.plays.findIndex((p) => isKickRow(p));
    expect(() => replayReel(wh, k)).toThrow(/kick/);
  });

  it('the throw ahead: the next throw within reach, with the time of the view that carries it and where it goes', () => {
    const at = (timeMs: number, events: unknown[] = []) => ({ timeMs, events }) as never;
    const reel = { views: [at(0), at(50), at(100), at(150, [{ type: 'throw', target: { x: 12, y: 40 } }]), at(200)] };
    expect(throwAhead(reel, 0, 3)).toEqual({ atMs: 150, target: { x: 12, y: 40 } });
    expect(throwAhead(reel, 2, 1)).toEqual({ atMs: 150, target: { x: 12, y: 40 } });
    // Out of reach, already at it, or past it: none.
    expect(throwAhead(reel, 0, 2)).toBeNull();
    expect(throwAhead(reel, 3, 5)).toBeNull();
    expect(throwAhead(reel, 4, 5)).toBeNull();
  });

  it('a watched league snap knows its throw ahead: the playback peeks at its own recording', () => {
    let checked = 0;
    for (let row = 0; row < wh.plays.length && checked < 3; row++) {
      if (isKickRow(wh.plays[row]!)) continue;
      const seen: PlayState[] = [];
      replayPlay(wh, row, { observe: (st) => { seen.push(st); } });
      const at = seen.findIndex((st) => st.events.some((e) => e.type === 'throw'));
      if (at < 8) continue;
      const thrown = seen[at]!.events.find((e) => e.type === 'throw') as { target: { x: number; y: number } };
      const want = { atMs: seen[at]!.timeMs, target: { x: thrown.target.x, y: thrown.target.y } };
      // The playback, five states before the throw: peeking finds it; out of reach, nothing.
      const pb = new SnapPlayback(wh, row);
      while (pb.peek(0)!.timeMs < seen[at - 5]!.timeMs) expect(pb.next(true)).not.toBeNull();
      const from = seen[at - 6]!;
      expect(throwWithin(from, 10, (_s, k) => pb.peek(k))).toEqual(want);
      expect(throwWithin(from, 4, (_s, k) => pb.peek(k))).toBeNull();
      expect(pb.peek(seen.length)).toBeNull();
      checked++;
    }
    expect(checked).toBeGreaterThan(0);
  });
});
