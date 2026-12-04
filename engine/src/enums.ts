import { COVERAGE_TYPES } from './config/defense';
import { DEFENSE_ROLES, OFFENSE_ROLES, RECEIVER_ROLES } from './config/disk';
import { AFTER_CATCH, PATH_ENDS } from './config/path';
import { CONCEPT_DEPTHS } from './config/playbook';
import { QB_VALUE_MODELS } from './config/qb';
import { WINNER_RULES } from './config/resolution';
import { CONVERSION_MODES } from './config/sport';
import { TRY_MODES } from './config/specialTeams';
import { CARRIER_CONTROLS } from './config/yac';
import { AFTER_CATCH_POLICIES, DEFENSE_POLICIES, QB_POLICIES } from './policies/registry';

/**
 * Allowed values for string fields, keyed by dotted config path (`*` matches
 * any key or array index). Lets a settings form render selects without a
 * separate schema.
 */
export const CONFIG_ENUMS: Record<string, readonly string[]> = {
  'qb.policy': Object.keys(QB_POLICIES),
  'defense.policy': Object.keys(DEFENSE_POLICIES),
  'yac.policy': Object.keys(AFTER_CATCH_POLICIES),
  'yac.carrier.control': CARRIER_CONTROLS,
  'qb.valueModel': QB_VALUE_MODELS,
  'defense.coverage': COVERAGE_TYPES,
  'resolution.winner': WINNER_RULES,
  'sport.conversion.mode': CONVERSION_MODES,
  'specialTeams.tries.mode': TRY_MODES,
  'formation.receiverRoles.*': RECEIVER_ROLES,
  'defense.rush.roles.*': DEFENSE_ROLES,
  'line.protectors.*': OFFENSE_ROLES,
  'routes.entries.*.end': PATH_ENDS,
  'routes.entries.*.afterCatch': AFTER_CATCH,
  'playbook.concepts.*.depth': CONCEPT_DEPTHS,
  'motions.entries.*.end': PATH_ENDS,
  'qbSlides.entries.*.end': PATH_ENDS,
};
