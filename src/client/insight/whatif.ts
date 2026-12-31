/**
 * "Compare with the original" for a rewound file: the file it came from against this one, from the season it
 * branched on. Champions, the concept run most, points a game and each season's best player, season by season with
 * where they parted marked; then the two spans' numbers and top concepts. Every number comes from
 * src/league/insight/whatif.ts (pure, tested). DOM only.
 */
import { whatIf, type Comparison, type InsightSource, type PlayerSeasonRow, type WhatIf, type WhatIfSide } from '../../league/insight';
import { chartBox } from '../viz/box';
import { barList } from '../viz/charts';
import { el } from '../ui';
import { button } from '../ds/components';
import { grid, head, kpi, later, section, table, type Nav } from './shell';
import { delta, epa, one, pct, unitWords } from './words';

const page = (kids: (Node | null)[]): HTMLElement => el('div', { className: 'ins-page ins-whatif' }, kids.filter((k): k is Node => !!k));

/** The "Compare with the original" row for the Story page (rewound files only: the host sets `ctx.whatIf`). */
export function whatIfLink(nav: Nav): HTMLElement | null {
  const w = nav.ctx.whatIf;
  if (!w) return null;
  return el('div', { className: 'ins-whatif-cta' }, [
    el('p', { className: 'ins-note', text: `This file was started from another one's ${w.from} season.` }),
    button('Compare with the original', () => nav.go({ k: 'whatif' }), 'secondary', 'ins-whatif-btn'),
  ]);
}

async function rowsBySeason(src: InsightSource, seasons: readonly number[]): Promise<Map<number, PlayerSeasonRow[]>> {
  const m = new Map<number, PlayerSeasonRow[]>();
  if (!src.playerSeasons) return m;
  for (const s of seasons) { const r = await src.playerSeasons(s).catch(() => null); if (r) m.set(s, r); }
  return m;
}

/** A value that parted from the original's, marked. */
const cell = (text: string, split: boolean): Node => (split ? el('span', { className: 'ins-split', text }) : document.createTextNode(text));

/** The words and the ways on that the two histories are drawn with: a rewound file's page, or a Look ahead (../league/look_page.ts). */
export interface WhatIfWords {
  /** What each side is called. */
  a: string;
  b: string;
  team(id: string): { name: string; abbr: string };
  family(key: string): string;
  /** A concept's colour, the same on both sides. */
  slot(key: string): number;
  /** Where a row leads (absent: nowhere, there is no page behind it). */
  go?: (to: { season: number } | { family: string } | { player: string }) => void;
  /** How a season missing on side `b` reads. */
  missing?: string;
}

/** Season by season on both sides: champions, the concept run most, points a game, the best player; underlined where `b` parted from `a`. */
export function whatIfSeasons(d: WhatIf, w: WhatIfWords, notes: { champions?: string } = {}): HTMLElement[] {
  const team = (t: string | null): string => (t ? w.team(t).name : '–'), fam = (k: string | null): string => (k ? w.family(k) : '–');
  const starWords = (s: WhatIfSide['star']): string => (s ? `${s.name} (${s.position}, ${w.team(s.team).abbr}) ${one(s.points)}` : '–');
  const go = (to: Parameters<NonNullable<WhatIfWords['go']>>[0] | null): { go?: () => void } => (to && w.go ? { go: () => w.go!(to) } : {});
  const cols = [{ label: 'Season' }, { label: w.a }, { label: w.b }];
  return [
    section('Champions', [table(cols, d.seasons.map((s) => ({ cells: [String(s.season), team(s.a?.champion ?? null), cell(s.b ? team(s.b.champion) : w.missing ?? 'not played yet', s.differs.champion)], ...go(s.b ? { season: s.season } : null) })))], notes.champions ? { note: notes.champions } : {}),
    section('The concept run most', [table(cols, d.seasons.map((s) => ({ cells: [String(s.season), s.a ? fam(s.a.family) : '–', cell(s.b ? fam(s.b.family) : '–', s.differs.family)], ...go(s.b?.family ? { family: s.b.family } : null) })))]),
    section('Points a game', [table([{ label: 'Season' }, { label: w.a, num: true }, { label: w.b, num: true }, { label: 'Change', num: true }],
      d.seasons.map((s) => ({ cells: [String(s.season), one(s.a?.points ?? null), cell(one(s.b?.points ?? null), s.differs.points), delta(s.a?.points ?? null, s.b?.points ?? null, 'points') ?? '–'] })))]),
    ...(d.seasons.some((s) => s.a?.star || s.b?.star) ? [section('Best player (fantasy points, PPR)', [table(cols,
      d.seasons.map((s) => ({ cells: [String(s.season), starWords(s.a?.star ?? null), cell(starWords(s.b?.star ?? null), s.differs.star)], ...go(s.b?.star ? { player: s.b.star.id } : null) })))])] : []),
  ];
}

/** Each side's top concepts over the whole span, as bars. */
export function whatIfConcepts(n: Comparison, w: WhatIfWords): HTMLElement {
  const bars = (s: Comparison['a'], name: string): HTMLElement => chartBox((wd) => barList(s.top.map((x) => ({ key: x.key, label: x.label, value: x.share, slot: w.slot(x.key), note: `${epa(x.epa)} a play` })), wd, { fmt: (x) => pct(x, 1), label: `${name}: top concepts` }), { caption: `${name}, ${s.seasons}` });
  return grid([bars(n.a, w.a), bars(n.b, w.b)], 'ins-two');
}

export function whatIfPage(nav: Nav): HTMLElement {
  const w = nav.ctx.whatIf;
  if (!w) return page([head('Not here', 'This file wasn\'t started from another one.')]);
  const b = nav.src, v = b.vocabulary;
  return page([
    head(`What if · from ${w.from}`, 'This file against the original', `The same league up to ${w.from}; from there, two histories. Underlined: where this file parted from the original.`),
    later(async () => {
      const a = await w.load();
      if (!a) return null;
      const seasons = [...new Set([...a.seasons(), ...b.seasons()])].filter((s) => s >= w.from);
      const [pa, pb] = await Promise.all([rowsBySeason(a, seasons), rowsBySeason(b, seasons)]);
      const d = whatIf(a, b, w.from, { a: pa, b: pb });
      const words: WhatIfWords = {
        a: 'Original', b: 'This file', team: (t) => v.team(t), family: (k) => v.family(k), slot: (k) => nav.famSlots.get(k) ?? 0,
        go: (to) => nav.go('season' in to ? { k: 'season', season: to.season } : 'family' in to ? { k: 'family', key: to.family } : { k: 'player', id: to.player }),
      };
      const split = d.firstSplit;
      return el('div', {}, [
        grid([
          kpi('Seasons side by side', String(d.shared.length), { sub: d.shared.length ? `${d.shared[0]}–${d.shared[d.shared.length - 1]}` : 'none yet' }),
          kpi('First parted', split ? String(split.season) : '–', { sub: split ? split.what.map((x) => ({ champion: 'champion', family: 'top concept', points: 'points a game', star: 'best player' })[x]).join(', ') : 'nothing counted differs yet' }),
          kpi('Different champions', `${d.championsDiffer} of ${d.shared.length}`),
        ], 'ins-kpis'),
        ...whatIfSeasons(d, words, { champions: 'Tap a season for this file\'s season page.' }),
        ...(d.numbers ? [section(`From ${w.from} on`, [
          table([{ label: '' }, { label: 'Original', num: true }, { label: 'This file', num: true }, { label: 'Change', num: true }],
            d.numbers.rows.map((x) => ({ cells: [x.label, unitWords(x.a, x.unit), unitWords(x.b, x.unit), delta(x.a, x.b, x.unit) ?? '–'] }))),
          whatIfConcepts(d.numbers, words),
        ], { note: 'Every season each side has played from the branch on, pooled.' })] : []),
      ]);
    }, 'Reading the original…', 'The original\'s seasons aren\'t on this device.'),
  ]);
}
