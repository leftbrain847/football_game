/**
 * Test harness for the Running game ladder (J, 2026-12-06: "running is still really hard in game mode"): your run
 * snaps on the game screen's path (`nextPlay` with YOU_PLAY and the screen's difficulty layer), the carrier driven by
 * a simple thumb: upfield, leaning away from the nearest free defender ahead of him. Also reads the center-to-center
 * distance between the carrier and the man who tackled him, on the tick of the tackle, and his body contact distance.
 */
import { createPlay, distance, step, type DeepPartial, type LayeredConfig, type PlayState, type ResolvedConfig, type Stone } from '../../engine/src';
import { contactYds } from '../../engine/src/sim/collide';
import { difficultyLayer, type DifficultyConfig, type DifficultySettings, DEFAULT_DIFFICULTY } from '../../src/game/difficulty';
import { nextPlay } from '../../src/game';
import { base, situation } from './difficulty_harness';

/** The thumb: upfield, leaning away from the nearest defender within `seeYds` ahead (no moves, never stops). */
export function thumb(s: PlayState, seeYds = 6): { x: number; y: number } {
  const c = s.yac ? s.disks.find((d) => d.id === s.yac!.carrierId) : undefined;
  if (!c) return { x: 0, y: 1 };
  let near: Stone | null = null, best = seeYds;
  for (const d of s.disks) {
    if (d.side !== 'defense' || d.pos.y < c.pos.y - 0.5) continue;
    const r = distance(d.pos, c.pos);
    if (r < best) (best = r), (near = d);
  }
  if (!near) return { x: 0, y: 1 };
  const away = c.pos.x >= near.pos.x ? 1 : -1;
  const lean = 0.7 * (1 - best / seeYds);
  const n = Math.hypot(lean, 1);
  return { x: (away * lean) / n, y: 1 / n };
}

export interface RunStats { carries: number; yards: number; ypc: number; tackles: number[]; contact: number[] }

/** `layers`: more snap layers after the difficulty's (the screen's run realism, `src/game/run_realism.ts`). `person`: the thumb drives the carrier (the game screen); false: the engine runs him (the league's path). */
export function runLadder(settings: DifficultySettings, snaps: number, seed = 1, person = true, d: DifficultyConfig = DEFAULT_DIFFICULTY, angle = true, layers: DeepPartial<LayeredConfig>[] = []): RunStats {
  const plays = base.plays.entries.filter((p) => p.type === 'run');
  let yards = 0;
  const tackles: number[] = [], contact: number[] = [];
  for (let i = 0; i < snaps; i++) {
    const g = situation(i, seed, 0);
    const playId = plays[i % plays.length]!.id;
    const n = nextPlay(g, base, null, null, [difficultyLayer(base, settings, 'run', 'offense', d), ...layers]);
    const own: ResolvedConfig = angle ? n.config : { ...n.config, yac: { ...n.config.yac, tackleAngle: { ...n.config.yac.tackleAngle, enabled: false } } };
    const config: ResolvedConfig = person ? own : { ...own, qb: { ...own.qb, policy: 'heuristic' }, yac: { ...own.yac, carrier: { ...own.yac.carrier, control: 'auto' } } };
    let s = step(createPlay(config, n.setup), [{ type: 'callPlay', playId }], config);
    s = step(s, [{ type: 'snap' }], config);
    for (let k = 0; k < 1000 && s.phase === 'live'; k++) {
      s = step(s, person && s.yac ? [{ type: 'steer', ...thumb(s) }] : [], config);
      for (const e of s.events) {
        if (e.type !== 'tackle') continue;
        const t = s.disks.find((x) => x.id === e.tacklerId), c = s.disks.find((x) => x.id === e.carrierId);
        if (t && c) tackles.push(distance(t.pos, c.pos)), contact.push(contactYds(c, t, config));
      }
    }
    yards += s.result?.yards ?? 0;
  }
  return { carries: snaps, yards, ypc: yards / snaps, tackles, contact };
}

export const pct = (xs: number[], p: number): number => {
  const v = [...xs].sort((a, b) => a - b);
  return v[Math.min(v.length - 1, Math.floor(p * v.length))] ?? NaN;
};
