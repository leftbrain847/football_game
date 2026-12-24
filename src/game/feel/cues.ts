/**
 * Game-day sound cues (pure): which samples a tick of the sim plays, how loud and when. They stand in for the plain
 * tones of `../sound.ts` while Game-day sound is on; the throw's whoosh and the notes for a big gain and a touchdown
 * stay, as they are the game's own voice.
 */
import type { SimEvent } from '../../../engine/src';
import { cuesFor, DEFAULT_SOUND, type Cue, type CueContext, type SoundConfig } from '../sound';
import type { Hit } from './hits';
import type { SampleId } from './synth';

export interface SampleCue {
  kind: 'sample';
  id: SampleId;
  gain: number;
  delayMs: number;
  /** Where on the field it happens: heard from that side of the screen. None: from the middle. */
  at?: { x: number; y: number };
  /** Part of the cadence: cut off if the ball is snapped first. */
  cadence?: true;
}

export interface FeelCueConfig {
  /** A hit's pads: `mid` from this strength, `big` from this one; how loud a touch and the hardest hit are. */
  midFrom: number;
  bigFrom: number;
  softGain: number;
  hardGain: number;
  /** At most this many collisions sound in one tick (the loudest; the lines meet all at once). */
  padsPerTick: number;
  /** The tackled man lands this long after the hit, this loud. */
  landMs: number;
  land: number;
  /** The whistle comes this long after the ball is down. */
  whistleMs: number;
  whistle: number;
  slap: number;
  hut: number;
  boot: number;
  /** The cadence: its words, when each comes after the offense is set, how loud. */
  cadence: readonly { word: 'down' | 'set'; atMs: number }[];
  /** A play changed at the line: he calls it off, then sets them again. */
  audible: readonly { word: 'kill' | 'set'; atMs: number }[];
  /** The same play lined up again there (flipped, another man carrying it): he only sets them again. */
  again: readonly { word: 'set'; atMs: number }[];
  cadenceGain: number;
}

export const DEFAULT_FEEL_CUES: FeelCueConfig = {
  midFrom: 0.3,
  bigFrom: 0.62,
  softGain: 0.16,
  hardGain: 0.95,
  padsPerTick: 3,
  landMs: 170,
  land: 0.4,
  whistleMs: 260,
  whistle: 0.1,
  slap: 0.4,
  hut: 0.32,
  boot: 0.6,
  cadence: [{ word: 'down', atMs: 450 }, { word: 'set', atMs: 1150 }],
  audible: [{ word: 'kill', atMs: 60 }, { word: 'set', atMs: 1100 }],
  again: [{ word: 'set', atMs: 500 }],
  cadenceGain: 0.26,
};

/** The pads for a hit: which size, and which of its two takes (they alternate with the tick, so none repeats at once). */
export function padsFor(strength: number, take: number, c: FeelCueConfig = DEFAULT_FEEL_CUES): SampleId {
  const n = take % 2 === 0 ? 1 : 2;
  return strength >= c.bigFrom ? `padsBig${n}` : strength >= c.midFrom ? `padsMid${n}` : `padsLight${n}`;
}

/** What one tick sounds like: samples, and the cues kept from the plain set. */
export function gameDayCues(events: readonly SimEvent[], hits: readonly Hit[], tick: number, ctx: CueContext, c: FeelCueConfig = DEFAULT_FEEL_CUES, plain: SoundConfig = DEFAULT_SOUND, whereIs: (id: string) => Hit['at'] = () => undefined): { samples: SampleCue[]; kept: Cue[] } {
  const g = ctx.yours ? 1 : plain.theirGain;
  const samples: SampleCue[] = [];
  const add = (id: SampleId, gain: number, delayMs = 0, at?: Hit['at']): void => { samples.push({ kind: 'sample', id, gain: gain * g, delayMs, ...(at ? { at } : {}) }); };
  const down = hits.find((h) => h.kind === 'tackle' || h.kind === 'sack')?.at;
  [...hits].sort((a, b) => b.strength - a.strength).slice(0, c.padsPerTick).forEach((h, i) => add(padsFor(h.strength, tick + i, c), c.softGain + (c.hardGain - c.softGain) * h.strength, i * 14, h.at));
  for (const e of events) {
    switch (e.type) {
      case 'snap': add('hut', c.hut); add('slap', c.slap * 0.4, 60); break;
      case 'handoff': add('slap', c.slap * 0.35); break;
      case 'catch': case 'interception': add('slap', c.slap); break;
      case 'tackle': add('turf', c.land, c.landMs, down ?? whereIs(e.carrierId)); break;
      case 'sack': add('turf', c.land, c.landMs, down); break;
      case 'dive': if (!e.made) add('turf', c.land, c.landMs); break;
      // Off balance (`engine/src/sim/next/bc_stumble.ts`): a hand down as he fights for his feet. If he falls, the tackle in the same tick is heard.
      case 'stumble': if (e.phase === 'start') add('turf', c.land * 0.4, c.landMs, whereIs(e.carrierId)); break;
      case 'incomplete': add('turf', c.land * 0.6, c.landMs); break;
      case 'ball_down': add('whistle', c.whistle, c.whistleMs); break;
      default: break;
    }
  }
  const kept = cuesFor(events.filter((e) => e.type === 'throw' || e.type === 'lateral' || e.type === 'touchdown' || e.type === 'ball_down'), ctx, plain).filter((x) => x.kind !== 'swell');
  return { samples, kept };
}

/** The quarterback's words once the offense is set, or once it was lined up again at the line: another play, or the same one. */
export const cadenceCues = (yours: boolean, how: 'first' | 'changed' | 'again' = 'first', c: FeelCueConfig = DEFAULT_FEEL_CUES, plain: SoundConfig = DEFAULT_SOUND): SampleCue[] =>
  ({ first: c.cadence, changed: c.audible, again: c.again }[how]).map((w) => ({ kind: 'sample', id: w.word, gain: c.cadenceGain * (yours ? 1 : plain.theirGain), delayMs: w.atMs, cadence: true }));
