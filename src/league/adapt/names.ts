/** Names for plays a staff invents: two words, seeded, never repeated in a league. Plain words, no real playbooks. */
import type { Rand } from '../../teams';

const FIRST = ['Red', 'Blue', 'Gold', 'Black', 'White', 'Green', 'Silver', 'Iron', 'Storm', 'River', 'Harbor', 'Canyon', 'Prairie', 'Granite', 'Copper', 'Maple', 'Cedar', 'Thunder', 'Comet', 'Rocket', 'Lantern', 'Anchor', 'Falcon', 'Badger', 'Bison', 'Otter', 'Raven', 'Viper', 'Hornet', 'Mustang', 'Trident', 'Arrow', 'Hammer', 'Saddle', 'Pepper', 'Cobalt', 'Ember', 'Frost', 'Summit', 'Delta'];
const SECOND = ['Cross', 'Sail', 'Flood', 'Sting', 'Wheel', 'Switch', 'Spike', 'Hook', 'Lift', 'Trap', 'Wham', 'Sprint', 'Dagger', 'Shallow', 'Choice', 'Stack', 'Bunch', 'Split', 'Rail', 'Pivot', 'Seam', 'Bend', 'Snag', 'Hinge', 'Weave', 'Fork', 'Lane', 'Kick', 'Scoop', 'Blast', 'Drift', 'Sweep', 'Slice', 'Lever', 'Ladder', 'Rope', 'Gate', 'Pinch', 'Spin', 'Wedge'];

export function playName(rand: Rand, taken: ReadonlySet<string>): string {
  for (let i = 0; i < 40; i++) {
    const n = `${FIRST[Math.floor(rand() * FIRST.length)]} ${SECOND[Math.floor(rand() * SECOND.length)]}`;
    if (!taken.has(n)) return n;
  }
  let k = 2;
  const base = `${FIRST[Math.floor(rand() * FIRST.length)]} ${SECOND[Math.floor(rand() * SECOND.length)]}`;
  while (taken.has(`${base} ${k}`)) k++;
  return `${base} ${k}`;
}
