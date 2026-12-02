import { diskParams } from '../sim/diskParams';
import type { SteerCommand } from '../sim/steering';
import type { DefensePolicy } from './defensePolicy';

/** Placeholder until real coverage (milestones 2 and 4): every defender holds its formation spot. */
export const holdDefense: DefensePolicy = {
  commands(state, config) {
    const out: Record<string, SteerCommand> = {};
    for (const d of state.disks) {
      if (d.side !== 'defense') continue;
      const speed = diskParams(config, d).maxSpeed * config.defense.speedMultiplier;
      out[d.id] = { type: 'seek', point: d.home, speed, arrive: true };
    }
    return { commands: out, memory: state.defense };
  },
};
