import type { MoveKind } from '../config/moves';
import type { CatchCall } from '../config/next/ct';
import type { DefMove } from '../config/next/du';
import type { ThrowStyle } from '../config/qb';
import type { MindInput, MindOffInput } from './minds';
import type { LineCallInput } from './next/ps_line';

/**
 * Events fed to `step`. Pre-snap: routes, motions, slide, `snap`. Live:
 * `throw` / `throwAway` (only while the QB holds the ball); `steer` and `lateral` (any time;
 * they apply once someone is carrying the ball after a catch). `tick` is a no-op
 * (every call advances time anyway). Anything else is ignored.
 */
export type PlayerInput =
  | { type: 'tick' }
  /**
   * Throw to a receiver, led to where his route takes him. `speedYdsPerS`: the person's own ball speed in yards a second
   * (1 mph = 1760/3600 yd/s), held to his arm (`qb.inputSpeed`); absent (or not above 0), the engine's own speed for
   * the style.
   */
  | { type: 'throw'; receiverId: string; style?: ThrowStyle; speedYdsPerS?: number }
  /** Throw to a spot on the field (yards); whoever gets there plays it. `speedYdsPerS` as on `throw`. */
  | { type: 'throwAt'; x: number; y: number; style?: ThrowStyle; speedYdsPerS?: number }
  | { type: 'throwAway' }
  /** A pump fake at a spot on the field (yards), the ball kept (`next.qb`, off by default; sim/next/qb_pump.ts). */
  | { type: 'pumpFake'; x: number; y: number }
  /** The QB tucks it and runs (while he holds the ball on a pass, before he's thrown): from then on he's the carrier. */
  | { type: 'scramble' }
  /**
   * The person moves his QB in the pocket while he holds the ball on a pass (sim/pocket.ts, `qb.pocket`): x across, y
   * downfield, length up to 1 = a share of his pocket speed; 0,0 = set his feet. He can still throw; across the line he's a runner.
   */
  | { type: 'qbMove'; x: number; y: number }
  /** Steer the ball carrier after the catch: a direction (x across, y downfield); 0,0 = straight upfield. */
  | { type: 'steer'; x: number; y: number }
  /** A pass is in the air: how your receiver goes for it (`next.ct`; ignored while that is off). The last one in time stands. */
  | { type: 'catchCall'; call: CatchCall }
  /** After a catch: toss it to a teammate level with or behind the carrier (never forward). */
  | { type: 'lateral'; receiverId: string }
  /** The ball carrier makes a move (`config.moves`); `dir` −1 / +1: a juke to his left / right, a stiff-arm with that arm, a spin that way. */
  | { type: 'move'; move: MoveKind; dir?: -1 | 1 }
  /** The person's carrier runs at this share of his speed (0–1; 1 = full) until the next one (`moves.pace`). */
  | { type: 'pace'; share: number }
  | { type: 'setRoute'; diskId: string; routeId: string | null }
  | { type: 'setMotion'; diskId: string; motionId: string | null }
  | { type: 'setQbSlide'; slideId: string | null }
  /** Call a play from the playbook (`plays.entries`): sets the routes, the QB's drop, or the run, all at once. `carrierId`: see `setRun`. */
  | { type: 'callPlay'; playId: string; carrierId?: string }
  /** Call a designed run from `run.plays` (`null` = back to a pass); `dir` +1 runs to the right, −1 to the left (default +1). `carrierId`: the man to carry it (his role must be in `run.carrierRoles`). Mesh limit: mesh plays (insideZone etc.) never hand to a WR/TE on the line (past `meshReachYds`, 3), so the QB keeps it; only a direct snap (`directPower`) and a QB carrier work (`iso` meshes with a back). */
  | { type: 'setRun'; runId: string | null; dir?: 1 | -1; carrierId?: string }
  | { type: 'snap' }
  /** Defense: the person takes this defender (`null` = none); any time, e.g. switching to the man nearest the ball. */
  | { type: 'controlDefender'; defenderId: string | null }
  /** Defense: steer the controlled defender (x across, y downfield, the offense's frame); 0,0 = let go (the AI plays his assignment). */
  | { type: 'defSteer'; x: number; y: number }
  /** Defense: the context action (play the ball in the air, dive at the carrier, or a rush move while blocked); see `defenderAction`. */
  | { type: 'defAction' }
  /** Before the snap, with `next.ps` on: a protection, the Mike or a defensive shift (sim/next/ps_line.ts). */
  | LineCallInput
  /** Defense, `next.du` only (else ignored): a chosen move by the controlled defender; `dir` −1 / +1 = to the field's left / right (absent: he picks). See `sim/next/du_rush.ts`. */
  | { type: 'defMove'; move: DefMove; dir?: -1 | 1 };

/**
 * What `step` takes: a person's inputs, and orders for men driven from outside (sim/minds.ts: any man, either side, many
 * at once, any time). Kept apart from `PlayerInput` so the play log's format and everything that reads it stay as they are.
 */
export type StepInput = PlayerInput | MindInput | MindOffInput;
