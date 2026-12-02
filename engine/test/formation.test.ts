import { describe, expect, it } from 'vitest';
import { diskParams, distance, fieldLength } from '../src';
import { SETUP, config, play } from './helpers';

describe('formation', () => {
  const base = config();
  const { offenseCountRange: o, defenseCountRange: d } = base.formation;

  for (let n = o.min; n <= o.max; n++) {
    for (let m = d.min; m <= d.max; m++) {
      it(`places ${n} offense and ${m} defense sensibly`, () => {
        const cfg = config({ formation: { offenseCount: n, defenseCount: m } });
        const s = play(cfg);
        expect(s.disks.filter((x) => x.side === 'offense')).toHaveLength(n);
        expect(s.disks.filter((x) => x.side === 'defense')).toHaveLength(m);
        expect(s.disks.filter((x) => x.role === 'QB')).toHaveLength(1);
        for (const a of s.disks) {
          const r = diskParams(cfg, a).radiusYds;
          expect(a.pos.x).toBeGreaterThanOrEqual(r);
          expect(a.pos.x).toBeLessThanOrEqual(cfg.sport.field.widthYds - r);
          expect(a.pos.y).toBeGreaterThanOrEqual(r);
          expect(a.pos.y).toBeLessThanOrEqual(fieldLength(cfg.sport) - r);
          if (a.side === 'offense') expect(a.pos.y + r).toBeLessThanOrEqual(s.losY);
          else expect(a.pos.y - r).toBeGreaterThanOrEqual(s.losY);
          for (const b of s.disks) {
            if (a === b) continue;
            expect(distance(a.pos, b.pos)).toBeGreaterThan(r + diskParams(cfg, b).radiusYds);
          }
        }
      });
    }
  }

  it('rejects counts outside the configured range', () => {
    expect(() => play(config({ formation: { offenseCount: o.max + 1 } }))).toThrow(/offenseCount/);
    expect(() => play(config({ formation: { defenseCount: d.min - 1 } }))).toThrow(/defenseCount/);
  });

  it('puts the LOS at the given yards to goal', () => {
    const cfg = config();
    const s = play(cfg, { ...SETUP, yardsToGoal: 15 });
    expect(s.losY).toBe(cfg.sport.field.endZoneYds + cfg.sport.field.lengthYds - 15);
  });
});
