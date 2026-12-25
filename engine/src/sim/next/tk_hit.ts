/**
 * Wrap or big hit (`config.next.tk.hit`, off with `config.next.tk.enabled`; lane TK). A tackler with a run at the carrier
 * may lower his shoulder instead of wrapping: it holds less often, badly so off a poor angle or against a heavier man,
 * and a whiff leaves him out of the play; when it lands the carrier stops where he is, with a real chance the ball
 * comes out. `power` (0–1) is how hard: his closing speed along the line between them, the two weights, his strength.
 */
import type { ResolvedConfig } from '../../config/game';
import { DECISIONS } from '../../config/learning';
import * as det from '../../math/det';
import { weightEdgeUnits } from '../body';
import { ratingDelta } from '../ratings';
import type { Stone } from '../state';
import type { TackleStyle } from '../yac';

const clamp01 = (x: number): number => Math.max(0, Math.min(1, x));

/** How hard this man would hit the carrier right now, 0–1. */
export function hitPower(tackler: Stone, carrier: Stone, config: ResolvedConfig): number {
  const H = config.next.tk.hit;
  const dx = carrier.pos.x - tackler.pos.x, dy = carrier.pos.y - tackler.pos.y, gap = det.hypot(dx, dy);
  if (gap === 0) return 0;
  // Closing speed along the line between them: head-on adds the two runs, a chase takes the carrier's away.
  const closing = ((tackler.vel.x - carrier.vel.x) * dx + (tackler.vel.y - carrier.vel.y) * dy) / gap;
  // His own run into it: a man standing still catches a runner, he doesn't hit him.
  const own = (tackler.vel.x * dx + tackler.vel.y * dy) / gap;
  if (own < H.ownYps) return 0;
  const run = clamp01((closing - H.fromYps) / (H.fullYps - H.fromYps));
  return run === 0 ? 0 : clamp01(run - H.perWeight * weightEdgeUnits(carrier, tackler, config) + H.perStrength * ratingDelta(tackler, 'strength', config.ratings));
}

/** How true he is to his target: 1 running straight at the carrier, 0 straight across, below 0 away. */
export function hitAim(tackler: Stone, carrier: Stone): number {
  const dx = carrier.pos.x - tackler.pos.x, dy = carrier.pos.y - tackler.pos.y;
  const gap = det.hypot(dx, dy), speed = det.hypot(tackler.vel.x, tackler.vel.y);
  return gap === 0 || speed === 0 ? 1 : (tackler.vel.x * dx + tackler.vel.y * dy) / (gap * speed);
}

/** The style odds (wrap, hit, dive) he'd call by himself, leaned toward the hit by how hard it would be (`lean`, on its log odds). */
export function hitLeanedOdds(odds: readonly number[], power: number, config: ResolvedConfig): number[] {
  const H = config.next.tk.hit, i = DECISIONS.tackle.indexOf('hit');
  const w = odds.map((o, k) => (k === i ? o * det.exp(H.lean * (power - H.evenPower)) : o));
  const sum = w.reduce((a, b) => a + b, 0);
  return w.map((x) => x / sum);
}

/** What he does with it at contact: a called hit with nothing behind it is a wrap. */
export const styleAtContact = (style: TackleStyle, power: number, config: ResolvedConfig): TackleStyle =>
  style === 'hit' && power < config.next.tk.hit.minPower ? 'wrap' : style;

/** A hit's chance against a wrap's: `chance` running straight at him, less `offLoss` × how far off line he is, less for a heavier carrier (he bounces off). */
export const hitChanceFactor = (tackler: Stone, carrier: Stone, config: ResolvedConfig): number => {
  const H = config.next.tk.hit;
  return Math.max(H.minChance, H.chance - H.offLoss * (1 - hitAim(tackler, carrier)) - H.bouncePerWeight * Math.max(0, weightEdgeUnits(carrier, tackler, config)));
};

/** The fumble chance's factor for a hit this hard. */
export const jarFactor = (power: number, config: ResolvedConfig): number => 1 + config.next.tk.hit.jar * power;
