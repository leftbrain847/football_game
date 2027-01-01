/**
 * What who he is changes in the game: one list, in the words a person reads. A score or a label is here only if some
 * code acts on it, and its size is worked out from that code's own functions and settings, never typed in. Whatever
 * is not on the list does nothing, and `idleScores` says so. It reads what you know of him (`Character`, a prospect's
 * hidden ceiling and curve left hidden), never his true scores. Pure.
 *
 * To add one: a new entry in `IMPACTS` with the scores or labels it comes from; `on` when it stands behind a switch.
 */
import { PERSONALITY_KEYS, TRAITS, type PersonalityKey, type TraitId } from '../../franchise/config';
import type { Known } from '../../franchise/explore/source';
import { DEFAULT_CHARACTER_CONFIG, type Character } from '../../franchise/mind/character';
import { ageOf, careerAges, overall } from '../../franchise/player';
import type { Player } from '../../franchise/types';
import { DEFAULT_LEAGUE_SIM_CONFIG, type LeagueSimConfig } from '../config';
import { growthRate, growthShown } from '../develop';
import { DEFAULT_STAY_CONFIG, stayPoints, type StayFacts } from './stay';
import { shareWords } from './stay_words';
import { DEFAULT_WORD_CONFIG, belief, wordRules } from './word';
import { DEFAULT_MENTOR_CONFIG, canTeach, teachingShare } from './mentor';

export interface ImpactContext {
  /** Read his body, age, position and contract from it; never `personality`, and `devCurve`, `potential`, `traits` only when `known` allows. */
  player: Player;
  /** The season now or next to be played. */
  year: number;
  character: Character;
  /** What scouting has shown of a prospect; null = a man in the league, whose curve, ceiling and labels are known. */
  known: Known | null;
  cfg: LeagueSimConfig;
}

export interface Impact {
  id: string;
  /** What it comes from, shown beside that score or label. */
  scores?: readonly PersonalityKey[];
  labels?: readonly TraitId[];
  /** Behind a switch: false while it is off, and then the list is as if it weren't there. Absent: always on. */
  on?: () => boolean;
  /** One plain line with its size, or null when it says nothing about this man. */
  say: (c: ImpactContext, from: PersonalityKey | TraitId) => string | null;
}

const SHOWN = 0.05;
const points = (lo: number, hi: number): string => {
  const a = lo.toFixed(1), b = hi.toFixed(1);
  return `${a === b ? a : `${a} to ${b}`} overall point${b === '1.0' && a === b ? '' : 's'}`;
};

/** His growth against a man of average work ethic, in overall points a year: over the range you know his work ethic to. */
export function growthEdge(c: ImpactContext): { lo: number; hi: number } {
  const e = c.character.workEthic, aging = c.cfg.aging, avg = DEFAULT_CHARACTER_CONFIG.prior.mean;
  // A prospect's curve is hidden: the standard one stands in, or the size would give it away.
  const p = { position: c.player.position, devCurve: c.known ? c.known.devCurve ?? 'standard' : c.player.devCurve };
  const shown = growthShown(p, aging);
  const at = (w: number): number => shown * (growthRate(p, Math.min(100, Math.max(0, w)), aging) - growthRate(p, avg, aging));
  return { lo: at(e.mean - e.sd), hi: at(e.mean + e.sd) };
}

function growthLine(c: ImpactContext): string {
  const { player: p, known } = c;
  let until = 'while he is still growing';
  if (!known) {
    const { peakAge } = careerAges(p);
    // The next offseason ages him into year + 1.
    if (ageOf(p, c.year + 1) >= peakAge) return 'Work ethic only speeds up growth, and he is done growing.';
    if (overall(p) >= p.potential) return 'Work ethic only speeds up growth, and he has reached his ceiling.';
    until = `until he is ${peakAge}`;
  }
  const { lo, hi } = growthEdge(c);
  if (lo >= SHOWN) return `Grows ${points(lo, hi)} a year faster than an average worker ${until}, never past his ceiling.`;
  if (hi <= -SHOWN) return `Grows ${points(-hi, -lo)} a year slower than an average worker ${until}.`;
  if (hi < SHOWN && lo > -SHOWN) return `Grows about as fast as an average worker ${until}.`;
  if (lo > -SHOWN) return `Grows up to ${points(hi, hi)} a year faster than an average worker ${until}, never past his ceiling.`;
  if (hi < SHOWN) return `Grows up to ${points(-lo, -lo)} a year slower than an average worker ${until}.`;
  return `Could grow anywhere from ${Math.abs(lo).toFixed(1)} overall points a year slower than an average worker to ${Math.abs(hi).toFixed(1)} faster, ${until}.`;
}

function hurtLine(c: ImpactContext, label: TraitId): string | null {
  const m = c.cfg.game.injury.traits[label];
  if (m === undefined || m === 1) return null;
  const pct = Math.round(Math.abs(m - 1) * 100);
  return `${pct}% ${m > 1 ? 'more' : 'less'} likely than another man to be hurt by the same hit.`;
}

/** A man with nothing to weigh but what is asked about. */
const EVEN: StayFacts = { years: DEFAULT_STAY_CONFIG.usualYears, atLeast: false, won: 0, lost: 0, tied: 0, starts: true, wouldStart: true, age: 26, pct: 0 };

/** What a score of his does to his price when his deal ends (stay.ts), over the range you know it to. */
function stayLine(c: ImpactContext, from: PersonalityKey): string | null {
  const S = c.cfg.stay ?? DEFAULT_STAY_CONFIG, e = c.character[from], ends = [Math.max(0, e.mean - e.sd), Math.min(100, e.mean + e.sd)];
  const share = (f: Partial<StayFacts>, reason: 'years' | 'record' | 'money' | 'job'): string | null => {
    const v = ends.map((x) => stayPoints({ ...EVEN, years: S.usualYears, ...f }, { loyalty: S.middle, ambition: S.middle, [from]: x }, S)[reason]);
    return shareWords({ lo: Math.min(...v), hi: Math.max(...v) });
  };
  if (from === 'loyalty') { const s = share({ years: S.fullYears }, 'years'); return `When his deal ends, ${S.fullYears} seasons with you would have him ask ${s ? `${s} than the market` : 'the market price all the same'}.`; }
  const money = share({}, 'money'), lose = share({ won: 5, lost: 12 }, 'record'), bench = share({ starts: false }, 'job');
  return `When his deal ends, ${money ? `he asks ${money} for the money itself` : 'he cares about money as much as most'}${lose ? `, ${lose} after a 5-12 season` : ''}${bench ? `, and ${bench} if he sits here and would start on most teams` : ''}.`;
}

/** What loyalty does to the worth of a promise that he's safe (word.ts), from a team with no record yet. */
function wordLine(c: ImpactContext): string | null {
  const S = c.cfg.stay ?? DEFAULT_STAY_CONFIG, W = c.cfg.word ?? DEFAULT_WORD_CONFIG, e = c.character.loyalty, word = { start: 0, safe: W.safePoints * belief({ kept: 0, broken: 0 }, W), him: 0, name: 0 };
  const v = [Math.max(0, e.mean - e.sd), Math.min(100, e.mean + e.sd)].map((loyalty) => stayPoints({ ...EVEN, word }, { loyalty, ambition: S.middle }, S).promise!), size = shareWords({ lo: Math.min(...v), hi: Math.max(...v) });
  return size ? `Promised he won't be traded or cut, he asks ${size}, if you have no record of breaking your word.` : null;
}

/** Overall points a year a share of growth from a teacher is worth to the usual pupil at a position. */
export const lessonPoints = (position: Player['position'], share: number, aging: LeagueSimConfig['aging']): number => {
  const pupil = { position, devCurve: 'standard' as const }, avg = DEFAULT_CHARACTER_CONFIG.prior.mean;
  return growthShown(pupil, aging) * (growthRate(pupil, avg, aging, share) - growthRate(pupil, avg, aging));
};

function teachLine(c: ImpactContext, from: PersonalityKey | TraitId): string {
  const M = c.cfg.mentor ?? DEFAULT_MENTOR_CONFIG, e = c.character.leadership, at = (share: number): number => lessonPoints(c.player.position, share, c.cfg.aging);
  const when = canTeach(c.player, M) ? '' : `From season ${M.minSeasons} of his career: `;
  const who = `${when ? 'y' : 'Y'}oung men at his position who aren't as good as him yet`;
  if (from === 'mentor') { const more = at(M.label); return `${when}${who} grow another ${points(more, more)} a year faster with him on the team, unless someone there teaches better.`; }
  const also = { workEthic: c.character.workEthic.mean, seasons: Math.max(M.minSeasons, c.player.experience + 1) };
  const lo = at(teachingShare(Math.max(0, e.mean - e.sd), false, M, also)), hi = at(teachingShare(Math.min(100, e.mean + e.sd), false, M, also));
  const labelled = (c.known ? c.known.traits ?? [] : c.player.traits).includes('mentor');
  if (hi < SHOWN) return labelled ? 'His leadership adds nothing to what he teaches.' : "Not enough of a leader to speed up anyone's growth.";
  return `${when}${who} ${lo < SHOWN ? `may grow up to ${points(hi, hi)}` : `grow ${points(lo, hi)}`} a year faster with him on the team, unless someone there teaches better.`;
}

export const IMPACTS: readonly Impact[] = [
  { id: 'growth', scores: ['workEthic'], say: (c) => growthLine(c) },
  { id: 'stay', scores: ['loyalty', 'ambition'], on: () => DEFAULT_STAY_CONFIG.enabled, say: (c, from) => stayLine(c, from as PersonalityKey) },
  { id: 'word', scores: ['loyalty'], on: () => wordRules({}) !== null, say: (c) => wordLine(c) },
  { id: 'durability', labels: ['iron_man', 'brittle'], say: (c, from) => hurtLine(c, from as TraitId) },
  { id: 'teaching', scores: ['leadership'], labels: ['mentor'], on: () => DEFAULT_MENTOR_CONFIG.enabled, say: teachLine },
];

const live = (list: readonly Impact[]): Impact[] => list.filter((i) => i.on?.() ?? true);

export interface ImpactLine { impact: string; from: PersonalityKey | TraitId; text: string }

/** Everything about who he is that changes something for him: his scores first, then his labels. */
export function impactsOf(c: Omit<ImpactContext, 'cfg'> & { cfg?: LeagueSimConfig }, list: readonly Impact[] = IMPACTS): ImpactLine[] {
  const ctx: ImpactContext = { ...c, cfg: c.cfg ?? DEFAULT_LEAGUE_SIM_CONFIG };
  const labels = c.known ? c.known.traits ?? [] : c.player.traits, on = live(list), out: ImpactLine[] = [];
  const add = (i: Impact, from: PersonalityKey | TraitId): void => { const text = i.say(ctx, from); if (text) out.push({ impact: i.id, from, text }); };
  for (const k of PERSONALITY_KEYS) for (const i of on) if (i.scores?.includes(k)) add(i, k);
  for (const l of labels) for (const i of on) if (i.labels?.includes(l)) add(i, l);
  return out;
}

/** The scores nothing in the game acts on yet. */
export const idleScores = (list: readonly Impact[] = IMPACTS): PersonalityKey[] => PERSONALITY_KEYS.filter((k) => !live(list).some((i) => i.scores?.includes(k)));
/** The labels nothing in the game acts on yet. */
export const idleLabels = (list: readonly Impact[] = IMPACTS): TraitId[] => (Object.keys(TRAITS) as TraitId[]).filter((k) => !live(list).some((i) => i.labels?.includes(k)));
