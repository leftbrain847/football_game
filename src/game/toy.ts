/**
 * The toy-soldier look (Play rep): every player of a side drawn in one solid colour over skin, uniform and pads, like a
 * bag of plastic army men, so the play's shape reads at a glance. A look is a pair of colours (offense, defense) or
 * off (the teams' own uniforms); the choices are presets. A player brought in by the test setup still wears his
 * side's toy colour. Pure: the 3D side (src/client/game/toy.ts) paints the figures.
 */

export type ToySide = 'offense' | 'defense';

export interface ToyLook {
  id: string;
  label: string;
  /** Each side's colour (#rrggbb); null: the teams' own uniforms. */
  colours: Record<ToySide, string> | null;
}

export const TOY_LOOK = {
  /** The choices offered in the gear sheet, the default first. */
  looks: [
    { id: 'classic', label: 'Blue v red', colours: { offense: '#2f6fde', defense: '#d8432f' } },
    { id: 'army', label: 'Army men', colours: { offense: '#c9a668', defense: '#7d8a99' } },
    { id: 'mono', label: 'Black v white', colours: { offense: '#26282c', defense: '#eceae4' } },
    { id: 'off', label: 'Uniforms', colours: null },
  ] as readonly ToyLook[],
  /** localStorage key for the choice. */
  key: 'football-game.toy-look.v1',
  heading: 'Players',
  note: 'Each side in one solid colour, like toy soldiers: the play\'s shape at a glance. Uniforms puts the teams\' own kit back on.',
  /** The plastic's finish (three's standard material). */
  finish: {
    roughness: 0.42, metalness: 0.02,
    /**
     * What the plastic reflects (the graphics pass, J 2026-12-24): a soft studio drawn once (`studioMap`): a wide light
     * overhead, two strips behind for a rim, dark below. `env` is how strongly (0: none, as before); the map's numbers
     * are 0..1 brightness and degrees.
     */
    env: 0.55,
    studio: { px: 128, top: 1, horizon: 0.16, floor: 0.02, strips: [{ azDeg: 130, widthDeg: 26, level: 0.9 }, { azDeg: 250, widthDeg: 26, level: 0.9 }], stripElDeg: [5, 55] },
  },
};

export const DEFAULT_TOY_LOOK: ToyLook = TOY_LOOK.looks[0]!;

const HEX = /^#[0-9a-f]{6}$/i;

/** A stored id back as one of the looks (anything else: the default). */
export function parseToyLook(raw: unknown, looks: readonly ToyLook[] = TOY_LOOK.looks): ToyLook {
  return looks.find((l) => l.id === raw) ?? looks[0] ?? DEFAULT_TOY_LOOK;
}

/** The colour a player of this side is painted (null: his uniform). */
export function toyColour(look: ToyLook, side: ToySide): string | null {
  const c = look.colours?.[side] ?? null;
  return c && HEX.test(c) ? c.toLowerCase() : null;
}

/**
 * The studio the toy plastic reflects, as an equirectangular picture `px` high and `2 px` wide: brightness 0..1 for
 * the pixel at column `u` (0..1 round the horizon) and row `v` (0 straight up, 1 straight down). Pure.
 */
export function studioLevel(u: number, v: number, st: typeof TOY_LOOK.finish.studio = TOY_LOOK.finish.studio): number {
  const elDeg = 90 - v * 180, azDeg = u * 360;
  // Overhead to the horizon: the soft box fades out; below the horizon: the dark floor.
  const up = Math.max(0, elDeg) / 90;
  let level = elDeg >= 0 ? st.horizon + (st.top - st.horizon) * up * up : st.floor + (st.horizon - st.floor) * Math.max(0, 1 + elDeg / 20);
  for (const s of st.strips) {
    const d = Math.abs(((azDeg - s.azDeg + 540) % 360) - 180);
    if (d <= s.widthDeg / 2 && elDeg >= st.stripElDeg[0]! && elDeg <= st.stripElDeg[1]!) {
      // Soft at its edges.
      const edge = Math.min(1, (s.widthDeg / 2 - d) / (s.widthDeg / 6));
      level = Math.max(level, level + (s.level - level) * edge);
    }
  }
  return Math.min(1, Math.max(0, level));
}

