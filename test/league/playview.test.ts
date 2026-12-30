import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG } from '../../engine/src';
import { baseBook } from '../../src/league/adapt/program';
import { forestersDesign } from './design_fixtures';
import { programOf } from '../../src/league/adapt/design';
import { filmSpan, frameAt, leagueBase, playConfig, playFilm, playReads, PLAY_VIEW } from '../../src/league/playview';

const book = baseBook();
const pass = book.find((p) => p.kind === 'pass')!;
const run = book.find((p) => p.kind === 'run')!;

describe('playReads', () => {
  it('a hand-drawn route is named from the side its man lines up on (the Foresters: the left receivers dig and cross)', () => {
    expect(playReads(programOf(forestersDesign())).reads.map((r) => `${r.role} ${r.route}`)).toEqual(['WR Dig', 'WR Corner', 'TE Out', 'WR Crosser', 'RB Wheel']);
  });
});

describe('playFilm', () => {
  it('is deterministic: the same play gives the same frames', () => {
    expect(JSON.stringify(playFilm(pass))).toBe(JSON.stringify(playFilm(pass)));
    expect(JSON.stringify(playFilm(run))).toBe(JSON.stringify(playFilm(run)));
  });

  it('films a program: 22 on the field, starting at the line, ending dead', () => {
    for (const p of [pass, run]) {
      const f = playFilm(p);
      expect(f.playId).toBe(p.id);
      expect(f.type).toBe(p.kind);
      expect(f.frames.length).toBeGreaterThan(10);
      expect(f.frames[0]!.players.length).toBe(22);
      for (const pl of f.frames[0]!.players) {
        if (pl.side === 'offense') expect(pl.y).toBeLessThanOrEqual(f.losY + 0.5);
        else expect(pl.y).toBeGreaterThanOrEqual(f.losY - 0.5);
      }
      expect(f.frames.at(-1)!.ball.status).toBe('dead');
      const ts = f.frames.map((fr) => fr.t);
      expect(ts).toEqual([...ts].sort((a, b) => a - b));
    }
  });

  it('shows the idea: the base book is never filmed on a sack or throwaway', () => {
    for (const p of book) expect(PLAY_VIEW.hides).not.toContain(playFilm(p).outcome);
  });

  it('films an engine play by id', () => {
    const id = DEFAULT_GAME_CONFIG.plays.entries[0]!.id;
    const f = playFilm(id);
    expect(f.playId).toBe(id);
    expect(f.frames.length).toBeGreaterThan(10);
  });

  it('eases between ticks and holds at the ends', () => {
    const f = playFilm(pass), a = f.frames[5]!, b = f.frames[6]!;
    const m = frameAt(f, 5.5);
    expect(m.players[1]!.x).toBeCloseTo((a.players[1]!.x + b.players[1]!.x) / 2, 6);
    expect(frameAt(f, -3)).toBe(f.frames[0]);
    expect(frameAt(f, 1e6)).toBe(f.frames.at(-1));
    const span = filmSpan(f);
    for (const fr of f.frames) for (const p of fr.players) { expect(p.y).toBeGreaterThan(span.minY); expect(p.y).toBeLessThan(span.maxY); }
  });

  it('plays under the commissioner rules', () => {
    const { config } = playConfig(pass, leagueBase({ sport: { series: { downsPerSeries: 3 } } }));
    expect(config.sport.series.downsPerSeries).toBe(3);
  });
});
