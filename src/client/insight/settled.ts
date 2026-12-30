/**
 * Story, "Has football settled?": the long-run league test's question (src/league/longrun/verdict.ts) asked of this
 * league, once it has 20 seasons of plays. From the rollups alone. DOM only.
 */
import { DEFAULT_GRIP, DEFAULT_VERDICT_CONFIG, judgeLeague, settledNow, type SettledNow } from '../../league/longrun/verdict';
import type { SeasonFamilies } from '../../league/longrun/record';
import { decadesOf, type Vocabulary } from '../../league/insight';
import type { SeasonRollup } from '../../league/warehouse';
import { el } from '../ui';
import { link, section, table, type Nav } from './shell';
import { pct, span } from './words';

/** The rollups' concepts as the verdict reads them. */
export const familiesOfRollups = (rs: readonly SeasonRollup[]): SeasonFamilies[] =>
  rs.map((r) => ({ season: r.season, year: r.season, snaps: r.total[0], epa: r.total[1], families: Object.fromEntries(Object.entries(r.cubes.family).map(([k, l]) => [k, [l[0], l[1]]])) }));

const C = DEFAULT_VERDICT_CONFIG, WAIT = C.decade * C.settledDecades;
const plural = (n: number, w: string): string => `${n} ${w}${n === 1 ? '' : 's'}`;

export const SETTLED_WORDS = {
  title: 'Has football settled?',
  answer: { open: 'Not yet', settled: 'Yes', takenOver: 'One idea has taken over' } as Record<SettledNow['answer'], string>,
  rule: `Settled means ${WAIT} seasons in a row with no new number one and nothing new in the ${C.topN} concepts run most.`,
  over: `Taken over means that for ${C.failStreak} seasons in a row or more, one concept has been run on ${Math.round(DEFAULT_GRIP.share * 100)}% of snaps or more, or has been far better than every other.`,
  /** The answer's reasons: the last new number one, the last new idea, and how long ago. */
  why: (s: SettledNow, v: Vocabulary): string[] => [
    ...(s.answer === 'takenOver' && s.grip && s.grip.length >= C.failStreak ? [`${v.family(s.grip.family)} has been ${Math.round(DEFAULT_GRIP.share * 100)}% of snaps or more for ${plural(s.grip.length, 'season')} in a row, and was ${pct(s.grip.share)} of the last one.`] : []),
    ...(s.answer === 'takenOver' && s.streak && s.streak.length >= C.failStreak && !(s.grip && s.grip.length >= C.failStreak && s.grip.family !== s.streak.family) ? [`${v.family(s.streak.family)} has been far better than everything else for ${plural(s.streak.length, 'season')} in a row.`] : []),
    s.since === null ? `${s.number1 ? v.family(s.number1) : 'The same concept'} has been run most in all ${s.seasons} seasons.` : `${v.family(s.number1 ?? '')} has been run most since ${s.since}, when it passed ${v.family(s.from ?? '')}.`,
    s.lastNew ? `The last new idea to reach the top ${C.topN}: ${s.lastNew.families.map((f) => v.family(f)).join(' and ')}, in ${s.lastNew.season}.` : `Nothing new has reached the top ${C.topN} since the first season.`,
    ...(s.answer === 'open' && s.quiet > 0 ? [`That makes ${plural(s.quiet, 'season')} with nothing new. It would settle after ${WAIT}.`] : []),
    ...(s.answer === 'settled' ? [`That makes ${plural(s.quiet, 'season')} with nothing new.`] : []),
  ],
};

export function settledSection(nav: Nav): HTMLElement | null {
  const seasons = familiesOfRollups(nav.src.rollups()), s = settledNow(seasons), v = nav.src.vocabulary, W = SETTLED_WORDS;
  if (!s) return null;
  // A decade's page counts from the league's first season: a row links to it when both start the same year.
  const starts = new Set(decadesOf(nav.src.rollups(), nav.src.seasonLines(), undefined, 1, v).map((d) => d.from));
  const j = judgeLeague(seasons), all = s.number1 && nav.src.rollups().length;
  return section(W.title, [
    el('p', { className: 'ins-settled', text: W.answer[s.answer] }),
    ...W.why(s, v).map((t) => el('p', { className: 'ins-settled-why', text: t })),
    table([{ label: 'Seasons' }, { label: 'New number ones', num: true }, { label: `New in the top ${C.topN}`, num: true }],
      j.decades.map((d) => ({ cells: [span(d.from, d.to), String(d.changes), String(d.newTop)], ...(starts.has(d.from) ? { go: () => nav.go({ k: 'decade', from: d.from }) } : {}) }))),
    el('p', { className: 'ins-note', text: s.answer === 'takenOver' ? W.over : W.rule }),
    all ? link(`${v.family(s.number1!)} ›`, () => nav.go({ k: 'family', key: s.number1! })) : null,
  ]);
}
