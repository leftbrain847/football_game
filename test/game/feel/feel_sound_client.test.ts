import { describe, expect, it } from 'vitest';
import { DEFAULT_SOUND } from '../../../src/game/sound';
import { SAMPLE_IDS } from '../../../src/game/feel/synth';
import type { CrowdScene } from '../../../src/game/feel/crowd';
import { FeelSound } from '../../../src/client/game/feel_sound';
import type { Sound } from '../../../src/client/game/audio';

/** A stand-in audio context that writes down what is started and stopped. */
function rig() {
  const log: { loop: boolean; at: number; stopped: boolean }[] = [];
  const beds: boolean[] = [];
  const param = () => ({ value: 0, setTargetAtTime: () => {} });
  const node = () => ({ gain: param(), pan: param(), threshold: param(), ratio: param(), attack: param(), release: param(), connect: (n: unknown) => n, disconnect: () => {} });
  const ctx = {
    currentTime: 0,
    createGain: node, createStereoPanner: node, createDynamicsCompressor: node,
    createBuffer: (_c: number, n: number, rate: number) => ({ duration: n / rate, getChannelData: () => new Float32Array(n) }),
    createBufferSource: () => {
      const e = { loop: false, at: 0, stopped: false };
      return { ...node(), playbackRate: param(), set loop(v: boolean) { e.loop = v; }, start: (at: number) => { e.at = at; log.push(e); }, stop: () => { e.stopped = true; } };
    },
  };
  let muted = false;
  const sound = { outlet: () => (muted ? null : { ctx, node: node() }), setBed: (on: boolean) => beds.push(on), play: () => {} } as unknown as Sound;
  return { log, beds, mute: (m: boolean) => (muted = m), feel: new FeelSound(sound, DEFAULT_SOUND) };
}
const scene = (o: Partial<CrowdScene> = {}): CrowdScene => ({ atTheLine: false, live: false, homeBall: true, situation: { down: 1, distance: 10, yardsToGoal: 75 }, lead: 0, secondsLeft: null, airYds: null, runYds: null, ...o });
const ready = () => {
  const r = rig();
  for (let i = 0; i < SAMPLE_IDS.length + 1; i++) r.feel.frame(16, scene(), null, true);
  return { ...r, words: () => r.log.filter((x) => !x.loop) };
};

describe('game-day sound, the player', () => {
  it('makes its samples between plays, never during one', () => {
    const r = rig();
    for (let i = 0; i < 40; i++) r.feel.frame(16, scene({ live: true, atTheLine: true }), 1, true);
    expect(r.log).toEqual([]);
  });
  it('the crowd is three loops, left and right, started once; the plain bed is off', () => {
    const r = ready();
    expect(r.log.filter((x) => x.loop)).toHaveLength(6);
    r.feel.frame(16, scene(), null, true);
    expect(r.log.filter((x) => x.loop)).toHaveLength(6);
    expect(r.beds.at(-1)).toBe(false);
  });
  it('one cadence a snap: an audible cuts the old one, leaving the line cuts it short', () => {
    const r = ready();
    const line = scene({ atTheLine: true });
    r.feel.frame(16, line, 'a', true);
    r.feel.frame(16, line, 'a', true);
    expect(r.words()).toHaveLength(2);
    r.feel.frame(16, line, 'b', true);
    expect(r.words().map((x) => x.stopped)).toEqual([true, true, false, false]);
    r.feel.frame(16, scene(), 'b', true);
    expect(r.words().every((x) => x.stopped)).toBe(true);
  });
  it('the chant starts on its first beat, plays once at a time, and is gone a moment after the snap', () => {
    const r = ready(), third = { homeBall: false, situation: { down: 3, distance: 4, yardsToGoal: 40 }, atTheLine: true };
    const chants = () => r.log.filter((x) => x.loop).slice(6);
    for (let i = 0; i < 10; i++) r.feel.frame(16, scene(third), 'a', true);
    expect(chants()).toHaveLength(1);
    for (let i = 0; i < 200; i++) r.feel.frame(16, scene({ ...third, live: true }), 'a', true);
    expect(chants().map((x) => x.stopped)).toEqual([true]);
    r.feel.frame(16, scene(third), 'b', true);
    expect(chants()).toHaveLength(2);
  });
  it('a play changed at the line is called off; the first line-up and one after the picker are not', () => {
    const r = ready(), line = scene({ atTheLine: true });
    const first = (snap: string, play: string) => { const n = r.words().length; r.feel.frame(16, line, snap, true, play); return r.words().slice(n).map((x) => x.at); };
    const plain = first('a', 'power'), changed = first('b', 'slants'), again = first('b2', 'slants');
    expect(plain).toEqual([0.45, 1.15]);
    expect(changed).toEqual([0.06, 1.1]);
    // Flipped, or another man to carry it: the same play, so nothing is called off.
    expect(again).toEqual([0.5]);
    r.feel.frame(16, scene(), 'b', true);
    expect(first('c', 'mesh')).toEqual(plain);
  });
  it('a chant cut off by mute leaves nothing behind', () => {
    const r = ready(), third = { homeBall: false, situation: { down: 3, distance: 4, yardsToGoal: 40 } };
    r.feel.frame(16, scene({ ...third, atTheLine: true }), 'a', true);
    r.mute(true);
    for (let i = 0; i < 120; i++) r.feel.frame(16, scene({ ...third, atTheLine: true, live: true }), 'a', true);
    expect(r.log.filter((x) => x.loop).at(-1)!.stopped).toBe(true);
  });
  it('off stops everything and brings the plain bed back; muted, nothing starts', () => {
    const r = ready();
    r.feel.off();
    expect(r.log.every((x) => x.stopped)).toBe(true);
    expect(r.beds.at(-1)).toBe(true);
    const n = r.log.length;
    r.mute(true);
    r.feel.frame(16, scene({ atTheLine: true }), 'c', true);
    expect(r.log).toHaveLength(n);
  });
});
