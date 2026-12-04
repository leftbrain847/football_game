import { describe, expect, it } from 'vitest';
import proField from '3d_engine/kits/football/presets/pro_field.json';
import { planField, useKit } from '3d_engine/index.js';
import { gridiron } from '3d_engine/kits/football/field.js';
import { schema } from '3d_engine/kits/football/schema.js';
import { DEFAULT_GAME_CONFIG } from '../../engine/src';
import { ballOn, dimsOf, drawnDims, FIELD_FIT, fitFieldSpec } from '../../src/game';

const spec = proField as Record<string, any>;
const standard = dimsOf(DEFAULT_GAME_CONFIG.sport.field);

describe('one field: the drawn field is the engine\'s (sport.field)', () => {
  it('the standard field is the preset exactly', () => {
    expect(fitFieldSpec(spec, standard)).toBe(spec);
    expect(FIELD_FIT.standard).toEqual(standard);
  });

  it('a sandbox field draws at its own width, length and end zones, sidelines where the engine has them', () => {
    useKit({ name: 'football', fields: { styles: { gridiron } }, schema });
    for (const dims of [{ lengthYds: 60, widthYds: 40, endZoneYds: 6 }, { lengthYds: 140, widthYds: 80, endZoneYds: 15 }]) {
      const s = fitFieldSpec(spec, dims);
      expect(s['size']).toMatchObject({ length: dims.lengthYds, width: dims.widthYds, end_zone: dims.endZoneYds });
      const plan = planField(s), yd = 0.9144;
      expect(plan.play.maxX - plan.play.minX).toBeCloseTo(dims.widthYds * yd, 3);
      expect(plan.play.maxZ - plan.play.minZ).toBeCloseTo((dims.lengthYds + 2 * dims.endZoneYds) * yd, 3);
      // Numbers stay inside a narrow field; end zone words fit a shallow end zone.
      expect(s['numbers'].inset).toBeLessThan(dims.widthYds / 2);
      expect(s['end_zone'].text_height).toBeLessThanOrEqual(dims.endZoneYds);
    }
  });

  it('marks never grow past the preset on a bigger field', () => {
    const s = fitFieldSpec(spec, { lengthYds: 160, widthYds: 100, endZoneYds: 20 });
    expect(s['numbers'].inset).toBe(spec['numbers'].inset);
    expect(s['logo'].size).toBe(spec['logo'].size);
    expect(s['end_zone'].text_height).toBe(spec['end_zone'].text_height);
  });

  it('past 3d_engine\'s limits the picture holds at the limit', () => {
    expect(drawnDims({ lengthYds: 260, widthYds: 140, endZoneYds: 40 })).toEqual({ lengthYds: 200, widthYds: 120, endZoneYds: 30 });
  });

  it('"Ball on" reads the field\'s own midfield', () => {
    expect(ballOn(30, 'OWN', 'OPP', 60)).toBe('30');
    expect(ballOn(45, 'OWN', 'OPP', 60)).toBe('OWN 15');
    expect(ballOn(20, 'OWN', 'OPP', 60)).toBe('OPP 20');
    expect(ballOn(60, 'OWN', 'OPP')).toBe('OWN 40');
  });
});
