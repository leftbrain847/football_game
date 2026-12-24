import type { SimEvent } from '../../../engine/src';
import type { NextFeature } from './types';

/** Ball carrier (lane BC): what turning it on hands the engine. */
export const NEXT_BC: NextFeature = {
  id: 'bc',
  title: 'Ball carrier',
  note: 'A glancing hit makes you stumble: push the stick the way the arrow points to stay up.',
  ready: true,
  layer: { next: { bc: { enabled: true } } },
};

/** The words that pop over your carrier's stumble. */
export const BC_WORDS = { start: 'Stumbling! Run with it', recover: 'Kept his feet!', fall: 'Tripped up' } as const;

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
