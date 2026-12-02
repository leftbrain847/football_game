import type { SportConfig } from '../config/sport';

/** Far end line y; the offense attacks toward it. */
export const fieldLength = (sport: SportConfig): number => sport.field.lengthYds + 2 * sport.field.endZoneYds;

/** Goal line the offense attacks. */
export const goalLineY = (sport: SportConfig): number => sport.field.endZoneYds + sport.field.lengthYds;

export const losYFromYardsToGoal = (sport: SportConfig, yardsToGoal: number): number =>
  goalLineY(sport) - yardsToGoal;

/** Lateral position of the ball (always the middle of the field in v1). */
export const ballX = (sport: SportConfig): number => sport.field.widthYds / 2;

/** −1 when `x` is left of the ball, +1 otherwise: the direction of that side's sideline. */
export const outsideSign = (sport: SportConfig, x: number): number => (x < ballX(sport) ? -1 : 1);
