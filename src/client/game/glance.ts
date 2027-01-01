/**
 * The picture on a lesson's card (src/game/glance.ts): the field with the men in it, and under it the stick and the d-pad
 * where they really are, with a thumb and a number on each touch in order. `lit` (after a miss): the touch that decides
 * it glows and the rest go quiet. SVG as data (mounted by teams/svg.ts); looks and motion are game.css's classes.
 */
import { controlX, GLANCE_VIEW, type GlanceCard, type GlanceMan, type GlanceTouch, type GlanceWay } from '../../game/glance';
import { FLICK_UNIT, type ControlsSide } from '../../game/two_thumbs';
import { h, t, type SvgNode } from '../teams/svg';

const V = GLANCE_VIEW, STICK_R = 38, ARM = 34, ARM_W = 24;

/** An arrow from `a` to `b` with its head. */
function arrow(cls: string, a: readonly [number, number], b: readonly [number, number]): SvgNode {
  const g = Math.atan2(b[1] - a[1], b[0] - a[0]), at = (d: number) => `${(b[0] - 8 * Math.cos(g + d)).toFixed(1)} ${(b[1] - 8 * Math.sin(g + d)).toFixed(1)}`;
  return h('path', { class: cls, d: `M ${a[0]} ${a[1]} L ${b[0]} ${b[1]} M ${at(0.55)} L ${b[0]} ${b[1]} L ${at(-0.55)}` });
}
const along = (at: readonly [number, number], way: GlanceWay, r: number): [number, number] => [at[0] + FLICK_UNIT[way][0] * r, at[1] + FLICK_UNIT[way][1] * r];

/** A man from above: head and shoulders; you wear the ring you wear in the game. */
const man = (m: GlanceMan): SvgNode => h('g', { class: `gl-man gl-${m.is}` }, [
  m.run && m.then ? h('path', { class: 'gl-run', d: `M ${m.at[0]} ${m.at[1] - 13} L ${m.run[0]} ${m.run[1]}` }) : null,
  m.run ? (m.then ? arrow('gl-run', m.run, m.then) : arrow('gl-run', [m.at[0], m.at[1] + (m.run[1] < m.at[1] ? -13 : m.run[1] > m.at[1] ? 13 : 0)], m.run)) : null,
  m.is === 'you' ? h('ellipse', { class: 'gl-ring', cx: m.at[0], cy: m.at[1], rx: 19, ry: 13 }) : null,
  h('ellipse', { class: 'gl-body', cx: m.at[0], cy: m.at[1], rx: 11, ry: 6 }),
  h('circle', { class: 'gl-head', cx: m.at[0], cy: m.at[1] - 1, r: 5.5 }),
]);

/** The thumb: its tip where it touches, its body coming in from the near side of the phone. */
const thumb = (x: number, y: number): SvgNode => h('g', { transform: `translate(${x} ${y}) rotate(${x < V.w / 2 ? 24 : -24})` }, [
  h('ellipse', { class: 'gl-skin', cx: 0, cy: 21, rx: 11, ry: 24 }), h('ellipse', { class: 'gl-nail', cx: 0, cy: 6, rx: 5, ry: 6 }),
]);

/** The touches' own spots on the picture: where the thumb lands, and where its number goes (`again`: this control has one already, so on its other shoulder). */
function spot(c: GlanceTouch, side: ControlsSide, again: boolean): { at: [number, number]; badge: [number, number] } {
  const pad: [number, number] = [controlX('pad', side), V.controlsY], stick: [number, number] = [controlX('stick', side), V.controlsY];
  if (c.on === 'field') return { at: c.at, badge: [c.at[0] + 20, c.at[1] - 14] };
  if (c.on === 'stick') return { at: c.way === 'ease' ? along(stick, 'up', 14) : along(stick, c.way, 26), badge: [stick[0] + (again ? 42 : -42), stick[1] - 36] };
  if (c.on === 'kick') return { at: [V.w / 2, V.controlsY], badge: [V.w / 2 - 40, V.controlsY - 36] };
  const way = c.on === 'pad' ? c.ways[c.ways.length - 1] : undefined;
  return { at: c.on === 'hike' ? pad : way ? along(pad, way, 24) : [pad[0] + 20, pad[1] + 20], badge: [pad[0] + (again ? -36 : 36), pad[1] - 34] };
}

const onPad = (c: GlanceTouch): boolean => c.on === 'hike' || c.on === 'pad';

function touch(c: GlanceTouch, side: ControlsSide, n: number | null, again: boolean, cls: string): SvgNode {
  const { at, badge } = spot(c, side, again), pad: [number, number] = [controlX('pad', side), V.controlsY], stick: [number, number] = [controlX('stick', side), V.controlsY];
  const marks: (SvgNode | null)[] =
    c.on === 'field' ? [h('circle', { class: 'gl-dot', cx: at[0], cy: at[1], r: 13 }), c.flick ? arrow('gl-go', along(at, c.flick, 18), along(at, c.flick, 50)) : null]
    : c.on === 'hike' ? [h('circle', { class: 'gl-dot', cx: at[0], cy: at[1], r: 16 })]
    : c.on === 'stick' ? (c.way === 'ease' ? [h('circle', { class: 'gl-half', cx: stick[0], cy: stick[1], r: 20 })] : [arrow('gl-go', along(stick, c.way, 6), along(stick, c.way, 54))])
    : c.on === 'kick' ? [h('rect', { class: 'gl-meter', x: at[0] + 34, y: at[1] - 44, width: 12, height: 88, rx: 6 }), h('rect', { class: 'gl-gold', x: at[0] + 34, y: at[1] - 30, width: 12, height: 18 }), arrow('gl-go', [at[0] - 14, at[1]], [at[0] - 48, at[1]]), arrow('gl-go', [at[0] + 14, at[1]], [at[0] + 32, at[1]])]
    : [...c.ways.map((w) => arrow('gl-go', along(pad, w, 14), along(pad, w, 50))), ...(c.spin ? [-1, 1].map((k) => arrow('gl-go', [pad[0] + 12 * k, pad[1] + 12], [pad[0] + 34 * k, pad[1] + 34])) : [])];
  return h('g', { class: `gl-touch ${cls}` }, [
    ...marks, thumb(at[0], at[1]), h('circle', { class: 'gl-tip', cx: at[0], cy: at[1], r: 5 }),
    ...(n === null ? [] : [h('circle', { class: 'gl-badge', cx: badge[0], cy: badge[1], r: 10 }), t('text', { class: 'gl-n', x: badge[0], y: badge[1] + 4.5, 'text-anchor': 'middle' }, String(n))]),
  ]);
}

export function glanceSvg(card: GlanceCard, side: ControlsSide, lit = false, label = ''): SvgNode {
  const px = controlX('pad', side), sx = controlX('stick', side), y = V.controlsY, kick = card.touches.some((c) => c.on === 'kick'), many = card.touches.length > 1;
  const cross = `M ${px - ARM_W / 2} ${y - ARM} h ${ARM_W} v ${ARM - ARM_W / 2} h ${ARM - ARM_W / 2} v ${ARM_W} h ${-(ARM - ARM_W / 2)} v ${ARM - ARM_W / 2} h ${-ARM_W} v ${-(ARM - ARM_W / 2)} h ${-(ARM - ARM_W / 2)} v ${-ARM_W} h ${ARM - ARM_W / 2} Z`;
  return h('svg', { class: `glance${lit ? ' lit' : ''}`, viewBox: `0 0 ${V.w} ${V.h}`, role: 'img', 'aria-label': label || card.line }, [
    h('rect', { class: 'gl-field', x: 1, y: 1, width: V.w - 2, height: V.h - 2, rx: 16 }),
    ...[40, 74, 108, 142].map((ly) => h('line', { class: 'gl-line', x1: 1, x2: V.w - 1, y1: ly, y2: ly })),
    card.goalY !== undefined ? h('rect', { class: 'gl-end', x: 1, y: 14, width: V.w - 2, height: card.goalY - 14 }) : null,
    card.goalY !== undefined ? h('line', { class: 'gl-goal', x1: 1, x2: V.w - 1, y1: card.goalY, y2: card.goalY }) : null,
    card.posts ? h('path', { class: 'gl-posts', d: 'M 150 82 V 60 M 118 60 H 182 M 118 60 V 18 M 182 60 V 18' }) : null,
    ...card.men.map(man),
    card.ring ? h('circle', { class: 'gl-close', cx: card.ring[0], cy: card.ring[1], r: 24 }) : null,
    card.lean ? arrow('gl-lean', along(card.lean.at, card.lean.way, 12), along(card.lean.at, card.lean.way, 58)) : null,
    ...(kick ? [] : [
      h('circle', { class: 'gl-dial', cx: sx, cy: y, r: STICK_R }), h('circle', { class: 'gl-knob', cx: sx, cy: y, r: 13 }),
      h('path', { class: 'gl-pad', d: cross }), t('text', { class: 'gl-hike', x: px, y: y + 3.5, 'text-anchor': 'middle' }, 'HIKE'),
    ]),
    ...card.touches.map((c, i) => touch(c, side, many ? i + 1 : null, card.touches.slice(0, i).some((p) => onPad(p) === onPad(c) && p.on !== 'field' && c.on !== 'field'), `${c.key ? 'key' : 'rest'} gl-t${i}`)),
  ]);
}
