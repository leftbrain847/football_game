/**
 * Every attribute of a player the staffs evaluate (J, 2026-12-26: "EVERY attribute about a player/play/formation
 * should always be getting evaluated"). One list, built from the types so nothing is hand-picked and nothing can be
 * left out by accident: every rating (the engine's `RATING_KEYS`) and every body measure (the engine's `Body`). The
 * usage film's regression (`ratingFit`, ./learn.ts) runs over the whole list at each position, so each one's worth
 * there reaches depth charts, a player's worth and draft boards the same way.
 *
 * The tables below are typed by the types they describe: a field added to the engine's `Body` or to the franchise's
 * `Player` fails the typecheck here until it is put in the evaluated list or given a written reason it is not a
 * football attribute. `test/league/attributes.test.ts` checks the same against real generated players.
 */
import { RATING_KEYS, type Body, type RatingKey } from '../../../engine/src';
import { POSITION_SPECS, type Position } from '../../franchise/positions';
import type { Player } from '../../franchise/types';

/** Every measure of a body: the type forces each of `Body`'s fields in, and nothing else. */
const BODY_MEASURES: Record<keyof Body, true> = { heightIn: true, weightLb: true };
export type BodyKey = keyof Body;
export const BODY_KEYS = Object.keys(BODY_MEASURES).sort() as BodyKey[];

/** An evaluated attribute: a rating or a body measure. */
export type AttributeKey = RatingKey | BodyKey;
/** The one list: every rating, then every body measure. */
export const ATTRIBUTE_KEYS: readonly AttributeKey[] = [...RATING_KEYS, ...BODY_KEYS];
export const isBodyKey = (k: string): k is BodyKey => k in BODY_MEASURES;

/** What a staff's film does with a field of `Player`: evaluated, or the reason it is not a football attribute on the field. */
export type FieldUse = { evaluated: true; how: string } | { evaluated: false; why: string };
/**
 * Every field of a `Player` (the type forces each one in). Evaluated: read by the usage film's regression or by the
 * usage film itself. Not evaluated: who he is, what he is paid, or what he may become, none of which the engine reads
 * in a snap; where another part of the game already values it, the reason says which.
 */
export const PLAYER_FIELDS: Record<keyof Required<Player>, FieldUse> = {
  ratings: { evaluated: true, how: 'every rating is a feature of the regression (`RATING_KEYS`)' },
  heightIn: { evaluated: true, how: 'a feature of the regression, and the height bins (`UsageState.heights`)' },
  weightLb: { evaluated: true, how: 'a feature of the regression, and the weight bins (`UsageState.bodies`)' },
  position: { evaluated: true, how: 'every sum is kept by the role position he played, and a move across positions is scored at the new one' },
  id: { evaluated: false, why: 'who he is; his own snaps are kept under it (`UsageState.players`)' },
  firstName: { evaluated: false, why: 'a name' },
  lastName: { evaluated: false, why: 'a name' },
  jersey: { evaluated: false, why: 'the number on his shirt' },
  origin: { evaluated: false, why: 'where he came from' },
  trainedAt: { evaluated: false, why: 'the fit model turns it into his ratings at a slot before the snap (`franchise/fit`), so the film sees it through them' },
  birthYear: { evaluated: false, why: 'his age: no snap reads it (the injury roll does); development and a contract\'s length value it' },
  experience: { evaluated: false, why: 'seasons played: no snap reads it; contracts and development do' },
  handedness: { evaluated: false, why: 'recorded, read by nothing in a snap today' },
  potential: { evaluated: false, why: 'what he may become, not what he does on the field today; draft and trade value read it' },
  devCurve: { evaluated: false, why: 'how his ratings will move, not what they are; development reads it' },
  personality: { evaluated: false, why: 'work ethic moves his development; no snap reads it' },
  traits: { evaluated: false, why: 'durability traits move the injury roll; no snap reads them' },
  draft: { evaluated: false, why: 'how he entered the league' },
  injury: { evaluated: false, why: 'whether he can play at all: the hurt are off the chart' },
  contract: { evaluated: false, why: 'what he is paid; the cap reads it' },
};

/**
 * A body measure as the regression reads it at a role position: standard scores of the position's own spread
 * (`POSITION_SPECS`), times `sdPoints`, so a standard deviation of height or weight is `sdPoints` points, about a
 * rating's spread at a position. The ridge then pulls a measure toward zero as hard as it pulls a rating.
 */
export function measureAt(pos: Position, k: BodyKey, v: number, sdPoints: number): number {
  const s = POSITION_SPECS[pos][k];
  return ((v - s.mean) / s.sd) * sdPoints;
}

/** What the regression needs of a man. */
export type Evaluated = Pick<Player, 'ratings' | BodyKey>;

/** A man's value on each of `keys` at a role position: his ratings as they are, his body measures scaled (`measureAt`). */
export const featuresOf = (pos: Position, p: Evaluated, keys: readonly AttributeKey[], sdPoints: number): number[] =>
  keys.map((k) => (isBodyKey(k) ? measureAt(pos, k, p[k], sdPoints) : p.ratings[k] ?? 0));
