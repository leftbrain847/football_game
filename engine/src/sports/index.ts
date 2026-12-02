import type { SportConfig } from '../config/sport';
import { FOOTBALL } from './football';

export { FOOTBALL };

/** All selectable sports, keyed by id. */
export const SPORTS: Record<string, SportConfig> = {
  [FOOTBALL.id]: FOOTBALL,
};
