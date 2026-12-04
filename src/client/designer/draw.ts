/**
 * The designer's field as SVG data (pure, tested without a browser): the line, the five linemen, the QB and the five
 * eligibles, each route as drawn, the run's path. Field yards are SVG units (x to the offense's right, downfield up),
 * so the screen maps a finger to a spot with the SVG's own transform. Colours come from classes (designer.css); no
 * style attributes, text as text.
 */
import { DEFAULT_GAME_CONFIG, lineXsOf, resolveConfig } from '../../../engine/src';
import { coveredMen, manLabel, routeShown, runPathShown, type PlayDesign, type Pt } from '../../league/adapt/design';
import { h, t, type SvgNode } from '../teams/svg';

export const FIELD_VIEW = {
  /** Yards shown either side of the ball, behind it and past it. */
  halfWidth: 27,
  behind: 12,
  ahead: 26,
  /** Player marks, yards. */
  manR: 1.5,
  lineman: 1.7,
  /** Yard lines every this many yards. */
  every: 5,
};

/** The SVG's viewBox for the field. */
export const viewBoxOf = (v = FIELD_VIEW): string => `${-v.halfWidth} ${-v.ahead} ${v.halfWidth * 2} ${v.ahead + v.behind}`;

const pts = (p: readonly Pt[]): string => p.map((q) => `${q.x},${-q.y}`).join(' ');

/** Short mark on a man: X/Z/H by side for receivers, Y for a tight end, the back's B. */
function mark(d: PlayDesign, i: number): string {
  const m = d.men[i]!;
  if (m.role === 'TE') return 'Y';
  if (m.role === 'RB') return 'B';
  return m.at.y === 0 ? (m.at.x < 0 ? 'X' : 'Z') : 'H';
}

export interface DrawState { selected: number | null; qbSelected?: boolean }

/** The whole field for a design. Men carry `data-man` (index) and the QB `data-qb` so the screen can hit-test. */
export function drawField(d: PlayDesign, s: DrawState, v = FIELD_VIEW): SvgNode {
  const lines: SvgNode[] = [];
  for (let y = -Math.floor(v.behind / v.every) * v.every; y <= v.ahead; y += v.every) {
    if (y === 0) continue;
    lines.push(h('line', { class: 'dz-yard', x1: -v.halfWidth, x2: v.halfWidth, y1: -y, y2: -y }));
  }
  const line = lineXsOf(resolveConfig(DEFAULT_GAME_CONFIG, { formation: { unbalanced: d.unbalanced } }), 0);
  const covered = new Set(coveredMen(d));
  const routes: SvgNode[] = [];
  d.men.forEach((_, i) => {
    const p = routeShown(d, i);
    if (p.length > 1) routes.push(h('polyline', { class: `dz-route${s.selected === i ? ' on' : ''}${covered.has(i) && d.kind === 'pass' ? ' bad' : ''}`, points: pts(p), 'marker-end': 'url(#dz-arrow)' }));
  });
  if (d.kind === 'run') {
    const p = runPathShown(d);
    if (p.length > 1) routes.push(h('polyline', { class: `dz-path${d.run.path?.length ? '' : ' scheme'}`, points: pts(p), 'marker-end': 'url(#dz-arrow-run)' }));
  }
  const reads = d.kind === 'pass' ? d.pass.reads : [];
  const men = d.men.map((m, i) => h('g', { class: `dz-man${s.selected === i ? ' on' : ''}${covered.has(i) ? ' covered' : ''}${d.kind === 'run' && d.run.carrier === i ? ' carrier' : ''}`, 'data-man': i, transform: `translate(${m.at.x},${-m.at.y})` }, [
    h('circle', { class: 'dz-hit', r: v.manR * 1.8 }),
    h('circle', { class: `dz-body ${m.role.toLowerCase()}`, r: v.manR }),
    t('text', { class: 'dz-mark', y: 0.58 }, mark(d, i)),
    ...(reads.includes(i) ? [h('g', { class: 'dz-read', transform: `translate(${v.manR},${-v.manR})` }, [h('circle', { r: 1 }), t('text', { y: 0.42 }, String(reads.indexOf(i) + 1))])] : []),
  ]));
  return h('svg', { class: 'dz-field', viewBox: viewBoxOf(v), role: 'img', 'aria-label': `${d.name || 'New play'}: ${d.men.map((_, i) => manLabel(d, i)).join(', ')}` }, [
    h('defs', {}, [
      h('marker', { id: 'dz-arrow', viewBox: '0 0 10 10', refX: 8, refY: 5, markerWidth: 4, markerHeight: 4, orient: 'auto-start-reverse' }, [h('path', { class: 'dz-tip', d: 'M0,0 L10,5 L0,10 z' })]),
      h('marker', { id: 'dz-arrow-run', viewBox: '0 0 10 10', refX: 8, refY: 5, markerWidth: 4, markerHeight: 4, orient: 'auto-start-reverse' }, [h('path', { class: 'dz-tip run', d: 'M0,0 L10,5 L0,10 z' })]),
    ]),
    h('rect', { class: 'dz-turf', x: -v.halfWidth, y: -v.ahead, width: v.halfWidth * 2, height: v.ahead + v.behind }),
    ...lines,
    h('line', { class: 'dz-los', x1: -v.halfWidth, x2: v.halfWidth, y1: 0, y2: 0 }),
    ...routes,
    ...line.map((x) => h('rect', { class: 'dz-ol', x: x - v.lineman / 2, y: 0.2, width: v.lineman, height: v.lineman, rx: 0.3 })),
    h('g', { class: `dz-qb${s.qbSelected ? ' on' : ''}`, 'data-qb': 1, transform: `translate(${d.qb.x},${-d.qb.y})` }, [
      h('circle', { class: 'dz-hit', r: v.manR * 1.8 }),
      h('circle', { class: 'dz-body qb', r: v.manR }),
      t('text', { class: 'dz-mark', y: 0.58 }, 'Q'),
    ]),
    ...men,
  ]);
}
