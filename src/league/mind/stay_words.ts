/**
 * A man's say in plain words, with its real size: every percent is the reason's own points (stay.ts), every fact the one
 * it was worked out from. Before (`beforeWords`): ranges, hedged by what you know of him. After (`afterWords`): what he
 * asked and why. Pure.
 */
import { DEFAULT_CONTRACT_CONFIG, type ContractConfig } from '../../franchise/contracts';
import { DEFAULT_STAY_CONFIG, ALL_REASONS, type Range, type StayAnswer, type StayConfig, type StayFacts, type StayPoints, type StayReason } from './stay';
import type { StayPreview } from './stay_before';
import { DEFAULT_SUMMERS_CONFIG } from './summers';

const whole = (x: number): number => Math.round(Math.abs(x));
export const moneyWords = (k: number): string => (k >= 1000 ? `$${(k / 1000).toFixed(1)}M` : `$${Math.round(k)}K`);

/** "5% more", "3% to 8% less", "4% less to 6% more"; null when it comes to nothing. */
export function shareWords(r: Range): string | null {
  const lo = Math.round(r.lo) + 0, hi = Math.round(r.hi) + 0;
  if (!lo && !hi) return null;
  if (lo === hi) return `${whole(lo)}% ${lo > 0 ? 'more' : 'less'}`;
  if (lo < 0 && hi > 0) return `${-lo}% less to ${hi}% more`;
  const [a, b] = hi <= 0 ? [-hi, -lo] : [lo, hi], way = hi <= 0 ? 'less' : 'more';
  return a ? `${a}% to ${b}% ${way}` : `up to ${b}% ${way}`;
}

const seasons = (n: number): string => `${n} season${n === 1 ? '' : 's'}`;
const record = (f: Pick<StayFacts, 'won' | 'lost' | 'tied'>): string => `${f.won}-${f.lost}${f.tied ? `-${f.tied}` : ''}`;

/** The fact behind each reason, for this man; null when it has nothing to say. */
export function reasonFact(r: StayReason, f: StayFacts): string | null {
  if (r === 'years') return f.atLeast ? null : f.years <= 1 ? 'Has only been here a season' : `${seasons(f.years)} here`;
  if (r === 'record') return f.won + f.lost + f.tied ? `Your record is ${record(f)}` : null;
  if (r === 'late') return f.lost > f.won ? `He will be ${f.age}, with few seasons left to win` : `He will be ${f.age}, and wins here`;
  if (r === 'job') return f.wouldStart === f.starts ? null : f.starts ? 'Starts here, and would not on most teams' : 'Sits here, and would start on most teams';
  if (r === 'promise') return 'What you promised him';
  if (r === 'word') return f.word!.him > 0 ? 'You broke your word to him' : 'You kept your word to him';
  if (r === 'name') return f.word!.name > 0 ? 'What your team is known for' : 'Your team is known for doing right by its men';
  if (r === 'money') return 'How much money matters to him';
  return 'One of the best at his position, so others want him';
}

/** The reason on its own, once the summer is over and only its share is on record. */
export const REASON_LABELS: Record<StayReason, readonly [less: string, more: string]> = {
  years: ['His years here', 'Few years here'],
  record: ['Your winning season', 'Your losing season'],
  late: ['Late in his career, on a winner', 'Late in his career, on a loser'],
  job: ['Starts here, would not on most teams', 'Sat here, would start on most teams'],
  money: ['Easygoing about money', 'Ambitious about money'],
  star: ['', 'Among the best at his position'],
  promise: ['What you promised him', ''],
  word: ['You kept your word to him', 'You broke your word to him'],
  name: ['Your team is known for doing right by its men', 'What your team is known for'],
};

/** Known to lean one way or the other, his feeling about money is said outright. */
const moneyFact = (r: StayReason, x: Range, fact: string | null): string | null =>
  (r !== 'money' ? fact : x.lo >= 0.5 ? REASON_LABELS.money[1] : x.hi <= -0.5 ? REASON_LABELS.money[0] : fact);

/** Said once above the list. `priced`: a game has been played, so prices can be told; `playing`: the season is still on. */
export const beforeNote = (priced: boolean, playing: boolean): string =>
  `${playing ? 'The rest of the season and the coming summer' : 'The coming summer'}, played out ${DEFAULT_SUMMERS_CONFIG.draws} times with different luck. ${priced ? `A price is what he asked in the middle ${Math.round(10 * DEFAULT_SUMMERS_CONFIG.covers)} of every 10 summers your staff wanted him back.` : 'Prices come once the season is under way: they follow the film.'} His reasons are as things stand today.`;

/** "about 3 of 10"; null when it hardly ever happens. */
const tenths = (x: number): string | null => { const n = Math.round(10 * x); return n ? `about ${n} of 10` : null; };
const SURE = 0.95;

/** How the summers went for him, in a line. */
function summerWords(p: StayPreview): string {
  const s = p.summers, a = s.asked, lo = a && moneyWords(a.lo), hi = a && moneyWords(a.hi), price = a ? `${lo === hi ? lo : `${lo} to ${hi}`} a season` : null;
  if (s.gone === 1) return p.staff === 'practice' || p.staff === 'tooOld' ? 'Will be let go' : 'Will very likely be let go';
  if (s.signed >= SURE) return price ? `Very likely stays, for ${price}` : 'Very likely stays';
  if (s.gone >= SURE) return 'Will very likely be let go';
  if (s.left >= SURE) return 'Will very likely leave';
  if (s.retired >= SURE) return 'Will very likely retire';
  const often = tenths(s.signed);
  return `${often ? `Stays in ${often} summers` : 'Hardly ever stays'}${price ? `. Would ask ${price}` : ''}`;
}

/** What else happened, most often first; null when nothing did often enough to say. */
function otherWords(p: StayPreview): string | null {
  const s = p.summers, all: [number, string][] = [[s.gone, 'your staff lets him go'], [s.left, 'he wants more than any team pays, and leaves'], [s.noRoom, 'there is no room for his price'], [s.retired, 'he retires']];
  if ([s.signed, ...all.map(([x]) => x)].some((x) => x >= SURE)) return null;
  const said = all.filter(([x]) => tenths(x)).sort((a, b) => b[0] - a[0]).map(([x, t]) => `In ${tenths(x)}, ${t}.`);
  return said.length ? said.join(' ') : null;
}

export interface StayLine { reason: StayReason; text: string }

/** Largest first. */
const bySize = (size: (r: StayReason) => number): StayReason[] => [...ALL_REASONS].sort((a, b) => size(b) - size(a) || ALL_REASONS.indexOf(a) - ALL_REASONS.indexOf(b));

export interface StayWords { headline: string; /** What else might happen, and how often. */ else: string | null; staff: string; lines: StayLine[]; act: string | null }

/** Before: what he is weighing today, and what would change it. */
export function beforeWords(p: StayPreview, contracts: ContractConfig = DEFAULT_CONTRACT_CONFIG): StayWords {
  const wanted = p.summers.gone + p.summers.retired < 1;
  const staff = {
    wants: 'Your staff would keep him today, at the market price.',
    noRoom: `Your staff would keep him today if it had the room under the cap.`,
    tooOld: `Your staff lets men go once they are past ${contracts.resignMaxAge}.`,
    notGoodEnough: `Your staff would let him go today: it keeps men better than ${Math.round(contracts.resignPct * 100)}% of the league at their position.`,
    practice: 'On the practice squad: those deals always end.',
  }[p.staff];
  const at = (r: StayReason): Range => p.range.points[r] ?? { lo: 0, hi: 0 };
  const lines = bySize((r) => Math.max(Math.abs(at(r).lo), Math.abs(at(r).hi))).flatMap((reason) => {
    const s = shareWords(at(reason)), fact = s && moneyFact(reason, at(reason), reasonFact(reason, p.facts));
    return s && fact ? [{ reason, text: `${fact}: ${s}` }] : [];
  });
  // Only what a person can still change, and only when it would. Promised a job, he already counts it: starting him now adds little.
  const job = p.facts.word?.start ? 0 : p.range.points.job.hi, act = !wanted || !p.open ? null
    : job >= 0.5 ? `If he is your starter when the season ends, ${shareWords(p.range.points.job)!.replace(' more', '')} comes off what he asks.`
    : p.summers.signed >= SURE ? null : p.gamesLeft > 0 && p.range.points.record.hi >= 0.5 ? 'Every win brings his price down.' : 'You can still trade him before the season ends.';
  return { headline: summerWords(p), else: otherWords(p), staff, lines: wanted ? lines : [], act };
}

/** After: what he did and what it came to. */
export function afterWords(a: StayAnswer, cfg: StayConfig = DEFAULT_STAY_CONFIG): { headline: string; lines: StayLine[] } {
  const total = ALL_REASONS.reduce((s, r) => s + (a.points[r] ?? 0), 0), share = shareWords({ lo: (100 * a.asked) / a.market - 100, hi: (100 * a.asked) / a.market - 100 });
  const headline = a.outcome === 'left' ? `Left. He wanted ${Math.max(cfg.leaveAt + 1, Math.ceil(total))}% over the market to stay, and no team pays more than ${cfg.leaveAt}%`
    : a.outcome === 'noRoom' ? `Let go. He asked ${moneyWords(a.asked)} a season, and there was no room under the cap`
    : `Stayed for ${moneyWords(a.asked)} a season, ${share ? `${share} than the market` : 'the market price'}`;
  return { headline, lines: reasonLines(a.points, a.years) };
}

const reasonLines = (points: StayPoints, years: number): StayLine[] => bySize((r) => Math.abs(points[r] ?? 0)).flatMap((reason) => {
  const x = points[reason] ?? 0, s = shareWords({ lo: x, hi: x });
  return s ? [{ reason, text: `${reason === 'years' && years ? `${seasons(years)} here` : REASON_LABELS[reason][x > 0 ? 1 : 0]}: ${s}` }] : [];
});
