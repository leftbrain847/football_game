import type { ResolvedConfig } from '../config/game';
import { findPath, pathFor } from '../routes/resolvePath';
import { isReceiver, type Stone, type PlayState } from './state';
import { engagementDiff, runPlayOf, startLine } from './trenches';
import { callChips, chipsOn } from './next/ol_chip';
import { snapFake, snapRun } from './run';
import { progressionOf } from './progression';
import { callReleases } from './release';
import { answerShow, firstSteps, holdKept } from './next/ps_line';
import { snapScreen } from './next/pb_screen';
import { snapShot } from './next/pb_shot';
import { snapWide } from './next/pb_wide';
import { optionCallOf, optionLine, snapOption } from './next/pb_option';
import { breaksOn, sharpRoute } from './next/mn_breaks';
import { fitDrop } from './next/qb_feet';

/**
 * Pre-snap → live. Every receiver starts its route from where it is now,
 * keeping its velocity when `motionCarriesMomentum` is on; the QB starts its
 * slide; the pocket timer starts (it is measured from `snapTimeMs`); the
 * line sets its protection against the rushers.
 */
export function snap(presnap: PlayState, config: ResolvedConfig): PlayState {
  const state = answerShow(presnap, config);
  const disks = state.disks.map((d): Stone => {
    if (d.side !== 'offense' || (d.role !== 'QB' && !isReceiver(d))) return d;
    const vel = config.sim.motionCarriesMomentum ? d.vel : { x: 0, y: 0 };
    const isQb = d.role === 'QB';
    const def = isQb
      ? findPath(config.qbSlides.entries, state.qb.slideId ?? config.qbSlides.defaultSlideId)
      : findPath(config.routes.entries, d.routeId ?? config.routes.defaultRouteId);
    const path = def ? pathFor(d, def, isQb ? 'slide' : 'route', 'live', state, config) : null;
    return { ...d, vel, path: isQb ? fitDrop(path, state, config) : path && breaksOn(config) ? sharpRoute(d, path, d.pos, state.spotX, config) : path };
  });
  const play = runPlayOf(state, config);
  const ran: PlayState = play && state.call.type === 'run' ? snapWide({ ...state, disks }, config) ?? snapRun({ ...state, disks }, play, state.call.dir, config) : optionCallOf(state) ? snapOption({ ...state, disks }, config, snapRun) : snapFake({ ...state, disks }, config);
  // Each receiver's release off the line (`routes.release`): before the QB reads the routes' timing.
  // (A screen's own paths go on last: sim/next/pb_screen.ts.)
  // A man kept in to block (`next.ps`) runs no route, whatever the play drew for him.
  const live = callReleases(holdKept(config.next.pb.enabled ? snapShot(snapScreen(ran, config), config) : ran), config);
  const qb = { ...live.qb, progression: progressionOf(live, config), read: 0, readSinceMs: null, pressuredSinceMs: null };
  const snapped = firstSteps({ ...live, qb, phase: 'live', snapTimeMs: state.timeMs, line: optionLine(live, config, startLine), events: [...state.events, { type: 'snap', timeMs: state.timeMs }] }, config);
  // A back or tight end may chip an edge on his way out (`next.ol.chip`).
  return chipsOn(config) ? callChips(snapped, config, (r, b) => engagementDiff(r, b, config)) : snapped;
}
