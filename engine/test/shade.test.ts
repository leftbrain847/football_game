import { describe, expect, it } from 'vitest';
import { createPlay, type PlayState, type ResolvedConfig } from '../src';
import { fullConfig, config as smallConfig, SETUP } from './helpers';

const defense = (s: PlayState) => s.disks.filter((d) => d.side === 'defense');
/** Where a man at `x` ends up shaded `dx`: slid, but never past the sideline margin (a man already outside it doesn't go further out). */
const slid = (cfg: ResolvedConfig, x: number, dx: number) => {
  const m = cfg.formation.defenseSidelineMarginYds, far = cfg.sport.field.widthYds - m;
  return Math.max(Math.min(x, m), Math.min(Math.max(x, far), x + dx));
};
const lined = (cfg: ResolvedConfig, spotX = 26.65, extra = {}) => createPlay(cfg, { ...SETUP, spotX, ...extra });

describe('defense.shade', () => {
  it('defaults to zero and zero is bit-identical to a config without the knob', () => {
    const base = fullConfig();
    expect(base.defense.shade.yds).toBe(0);
    const explicit = fullConfig({ defense: { shade: { yds: 0 } } });
    expect(JSON.stringify(lined(explicit))).toBe(JSON.stringify(lined(base)));
    expect(JSON.stringify(lined(fullConfig({ defense: { shade: { yds: -0 } } })))).toBe(JSON.stringify(lined(base)));
  });

  it('zero shade lines up exactly where the engine did before the knob existed (pinned from main)', () => {
    const f = (x: number) => defense(lined(fullConfig({ defense: { shade: { yds: 0 } } }), x)).map((d) => `${d.id}:${d.pos.x},${d.pos.y}`);
    expect(f(26.65)).toEqual(['d0:22.549999999999997,81', 'd1:25.28333333333333,81', 'd2:28.016666666666666,81', 'd3:30.75,81', 'd4:21.65,85', 'd5:31.65,85', 'd6:4,86', 'd7:49.33,86', 'd8:18.65,85', 'd9:18.65,92', 'd10:34.65,92']);
    expect(f(10)).toEqual(['d0:19.485,81', 'd1:22.218333333333334,81', 'd2:24.951666666666668,81', 'd3:27.685000000000002,81', 'd4:18.585,85', 'd5:28.585,85', 'd6:4,86', 'd7:49.33,86', 'd8:15.585,85', 'd9:15.585,92', 'd10:31.585,92']);
  });

  it('a negative maxYds is no shift at all', () => {
    const base = JSON.stringify(lined(fullConfig()));
    expect(JSON.stringify(lined(fullConfig({ defense: { shade: { yds: 0, maxYds: -1 } } })))).toBe(base);
    expect(JSON.stringify(lined(fullConfig({ defense: { shade: { yds: 2, maxYds: -1 } } })))).toBe(base);
  });

  it('moves every defender toward the side by the shade, and nobody on offense', () => {
    const base = lined(fullConfig());
    for (const yds of [2, -2]) {
      const s = lined(fullConfig({ defense: { shade: { yds } } }));
      const a = defense(base), b = defense(s);
      expect(b.length).toBe(a.length);
      a.forEach((d, i) => {
        expect(b[i]!.id).toBe(d.id);
        expect(b[i]!.pos.x).toBeCloseTo(slid(fullConfig(), d.pos.x, yds), 9);
        if (d.pos.x > 8 && d.pos.x < 45) expect(b[i]!.pos.x - d.pos.x).toBeCloseTo(yds, 9);
        expect(b[i]!.pos.y).toBe(d.pos.y);
      });
      const oa = base.disks.filter((d) => d.side === 'offense'), ob = s.disks.filter((d) => d.side === 'offense');
      expect(ob.map((d) => d.pos)).toEqual(oa.map((d) => d.pos));
    }
  });

  it('is held to maxYds', () => {
    const base = lined(fullConfig());
    const s = lined(fullConfig({ defense: { shade: { yds: 40, maxYds: 1.5 } } }));
    defense(s).forEach((d, i) => expect(d.pos.x).toBeCloseTo(slid(fullConfig(), defense(base)[i]!.pos.x, 1.5), 9));
    expect(defense(s).some((d, i) => Math.abs(d.pos.x - defense(base)[i]!.pos.x - 1.5) < 1e-9)).toBe(true);
  });

  it('keeps everyone inside the field, never past the sideline margin', () => {
    const cfg0 = fullConfig();
    const w = cfg0.sport.field.widthYds, m = cfg0.formation.defenseSidelineMarginYds;
    for (const spotX of [3, w - 3]) {
      for (const yds of [3, -3]) {
        const base = lined(cfg0, spotX), s = lined(fullConfig({ defense: { shade: { yds } } }), spotX);
        defense(s).forEach((d, i) => {
          const was = defense(base)[i]!.pos.x;
          expect(d.pos.x).toBeGreaterThanOrEqual(0);
          expect(d.pos.x).toBeLessThanOrEqual(w);
          expect(d.pos.x).toBeGreaterThanOrEqual(Math.min(was, m) - 1e-9);
          expect(d.pos.x).toBeLessThanOrEqual(Math.max(was, w - m) + 1e-9);
        });
      }
    }
  });

  it('follows the field, not the flip: a mirrored offense is shaded the same way', () => {
    const a = lined(fullConfig({ defense: { shade: { yds: 2 } } }));
    const b = lined(fullConfig({ formation: { mirror: true }, defense: { shade: { yds: 2 } } }));
    const c = lined(fullConfig({ formation: { mirror: true } }));
    const d0 = defense(a).length;
    expect(defense(b).length).toBe(d0);
    defense(b).forEach((d, i) => expect(d.pos.x).toBeCloseTo(slid(fullConfig(), defense(c)[i]!.pos.x, 2), 9));
    expect(defense(b)[0]!.pos.x - defense(c)[0]!.pos.x).toBeCloseTo(2, 9);
  });

  it('shades generic (small-sided) defenders too, and zero leaves them alone', () => {
    const base = lined(smallConfig());
    const s = lined(smallConfig({ defense: { shade: { yds: 1 } } }));
    defense(s).forEach((d, i) => expect(d.pos.x).toBeCloseTo(slid(smallConfig(), defense(base)[i]!.pos.x, 1), 9));
    expect(defense(s)[0]!.pos.x - defense(base)[0]!.pos.x).toBeCloseTo(1, 9);
    expect(JSON.stringify(lined(smallConfig({ defense: { shade: { yds: 0 } } })))).toBe(JSON.stringify(base));
  });

  it('ignores a non-finite shade', () => {
    const base = lined(fullConfig());
    expect(JSON.stringify(lined(fullConfig({ defense: { shade: { yds: Number.NaN } } })))).toBe(JSON.stringify(base));
  });
});
