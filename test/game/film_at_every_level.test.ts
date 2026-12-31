/** What their film taught them counts at every difficulty: a play they have never seen is a surprise on Pro too. */
import { describe, expect, it } from 'vitest';
import { DEFAULT_DIFFICULTY, difficultyLayer } from '../../src/game/difficulty';
import { isRefused, LeagueGame, type LayersFor } from '../../src/game/league_game';
import { startJob } from '../../src/league';
import { DEFAULT_FAMILIARITY } from '../../src/league/adapt/staff';
import { parityGames } from '../league/stepper_fixtures';

const g = parityGames().find((x) => x.name === 'adaptive 1')!;
/** The defense's reactions on your first snap, called `kind` (null: on their first, your men defending), when every staff has this much film of every play. */
function reads(film: number, level: string, seat: 0 | 1, kind: 'pass' | 'run' | null) {
  // New ids: the standard book's plays are known to everyone.
  const id = (x: string): string => x.replace('base.', 'x.');
  const staffs = Object.fromEntries(Object.entries(g.ctx.coaching!.staffs).map(([t, s]) => [t, { ...s, book: s.book.map((e) => ({ ...e, program: { ...e.program, id: id(e.program.id) } })), beliefs: Object.fromEntries(s.book.map((e) => [id(e.program.id), [film, 0]])) }]));
  const { film: _f, ...ctx } = g.ctx, run = startJob({ ...ctx, coaching: { ...ctx.coaching!, staffs } } as typeof g.ctx, g.job), lg = new LeagueGame(run, undefined, seat);
  for (let i = 0; i < 80; i++) { const p = run.peek(); if (p?.kind === 'snap' && (p.snap.offense === seat) === (kind !== null)) break; run.step(); }
  const base = run.view().base, layers: LayersFor = (type, side) => (type ? [difficultyLayer(base, { run: level, pass: level } as never, type === 'run' ? 'run' : 'pass', side)] : []);
  const l = lg.lineUp(kind ? { play: lg.yourStaff()!.book.find((e) => e.program.kind === kind)!.program.id } : {}, layers);
  if (!l || isRefused(l) || !('ov' in l)) throw new Error('no snap');
  const d = l.next.config.defense;
  return { base, react: d.reactionDelayMs, under: d.ballBreak.underneathReactMs, deep: d.ballBreak.deepReactMs };
}

describe('film at every difficulty', () => {
  it('scales reactions by the same share as a simmed snap, whatever the level, from either seat', { timeout: 60_000 }, () => {
    const slow = 1 + DEFAULT_FAMILIARITY.reactionCut;
    for (const seat of [0, 1] as const) for (const kind of ['pass', 'run'] as const) for (const { id } of DEFAULT_DIFFICULTY.levels) {
      const fresh = reads(0, id, seat, kind), known = reads(100_000, id, seat, kind), L = difficultyLayer(fresh.base, { run: id, pass: id } as never, kind, 'offense').defense;
      const even = L?.reactionDelayMs ?? fresh.base.defense.reactionDelayMs;
      expect(Math.abs(fresh.react - even * slow), `${id} ${kind}`).toBeLessThan(1.5);
      expect(known.react).toBeLessThan(even);
      expect(fresh.deep / known.deep).toBeGreaterThan(1.9);
      expect(fresh.under / known.under).toBeGreaterThan(1.9);
    }
  });

  it('counts your own staff’s film when you defend', { timeout: 60_000 }, () => {
    for (const seat of [0, 1] as const) for (const id of ['rookie', 'pro', 'allPro', 'hallOfFame']) {
      const fresh = reads(0, id, seat, null), known = reads(100_000, id, seat, null);
      for (const k of ['react', 'under', 'deep'] as const) expect(fresh[k] / known[k], `${id} ${k}`).toBeGreaterThan(1.9);
    }
  });
});
