/**
 * Minds: any of the 22 men driven from outside the engine, many at once (docs/decisions/minds.md). A man is taken with a
 * `mind` input; from then on the engine decides nothing for him: with no order he stands. Everything he can do is what his
 * body could do already (the same runs, blocks, moves, throws and catches, on the same rolls); only who chooses changes.
 * With no `mind` input sent, nothing here runs and every play is exactly as it was.
 */
import type { MoveKind } from '../config/moves';
import type { CatchCall } from '../config/next/ct';
import type { DuRushMove } from '../config/next/du';
import type { ThrowStyle } from '../config/qb';
import type { Vec } from '../math/vec';
import type { ActivePath, HumanDefender } from './state';

/** Something he does once, now. One that isn't possible this tick does nothing (`openActs` lists the ones that are). */
export type MindAct =
  /** A defender in a block: work free. He may name a rush move, and the side (absent: a plain shed). */
  | { do: 'shed'; move?: DuRushMove; dir?: -1 | 1 }
  /** A blocker with a driven rusher on him: sit down against a bull rush (`next.du`; it costs him against the others). */
  | { do: 'sit' }
  /** Defender near the man with the ball (a runner, or the passer still holding it): leave his feet for him. */
  | { do: 'tackle' }
  /** …the plain dive, the one a person's action button makes (Learned Oklahoma's). The same as `tackle` with `next.du` off. */
  | { do: 'dive' }
  /** Defender near where a pass comes down: go up for it, or knock it away. */
  | { do: 'pick' }
  | { do: 'swat' }
  /** The receiver a pass is for: how he goes for it. */
  | { do: 'catch'; call: CatchCall }
  /** The man with the ball: a running move. */
  | { do: 'move'; move: MoveKind; dir?: -1 | 1 }
  /** The passer: throw to a man (led along the way he is going now) or to a spot on the field, yards. */
  | { do: 'throw'; to: string | Vec; style?: ThrowStyle; speedYdsPerS?: number }
  | { do: 'throwAway' }
  /** The passer: tuck it and run. */
  | { do: 'tuck' };

export type MindDoes = MindAct['do'];

/** A man's standing orders: they hold until the next `mind` input that names them. */
export interface MindOrder {
  /** Which way (x across, y downfield), and how fast: the length is the share of his top speed, up to 1. 0,0 = stop. In a block: the way he works it. */
  go: Vec;
  /** Offense without the ball: block whoever he meets (`true`), only this man (his id), or nobody (`false`: hands off, and lets go). */
  block: boolean | string;
}

/** The `mind` input: takes the man (if he isn't taken yet) and changes what it names; what it leaves out stands. */
export interface MindInput { type: 'mind'; id: string; go?: Vec; block?: boolean | string; act?: MindAct }
/** The `mindOff` input: gives the man back to the engine. */
export interface MindOffInput { type: 'mindOff'; id: string }

/** What the play keeps for a driven man. Plain JSON. */
export interface MindState extends MindOrder {
  /** A defender's own hands: the same record a person's defender has (his jump, his launch, his rush moves and their wait). */
  hand?: HumanDefender;
  /** The path the play drew for him (route, drop or run), which he is free to ignore; given back with him. Absent: none. */
  path?: ActivePath;
}
