import type { SimEvent } from '../../../engine/src';
import type { NextFeature } from './types';

/** Ball carrier (lane BC): what turning it on hands the engine. */
export const NEXT_BC: NextFeature = {
  id: 'bc',
  title: 'Ball carrier',
  note: 'A glancing hit makes you stumble: hold the stick the way you are falling to stay up.',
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
