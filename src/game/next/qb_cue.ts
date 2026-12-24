/**
 * Showing the passer's body (engine `sim/next/qb_body.ts`; only while its feature is on for the snap): a ring at his feet
 * that comes up as they get set and turns as a rusher is about to hit him, and after a miss the reason in one line.
 */
import { qbFooting, qbHitShare, holder, type Platform, type PlayState, type ResolvedConfig, type SimEvent } from '../../../engine/src';
import type { CoachInput, CoachKey } from '../coach';

export interface QbCueConfig {
  /** Feet set: the ring's color; it brightens as they settle. */
  set: { color: string; opacity: number };
  /** About to be hit: from this much of a hit, this color. */
  hit: { from: number; color: string; opacity: number };
  /** The coach's notes that beat this one: the read was the mistake, not the feet. */
  readFirst: readonly CoachKey[];
  /** So does a drop, when the ball came down this close to the receiver (yards): that one was on his hands. */
  onHimYds: number;
  /** After a miss, what to fix (only the ways that pull a ball off line). */
  words: Partial<Record<Platform, string>>;
}

export const DEFAULT_QB_CUE: QbCueConfig = {
  set: { color: '#8dffb0', opacity: 0.75 },
  hit: { from: 0.35, color: '#ffb347', opacity: 0.95 },
  readFirst: ['picked', 'lateThrow', 'coverage'],
  onHimYds: 2,
  words: {
    run: 'Thrown on the run: set your feet first',
    across: 'Thrown across your body: turn or set first',
    backFoot: 'Off your back foot: step into it',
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

/**
 * How your missed throw left his hand, when that is worth fixing; null otherwise (a catch, feet set, the feature off).
 * `coach`: the coach's own note on the snap (src/game/coach.ts). A read that was wrong (picked, late, covered) speaks first,
 * and so does a drop of a ball that was on him; a wide one is still his feet, though the coach's fallback calls it a drop.
 */
export function qbBodyNote(events: readonly SimEvent[], coach?: CoachKey, facts: readonly CoachInput[] = [], c: QbCueConfig = DEFAULT_QB_CUE): { text: string; tone: 'bad' } | null {
  if (coach && c.readFirst.includes(coach)) return null;
  const off = facts.reduce<number | undefined>((o, f) => (f.kind === 'arrive' ? f.offYds : o), undefined);
  if (coach === 'dropped' && off !== undefined && off <= c.onHimYds) return null;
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
