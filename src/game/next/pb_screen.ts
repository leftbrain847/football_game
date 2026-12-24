/**
 * New plays on the game screen (lane PB): the picker's list, the read cue and the words. Pure; `screen.ts` calls it.
 * With the feature off every function gives what the screen had before.
 */
import { bookOf, isShot, optionCallOf, optionKeyOf, screenOf, wideOf, type PlayDef, type PlayState, type ResolvedConfig } from '../../../engine/src';
import { DEFAULT_NEXT_PB } from '../../../engine/src/config/next/pb';

export interface OptionCueConfig {
  /** Over the key until he can be read, and all the way at levels without the answer. */
  read: string;
  /** What to do, by what the key did. */
  give: string;
  keep: string;
  throwIt: string;
  /** The answer shows while the guide for the play's kind is at least this (`guideOpacity`: Rookie 1 … Hall of Fame 0). */
  answerFrom: number;
  /** Below this guide there is no cue at all. */
  cueFrom: number;
  /** The tag's look (as `HIGHLIGHT.tag`) and its height over his head, yards. */
  tag: { text: string; back: string; edge: string; font: string };
  goTag: { text: string; back: string; edge: string; font: string };
  aboveYds: number;
  /** What the hints call the man to read: with the tag over him, and without it. */
  key: { tagged: string; read: string; rpo: string };
  hints: { read: string; rpo: string; liveRead: string; liveRpo: string; screen: string; liveScreen: string; wide: string; shot: string; liveShot: string; reverseWait: string };
}

export const OPTION_CUE: OptionCueConfig = {
  read: 'READ',
  give: 'GIVE',
  keep: 'KEEP',
  throwIt: 'THROW',
  answerFrom: 0.75,
  cueFrom: 0.01,
  tag: { text: '#101215', back: 'rgba(255,255,255,0.92)', edge: 'rgba(0,0,0,0.35)', font: '700 11px system-ui, sans-serif' },
  goTag: { text: '#06210f', back: 'rgba(92,232,138,0.96)', edge: 'rgba(0,0,0,0.35)', font: '800 12px system-ui, sans-serif' },
  aboveYds: 2.6,
  key: { tagged: 'the man marked READ', read: 'the end on the back side', rpo: 'the linebacker by your receiver' },
  hints: {
    read: 'Tap HIKE · watch {key} · he crashes: push the stick to keep it · he waits: let it go',
    rpo: 'Tap HIKE · watch {key} · he comes up: tap a dot to throw · he drops: let it go',
    liveRead: 'He crashes: push the stick · he waits: hands off',
    liveRpo: 'He comes up: tap a dot · he drops: hands off',
    screen: 'Tap HIKE · let the rush come · tap the dot behind the line',
    liveScreen: 'Wait for the blockers · tap the dot behind the line',
    wide: 'Tap HIKE · the receiver takes it · then steer with the run stick',
    shot: 'Tap HIKE · watch the safeties at the fake · they come up: throw it over them',
    liveShot: 'Safeties up: over the top · safeties back: the man underneath',
    reverseWait: 'He hands it on · the receiver is yours to steer',
  },
};

/** The plays a picker offers: the engine's book, with the added plays in games that keep no league book. */
export const pickerBook = (config: ResolvedConfig, quick: boolean): PlayDef[] => (quick ? bookOf(config) : config.plays.entries);

/** An added play's kind by id (for the difficulty that applies), or `undefined`. */
export const pbKind = (id: string): PlayDef['type'] | undefined => DEFAULT_NEXT_PB.entries.find((e) => e.id === id)?.type;

/** The man to read and what to say over him now, or `null` when there is nothing to read. */
export function optionCue(state: PlayState, config: ResolvedConfig, guide: number, c: OptionCueConfig = OPTION_CUE): { id: string; text: string; go: boolean } | null {
  if (guide < c.cueFrom) return null;
  if (state.phase === 'presnap') {
    const key = optionCallOf(state) ? optionKeyOf(state) : null;
    return key ? { id: key.id, text: c.read, go: false } : null;
  }
  const o = state.option;
  if (state.phase !== 'live' || !o || o.keyId === null || o.stage !== 'ride' || state.ball.status !== 'held') return null;
  const shown = state.timeMs - (state.snapTimeMs ?? state.timeMs) >= config.next.pb.option.tellMs;
  if (!shown || guide < c.answerFrom) return { id: o.keyId, text: c.read, go: false };
  return { id: o.keyId, text: o.plan === 'sit' ? c.give : o.kind === 'read' ? c.keep : c.throwIt, go: true };
}

/** The hint for an added play lined up or live at a guide opacity (`null`: the screen's own). */
export function pbHint(state: PlayState, config: ResolvedConfig, guide: number, c: OptionCueConfig = OPTION_CUE): string | null {
  if (screenOf(state, config)) return state.phase === 'presnap' ? c.hints.screen : c.hints.liveScreen;
  if (wideOf(state, config)) return state.phase === 'presnap' ? c.hints.wide : wideOf(state, config)!.reverse && state.wide?.gotMs === null ? c.hints.reverseWait : null;
  if (isShot(state, config)) return state.phase === 'presnap' ? c.hints.shot : c.hints.liveShot;
  const o = optionCallOf(state);
  if (!o) return null;
  if (state.phase !== 'presnap') return o.kind === 'read' ? c.hints.liveRead : c.hints.liveRpo;
  return (o.kind === 'read' ? c.hints.read : c.hints.rpo).replace('{key}', guide < c.cueFrom ? c.key[o.kind] : c.key.tagged);
}

/** The run whose hole the guide marks: the call's own, the one an option may give, or a reverse's second half. */
export function guidedRun(state: PlayState, config: ResolvedConfig): { runId: string; dir: 1 | -1 } | undefined {
  const call = state.call.type === 'run' ? state.call : optionCallOf(state);
  const reverse = call && wideOf(state, config)?.reverse;
  return call && reverse && state.call.type === 'run' && state.call.wideId ? { runId: reverse, dir: call.dir === 1 ? -1 : 1 } : call;
}

/** How much help a play's level gives: an RPO only as much as the harder of your two settings. */
export function pbGuideOf(id: string, guide: (kind: PlayDef['type']) => number): number {
  const e = DEFAULT_NEXT_PB.entries.find((x) => x.id === id);
  return e?.option?.kind === 'rpo' ? Math.min(guide('run'), guide('pass')) : guide(e?.type ?? 'pass');
}

/** An RPO is a run or a pass by what you do with it, so the harder of your two settings applies (`edge`: each one's). */
export function pbAxis(id: string, edge: (kind: PlayDef['type']) => number): PlayDef['type'] | undefined {
  const e = DEFAULT_NEXT_PB.entries.find((x) => x.id === id);
  return e?.option?.kind === 'rpo' ? (edge('run') > edge('pass') ? 'run' : 'pass') : e?.type;
}
