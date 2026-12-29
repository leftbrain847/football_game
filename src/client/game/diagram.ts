/**
 * The play picker's cards: each play drawn as a coach's diagram from the real formation it lines up in (the engine's
 * own expansion of the call), so the card shows what the snap will do. Pure: an SVG tree (teams/svg.ts), no DOM.
 */
import {
  qbRunner,
  applyPresnapInputs,
  designedCarrierOf,
  findPath,
  isReceiver,
  optionCallOf,
  runDefOf,
  screenLines,
  wideLines,
  pathFor,
  type PlayState,
  type ResolvedConfig,
  type Vec,
} from '../../../engine/src';
import { h, type SvgNode } from '../teams/svg';
import { coverageLines, type CoverageMarks, DEFAULT_DEFENSE_CALLS } from '../../game';

export interface DiagramConfig {
  /** Yards shown either side of the ball, behind the line and past it. */
  halfWidthYds: number;
  behindYds: number;
  pastYds: number;
  /** Continuing routes are drawn this far past their last waypoint, in yards. */
  tailYds: number;
  colors: { ink: string; route: string; run: string; offense: string; line: string };
}

export const DEFAULT_DIAGRAM: DiagramConfig = {
  halfWidthYds: 24,
  behindYds: 8,
  pastYds: 24,
  tailYds: 4,
  colors: { ink: 'currentColor', route: '#ffd21f', run: '#7fd3ff', offense: 'currentColor', line: '#8a96a8' },
};

/** Each receiver's route as it would run from where he stands (with a tail on routes that keep going). */
export function routeLines(state: PlayState, config: ResolvedConfig, tailYds: number): { id: string; points: Vec[] }[] {
  // A screen's target has a path of his own (engine/src/sim/next/pb_screen.ts), not a library route.
  const own = state.playId ? screenLines(state, config) : [];
  return state.disks.filter(isReceiver).flatMap((d) => {
    const mine = own.find((l) => l.id === d.id);
    if (mine) return [mine];
    const def = findPath(config.routes.entries, d.routeId);
    if (!def) return [];
    const path = pathFor(d, def, 'route', 'live', { losY: state.losY, timeMs: 0, spotX: state.spotX }, config);
    const pts: Vec[] = [d.pos, ...path.waypoints.map((w) => ({ x: w.x, y: w.y }))];
    const a = pts[pts.length - 2];
    const b = pts[pts.length - 1];
    if (def.end === 'continue' && a && b) {
      const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      pts.push({ x: b.x + ((b.x - a.x) / len) * tailYds, y: b.y + ((b.y - a.y) / len) * tailYds });
    }
    return [{ id: d.id, points: pts }];
  });
}

/** A run's path for the ball carrier: from the back through the mesh to the hole and on, mirrored to its side. */
export function runLine(state: PlayState, config: ResolvedConfig): Vec[] {
  if (state.call.type !== 'run') return [];
  const call = state.call;
  const def = runDefOf(config, call.runId);
  const back = state.disks.find((d) => d.role === 'RB');
  // A named carrier (a WR, TE or QB) runs the back's path from where he stands (the engine's `shiftOf`).
  const who = designedCarrierOf(state, config) ?? back;
  if (!def || !who) return [];
  const from = back?.pos ?? { x: state.spotX, y: state.losY - config.formation.backDepthYds };
  // (A quarterback's own run is drawn from the ball's spot already.)
  const own = who.id === back?.id || qbRunner(state, config) !== null;
  const dx = own ? 0 : who.pos.x - from.x, dy = own ? 0 : who.pos.y - from.y;
  const at = (p: { x: number; y: number }) => ({ x: state.spotX + p.x * call.dir + dx, y: state.losY + p.y + dy });
  const hole = at(def.hole);
  return [who.pos, ...def.backPath.map(at), hole, { x: hole.x, y: hole.y + 5 }];
}

/**
 * Where the ball is meant to go on a run, for the arrow on the field before the snap (J, 2026-12-29): from the man who
 * carries it, through the hole. The same line the play card draws: a receiver's carry takes his path, an option shows
 * the run it may become. Empty on a pass with no run in it.
 */
export function runArrow(state: PlayState, config: ResolvedConfig): Vec[] {
  const wide = wideLines(state, config);
  if (wide.length) return wide[wide.length - 1]!.points;
  const option = optionCallOf(state);
  return runLine(option ? { ...state, call: { type: 'run', runId: option.runId, dir: option.dir } } : state, config);
}

/** The state a call lines up in (the engine's expansion of the play). */
export const calledState = (fresh: PlayState, playId: string, config: ResolvedConfig, carrierId?: string): PlayState => applyPresnapInputs(fresh, [{ type: 'callPlay', playId, ...(carrierId !== undefined ? { carrierId } : {}) }], config).state;

/**
 * The diagram for one play, in a 0-100 × 0-70 box (screen y down: downfield is up). `classOf`: an extra class for a
 * player's route (or a run's path, by the carrier's id), so a page can colour each one from its stylesheet.
 */
export function playDiagram(fresh: PlayState, playId: string, config: ResolvedConfig, c: DiagramConfig = DEFAULT_DIAGRAM, classOf?: (id: string) => string | undefined, carrierId?: string): SvgNode {
  const s = calledState(fresh, playId, config, carrierId);
  const W = 100;
  const H = 70;
  const sx = W / (2 * c.halfWidthYds);
  const sy = H / (c.behindYds + c.pastYds);
  const P = (p: Vec) => ({ x: (p.x - s.spotX) * sx + W / 2, y: (s.losY + c.pastYds - p.y) * sy });
  const path = (pts: Vec[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${P(p).x.toFixed(1)},${P(p).y.toFixed(1)}`).join(' ');
  const los = P({ x: 0, y: s.losY }).y;
  const cls = (id: string | undefined): Record<string, string> => { const k = id ? classOf?.(id) : undefined; return k ? { class: k } : {}; };
  const arrow = (pts: Vec[], color: string, extra: Record<string, string> = {}) => {
    const b = pts[pts.length - 1];
    const a = pts[pts.length - 2];
    if (!a || !b) return null;
    const pb = P(b);
    const pa = P(a);
    const ang = Math.atan2(pb.y - pa.y, pb.x - pa.x);
    const L = 3.2;
    const tip = (da: number) => `${(pb.x - L * Math.cos(ang + da)).toFixed(1)},${(pb.y - L * Math.sin(ang + da)).toFixed(1)}`;
    return h('path', { d: `M${tip(0.5)} L${pb.x.toFixed(1)},${pb.y.toFixed(1)} L${tip(-0.5)}`, fill: 'none', stroke: color, 'stroke-width': 1.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', ...extra });
  };
  const lines: (SvgNode | null)[] = [];
  if (s.call.type === 'run') {
    const run = runLine(s, config), k = cls((designedCarrierOf(s, config) ?? s.disks.find((d) => d.role === 'RB'))?.id);
    // A receiver carry (jet sweep, end-around, reverse): his path and the back's fake.
    const wide = wideLines(s, config);
    for (const l of wide) lines.push(h('path', { d: path(l.points), fill: 'none', stroke: c.colors.run, 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', ...(l.id === wide[wide.length - 1]!.id ? {} : { 'stroke-dasharray': '2 2' }), ...cls(l.id) }), arrow(l.points, c.colors.run, cls(l.id)));
    if (!wide.length) lines.push(h('path', { d: path(run), fill: 'none', stroke: c.colors.run, 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', ...k }), arrow(run, c.colors.run, k));
  } else {
    // An option's run (a read option, an RPO) is drawn with its routes.
    const option = optionCallOf(s);
    if (option) { const run = runLine({ ...s, call: { type: 'run', runId: option.runId, dir: option.dir } }, config); lines.push(h('path', { d: path(run), fill: 'none', stroke: c.colors.run, 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }), arrow(run, c.colors.run)); }
    for (const r of routeLines(s, config, c.tailYds)) { const k = cls(r.id); lines.push(h('path', { d: path(r.points), fill: 'none', stroke: c.colors.route, 'stroke-width': 1.4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', ...k }), arrow(r.points, c.colors.route, k)); }
  }
  const players = s.disks
    .filter((d) => d.side === 'offense')
    .map((d) => {
      const p = P(d.pos);
      return d.role === 'OL' ? h('rect', { x: (p.x - 1.6).toFixed(1), y: (p.y - 1.6).toFixed(1), width: 3.2, height: 3.2, fill: 'none', stroke: c.colors.offense, 'stroke-width': 0.9 }) : h('circle', { cx: p.x.toFixed(1), cy: p.y.toFixed(1), r: 1.8, fill: 'none', stroke: c.colors.offense, 'stroke-width': 0.9 });
    });
  return h('svg', { viewBox: `0 0 ${W} ${H}`, 'aria-hidden': 'true', class: 'play-diagram' }, [
    h('line', { x1: 0, y1: los.toFixed(1), x2: W, y2: los.toFixed(1), stroke: c.colors.line, 'stroke-width': 0.6, 'stroke-dasharray': '2 2' }),
    ...lines,
    ...players,
  ]);
}

/**
 * A defensive call's card: their formation faint, your defenders as Xs, and the coverage drawn on it (zone circles,
 * man lines, rush arrows), in the same 0-100 × 0-70 box as the play cards.
 */
export function defenseDiagram(s: PlayState, config: ResolvedConfig, c: DiagramConfig = DEFAULT_DIAGRAM, m: CoverageMarks = DEFAULT_DEFENSE_CALLS.marks): SvgNode {
  const W = 100;
  const H = 70;
  const sx = W / (2 * c.halfWidthYds);
  const sy = H / (c.behindYds + c.pastYds);
  const P = (p: Vec) => ({ x: (p.x - s.spotX) * sx + W / 2, y: (s.losY + c.pastYds - p.y) * sy });
  const path = (pts: Vec[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${P(p).x.toFixed(1)},${P(p).y.toFixed(1)}`).join(' ');
  const los = P({ x: 0, y: s.losY }).y;
  const lines = coverageLines(s, config, m).map((l) =>
    h('path', { d: path(l.points), fill: 'none', stroke: l.color, 'stroke-width': l.id.startsWith('rush') ? 1.5 : 1.1, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', opacity: 0.95 }),
  );
  const offense = s.disks.filter((d) => d.side === 'offense').map((d) => {
    const p = P(d.pos);
    return h('circle', { cx: p.x.toFixed(1), cy: p.y.toFixed(1), r: 1.5, fill: 'none', stroke: c.colors.line, 'stroke-width': 0.7 });
  });
  const defense = s.disks.filter((d) => d.side === 'defense').map((d) => {
    const p = P(d.pos);
    const k = 1.6;
    return h('path', { d: `M${(p.x - k).toFixed(1)},${(p.y - k).toFixed(1)} L${(p.x + k).toFixed(1)},${(p.y + k).toFixed(1)} M${(p.x + k).toFixed(1)},${(p.y - k).toFixed(1)} L${(p.x - k).toFixed(1)},${(p.y + k).toFixed(1)}`, stroke: c.colors.offense, 'stroke-width': 1, 'stroke-linecap': 'round' });
  });
  return h('svg', { viewBox: `0 0 ${W} ${H}`, 'aria-hidden': 'true', class: 'play-diagram' }, [
    h('line', { x1: 0, y1: los.toFixed(1), x2: W, y2: los.toFixed(1), stroke: c.colors.line, 'stroke-width': 0.6, 'stroke-dasharray': '2 2' }),
    ...lines,
    ...offense,
    ...defense,
  ]);
}
