/**
 * The designer's field as SVG data (pure, tested without a browser): the line, all eleven (the five linemen where the
 * design draws them, the QB, the five others), each with his number and an eligibility marker (E eligible, R reported,
 * ✕ ineligible: `eligibilityOf` under the league's rules), each route as drawn, the run's path, and the players a broken
 * rule names lit up (`highlight`). Field yards are SVG units (x to the offense's right, downfield up),
 * so the screen maps a finger to a spot with the SVG's own transform. Colours come from classes (designer.css); no
 * style attributes, text as text.
 */
import { DEFAULT_FORMATION_RULES, DEFAULT_GAME_CONFIG, type FormationRulesConfig } from '../../../engine/src';
import { coveredMen, lineRouteShown, linemanNumber, linemenOf, manLabel, manNumber, routeShown, runPathShown, viewOfDesign, type PlayDesign, type Pt } from '../../league/adapt/design';
import { eligibilityOf, type Eligibility } from '../../league/adapt/legality';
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
  /** The eligibility marker: its radius and where it sits on a man (yards up and right of his centre). */
  eligR: 0.75,
  eligAt: 1.35,
};

/** The marker's letter for each eligibility. */
export const ELIGIBILITY_MARK: Record<Eligibility, string> = { eligible: 'E', reported: 'R', ineligible: '✕' };

/** Each player's marker (keys `ol<i>`, `m<i>`), under the league's formation rules. */
export const eligibilityMarks = (d: PlayDesign, rules: FormationRulesConfig = DEFAULT_FORMATION_RULES): Record<string, Eligibility> =>
  eligibilityOf(viewOfDesign(d, { ...DEFAULT_GAME_CONFIG, formationRules: rules }), rules);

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

export interface DrawState {
  selected: number | null;
  qbSelected?: boolean;
  /** The lineman picked (index, left to right). */
  lineSelected?: number | null;
  /** Players to light up (`qb`, `ol<i>`, `m<i>`): the ones a broken rule names. */
  highlight?: readonly string[];
  /** The league's formation rules, for the eligibility markers (standard when absent). */
  rules?: FormationRulesConfig;
}

/** Where each player's mark is drawn (field yards, keys `qb`, `ol<i>`, `m<i>`): a lineman's square sits just behind his spot. */
export function markCentres(d: PlayDesign, v = FIELD_VIEW): { key: string; at: Pt }[] {
  return [
    { key: 'qb', at: { x: d.qb.x, y: d.qb.y } },
    ...linemenOf(d).map((l, i) => ({ key: `ol${i}`, at: { x: l.at.x, y: l.at.y - 0.2 - v.lineman / 2 } })),
    ...d.men.map((m, i) => ({ key: `m${i}`, at: { x: m.at.x, y: m.at.y } })),
  ];
}

/**
 * Who a finger at `at` (field yards) touches: the player whose mark's centre is nearest, within his tap circle
 * (`manR` × 1.8, the drawn `.dz-hit`); null for open grass. Nearest, not top-most in draw order, so a back beside the
 * QB in the gun never swallows the QB's tap (their tap circles overlap).
 */
export function seatAt(d: PlayDesign, at: Pt, v = FIELD_VIEW): string | null {
  let best: string | null = null, bestD = v.manR * 1.8;
  for (const c of markCentres(d, v)) {
    const dist = Math.hypot(c.at.x - at.x, c.at.y - at.y);
    if (dist <= bestD) { best = c.key; bestD = dist; }
  }
  return best;
}

const marker = (e: Eligibility | undefined, v: typeof FIELD_VIEW): SvgNode[] => (e ? [h('g', { class: `dz-elig ${e}`, transform: `translate(${v.eligAt},${-v.eligAt})` }, [h('circle', { r: v.eligR }), t('text', { y: 0.36 }, ELIGIBILITY_MARK[e])])] : []);

/** The whole field for a design. Men carry `data-man` (index), linemen `data-line` and the QB `data-qb` so the screen can hit-test. */
export function drawField(d: PlayDesign, s: DrawState, v = FIELD_VIEW): SvgNode {
  const lines: SvgNode[] = [];
  for (let y = -Math.floor(v.behind / v.every) * v.every; y <= v.ahead; y += v.every) {
    if (y === 0) continue;
    lines.push(h('line', { class: 'dz-yard', x1: -v.halfWidth, x2: v.halfWidth, y1: -y, y2: -y }));
  }
  const linemen = linemenOf(d);
  const covered = new Set(coveredMen(d));
  const lit = new Set(s.highlight ?? []);
  const elig = eligibilityMarks(d, s.rules);
  const routes: SvgNode[] = [];
  d.men.forEach((_, i) => {
    const p = routeShown(d, i);
    if (p.length > 1) routes.push(h('polyline', { class: `dz-route${s.selected === i ? ' on' : ''}${covered.has(i) && d.kind === 'pass' ? ' bad' : ''}`, points: pts(p), 'marker-end': 'url(#dz-arrow)' }));
  });
  if (d.kind === 'pass') linemen.forEach((_, i) => {
    const p = lineRouteShown(d, i);
    if (p.length > 1) routes.push(h('polyline', { class: `dz-route lm${s.lineSelected === i ? ' on' : ''}${elig[`ol${i}`] === 'ineligible' ? ' bad' : ''}`, points: pts(p), 'marker-end': 'url(#dz-arrow)' }));
  });
  if (d.kind === 'run') {
    const p = runPathShown(d);
    if (p.length > 1) routes.push(h('polyline', { class: `dz-path${d.run.path?.length ? '' : ' scheme'}`, points: pts(p), 'marker-end': 'url(#dz-arrow-run)' }));
  }
  const reads = d.kind === 'pass' ? d.pass.reads : [];
  const men = d.men.map((m, i) => h('g', { class: `dz-man${s.selected === i ? ' on' : ''}${covered.has(i) ? ' covered' : ''}${d.kind === 'run' && d.run.carrier === i ? ' carrier' : ''}${lit.has(`m${i}`) ? ' hl' : ''}`, 'data-man': i, transform: `translate(${m.at.x},${-m.at.y})` }, [
    h('circle', { class: 'dz-hit', r: v.manR * 1.8 }),
    h('circle', { class: `dz-body ${m.role.toLowerCase()}`, r: v.manR }),
    t('text', { class: 'dz-mark', y: 0.58 }, mark(d, i)),
    t('text', { class: 'dz-num', y: v.manR + 1.2 }, String(manNumber(d, i))),
    ...marker(elig[`m${i}`], v),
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
    ...linemen.map((l, i) => h('g', { class: `dz-lm${s.lineSelected === i ? ' on' : ''}${lit.has(`ol${i}`) ? ' hl' : ''}`, 'data-line': i, transform: `translate(${l.at.x},${-l.at.y + 0.2 + v.lineman / 2})` }, [
      h('circle', { class: 'dz-hit', r: v.manR * 1.8 }),
      h('rect', { class: 'dz-ol', x: -v.lineman / 2, y: -v.lineman / 2, width: v.lineman, height: v.lineman, rx: 0.3 }),
      t('text', { class: 'dz-olnum', y: 0.42 }, String(linemanNumber(d, i))),
      ...marker(elig[`ol${i}`], v),
    ])),
    h('g', { class: `dz-qb${s.qbSelected ? ' on' : ''}${lit.has('qb') ? ' hl' : ''}`, 'data-qb': 1, transform: `translate(${d.qb.x},${-d.qb.y})` }, [
      h('circle', { class: 'dz-hit', r: v.manR * 1.8 }),
      h('circle', { class: 'dz-body qb', r: v.manR }),
      t('text', { class: 'dz-mark', y: 0.58 }, 'Q'),
    ]),
    ...men,
  ]);
}
