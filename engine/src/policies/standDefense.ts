import type { SteerCommand } from '../sim/steering';
import type { DefensePolicy } from './defensePolicy';

/** Every defender stands where he is: for drills where nobody has a job yet, and a man let go simply stops. */
export const standDefense: DefensePolicy = {
  commands(state) {
    const out: Record<string, SteerCommand> = {};
    for (const d of state.disks) if (d.side === 'defense') out[d.id] = { type: 'seek', point: d.pos, speed: 0, arrive: true };
    return { commands: out, memory: state.defense };
  },
};
