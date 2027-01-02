/** What the call asks of each man: who, where and by when. A goal, never how he gets there. Read at the snap. */
import { diskOf, distance, findPath, isReceiver, passerOf, runPlayOf, trajectory, type PlayState, type ResolvedConfig, type Stone } from '../../../../engine/src';
import { RECORD, type RecordConfig } from './config';
import { carrierOf, coverageOf, lineOf } from './match';
import type { AssignmentFact } from './types';

const yards = (n: number): string => `${Math.round(Math.abs(n))} yard${Math.round(Math.abs(n)) === 1 ? '' : 's'}`;
const across = (x: number): string => (Math.abs(x) < 1 ? 'over the ball' : `${yards(x)} ${x < 0 ? 'left' : 'right'} of the ball`);

/** Where his route takes him and when: its last point, or as far as he gets in `routeMs`. */
function routeGoal(d: Stone, s: PlayState, config: ResolvedConfig, c: RecordConfig): { spot: { x: number; y: number }; byMs: number } | null {
  const path = d.path;
  if (path?.kind !== 'route' || !path.waypoints.length) return null;
  const to = path.waypoints[path.waypoints.length - 1]!, way = trajectory(d, config, s.losY, s.timeMs), ms = config.sim.tickMs;
  const since = s.timeMs - (s.snapTimeMs ?? s.timeMs), last = Math.max(0, Math.floor((c.routeMs - since) / ms));
  for (let t = 0; t <= last; t++) { const at = way.at(t).pos; if (distance(at, to) < 0.75) return { spot: { ...at }, byMs: since + t * ms }; }
  return { spot: { ...way.at(last).pos }, byMs: since + last * ms };
}

export function assignmentsOf(s: PlayState, config: ResolvedConfig, c: RecordConfig = RECORD): Record<string, AssignmentFact> {
  const out: Record<string, AssignmentFact> = {}, line = lineOf(s, config), jobs = coverageOf(s, config), qb = passerOf(s);
  const running = s.call.type === 'run', carrier = running ? carrierOf(s, config) : undefined, play = runPlayOf(s, config);
  const role = (id: string): string => { const d = diskOf(s.disks, id); return d ? d.role : id; };
  for (const d of s.disks) {
    if (d.side === 'offense') {
      if (running && d === carrier) {
        const spot = play && s.call.type === 'run' ? { x: s.spotX + play.hole.x * s.call.dir, y: s.losY + play.hole.y } : undefined;
        out[d.id] = { kind: 'carry', words: spot ? `take it through the hole ${across(spot.x - s.spotX)}` : 'carry it', ...(spot ? { spot } : {}) };
      } else if (d === qb) out[d.id] = running && carrier ? { kind: 'hand_off', words: 'get the ball to the runner', targetId: carrier.id } : { kind: 'pass', words: 'complete it before the rush gets there' };
      else if (line && d.id in line.assignments) {
        const r = line.assignments[d.id];
        const kind = line.mode === 'run' ? 'run_block' : 'pass_block';
        out[d.id] = { kind, words: r ? (kind === 'run_block' ? `move the ${role(r)} out of the run's way` : `keep the ${role(r)} off the passer`) : 'help where someone is getting beaten', ...(r ? { targetId: r } : {}) };
      } else if (isReceiver(d) && !running && (d.path?.kind === 'route' || d.routeId)) {
        const goal = routeGoal(d, s, config, c), label = findPath(config.routes.entries, d.routeId)?.label ?? 'route';
        out[d.id] = { kind: 'route', words: goal ? `${label}: be open ${Math.abs(goal.spot.y - s.losY) < 1 ? 'at the line' : `${yards(goal.spot.y - s.losY)} ${goal.spot.y < s.losY ? 'behind the line' : 'deep'}`}, ${across(goal.spot.x - s.spotX)}, by ${(goal.byMs / 1000).toFixed(1)} s` : label, ...(goal ?? {}), ...(d.routeId ? { routeId: d.routeId } : {}) };
      } else out[d.id] = running ? { kind: 'run_block', words: 'keep the nearest defender out of the run' } : { kind: 'pass_block', words: 'keep whoever comes free off the passer' };
      continue;
    }
    if (!running && line?.rushers.includes(d.id)) { out[d.id] = { kind: 'rush', words: 'get to the passer', ...(qb ? { targetId: qb.id } : {}) }; continue; }
    const rf = line?.rf, gap = rf?.front[d.id] ?? rf?.support[d.id], x = gap !== undefined ? rf!.gaps[gap]?.x : line?.fits?.[d.id];
    if (running && x !== undefined) { out[d.id] = { kind: 'gap', words: `own the gap ${across(x - s.spotX)}`, spot: { x, y: s.losY } }; continue; }
    const a = jobs[d.id];
    if (a?.type === 'man') out[d.id] = a.targetId === qb?.id ? { kind: 'spy', words: 'watch the passer', targetId: a.targetId } : { kind: 'man', words: `don't let the ${role(a.targetId)} be open`, targetId: a.targetId };
    else if (a) {
      const third = config.sport.field.widthYds / 3, side = a.landmark.x < third ? 'left' : a.landmark.x > 2 * third ? 'right' : 'middle';
      out[d.id] = { kind: 'zone', words: `let nobody be open in the ${a.deep ? 'deep' : 'short'} ${side}`, spot: { ...a.landmark }, deep: !!a.deep };
    } else out[d.id] = running ? { kind: 'gap', words: 'get to the runner', ...(carrier ? { targetId: carrier.id } : {}) } : { kind: 'none', words: 'nothing asked' };
  }
  return out;
}
