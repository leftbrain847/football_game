/**
 * Quick formations for the designer, each legal under the standard rules (held by a test) and each a starting point to
 * drag from: the swinging gate (the center over the ball, the rest of the line split out to one side with the ends),
 * tackles wide (both tackles split out, the guards and center holding the middle), tackle eligible (the right tackle
 * reports and runs a route; a sixth lineman wearing 68 plays tight end so five numbered linemen stay on the line),
 * empty (nobody behind the QB) and a direct snap (the QB split out wide, the back takes the snap). Pure.
 */
import type { DesignLineman, PlayDesign } from './design';
import { RUN_LIBRARY } from './program';

export interface DesignPreset {
  id: string;
  label: string;
  /** What it is, in a sentence. */
  help: string;
  apply: (d: PlayDesign) => PlayDesign;
}

const L = (x: number, y = 0, extra: Partial<DesignLineman> = {}): DesignLineman => ({ at: { x, y }, route: null, ...extra });
const directRun = (): string => RUN_LIBRARY.find((r) => r.directSnap)?.id ?? 'directPower';

interface Spot { role: PlayDesign['men'][number]['role']; x: number; y: number; /** His library route on a pass (none: he blocks; a covered man never has one). */ route?: string }

/** Put the five others where `spots` says, each with his spot's library route on a pass and none on a run. */
function placeMen(d: PlayDesign, spots: Spot[]): PlayDesign['men'] {
  return spots.map((s, i) => ({ ...d.men[i]!, role: s.role, at: { x: s.x, y: s.y }, route: d.kind === 'pass' && s.route ? { kind: 'library', id: s.route } : null }));
}

export const DESIGN_PRESETS: readonly DesignPreset[] = [
  {
    id: 'standard', label: 'Standard line', help: 'The engine\'s own formation: five linemen side by side, everyone blocking.',
    apply: (d) => { const { line: _line, ...rest } = d; return { ...rest, unbalanced: 0 }; },
  },
  {
    id: 'swingingGate', label: 'Swinging gate', help: 'The center over the ball with the QB; the other four linemen and a tight end split out right, a receiver alone on the left end.',
    apply: (d) => ({
      ...d, unbalanced: 0, qb: { x: 0, y: -5 },
      line: [L(12), L(13.6), L(0), L(15.2), L(16.8)],
      men: placeMen(d, [{ role: 'WR', x: -20, y: 0, route: 'go' }, { role: 'WR', x: 22, y: -1, route: 'hitch' }, { role: 'TE', x: 18.4, y: 0, route: 'out' }, { role: 'WR', x: -12, y: -1, route: 'slant' }, { role: 'RB', x: 2, y: -5, route: 'flat' }]),
      run: { ...d.run, carrier: 4, path: null },
    }),
  },
  {
    id: 'tacklesWide', label: 'Tackles wide', help: 'Both tackles split out ten yards; the guards and center hold the middle with a tight end beside them.',
    apply: (d) => ({
      ...d, unbalanced: 0,
      line: [L(-10), L(-1.6), L(0), L(1.6), L(10)],
      men: placeMen(d, [{ role: 'WR', x: -18, y: -1, route: 'slant' }, { role: 'WR', x: 22, y: 0, route: 'go' }, { role: 'TE', x: -3.2, y: 0 }, { role: 'WR', x: 15, y: -1, route: 'hitch' }, { role: 'RB', x: 2, y: -5, route: 'flat' }]),
      run: { ...d.run, carrier: 4, path: null },
    }),
  },
  {
    id: 'tackleEligible', label: 'Tackle eligible', help: 'The right tackle reports eligible and runs a flat from the end of the line; a sixth lineman (68) plays tight end on the left.',
    apply: (d) => ({
      ...d, unbalanced: 0,
      line: [L(-3.2), L(-1.6), L(0), L(1.6), L(3.2, 0, { reported: true, route: d.kind === 'pass' ? { kind: 'library', id: 'flat' } : null })],
      men: placeMen(d, [{ role: 'WR', x: -22, y: 0, route: 'go' }, { role: 'WR', x: 22, y: -1, route: 'hitch' }, { role: 'TE', x: -5, y: 0 }, { role: 'WR', x: 12, y: -1, route: 'curl' }, { role: 'RB', x: 2, y: -5, route: 'in' }]).map((m, i) => (i === 2 ? { ...m, number: 68 } : m)),
      run: { ...d.run, carrier: 4, path: null },
    }),
  },
  {
    id: 'empty', label: 'Empty', help: 'Nobody behind the QB: two ends on the line, three more spread a yard off it.',
    apply: (d) => ({
      ...d, unbalanced: 0, kind: 'pass',
      line: [L(-3.2), L(-1.6), L(0), L(1.6), L(3.2)],
      men: placeMen({ ...d, kind: 'pass' }, [{ role: 'WR', x: -22, y: 0, route: 'go' }, { role: 'WR', x: 22, y: 0, route: 'go' }, { role: 'TE', x: 8, y: -1, route: 'seam' }, { role: 'WR', x: -10, y: -1, route: 'slant' }, { role: 'RB', x: 14, y: -1, route: 'hitch' }]),
    }),
  },
  {
    id: 'directSnap', label: 'Direct snap', help: 'The QB split out wide; the snap goes straight to the back, who runs it.',
    apply: (d) => ({
      ...d, unbalanced: 0, kind: 'run', qb: { x: 16, y: -1 },
      line: [L(-3.2), L(-1.6), L(0), L(1.6), L(3.2)],
      men: placeMen({ ...d, kind: 'run' }, [{ role: 'WR', x: -20, y: 0 }, { role: 'WR', x: 22, y: -1 }, { role: 'TE', x: 5.1, y: 0 }, { role: 'WR', x: -8, y: -2 }, { role: 'RB', x: 0, y: -5 }]),
      run: { scheme: directRun(), dir: 1, carrier: 4, path: null },
    }),
  },
];
