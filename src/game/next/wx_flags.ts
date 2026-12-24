/**
 * Penalty flags on the game screen (lane WX, `next.wx.flags`): the words for a flag, your answer to one, and where
 * flags never fly. The engine calls the foul and walks it off (engine/src/sim/next/wx_flags.ts, wx_flag_rules.ts).
 * Your answer is one more layer on the snap you just played: only the series reads it, so the snap still replays bit
 * for bit. Pure.
 */
import { applyPlay, type DeepPartial, type LayeredConfig, type PlayState, type ResolvedConfig, type SeriesState, type SimEvent, type Team } from '../../../engine/src';
import type { FlagFoul } from '../../../engine/src/config/next/wx_flags';
import { flagOnPlay, flagsOf } from '../../../engine/src/sim/next/wx_flag_rules';
import { downAndDistance } from '../frame';

export type FlagAnswer = 'accept' | 'decline';

export interface FlagScreenConfig {
  /** How long your card waits before the better answer is taken for you (ms, not while paused). */
  holdMs: number;
  /** Keys that answer your card (Enter takes the better answer). */
  keys: Readonly<Record<string, FlagAnswer>>;
  fouls: Record<FlagFoul, string>;
  words: { pop: string; card: string; accept: string; decline: string; declined: string; back: string; up: string; replay: string; by: string; outcomes: Partial<Record<string, string>> };
}

export const FLAG_SCREEN: FlagScreenConfig = {
  holdMs: 12000,
  keys: { a: 'accept', d: 'decline' },
  fouls: {
    holding: 'holding', blockInBack: 'block in the back', passInterference: 'pass interference', offside: 'offside',
    falseStart: 'false start', illegalMotion: 'illegal motion',
  },
  words: {
    pop: 'Flag: {foul}', card: '{Foul} on them', accept: 'Accept', decline: 'Decline', declined: '{Foul} declined',
    back: 'back {n}', up: 'up {n}', replay: '{n}, replay {down} down', by: '{Foul}, {side}',
    outcomes: { touchdown: 'Touchdown', safety: 'Safety', interception: 'Interception', fumbleLost: 'Fumble lost', turnoverOnDowns: 'Turnover on downs' },
  },
};

const fill = (text: string, v: Record<string, string>): string => text.replace(/\{(\w+)\}/g, (_, k: string) => v[k] ?? '');
const foulWords = (foul: FlagFoul, C: FlagScreenConfig): Record<string, string> => ({ foul: C.fouls[foul], Foul: C.fouls[foul].charAt(0).toUpperCase() + C.fouls[foul].slice(1) });
/** "10 yards", "1 yard", "half a yard" kept simple: whole yards, never 0. */
const yardsOf = (n: number): number => Math.max(1, Math.round(Math.abs(n)));
const yardWords = (n: number): string => `${yardsOf(n)} yard${yardsOf(n) === 1 ? '' : 's'}`;
/** "2nd and 3", "1st and goal". */
const spotWords = (s: SeriesState): string => downAndDistance(s.drive.down, s.drive.distance, s.drive.yardsToGoal).replace(' & ', ' and ').replace('Goal', 'goal');

/** The word that pops when the flag flies: "Flag: holding". Null: no flag in these events. */
export function flagPop(events: readonly SimEvent[], C: FlagScreenConfig = FLAG_SCREEN): string | null {
  const f = events.find((e) => e.type === 'flag');
  return f?.type === 'flag' ? fill(C.words.pop, foulWords(f.foul, C)) : null;
}

/** Flags off for this snap (the tutorial, play reps, Oklahoma Run, a try after a touchdown): last in its layers. */
export const NO_FLAGS: DeepPartial<LayeredConfig> = { next: { wx: { flags: { on: false } } } };

/** Your answer as a layer, for the snap's log. */
export const answerLayer = (answer: FlagAnswer): DeepPartial<LayeredConfig> => ({ next: { wx: { flags: { answer } } } });

/** A finished snap (anything holding its config and layers) with your answer on it. */
export function withAnswer<T extends { config: ResolvedConfig; layers?: readonly DeepPartial<LayeredConfig>[] }>(snap: T, answer: FlagAnswer): T {
  return { ...snap, config: answered(snap.config, answer), layers: [...(snap.layers ?? []), answerLayer(answer)] };
}

/** The config with this answer in it: what resolving its layers with `answerLayer` last gives. */
export const answered = (c: ResolvedConfig, answer: FlagAnswer | 'auto'): ResolvedConfig => ({ ...c, next: { ...c.next, wx: { ...c.next.wx, flags: { ...c.next.wx.flags, answer } } } });

/** What each answer gives, in a few words. */
export interface FlagAsk { title: string; accept: string; decline: string }

/**
 * The choice `team` has after a flagged play (`events`: the whole play's): null with no flag, one on `team` itself, or
 * a dead-ball foul (nothing to choose).
 */
export function flagAsk(series: SeriesState, play: PlayState, config: ResolvedConfig, events: readonly SimEvent[], team: Team, C: FlagScreenConfig = FLAG_SCREEN): FlagAsk | null {
  const F = flagsOf(config), f = F && flagOnPlay(play, events);
  if (!F || !f || !play.result || F.deadBall.includes(f.foul) || (f.side === 'offense') === (series.drive.offense === team)) return null;
  const after = (a: FlagAnswer): SeriesState => applyPlay(series, play, answered(config, a), events);
  const yes = after('accept'), no = after('decline');
  // Where it leaves the ball, and how far that is from the snap: two first downs can be yards apart.
  const what = (s: SeriesState): string => {
    const y = s.last!.yards;
    return C.words.outcomes[s.last!.outcome] ?? `${spotWords(s)}${Math.round(y) || s === yes ? `, ${fill(y < 0 ? C.words.back : C.words.up, { n: String(yardsOf(y)) })}` : ''}`;
  };
  return {
    title: fill(C.words.card, foulWords(f.foul, C)),
    accept: what(yes),
    decline: what(no),
  };
}

/** A flag in a play's record: accepted, its headline and detail are the play's; declined, `detail` goes after the play's own. */
export interface FlagRecord { accepted: boolean; headline: string; detail: string }

/** The words for the flag a play had (`before` and `after`: the series either side of it), or null. */
export function flagRecord(before: SeriesState, after: SeriesState, C: FlagScreenConfig = FLAG_SCREEN): FlagRecord | null {
  const last = after.last, f = last?.flag;
  if (!last || !f) return null;
  const w = foulWords(f.foul, C);
  if (!f.accepted) return { accepted: false, headline: '', detail: fill(C.words.declined, w) };
  const down = spotWords(before).split(' ')[0]!;
  const detail = last.outcome === 'safety' ? C.words.outcomes.safety!
    : last.outcome === 'firstDown' ? `${yardWords(last.yards)}, 1st down`
    : fill(C.words.replay, { n: yardWords(last.yards), down });
  return { accepted: true, headline: fill(C.words.by, { ...w, side: f.side }), detail };
}

/** A play's own words with its flag's: the flag's in place of them when it was taken, after them when declined. */
export function flagged(words: { headline: string; detail: string }, f: FlagRecord | null | undefined): { headline: string; detail: string } {
  if (!f) return words;
  return f.accepted ? { headline: f.headline, detail: f.detail } : { headline: words.headline, detail: [words.detail, f.detail].filter(Boolean).join(' · ') };
}
