/**
 * Showing the passer's body (engine `sim/next/qb_body.ts`; only while its feature is on for the snap): a ring at his feet
 * that comes up as they get set and turns as a rusher is about to hit him, and after a miss the reason in one line.
 */
import { qbFooting, qbHitShare, holder, type Platform, type PlayState, type ResolvedConfig, type SimEvent } from '../../../engine/src';

export interface QbCueConfig {
  /** Feet set: the ring's color; it brightens as they settle. */
  set: { color: string; opacity: number };
  /** About to be hit: from this much of a hit, this color. */
  hit: { from: number; color: string; opacity: number };
  /** After a miss, why (only the ways that pull a ball off line). */
  words: Partial<Record<Platform, string>>;
}

export const DEFAULT_QB_CUE: QbCueConfig = {
  set: { color: '#8dffb0', opacity: 0.75 },
  hit: { from: 0.35, color: '#ffb347', opacity: 0.95 },
  words: {
    run: 'On the run: it drifted with you. Set your feet',
    across: 'Across your body: it died short',
    backFoot: 'Off your back foot: it sailed',
    hit: 'Hit as you threw: let it go sooner',
  },
};

/** The ring at the passer's feet now, in the shape the field draws a cue; null when there is nothing to say. */
export function qbBodyCue(state: PlayState, config: ResolvedConfig, c: QbCueConfig = DEFAULT_QB_CUE): { defenderId: string; share: number; color: string; opacity: number } | null {
  if (!config.next.qb.enabled || state.phase !== 'live' || state.call.type !== 'pass' || state.yac) return null;
  const qb = holder(state);
  if (!qb) return null;
  const hit = qbHitShare(state, qb, config.qb.releaseMs, config);
  if (hit >= c.hit.from) return { defenderId: qb.id, share: hit, color: c.hit.color, opacity: c.hit.opacity };
  const set = qbFooting(state, qb, config);
  return set > 0 ? { defenderId: qb.id, share: set, color: c.set.color, opacity: c.set.opacity } : null;
}

/** Why your throw missed, when his body is why it could; null otherwise (a catch, feet set, the feature off). */
export function qbBodyNote(events: readonly SimEvent[], c: QbCueConfig = DEFAULT_QB_CUE): { text: string; tone: 'bad' } | null {
  let thrown: Extract<SimEvent, { type: 'throw' }> | null = null;
  let missed = false;
  for (const e of events) {
    if (e.type === 'throw') { thrown = e; missed = false; }
    else if (thrown && (e.type === 'incomplete' || e.type === 'interception')) missed = true;
    else if (e.type === 'catch' || e.type === 'move') return null;
  }
  const text = missed && thrown?.platform ? c.words[thrown.platform] : undefined;
  return text ? { text, tone: 'bad' } : null;
}
