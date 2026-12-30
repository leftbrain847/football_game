import type { SimEvent } from '../../../engine/src';
import type { NextFeature } from './types';

/** Ball carrier (lane BC): what turning it on hands the engine. */
export const NEXT_BC: NextFeature = {
  id: 'bc',
  title: 'Ball carrier',
  note: 'Stumbles you can save: push the stick the way the arrow points. Moves flow into each other, and each works as well the tenth time as the first, as long as you have the energy. Ease the stick, then push out, to freeze a man. Near the goal line, or the sticks from third down, ↑ dives for it.',
  ready: true,
  layer: { next: { bc: { enabled: true } } },
};

/** Where there are no downs (lessons, Oklahoma Run) there is no line to gain to dive for. */
export const BC_NO_DOWNS: NextFeature['layer'] = { next: { bc: { reach: { sticks: false } } } };

/** The words that pop over your carrier's stumble. */
export const BC_WORDS = { start: 'Stumbling! Run with it', recover: 'Kept his feet!', fall: 'Tripped up', froze: 'Froze him!', chain: '×{n}', reach: 'Reach' } as const;

/** A won move's word with its place in a chain: "Spun free! ×2". The word alone for a first move, or one that didn't win. */
export function chainWord(events: readonly SimEvent[], carrierId: string | null, said: { text: string; tone: 'good' | 'bad' } | null): typeof said {
  const m = events.find((e) => e.type === 'move' && e.carrierId === carrierId && e.outcome === 'beat' && (e.chain ?? 0) > 0);
  return said?.tone === 'good' && m?.type === 'move' ? { ...said, text: `${said.text} ${BC_WORDS.chain.replace('{n}', String((m.chain ?? 0) + 1))}` } : said;
}

/** The word when your change of pace froze a man; one that didn't says nothing. */
export const freezeCallout = (events: readonly SimEvent[], carrierId: string | null): { text: string; tone: 'good' } | null =>
  events.some((e) => e.type === 'hesitate' && e.froze && e.carrierId === carrierId) ? { text: BC_WORDS.froze, tone: 'good' } : null;

/** The word for this tick's stumble by your carrier; the last thing that happened wins. */
export function stumbleCallout(events: readonly SimEvent[], carrierId: string | null): { text: string; tone: 'good' | 'bad' } | null {
  let said: { text: string; tone: 'good' | 'bad' } | null = null;
  for (const e of events) if (e.type === 'stumble' && e.carrierId === carrierId) said = { text: BC_WORDS[e.phase], tone: e.phase === 'recover' ? 'good' : 'bad' };
  return said;
}

/** How the balance gauge looks: px, and its color from nearly down to nearly saved. */
export interface GaugeLook { runnerPx: number; stickGapPx: number; widthPx: number; arrowPx: number; back: string; low: string; mid: string; high: string; lowAt: number; highAt: number }
export const BC_GAUGE: GaugeLook = { runnerPx: 26, stickGapPx: 9, widthPx: 5, arrowPx: 13, back: 'rgba(12,16,24,0.55)', low: '#ff6b57', mid: '#ffb347', high: '#8fe388', lowAt: 0.35, highAt: 0.7 };

/** Half the arc's angle for this balance: nothing at 0, all the way round at 1. */
export const gaugeSpan = (balance: number): number => Math.PI * Math.max(0, Math.min(1, balance));
export const gaugeColor = (balance: number, look: GaugeLook = BC_GAUGE): string => (balance < look.lowAt ? look.low : balance < look.highAt ? look.mid : look.high);
