/**
 * Does each man try to do the job the play gives him, and is it still the play? No screen: every core play, both calls,
 * everyone with the same practice, measured against the job `coreJobs` gave him (docs/reviews/plays_watched.md).
 *
 *   node dist/watch_plays.mjs 100 line no_lines,lines     # snaps a cell, how strongly they follow their jobs, parts
 *   The minds are the ones the play test loads (`loadLibrary`). FROM=dir  a folder of one file a drill instead (src/game/learned/trained)
 *   MEN=offense,CB_L  only these men (or sides) have minds, today's AI plays the rest
 *   ONLY=core_mesh  STAGES=0,1000,20000  one play, other stages (`ai`: today's AI)
 */
import { existsSync, readFileSync } from 'node:fs';
import { distance, step, type PlayState, type Vec } from '../../engine/src';
import { coreJobs, coreMenOf, corePlay, partsOf, type CoreDefenseId, type CorePart } from '../../src/game/learned/core_plays';
import { inputsOf, type Assignment } from '../../src/game/learned/drill';
import { IN_PLAY } from '../../src/game/learned/full/in_play';
import { lineUpSnap, PRACTICED, snapConfig, type Library, type Snap } from '../../src/game/learned/full/practice';
import { loadLibrary } from '../../src/game/learned/full/minds';
import { Team, type Learned } from '../../src/game/learned/full/team';
import { newNet } from '../../src/game/learned/net';
import { outcomeOf, type MatchupId } from '../../src/game/learned/record';
import { mindOf, type Stage } from '../../src/game/learned/session';

const [n = '60', ask = 'line', parts = 'no_lines,lines'] = process.argv.slice(2), N = Number(n), from = process.env.FROM;
const stages = (process.env.STAGES ?? 'ai,0,100,1000,5000,20000').split(','), missing = new Set<string>(), only = process.env.MEN?.split(',');
const shipped = await loadLibrary();
function library(reps: number): Library {
  const out: Library = {};
  for (const m of Object.keys(IN_PLAY) as MatchupId[]) {
    const d = IN_PLAY[m]?.drill;
    if (!d) continue;
    const empty = (k: number) => newNet(inputsOf(d), 2, k, () => 0.5), file = `${from}/${d.id}.json`;
    if (!reps) { out[m] = { back: empty(d.options.back.length), tackler: empty(d.options.tackler.length) }; continue; }
    if (!from) { const m0 = shipped[m]?.get(reps); if (m0?.back && m0.tackler) out[m] = { back: m0.back, tackler: m0.tackler }; else missing.add(`${m} at ${reps}`); continue; }
    const st = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as { stages: Stage[] }).stages.find((s) => s.reps === reps) : undefined;
    const back = mindOf(st?.back, 'back', d), tackler = mindOf(st?.tackler, 'tackler', d);
    if (back && tackler) out[m] = { back, tackler }; else missing.add(`${m} at ${reps}`);
  }
  return out;
}
/** How far a point is from the route as it is drawn (corner to corner, from where he lined up). */
function offRoute(at: Vec, home: Vec, drawn: readonly { dx: number; dy: number }[], sign: number): number {
  let a = home, best = Infinity;
  for (const w of drawn) {
    const b = { x: home.x + w.dx * sign, y: home.y + w.dy }, dx = b.x - a.x, dy = b.y - a.y, t = Math.max(0, Math.min(1, ((at.x - a.x) * dx + (at.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, distance(at, { x: a.x + dx * t, y: a.y + dy * t }));
    a = b;
  }
  return best;
}
const mid = (v: number[]): number => (v.length ? [...v].sort((a, b) => a - b)[v.length >> 1]! : NaN);
const pct = (v: boolean[]): string => (v.length ? `${Math.round((100 * v.filter(Boolean).length) / v.length)}%` : '-');
const f1 = (x: number): string => (Number.isNaN(x) ? '-' : x.toFixed(1));

for (const { play } of PRACTICED) {
  if (process.env.ONLY && !process.env.ONLY.split(',').includes(play)) continue;
  const P = corePlay(play);
  for (const part of parts.split(',') as CorePart[]) for (const defense of ['zone', 'man'] as CoreDefenseId[]) {
    if (!partsOf(P).includes(part)) continue;
    console.log(`\n## ${P.label}, ${part}, ${defense}`);
    for (const stage of stages) {
      const lib = stage === 'ai' ? null : library(Number(stage)), L: Learned | null = lib && { ask: ask as Assignment, wander: 0, learns: false, mind: (m, s) => lib[m]?.[s] ?? null };
      const bent: Record<string, number[]> = {}, off: Record<string, number[]> = {}, moved: Record<string, number[]> = {}, to: Record<string, number> = {}, how: Record<string, number> = {};
      let held = 0;
      const thrown: number[] = [], epa: number[] = [], yards: number[] = [], cross: number[] = [], stuck: Record<string, boolean[]> = {}, gapOff: number[] = [], air: number[] = [], caught: boolean[] = [], zoneMan: number[] = [], early: boolean[] = [], cover: number[] = [], zone: number[] = [];
      for (let k = 0; k < N; k++) {
        const x: Snap = { play, part, defense, sit: { down: 1, distance: P.type === 'run' && part !== 'full' ? 4 : 10, yardsToGoal: 65 }, seed: 700_000_000 + k }, config = snapConfig(x);
        let s: PlayState = lineUpSnap(x);
        const jobs = coreJobs(s, config), man = new Map(Object.entries(coreMenOf(s)).map(([m, id]) => [id, m])), start = new Map(s.disks.map((d) => [d.id, d.pos]));
        const team = L ? new Team(config, x.sit, Object.fromEntries(s.disks.filter((d) => only === undefined || only.includes(man.get(d.id)!) || only.includes(d.side)).map((d) => [d.id, L])), x.seed) : null;
        s = step(s, [...(team?.take(s) ?? []), { type: 'snap' }], config);
        let threw: number | null = null, crossed: number | null = null; const far = new Map<string, number>(), wide = new Map<string, number>();
        for (let i = 0; i < 600 && s.phase !== 'resolved'; i++) {
          const ms = s.timeMs - s.snapTimeMs!;
          for (const d of s.disks) far.set(d.id, Math.max(far.get(d.id) ?? 0, distance(d.pos, start.get(d.id)!)));
          if (s.ball.status === 'inFlight' && threw === null) { threw = ms; air.push(s.ball.to.y - s.losY); const t = s.disks.find((d) => d.id === (s.ball as { targetId?: string }).targetId); to[man.get(t?.id ?? '') ?? '?'] = (to[man.get(t?.id ?? '') ?? '?'] ?? 0) + 1; early.push(!!t && ms < (jobs[t.id]?.byMs ?? 0) - 700); }
          for (const [id, j] of Object.entries(jobs)) {
            const at = s.disks.find((d) => d.id === id)!.pos;
            if (j.kind === 'route' && ms <= j.byMs && s.ball.status !== 'inFlight' && !s.yac) {
              const r = config.routes.entries.find((e) => e.id === j.routeId)!, home = start.get(id)!;
              wide.set(id, Math.max(wide.get(id) ?? 0, offRoute(at, home, r.waypoints, r.mirror && home.x < s.spotX ? -1 : 1)));
              if (ms === j.byMs) (bent[j.man] ??= []).push(wide.get(id)!);
            }
            if (j.kind === 'route' && ms === j.byMs && s.ball.status !== 'inFlight' && !s.yac) (off[j.man] ??= []).push(distance(at, j.spot!));
            if (j.kind === 'zone' && ms === 2000 && threw === null) { zone.push(distance(at, j.spot as Vec)); zoneMan.push(Math.min(...s.disks.filter((d) => ['X', 'H', 'Y', 'Z', 'RB'].includes(man.get(d.id)!)).map((d) => distance(d.pos, at)))); }
            if (j.kind === 'man' && ms === 2000 && threw === null) cover.push(distance(at, s.disks.find((d) => d.id === j.targetId)!.pos));
          }
          const c = s.yac && s.disks.find((d) => d.id === s.yac!.carrierId);
          if (P.type === 'run' && c && crossed === null && c.pos.y >= s.losY) { crossed = c.pos.x - s.spotX; const hole = Object.values(jobs).find((j) => j.kind === 'carry')!.spot!; gapOff.push(Math.abs(c.pos.x - hole.x)); }
          if (P.type === 'run' && part !== 'full' && c && c.pos.y - s.losY >= x.sit.distance) break;
          s = step(s, team?.orders(s) ?? [], config);
        }
        for (const d of s.disks) { const m = man.get(d.id)!; (moved[m] ??= []).push(far.get(d.id)!); (stuck[m] ??= []).push(far.get(d.id)! < 1); }
        const o = s.phase === 'resolved' ? outcomeOf(s, x.sit) : { epa: NaN, yards: x.sit.distance, how: 'reached the line' };
        if (threw !== null) caught.push((s.result?.yacYards ?? 0) > 0 || s.result?.kind === 'receiverWins');
        how[o.how] = (how[o.how] ?? 0) + 1;
        if (!Number.isNaN(o.epa)) epa.push(o.epa);
        yards.push(o.yards); if (crossed !== null) cross.push(crossed);
        if (threw !== null) thrown.push(threw); else if (P.type === 'pass') held++;
      }
      const still = Object.entries(stuck).filter(([, v]) => v.filter(Boolean).length > v.length / 2).map(([m]) => m);
      const mean = (v: number[]): number => v.reduce((a, b) => a + b, 0) / Math.max(1, v.length);
      console.log(`- ${stage}: ${P.type === 'run' && part !== 'full' ? '' : `EPA ${mean(epa).toFixed(2)}, `}${f1(mean(yards))} yds, ${Object.entries(how).sort((a, b) => b[1] - a[1]).map(([h, c]) => `${h} ${c}`).join(', ')}`);
      if (P.type === 'pass') console.log(`    never thrown ${Math.round((100 * held) / N)}%, thrown at ${f1(mid(thrown) / 1000)} s (${pct(early)} over 0.7 s before he is due) to ${Object.entries(to).sort((a, b) => b[1] - a[1]).map(([m, c]) => `${m} ${c}`).join(' ')}; ${pct(caught)} caught, ${f1(mid(air))} yds downfield; yards from the spot when due ${['X', 'H', 'Y', 'Z', 'RB'].map((m) => `${m} ${f1(mid(off[m] ?? []))} (${(off[m] ?? []).length})`).join(' ')}; most he strayed from the drawn route ${['X', 'H', 'Y', 'Z', 'RB'].map((m) => `${m} ${f1(mid(bent[m] ?? []))}`).join(' ')}; at 2 s: in man ${f1(mid(cover))} yds from his man, in zone ${f1(mid(zone))} from his spot and ${f1(mid(zoneMan))} from the nearest receiver`);
      else console.log(`    crossed the line ${cross.length} of ${N}, ${f1(mid(cross))} yds right of the ball, ${f1(mid(gapOff))} from his gap; reached the line to gain ${pct(yards.map((y) => y >= (part === 'full' ? 10 : 4)))}`);
      console.log(`    hardly moved in most snaps: ${still.join(' ') || 'nobody'}`);
    }
  }
}
if (missing.size) console.log(`\nNo trained mind: ${[...missing].join(', ')}`);
