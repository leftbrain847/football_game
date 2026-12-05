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
  finish: { roughness: 0.42, metalness: 0.02 },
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
