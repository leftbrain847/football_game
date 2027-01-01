/** Their snaps you play without a call of your own: the snap lined up is the one recorded, however often they repeat a play (docs/decisions/they_adjust.md). */
import { describe, expect, it } from 'vitest';
import { applyPresnapInputs, createPlay, step, type PlayerInput } from '../../engine/src';
import { difficultyLayer } from '../../src/game/difficulty';
import { isRefused, LeagueGame, TakenInputs, type LayersFor, type YourLineup } from '../../src/game/league_game';
import { startJob } from '../../src/league';
import { parityGames } from '../league/stepper_fixtures';

const g = parityGames().find((x) => x.name === 'adaptive injuries + rotation')!;

function playIt(l: YourLineup) {
  const cfg = l.snap.config, taken = new TakenInputs(), call: PlayerInput = { type: 'callPlay', playId: l.snap.playId };
  let s = applyPresnapInputs(createPlay(cfg, l.snap.setup), [call], cfg).state, pending: PlayerInput[] = [call];
  for (let i = 0; s.phase !== 'resolved' && i < 5000; i++) {
    if (s.tick === 1) pending.push({ type: 'snap' });
    taken.add(s.tick, pending);
    s = step(s, pending, cfg);
    pending = [];
  }
  return { s, taken };
}

/** Every one of their snaps of a game, played with no call: how often they had run that play before, the reactions lined up and whether the row is the snap. */
function theirSnaps(level: string | null, seat: 0 | 1 = 0) {
  const lg = new LeagueGame(startJob({ ...g.ctx, live: true }, g.job), undefined, seat), ran = new Map<string, number>();
  const base = lg.view().base, layers: LayersFor = (type, side) => (level && type ? [difficultyLayer(base, { run: level, pass: level } as never, type === 'run' ? 'run' : 'pass', side)] : []);
  const out: { again: number; matched: boolean | string; react: number; play: string }[] = [];
  for (let i = 0; i < 600 && !lg.done; i++) {
    const l = lg.lineUp({}, layers);
    if (!l || isRefused(l) || !('ov' in l) || l.snap.offense === 0) { lg.step(); continue; }
    const { s, taken } = playIt(l), again = ran.get(l.snap.playId) ?? 0, r = lg.playYours(l, taken.all, s);
    out.push({ again, matched: isRefused(r) ? r.refused : r.matched, react: l.next.config.defense.reactionDelayMs, play: l.snap.playId });
    if (isRefused(r)) { lg.step(); continue; }
    ran.set(l.snap.playId, again + 1);
  }
  return out;
}

describe('their snap with no call of yours', () => {
  for (const seat of [0, 1] as const) it(`is the one recorded, a repeated play included (seat ${seat})`, () => {
    const all = theirSnaps(null, seat);
    expect(all.some((x) => x.again > 0)).toBe(true);
    for (const x of all) expect(x.matched).toBe(true);
  });

  // A difficulty sets their reactions outright; what this game has shown them goes on top (`filmOnTop`).
  for (const level of ['pro', 'allPro', 'hallOfFame']) it(`${level}: your men react sooner each time they run it again`, () => {
    const all = theirSnaps(level), last = new Map<string, number>();
    let sooner = 0;
    for (const x of all) {
      expect(x.matched).toBe(true);
      const was = last.get(x.play);
      if (was !== undefined) { expect(x.react, x.play).toBeLessThanOrEqual(was); if (x.react < was) sooner++; }
      last.set(x.play, x.react);
    }
    expect(sooner).toBeGreaterThan(3);
  });
});
