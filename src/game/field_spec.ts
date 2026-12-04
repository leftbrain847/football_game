/**
 * One field (J, 2026-12-04): the drawn 3D field is the field the engine plays on. `sport.field` (a sandbox can stretch
 * its width, length and end zones) sets 3d_engine's field spec, so the turf, sidelines, hashes, numbers, end zones and
 * goal posts (on the end lines) sit where the sim's boundaries are, and the stands (built round the field's plan) move
 * out to fit. The markings that are placed in yards from an edge (numbers, team areas, end zone words, the midfield
 * logo) shrink with a smaller field so they still fit; at the standard size the preset is returned exactly as it is.
 *
 * Pure: the screen's stage (src/client/game/stage.ts) builds the field from it. Tested in test/game/field_spec.test.ts.
 */

/** The field as the engine plays it (yards): goal line to goal line, sideline to sideline, end zone depth. */
export interface FieldDims {
  lengthYds: number;
  widthYds: number;
  endZoneYds: number;
}

export interface FieldFitConfig {
  /** The preset's own field (yards): markings are scaled from it. */
  standard: FieldDims;
  /** End zone words at most this share of the end zone's depth. */
  endTextShare: number;
  /** 3d_engine's field limits (yards): a field past them is drawn at the limit (the engine still plays the real one). */
  limits: { length: [number, number]; width: [number, number]; endZone: [number, number] };
}

export const FIELD_FIT: FieldFitConfig = {
  standard: { lengthYds: 100, widthYds: 53.33, endZoneYds: 10 },
  endTextShare: 0.5,
  limits: { length: [10, 200], width: [10, 120], endZone: [0, 30] },
};

const clamp = (v: number, [lo, hi]: [number, number]): number => Math.max(lo, Math.min(hi, v));
const r2 = (v: number): number => Math.round(v * 100) / 100;

/** The dims the 3D field can draw (3d_engine's limits); equal to `dims` for every field inside them. */
export function drawnDims(dims: FieldDims, c: FieldFitConfig = FIELD_FIT): FieldDims {
  return { lengthYds: clamp(dims.lengthYds, c.limits.length), widthYds: clamp(dims.widthYds, c.limits.width), endZoneYds: clamp(dims.endZoneYds, c.limits.endZone) };
}

/**
 * 3d_engine's field spec (a preset such as `pro_field`) at the engine's field size. Width-placed marks (number inset,
 * logo, hash rows) shrink with a narrower field, length-placed ones (team areas) with a shorter one, the end zone
 * words with a shallower end zone; none grows past the preset's. The standard size returns `spec` unchanged.
 */
export function fitFieldSpec(spec: Record<string, any>, dims: FieldDims, c: FieldFitConfig = FIELD_FIT): Record<string, any> {
  const d = drawnDims(dims, c), S = c.standard;
  if (d.lengthYds === S.lengthYds && d.widthYds === S.widthYds && d.endZoneYds === S.endZoneYds) return spec;
  const w = Math.min(1, d.widthYds / S.widthYds), l = Math.min(1, d.lengthYds / S.lengthYds);
  const out: Record<string, any> = { ...spec, size: { ...spec['size'], length: d.lengthYds, width: d.widthYds, end_zone: d.endZoneYds } };
  if (spec['numbers']) out['numbers'] = { ...spec['numbers'], inset: r2(spec['numbers'].inset * w), height: r2(Math.min(spec['numbers'].height, spec['numbers'].height * w * 1.5)) };
  if (spec['logo']) out['logo'] = { ...spec['logo'], size: r2(spec['logo'].size * Math.min(w, l)) };
  if (spec['hashes']) out['hashes'] = { ...spec['hashes'], width: r2(Math.min(spec['hashes'].width, d.widthYds * 0.5)) };
  if (spec['team_area']) out['team_area'] = { ...spec['team_area'], from: Math.round(spec['team_area'].from * l) };
  if (spec['end_zone']) out['end_zone'] = { ...spec['end_zone'], text_height: r2(Math.max(0.5, Math.min(spec['end_zone'].text_height, d.endZoneYds * c.endTextShare))) };
  return out;
}

/** The engine config's field as `FieldDims`. */
export const dimsOf = (field: { lengthYds: number; widthYds: number; endZoneYds: number }): FieldDims => ({ lengthYds: field.lengthYds, widthYds: field.widthYds, endZoneYds: field.endZoneYds });
