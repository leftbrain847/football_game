/**
 * Your word in plain words, with its real size: every number is worked out from the settings and functions that act
 * (word.ts, stay.ts). Before you promise (`offerOf`, `offerWords`), while it stands and once it is settled
 * (`vowWords`), and what your team is known for (`nameWords`). A man's scores are never read: what you know of him is a
 * range, and so is the answer. Pure.
 */
import { DEFAULT_CONTRACT_CONFIG, minSalary, type ContractConfig } from '../../franchise/contracts';
import type { Player } from '../../franchise/types';
import { DEFAULT_STAY_CONFIG, askedPrice, stayRange, type KnownMind, type Range, type StayConfig, type StayRange } from './stay';
import type { StayPreview } from './stay_before';
import { moneyWords, shareWords } from './stay_words';
import { DEFAULT_WORD_CONFIG, namePoints, type PromiseKind, type TeamName, type Vow, type WordConfig, type WordRead } from './word';

const pct = (x: number): string => `${Math.round(100 * x)}%`;
const points = (x: number): string => `${Math.round(Math.abs(x) * 10) / 10}%`;
const times = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;

export interface PromiseOffer {
  kind: PromiseKind;
  /** The promise's own share of his price, by what you know of him. */
  share: Range;
  /** What he would ask with it (thousands a season), and whether he would stay. */
  asked: Range;
  leaves: StayRange['leaves'];
  /** The least he will ask holds some of it back. */
  floor: boolean;
  /** Whoever he turns out to be, he would ask the least he will. */
  least: boolean;
}

/** What a promise not made yet would do. `read`: his word reader with that promise in it (`wordReader(…)(id, team, [kind])`). */
export function offerOf(p: Pick<StayPreview, 'facts' | 'range' | 'market'>, kind: PromiseKind, read: WordRead, man: Player, known: KnownMind = {}, stay: StayConfig = DEFAULT_STAY_CONFIG, contracts: ContractConfig = DEFAULT_CONTRACT_CONFIG): PromiseOffer {
  const alone = stayRange({ ...p.facts, word: { start: kind === 'start' ? read.stay.start : 0, safe: kind === 'safe' ? read.stay.safe : 0, him: 0, name: 0 } }, known, stay);
  const then = stayRange({ ...p.facts, word: read.stay }, known, stay), min = minSalary(man, contracts);
  return { kind, share: alone.points.promise!, asked: { lo: askedPrice(p.market, then.total.lo, min), hi: askedPrice(p.market, then.total.hi, min) }, leaves: then.leaves, floor: then.total.lo <= -stay.mostOff || askedPrice(p.market, then.total.lo, 0) < min, least: then.total.hi <= -stay.mostOff || askedPrice(p.market, then.total.hi, 0) < min };
}

export const PROMISE_TITLES: Record<PromiseKind, string> = { start: 'You’ll start next season', safe: 'We won’t trade or cut you next season' };

/** Before: what it does, what keeps it, and what breaking it costs. */
export function offerWords(o: PromiseOffer, was: Pick<StayPreview, 'facts' | 'range' | 'asked'>, read: WordRead, cfg: WordConfig = DEFAULT_WORD_CONFIG): { title: string; effect: string; believes: string; keep: string; breaks: string } {
  const share = shareWords(o.share), price = o.asked.lo === o.asked.hi ? moneyWords(o.asked.lo) : `${moneyWords(o.asked.lo)} to ${moneyWords(o.asked.hi)}`;
  const ask = o.leaves === 'yes' ? 'He would still leave.' : `He would ask ${price} a season${o.leaves === 'maybe' ? ', and might still leave' : was.range.leaves !== 'no' ? ', and stay' : ''}.`;
  // At the least he will ask, a promise can only take off what is left.
  const least = o.least && o.asked.lo === was.asked.lo && o.asked.hi === was.asked.hi, size = share?.replace(' less', '').replace('up to ', '');
  const effect = share && least ? 'Changes nothing: he already asks the least he will.' : share ? `Takes ${o.floor || share.startsWith('up to') ? 'up to ' : ''}${size} off his price. ${ask}` : o.kind === 'start' && was.facts.starts ? 'Changes nothing: he starts for you already.' : 'Changes nothing for him.';
  return {
    title: PROMISE_TITLES[o.kind], effect,
    believes: `He believes ${pct(read.belief)} of what you promise. ${record(read.lately)}`,
    keep: o.kind === 'start' ? `Kept if he is first in a spot on your depth chart for ${pct(cfg.startShare)} of the weeks he is healthy, and still yours at the end. If he is healthy for fewer than ${cfg.minWeeks} weeks it counts for nothing. Your staff holds a spot for him unless you lock or move him elsewhere.` : 'Kept if he is still yours when next season ends. Your staff won’t trade or cut him, even to get under the cap.',
    breaks: `Break it and he asks ${points(cfg.himBroken)} more to stay, or won’t sign with you once he is gone. Every other man asks ${points(cfg.nameBroken)} more, up to ${points(cfg.nameMost)} in all. They remember for ${times(cfg.memoryYears, 'summer')}, he at least until his next deal.`,
  };
}

const record = ({ kept, broken }: WordRead['lately']): string => (kept + broken ? `Lately you have kept ${kept} and broken ${broken}.` : 'You have no recent record.');

/** A promise as it stands. `v`: as `standing` reads it today; `was`: its state on file (an open one can already be lost). */
export function vowWords(v: Vow, was: Vow['state'] = v.state, cfg: WordConfig = DEFAULT_WORD_CONFIG): string {
  const [a, b] = v.weeks ?? [0, 0], weeks = b ? `First in a spot ${a} of the ${times(b, 'week')} he was healthy` : 'No weeks counted yet';
  if (v.state === 'broken') {
    const why = v.gone === 'traded' ? 'You traded him' : v.gone === 'cut' ? 'You let him go' : `${weeks}, and he needed ${pct(cfg.startShare)}`;
    return was === 'open' && !v.gone ? `${weeks}. Short of the ${pct(cfg.startShare)} he needs so far.` : `Broken. ${why}.`;
  }
  if (v.state === 'given') return 'He hasn’t signed yet. You can take it back until he does.';
  if (was === 'open') return v.kind === 'safe' ? 'Holding. It is kept if he is still yours when the season ends.' : `${weeks}. He needs ${pct(cfg.startShare)}.`;
  if (v.state === 'unsettled') return `Counts for nothing: he was healthy for only ${times(b, 'week')}.`;
  return v.kind === 'safe' ? 'Kept. He was yours all season.' : `Kept. ${weeks}.`;
}

/** What a settled promise does from now on; null when it does nothing. `heard`: everyone still remembers it; `him`: he is still in the league. */
export function vowCost(v: Vow, cfg: WordConfig = DEFAULT_WORD_CONFIG, heard = true, him = true): string | null {
  if (v.state !== 'kept' && v.state !== 'broken') return null;
  const kept = v.state === 'kept', out: string[] = [];
  if (him) out.push(kept ? `He asks ${points(cfg.himKept)} less of you.` : `He asks ${points(cfg.himBroken)} more to stay, or won’t sign with you once he is gone.`);
  if (heard) out.push(`Every other man asks ${points(kept ? cfg.nameKept : cfg.nameBroken)} ${kept ? 'less' : 'more'}.`);
  return out.join(' ') || null;
}

/** For a man whose deal ends while a promise to him is still running: what the end of the season will add to his price. */
export const runningWords = (cfg: WordConfig = DEFAULT_WORD_CONFIG): string =>
  `What you promised him for this season isn’t settled yet, so it is not in his price. For each promise he asks ${points(cfg.himKept)} less if you keep it, ${points(cfg.himBroken)} more if you break it.`;

/** What a team is known for: what it comes to, then each count behind it. */
export function nameWords(n: TeamName, cfg: WordConfig = DEFAULT_WORD_CONFIG): { headline: string; lines: string[] } {
  const total = namePoints(n, cfg), size = shareWords({ lo: total, hi: total });
  const raw = cfg.nameBroken * n.broken - cfg.nameKept * n.kept + cfg.nameCut * (n.cut - n.usual), cut = cfg.nameCut * (n.cut - n.usual);
  const part = (x: number): string => (points(x) === '0%' ? 'no difference' : `${points(x)} ${x > 0 ? 'more' : 'less'}`);
  return {
    headline: size ? `Men ask you for ${size} than the market` : 'Men ask you for the market price',
    lines: [
      ...(n.broken ? [`${times(n.broken, 'promise')} broken: ${part(cfg.nameBroken * n.broken)}`] : []),
      ...(n.kept ? [`${times(n.kept, 'promise')} kept: ${part(-cfg.nameKept * n.kept)}`] : []),
      `${times(n.cut, 'man').replace('mans', 'men')} traded, or cut with money still owed, against ${n.usual.toFixed(1)} on an average team: ${part(cut)}`,
      ...(raw !== total ? [`It never goes past ${points(cfg.nameMost)}.`] : []),
    ],
  };
}

/** Said before a trade or a cut that would break a promise. */
export const breakWords = (name: string, v: Vow, cfg: WordConfig = DEFAULT_WORD_CONFIG): string =>
  `You promised ${name}: “${PROMISE_TITLES[v.kind].replace('next season', `in ${v.season}`)}” This breaks it. ${vowCost({ ...v, state: 'broken' }, cfg)}`;
