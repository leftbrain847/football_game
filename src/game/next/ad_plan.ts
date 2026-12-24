/**
 * Smarter defense on the game screen (lane AD, docs/decisions/next_ad.md): keeps what the other sideline has seen you
 * call this game and lines your snap up again against the call it makes of it. The engine does the reading
 * (engine/src/sim/next/ad_learn.ts); this is the memory and the words. With the switch off a snap is handed back as it
 * came. Pure but for the memory itself: same film and snap, same line-up.
 */
import { adCall, adLayer, adLook, adMen, adSnapOf, type AdRead, type AdSnap, type DeepPartial, type DefenseCall, type GameConfig, type LayeredConfig, type PlayState, type ReceiverSlot, type SimEvent } from '../../../engine/src';
import type { NextPlay } from '../session';

/** The line at the snap when the defense has you read, so the answer is there to find. */
export const AD_WORDS = {
  key: { run: 'They’re sitting on the run', short: 'They’re jumping the short throws', medium: 'They’re walling the middle', deep: 'They’re playing deep', fake: 'They’ve stopped biting on the fake' },
  side: { strong: 'They’re leaning to your strong side', weak: 'They’re leaning to your weak side' },
  on: { X: 'They’ve put a man on your outside receiver', Z: 'They’ve put a man on your outside receiver', H: 'They’ve put a man on your slot', Y: 'They’ve put a man on your tight end', RB: 'They’ve put a man on your back' } satisfies Record<ReceiverSlot, string>,
  /** Said only when a key or a lean is at least this strong (0–1). */
  from: 0.5,
};

/** What to say about a read, or null (not sure enough to show it). */
export function adWords(read: AdRead | null): string | null {
  if (!read) return null;
  if (read.key !== null && read.keyBy >= AD_WORDS.from) return AD_WORDS.key[read.key];
  if (Math.abs(read.side) >= AD_WORDS.from) return read.side > 0 ? AD_WORDS.side.strong : AD_WORDS.side.weak;
  return null;
}

export class AdMemory {
  private film: AdSnap[] = [];
  private read: AdRead | null = null;
  /** Whose man goes everywhere with him on the snap lined up now. */
  private on: ReceiverSlot | null = null;

  /** A new game: it knows nothing about you. */
  clear(): void {
    this.film = [];
    this.read = null;
    this.on = null;
  }

  /** One of your snaps, over: it goes on film (the last `learn.window` are kept). */
  saw(end: PlayState, events: readonly SimEvent[], np: Pick<NextPlay, 'setup' | 'config'>, playId: string): void {
    const s = adSnapOf(end, events, np.setup, playId, np.config);
    if (s) this.film = [...this.film, s].slice(-np.config.next.ad.learn.window);
  }

  get seen(): readonly AdSnap[] { return this.film; }

  /** The words for the snap lined up now (null: nothing to say, or the switch is off). */
  words(): string | null { return this.on ? AD_WORDS.on[this.on] : adWords(this.read); }

  /**
   * Your snap, lined up against the defense that has read you. `first`: the snap as it stands; `snapOf`: its line-up
   * (null when it isn't one); `again`: the same snap with this call and these layers after every other. Your play is
   * not read: only the film, the spot and how you line up.
   */
  lineUp<T>(first: T, snapOf: (x: T) => NextPlay | null, base: GameConfig, again: (call: DefenseCall | undefined, last: readonly DeepPartial<LayeredConfig>[]) => T): T {
    const n = snapOf(first);
    // Refused (the snap you had stands, and so do its words).
    if (!n) return first;
    this.read = null;
    this.on = null;
    if ( n.offense !== 0 || !n.call || !n.config.next.ad.enabled) return first;
    const { call, read } = adCall(this.film, n.setup, base, n.config.next.ad.learn, n.call, n.setup.seed);
    this.read = read;
    const same = call.coverage === n.call.coverage && call.blitzers === n.call.blitzers && call.packageId === n.call.packageId;
    // Its own call stands as its own (undefined), with whatever its staff puts on it.
    const played = same ? undefined : call, called = same ? first : again(call, []);
    const m = snapOf(called);
    if (!m) return first;
    const layer = adLayer(read, m.config, m.setup), keyed = layer ? again(played, [layer]) : called;
    // A man for the receiver you keep going to: a job, so no disguise on the same snap.
    const c = snapOf(keyed), men = c && adMen(this.film, c.config, c.setup);
    if (men) {
      this.on = men.slot;
      return again(played, [...(layer ? [layer] : []), men.layer]);
    }
    // Last, what it shows before the snap: built on the snap as it will be played.
    const k = c, look = k && adLook({ config: k.config, setup: k.setup, seed: k.setup.seed, passShare: 1 - read.share.run });
    return look ? again(played, [...(layer ? [layer] : []), look.layer]) : keyed;
  }
}
