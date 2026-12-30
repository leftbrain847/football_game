/** Calls at the line on snaps you play in a league game: the step takes them, logs them, and every row replays. */
import { describe, expect, it } from 'vitest';
import { applyPresnapInputs, createPlay, lineCall, step, type PlayerInput } from '../../../engine/src';
import { COL, INPUT_TYPES, replayPlay, startJob, stateCheck } from '../../../src/league';
import { isRefused, LeagueGame, TakenInputs } from '../../../src/game/league_game';
import { NEXT_PS } from '../../../src/game/next/ps';
import { standardGames } from '../../league/stepper_fixtures';

describe('calls at the line in a league game', () => {
  it('each snap is the row the step logs, calls included, and replays bit for bit', () => {
    const g = standardGames().find((x) => x.name === 'standard 2')!, lg = new LeagueGame(startJob(g.ctx, g.job));
    const ids = lg.view().base.plays.entries.map((p) => p.id), yours: number[] = [];
    for (let i = 0; i < 3000 && !lg.done; i++) {
      const pre = lg.upcoming();
      if (!pre || pre.kind !== 'snap' || yours.length >= 8) { lg.step(); continue; }
      const offense = pre.snap.offense === 0;
      let l: ReturnType<LeagueGame['lineUp']> = null;
      for (const id of ids) {
        l = lg.lineUp(offense ? { play: id } : { defense: { packageId: 'nickel', coverage: 'cover1', blitzers: 1 } }, () => [NEXT_PS.layer]);
        if (l && !isRefused(l) && 'ov' in l) break;
      }
      if (!l || isRefused(l) || !('ov' in l)) throw new Error('no snap lined up');
      const cfg = l.snap.config, call: PlayerInput = { type: 'callPlay', playId: l.snap.playId }, taken = new TakenInputs();
      taken.begin();
      let s = applyPresnapInputs(createPlay(cfg, l.snap.setup), [call], cfg).state, pending: PlayerInput[] = [call];
      const rb = s.disks.find((d) => d.side === 'offense' && d.role === 'RB')?.id ?? null, lb = s.disks.find((d) => d.role === 'LB')?.id ?? null;
      const script: Record<number, PlayerInput[]> = {
        3: offense ? [lineCall('slide', 1), lineCall('keepIn', 1, rb), lineCall('mike', 0, lb)] : [lineCall('shift', -1), lineCall('corners', -1), lineCall('showBlitz', 1)],
        20: [{ type: 'snap' }], 60: offense ? [{ type: 'throwAway' }] : [],
      };
      const events = [];
      for (let k = 0; s.phase !== 'resolved' && k < 5000; k++) {
        for (const x of script[s.tick] ?? []) { if (x.type === 'lineCall') s = applyPresnapInputs(s, [x], cfg).state; pending.push(x); }
        taken.add(s.tick, pending);
        s = step(s, pending, cfg);
        pending = [];
        events.push(...s.events);
      }
      const r = lg.playYours(l, taken.all, s, lg.yourTouchdown(l, s, events) ? lg.tryOf(1) : undefined);
      if (isRefused(r)) throw new Error(r.refused);
      expect(r.matched).toBe(true);
      yours.push(r.row!);
    }
    const wh = lg.finish().log!, code = INPUT_TYPES.indexOf('lineCall');
    expect(yours).toHaveLength(8);
    for (const i of yours) {
      expect(wh.inputs.filter((x) => x[0] === i && x[2] === code).length, `row ${i}`).toBe(3);
      expect(stateCheck(replayPlay(wh, i).state), `row ${i}`).toBe(wh.plays[i]![COL.check]);
    }
  });
});
