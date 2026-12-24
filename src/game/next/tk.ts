import type { PlayState } from '../../../engine/src';
import type { NextFeature } from './types';

/** Tackling (lane TK): what turning it on hands the engine. */
export const NEXT_TK: NextFeature = {
  id: 'tk',
  title: 'Tackling',
  note: 'A man who wraps you up gets dragged until help comes: truck, stiff-arm or spin to fight out. Big hits stop you cold, jar the ball or whiff. Grabbed in the pocket, you have a moment to throw it.',
  ready: true,
  layer: { next: { tk: { enabled: true } } },
};

/** The words tackling pops over the play. Few on purpose: a wrap happens on two plays in five, so its hint stops once you know it. */
export const TK_WORDS = {
  held: 'Wrapped up! Truck or spin',
  grabbed: 'Grabbed! Throw it',
  free: 'Broke free!',
  hit: 'Big hit!',
  strip: 'Ball\u2019s out!',
  /** The two hints show this many times a game each. */
  hints: 2,
  /** A hit is worth a word from this power (0\u20131). */
  hitFrom: 0.75,
} as const;

/** How often each hint has shown this game. */
export interface TkTold { held: number; grabbed: number }

/** What to say about this tick's tackling: `yours` = your ball, `defending` = you play the defense (neither: watching); `canFight`: he has a move left to fight out of a wrap with. */
export function tkCallout(prev: Pick<PlayState, 'yac' | 'grasp'>, now: Pick<PlayState, 'yac' | 'grasp' | 'phase' | 'events'>, who: { yours: boolean; defending: boolean }, told: TkTold, canFight = true): { text: string; tone: 'good' | 'bad'; hint?: keyof TkTold } | null {
  const mine = (forOffense: boolean): 'good' | 'bad' => (who.defending !== forOffense ? 'good' : 'bad');
  const hit = now.events.find((e) => (e.type === 'tackle' || e.type === 'fumble') && e.hit !== undefined && e.hit >= TK_WORDS.hitFrom);
  const out = now.events.find((e) => e.type === 'fumble'), sacked = now.events.find((e) => e.type === 'sack');
  // Good news for whoever came up with it.
  if (out?.type === 'fumble' && sacked?.type === 'sack') return { text: TK_WORDS.strip, tone: mine(out.recoveredById === sacked.qbId) };
  if (hit) return { text: TK_WORDS.hit, tone: mine(false) };
  const had = prev.yac?.grip ?? prev.grasp, has = now.yac?.grip ?? now.grasp;
  if (had && !has && now.phase === 'live' && now.events.some((e) => e.type === 'brokenTackle' || e.type === 'shakeOff')) return { text: TK_WORDS.free, tone: mine(true) };
  if (!who.yours || had || !has) return null;
  const hint = now.grasp ? 'grabbed' : 'held';
  return told[hint] < TK_WORDS.hints && (hint === 'grabbed' || canFight) ? { text: TK_WORDS[hint], tone: 'bad', hint } : null;
}
