/** How a man grows and fades, in words and as a bar of ages with him on it. The rows are pure; `ageBar` draws. */
import { ageOf, careerAges, DEV_CURVES, overall, type Player } from '../../franchise';
import { h, mount, t, type SvgNode } from '../teams/svg';

export interface Growth { text: string; /** Young enough to grow, but at his ceiling already. */ capped: boolean; age: number; peakAge: number; declineAge: number }

/** "Late bloomer: peaks at 28, fades from 32", with his position's own years in it. */
export function growthOf(p: Player, year: number): Growth {
  const { peakAge, declineAge } = careerAges(p), label = p.devCurve === 'standard' ? 'Usual growth' : DEV_CURVES[p.devCurve].label;
  return { text: `${label}: peaks at ${peakAge}, fades from ${declineAge}`, capped: ageOf(p, year) < peakAge && overall(p) >= p.potential, age: ageOf(p, year), peakAge, declineAge };
}

const BAR = { w: 260, h: 34, y: 12, thick: 8, from: 20, past: 5, least: 36 };

/** The bar: growing, at his peak, fading; the two ages under it and his own above. */
export function ageBarNode(g: Growth): SvgNode {
  const from = Math.min(BAR.from, g.age), to = Math.max(BAR.least, g.declineAge + BAR.past, g.age + 1);
  const x = (a: number): number => Math.round(((a - from) / (to - from)) * BAR.w * 10) / 10;
  const part = (a: number, b: number, cls: string): SvgNode => h('rect', { x: x(a), y: BAR.y, width: Math.max(0, x(b) - x(a)), height: BAR.thick, class: cls });
  const at = x(g.age), mark = Math.min(BAR.w - 4, Math.max(4, at)), said = Math.min(BAR.w - 12, Math.max(12, at));
  return h('svg', { viewBox: `0 0 ${BAR.w} ${BAR.h}`, class: 'xc-age', role: 'img', 'aria-label': `Age ${g.age}. ${g.text}.` }, [
    part(from, g.peakAge, 'xc-age-up'), part(g.peakAge, g.declineAge, 'xc-age-top'), part(g.declineAge, to, 'xc-age-down'),
    h('rect', { x: mark - 1.5, y: BAR.y - 2, width: 3, height: BAR.thick + 4, class: 'xc-age-now' }),
    t('text', { x: said, y: BAR.y - 4, 'text-anchor': 'middle', class: 'xc-age-txt now' }, String(g.age)),
    t('text', { x: x(g.peakAge), y: BAR.h - 2, 'text-anchor': 'middle', class: 'xc-age-txt' }, String(g.peakAge)),
    t('text', { x: x(g.declineAge), y: BAR.h - 2, 'text-anchor': 'middle', class: 'xc-age-txt' }, String(g.declineAge)),
  ]);
}
export const ageBar = (g: Growth): SVGElement => mount(ageBarNode(g));
