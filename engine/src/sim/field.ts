import type { SportConfig } from '../config/sport';

/** Far end line y; the offense attacks toward it. */
export const fieldLength = (sport: SportConfig): number => sport.field.lengthYds + 2 * sport.field.endZoneYds;

/** Goal line the offense attacks. */
export const goalLineY = (sport: SportConfig): number => sport.field.endZoneYds + sport.field.lengthYds;

export const losYFromYardsToGoal = (sport: SportConfig, yardsToGoal: number): number =>
  goalLineY(sport) - yardsToGoal;

/** The middle of the field, across. */
export const ballX = (sport: SportConfig): number => sport.field.widthYds / 2;

/** Where the ball may be spotted: `x` clamped between the hash marks. */
export const spotBetweenHashes = (sport: SportConfig, x: number): number => {
  const mid = ballX(sport);
  const h = sport.field.hashFromCenterYds;
  return Math.min(mid + h, Math.max(mid - h, x));
};

/** −1 when `x` is left of the ball at `spotX`, +1 otherwise: the direction of that side's sideline. */
export const outsideSign = (spotX: number, x: number): number => (x < spotX ? -1 : 1);
