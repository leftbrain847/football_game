/** Kicks run back in a league game on the screen (`GameSimConfig.kicking`): their words, the drive's banner, the cards between plays. */
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_LEAGUE_SIM_CONFIG, COL, PLAY_KINDS, returnIdOf, startGame, type GameSimConfig } from '../../../src/league';
import { startBetween } from '../../../src/game/presentation/between_plays';
import { isReturnRecord, returnHeadline } from '../../../src/game/next/ki_return_game';
import { smallFranchise } from '../../league/fixtures';
import { LeagueGame } from '../../../src/game/league_game';

vi.setConfig({ testTimeout: 60_000 });
const config: GameSimConfig = { ...DEFAULT_LEAGUE_SIM_CONFIG.game, kicking: { enabled: true } };
const f = smallFranchise(11), ids = f.league.teams.map((t) => t.id);
const lg = (seed: number, seat: 0 | 1 = 0): LeagueGame => new LeagueGame(startGame(f, ids[seed % 4]!, ids[(seed + 1) % 4]!, seed, { config, log: true }), ['HOM', 'AWY'], seat);

describe('the words of a return', () => {
  it('are the returner\'s, and say what came of it', () => {
    const no = { td: false, safety: false, lost: false };
    expect(returnHeadline('punt', { ...no, yards: 12.4 })).toBe('Returned 12');
    expect(returnHeadline('punt', { ...no, yards: -3 })).toBe('Return loses 3');
    expect(returnHeadline('punt', { ...no, yards: 0.2 })).toBe('No return');
    expect(returnHeadline('kickoff', { ...no, td: true, yards: 98 })).toBe('Kick return touchdown!');
    expect(returnHeadline('punt', { ...no, lost: true, yards: 4 })).toBe('Fumbled the return');
  });
});

describe('a watched league game with kicks run back', () => {
  it('a punt and its return, or a field goal and the kickoff\'s, are a banner that never gives the kickers a gain; the game\'s snaps are its own', () => {
    let punts = 0, kickoffs = 0;
    for (const seed of [1, 2, 3]) {
      const g = lg(seed);
      let drawn = 0;
      for (;;) {
        const d = g.next();
        if (d.kind === 'over') break;
        if (d.kind === 'snap') {
          drawn++;
          expect(returnIdOf(g.view().log!, g.view().log!.plays[d.snap.row]!)).toBeNull();
          const w = g.whistle();
          if (w.after.includes('Kickoff returned')) kickoffs++;
          expect(w.after).not.toMatch(/Gain of|Run by/);
        } else if (d.banner) {
          expect(`${d.banner.headline} ${d.banner.detail}`).not.toMatch(/Gain of|Run by/);
          if (d.banner.detail.includes('Kickoff returned')) kickoffs++;
          if (/Punt/.test(d.banner.headline) && /Returned \d/.test(d.banner.detail)) punts++;
        }
      }
      const wh = g.view().log!, log = g.state().log;
      expect(drawn).toBe(g.finish().plays);
      expect(log.length).toBe(wh.plays.length);
      expect(log.filter(isReturnRecord).length).toBe(wh.plays.filter((r) => returnIdOf(wh, r)).length);
      // The cards between plays count snaps from scrimmage only.
      expect(startBetween(log).snaps).toBe(wh.plays.filter((r) => PLAY_KINDS[r[COL.kind]!] === 'scrimmage').length);
    }
    expect(punts).toBeGreaterThan(3);
    expect(kickoffs).toBeGreaterThan(3);
  });

  it('Sim drive ends with the drive: its last play is the headline, and no return is among its plays or yards', () => {
    let scored = 0;
    for (const seed of [1, 2, 3, 4]) {
      const g = lg(seed, 1);
      while (!g.done) {
        const at = g.state().log.length, team = g.state().series.drive.offense, before = g.state().series.score[team];
        const { banner, records } = g.sim(), all = g.state().log.slice(at);
        expect(records.some(isReturnRecord)).toBe(false);
        // Everything after a kick run back belongs to the next drive.
        const back = all.findIndex(isReturnRecord);
        if (back >= 0) expect(all.length).toBe(back + 1);
        const td = all.find((r) => r.outcome === 'touchdown' && r.offense === team && !isReturnRecord(r));
        if (td && g.state().series.score[team] >= before + 6) { scored++; expect(banner.headline).toMatch(/Touchdown!|Try/); }
      }
    }
    expect(scored).toBeGreaterThan(3);
  });
});
