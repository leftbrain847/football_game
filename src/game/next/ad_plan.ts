/**
 * Smarter defense on the game screen (lane AD, docs/decisions/next_ad.md): keeps what the other sideline has seen you
 * call this game and lines your snap up again against the call it makes of it. The engine does the reading
 * (engine/src/sim/next/ad_learn.ts); this is the memory and the words. With the switch off a snap is handed back as it
 * came. Pure but for the memory itself: same film and snap, same line-up.
 */
import { onFilm } from '../../league/adapt/speed';
import { adCall, adLayer, adLook, adMen, adSnapOf, adSpotCall, adSpotLayer, type AdBoard, type AdRead, type AdSnap, type DeepPartial, type DefenseCall, type GameConfig, type LayeredConfig, type PlayState, type ReceiverSlot, type SimEvent } from '../../../engine/src';
import { drawer } from '../../../engine/src/math/rng';
import type { AdSpotId } from '../../../engine/src/config/next/ad_spot';
import type { NextPlay } from '../session';
import { callLearn, configAt, readAt, READS_AS_BUILT, SITS_FROM, type ReadLevels } from './ad_level';
import type { EpModel } from '../../league/adapt/epa';
import type { Practiced } from '../../league/adapt/defense_ideas';
import type { Rep } from '../../league/adapt/practice_rep';
import { AdIdeas, DEFAULT_AD_IDEAS, type AdIdeasConfig } from './ad_ideas';

/** The line at the snap when the defense has you read, so the answer is there to find. */
export const AD_WORDS = {
  key: { run: 'They’re sitting on the run', short: 'They’re jumping the short throws', medium: 'They’re walling the middle', deep: 'They’re playing deep', fake: 'They’ve stopped biting on the fake' },
  side: { strong: 'They’re leaning to your strong side', weak: 'They’re leaning to your weak side' },
  on: { X: 'They’ve put a man on your outside receiver', Z: 'They’ve put a man on your outside receiver', H: 'They’ve put a man on your slot', Y: 'They’ve put a man on your tight end', RB: 'They’ve put a man on your back' } satisfies Record<ReceiverSlot, string>,
  /** They drew it up for you in a break (./ad_ideas.ts). */
  drawn: 'They’ve moved help to where you’ve been throwing',
  spot: { goal: 'They’re loading up for the run', prevent: 'They’re giving you the short ones', killClock: 'They’re selling out for the run', sticks: 'They’re sitting at the sticks' } satisfies Record<AdSpotId, string>,
  /** Said only when a key or a lean is at least this strong (0–1). */
  from: SITS_FROM,
};

/** The draw for whether they play what they drew up, below full strength (`ReadLevel.hard`). */
const DRAWN_SALT = 0x44524157;

/** What to say about a read, or null (not sure enough to show it). `hard`: how much of a slide to a side they play (./ad_level.ts). */
export function adWords(read: AdRead | null, hard = 1): string | null {
  if (!read) return null;
  if (read.key !== null && read.keyBy >= AD_WORDS.from) return AD_WORDS.key[read.key];
  if (Math.abs(read.side) * hard >= AD_WORDS.from) return read.side > 0 ? AD_WORDS.side.strong : AD_WORDS.side.weak;
  return null;
}

/** What it did about you on a snap, beyond its own call: what it keyed on, where it leaned, a man on your receiver, or an answer drawn up in a break. */
export type AdDid = AdRead['key'] & string | 'strong' | 'weak' | 'man' | 'drawn';
/** A snap of yours as the quarter report counts it: whether your calls this game swapped its call, and what else they changed. */
export interface AdAnswered { swapped: boolean; did: AdDid | null }

/** The key or the lean it plays on the snap, when it is strong enough to have been said (`adWords`) and is really on it. */
function didOf(read: AdRead, layer: DeepPartial<LayeredConfig>, hard: number): AdDid | null {
  if (read.key !== null && read.keyBy >= AD_WORDS.from) return read.key;
  return Math.abs(read.side) * hard >= AD_WORDS.from && layer.defense?.shade ? (read.side > 0 ? 'strong' : 'weak') : null;
}

export class AdMemory {
  private film: AdSnap[] = [];
  private readonly ideas: AdIdeas | null;
  /** The snap lined up now before an answer, a man sent with your favourite or a look went on it (null: not read), and whether an answer is on it. */
  private plain: NextPlay | null = null;
  private drawn = false;
  private read: AdRead | null = null;
  /** How hard they play that read (./ad_level.ts). */
  private hard = 1;
  /** Whose man goes everywhere with him on the snap lined up now. */
  private on: ReceiverSlot | null = null;
  /** What your calls changed on the snap lined up now (null: it read nothing, or the switch is off). */
  private answer: AdAnswered | null = null;
  /** The spot it plays on the snap lined up now. */
  private spot: AdSpotId | null = null;

  /** Your snaps so far this game, on their film or not. */
  private snaps = 0;

  /** `rate`: how fast this league's defenses learn (src/league/adapt/speed.ts): at 0 nothing you do goes on film, so they play their own calls. `ideas`: drawing up answers between drives (on as shipped); `ep`: what situations are worth in this league. */
  constructor(ideas: AdIdeasConfig = DEFAULT_AD_IDEAS, ep: EpModel = {}, private readonly rate = 1) { this.ideas = ideas.enabled && rate > 0 ? new AdIdeas(ideas, ep) : null; }

  /** A new game: it knows nothing about you. */
  clear(): void {
    this.ideas?.clear();
    this.snaps = 0;
    this.plain = null;
    this.drawn = false;
    this.film = [];
    this.read = null;
    this.on = null;
    this.spot = null;
    this.answer = null;
  }

  /** One of your snaps, over: it goes on film (the last `learn.window` are kept). `taken`: what the engine took from you, tick by tick. */
  saw(end: PlayState, events: readonly SimEvent[], np: Pick<NextPlay, 'setup' | 'config'>, playId: string, taken?: readonly Rep['inputs'][number][]): void {
    const s = adSnapOf(end, events, np.setup, playId, np.config);
    if (s && !onFilm(this.snaps++, this.rate)) return;
    if (s) this.film = [...this.film, s].slice(-np.config.next.ad.learn.window);
    const plain = this.plain ?? np;
    this.ideas?.saw(end, events, this.drawn ? plain : np, playId, taken, plain);
  }

  /** A break after your ball: they practice what to do about you, a snap each step (null: they don't). What they keep is played from your next snap on. */
  practice(seed: number): Generator<void, void> | null { return this.ideas ? this.ideas.practice(seed) : null; }

  get seen(): readonly AdSnap[] { return this.film; }
  /** Your snaps as they run them back. */
  get scouted(): readonly Rep[] { return this.ideas?.film ?? []; }
  /** What practice has kept for you. */
  get answers(): readonly Practiced[] { return this.ideas?.kept ?? []; }

  /** The words for the snap lined up now (null: nothing to say, or the switch is off). */
  words(): string | null { return this.drawn ? AD_WORDS.drawn : this.on ? AD_WORDS.on[this.on] : this.spot ? AD_WORDS.spot[this.spot] : adWords(this.read, this.hard); }

  /** What your calls this game changed on the snap lined up now. A spot anyone would play (the goal line, a lead) is not your doing. */
  answered(): AdAnswered | null { return this.answer && { ...this.answer, did: this.drawn ? 'drawn' : this.on ? 'man' : this.answer.did }; }

  /** A new snap is up: nothing is read on it until it is lined up. */
  unread(): void { this.answer = null; }

  /**
   * Your snap, lined up against the defense that has read you. `first`: the snap as it stands; `snapOf`: its line-up
   * (null when it isn't one); `again`: the same snap with this call and these layers after every other. Your play is
   * not read: only the film, the spot, the scoreboard (`board`) and how you line up. `levels`: how fast and how hard they
   * read your runs and your passes, by your difficulty (absent: the defense as built).
   */
  lineUp<T>(first: T, snapOf: (x: T) => NextPlay | null, base: GameConfig, again: (call: DefenseCall | undefined, last: readonly DeepPartial<LayeredConfig>[]) => T, board: AdBoard = { secondsLeft: null, lead: 0 }, levels: ReadLevels = READS_AS_BUILT): T {
    const n = snapOf(first);
    // Refused (the snap you had stands, and so do its words).
    if (!n) return first;
    this.read = null;
    this.on = null;
    this.spot = null;
    this.plain = null;
    this.drawn = false;
    this.answer = null;
    if (n.offense !== 0 || !n.call || !n.config.next.ad.enabled) return first;
    const spot = adSpotCall(n.setup, board, base, n.config.next.ad.spot, n.call, n.setup.seed), { axis, read } = readAt(this.film, n.setup, base, n.config.next.ad, levels), level = levels[axis];
    // Their numbers as they are for this snap: what they are onto at its level, your throws at the passing one.
    const own = adCall(this.film, n.setup, base, callLearn(n.config.next.ad, level), n.call, n.setup.seed);
    const call = spot ? spot.call : own.call;
    this.read = read;
    this.hard = level.hard;
    // Said only when it's so: past the deepest it drops, it isn't at the sticks.
    this.spot = spot && !(spot.spot === 'sticks' && n.setup.distance > n.config.next.ad.spot.sticks.maxDepthYds + n.config.next.ad.spot.sticks.shortYds + 1) ? spot.spot : null;
    const same = call.coverage === n.call.coverage && call.blitzers === n.call.blitzers && call.packageId === n.call.packageId;
    // Its own call stands as its own (undefined), with whatever its staff puts on it.
    const played = same ? undefined : call, called = same ? first : again(call, []);
    const m = snapOf(called);
    if (!m) return first;
    // In a spot everyone knows, it plays the spot; else what it has learned.
    const layer = spot ? adSpotLayer(spot.spot, m.config, m.setup) : adLayer(read, configAt(m.config, level), m.setup), keyed = layer ? again(played, [layer]) : called;
    this.answer = { swapped: !spot && !same, did: spot || !layer ? null : didOf(read, layer, level.hard) };
    const c = snapOf(keyed);
    // What they drew up for you in a break, on the call as they'd play it; nothing else moves men on that snap.
    const drew = c && !spot && (levels.pass.hard >= 1 || drawer((n.setup.seed ^ DRAWN_SALT) >>> 0)() < levels.pass.hard);
    const answer = c && drew ? (this.ideas?.layerFor(c) ?? null) : null;
    this.plain = c;
    if (answer) {
      this.drawn = true;
      return again(played, [...(layer ? [layer] : []), answer]);
    }
    // A man for the receiver you keep going to: a job, so no disguise on the same snap.
    const men = c && adMen(this.film, configAt(c.config, levels.pass), c.setup);
    if (men) {
      this.on = men.slot;
      return again(played, [...(layer ? [layer] : []), men.layer]);
    }
    // Last, what it shows before the snap: built on the snap as it will be played.
    const look = c && adLook({ config: c.config, setup: c.setup, seed: c.setup.seed, passShare: 1 - read.share.run });
    return look ? again(played, [...(layer ? [layer] : []), look.layer]) : keyed;
  }
}
