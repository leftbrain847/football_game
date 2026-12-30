/**
 * The Controls sheet's rows for what Next gameplay adds on offense: the pump fake and looking a zone off, how a pass is
 * caught, and the runner's tricks (docs/hidden_parts.json: `pump-fake`, `look-off`, `air-catch`, `runner-tricks`,
 * `move-energy`). Only what is on in this snap is listed, and every number is read from its config, so the sheet can't
 * drift from the game. Pure: no DOM.
 */
import type { CatchCall, ResolvedConfig } from '../../../engine/src';
import { keyLabel, type HelpRow, type HelpSection } from '../help';
import { sideWords, type ControlsSide } from '../two_thumbs';
import { DEFAULT_MOVE_CONTROLS, type MoveControlsConfig } from '../moves';
import { DEFAULT_CATCH_PAD, type CatchPadConfig } from './ct_pad';

const ordinal = (n: number): string => ['1st', '2nd', '3rd', '4th'][n - 1] ?? `${n}th`;
const pct = (share: number): string => `${Math.round(share * 100)}%`;

export interface NextHelpOptions {
  touch: boolean;
  /** The two-speed stick is on: only then can he ease to a jog. */
  twoSpeed: boolean;
  side: ControlsSide;
  /** The d-pad fakes a throw here (not in a lesson, where it does nothing). */
  fakes: boolean;
}

/** `sections` (`controlsHelp`) with the rows for this snap's own config added. */
export function nextHelp(sections: readonly HelpSection[], config: Pick<ResolvedConfig, 'next' | 'moves'>, o: NextHelpOptions, cp: CatchPadConfig = DEFAULT_CATCH_PAD, mv: MoveControlsConfig = DEFAULT_MOVE_CONTROLS): HelpSection[] {
  const N = config.next, passing: HelpRow[] = [], running: HelpRow[] = [], out: HelpSection[] = [];
  const catchKeys = (call: CatchCall) => Object.entries(cp.keys).filter(([, c]) => c === call).map(([k]) => keyLabel(k)).join(' / ');
  const keyOf = (move: string) => Object.entries(mv.keys).filter(([, m]) => m.move === move).map(([k]) => keyLabel(k)).join(' / ');
  if (N.qb.enabled && o.fakes) passing.push({ action: 'Pump fake', how: `${o.touch ? 'Press' : 'Click'} the d-pad the way you want to fake while he has the ball. Zone defenders may step to it; men covering a receiver won’t. Each fake on a play fools fewer` });
  if (N.cv.enabled && N.cv.eyes.enabled) passing.push({ action: 'Look them off', how: sideWords(`${o.touch ? 'Run stick (bottom left)' : 'Drag the run stick'}: drift one way and zone defenders lean with you, then throw back the other way`, o.side) });
  const catching: HelpSection[] = N.ct.enabled ? [{
    title: 'While your pass is in the air',
    rows: [
      { action: 'Go up and get it', how: `${o.touch ? 'D-pad ↑' : catchKeys('high')}: the best way to win a ball with a man on him, but it slows his run the most` },
      { action: 'Secure it', how: `${o.touch ? 'D-pad ↓' : catchKeys('secure')}: fewer drops and harder to jar loose, for some of his speed` },
      { action: 'Catch it on the run', how: `${o.touch ? 'D-pad ← or →' : catchKeys('run')}: he never breaks stride, but loses more balls with a man on him` },
      { action: 'Do nothing', how: 'He picks for himself: the d-pad marks which' },
    ],
  }] : [];
  if (config.moves.enabled) {
    const M = config.moves.moves;
    running.push({ action: 'Energy for moves', how: `Each juke uses ${pct(M.juke.cost)}, a truck ${pct(M.truck.cost)}, and ${pct(config.moves.stamina.regenPerS)} comes back each second. Without enough left, a move fails more often` });
  }
  if (N.bc.enabled) {
    const { chain, reach } = N.bc;
    running.push({ action: 'Chain moves', how: `Go straight into another move as one ends, up to ${chain.maxLinks + 1} in a row, unless a man held him up. The ones after the first use ${chain.costFactor} times the energy` });
    if (o.touch && o.twoSpeed) running.push({ action: 'Freeze a man', how: 'Ease the stick inside its inner ring for a moment, then push out: a man standing in front of you may freeze' });
    running.push({ action: 'Save a stumble', how: `${o.touch ? 'Push the stick' : 'Steer'} the way the arrow by him points` });
    running.push({ action: 'Dive for the line', how: `${o.touch ? 'Flick ↑' : keyOf('truck')} with nobody square in front, close to the goal line${reach.sticks ? ` or, from ${ordinal(reach.sticksDown)} down on, the first down` : ''}. You are down where you land, and a hit on the way makes a fumble ${reach.fumbleFactor} times likelier` });
  }
  for (const s of sections) {
    const more = s.title === 'Passing' ? passing : s.title === 'With the ball' ? running : [];
    // The fakes go with the throws, ahead of what moves him and the camera.
    const at = s.title === 'Passing' ? s.rows.findIndex((r) => r.action === 'Throw it away') + 1 : s.rows.length;
    out.push(more.length ? { ...s, rows: [...s.rows.slice(0, at), ...more, ...s.rows.slice(at)] } : s);
    if (s.title === 'Passing') out.push(...catching);
  }
  return out;
}
