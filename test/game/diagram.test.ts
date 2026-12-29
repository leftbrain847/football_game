import { describe, expect, it } from 'vitest';
import { createPlay, DEFAULT_GAME_CONFIG, resolveConfig } from '../../engine/src';
import { calledState, defenseDiagram, playDiagram, routeLines, runArrow, runLine } from '../../src/client/game/diagram';
import { RUN_LIBRARY } from '../../src/league/adapt/program';
import { guidedRun } from '../../src/game/next/pb_screen';
import { coverageLines } from '../../src/game';
import { walk } from '../../src/client/teams/svg';

const cfg = resolveConfig(DEFAULT_GAME_CONFIG);
const fresh = createPlay(cfg, { seed: 1, down: 1, distance: 10, yardsToGoal: 70 });

describe('play cards', () => {
  it('every play in the book draws: routes for passes, the back\'s path for runs', () => {
    for (const p of cfg.plays.entries) {
      const svg = playDiagram(fresh, p.id, cfg);
      const paths = walk(svg).filter((n) => n.tag === 'path');
      expect(paths.length).toBeGreaterThan(0);
      expect(walk(svg).filter((n) => n.tag === 'circle' || n.tag === 'rect').length).toBe(11);
      // No style attributes (the CSP forbids them).
      expect(walk(svg).every((n) => !('style' in n.attrs))).toBe(true);
    }
  });

  it('every run has an arrow on the field, from its carrier through its hole; a plain pass has none', () => {
    for (const p of cfg.plays.entries) {
      const s = calledState(fresh, p.id, cfg), arrow = runArrow(s, cfg), run = guidedRun(s, cfg);
      expect(arrow.length > 1, p.id).toBe(!!run);
      if (!run) continue;
      expect(s.disks.some((d) => d.side === 'offense' && d.pos.x === arrow[0]!.x && d.pos.y === arrow[0]!.y), p.id).toBe(true);
      expect(arrow[arrow.length - 1]!.y, p.id).toBeGreaterThan(s.losY);
    }
  });

  it('a page can class each route (and a run\'s path) by the player\'s id, line and arrow alike', () => {
    const s = calledState(fresh, 'fourVerticals', cfg);
    const ids = routeLines(s, cfg, 3).map((l) => l.id);
    const svg = playDiagram(fresh, 'fourVerticals', cfg, undefined, (id) => `rd-${id}`);
    const classes = walk(svg).filter((n) => n.tag === 'path').map((n) => n.attrs.class);
    for (const id of ids) expect(classes.filter((c) => c === `rd-${id}`).length).toBe(2);
    const back = calledState(fresh, 'power', cfg).disks.find((d) => d.role === 'RB')!.id;
    expect(walk(playDiagram(fresh, 'power', cfg, undefined, (id) => `rd-${id}`)).filter((n) => n.attrs.class === `rd-${back}`).length).toBe(2);
    expect(walk(playDiagram(fresh, 'fourVerticals', cfg)).every((n) => n.tag !== 'path' || !n.attrs.class)).toBe(true);
  });

  it('routes start where the receiver stands and go downfield; a run goes through its hole', () => {
    const s = calledState(fresh, 'fourVerticals', cfg);
    const lines = routeLines(s, cfg, 3);
    expect(lines.length).toBeGreaterThanOrEqual(4);
    for (const l of lines) expect(l.points[0]).toEqual(s.disks.find((d) => d.id === l.id)!.pos);
    expect(Math.max(...lines.flatMap((l) => l.points.map((p) => p.y)))).toBeGreaterThan(s.losY + 20);
    const run = runLine(calledState(fresh, 'power', cfg), cfg);
    expect(run.length).toBeGreaterThan(2);
    expect(run[run.length - 1]!.y).toBeGreaterThan(s.losY);
    expect(runLine(s, cfg)).toEqual([]);
  });
});

describe('defense cards', () => {
  it('draws their formation, your eleven and the coverage, with no style attributes', () => {
    const svg = defenseDiagram(fresh, cfg);
    const nodes = walk(svg);
    expect(nodes.filter((n) => n.tag === 'circle')).toHaveLength(11);
    expect(nodes.filter((n) => n.tag === 'path').length).toBe(11 + coverageLines(fresh, cfg).length);
    expect(nodes.every((n) => !('style' in n.attrs))).toBe(true);
  });

  it('a named carrier (a WR on a direct snap) is the one drawn, from where he stands', () => {
    const dp = { id: 'dp', label: 'dp', type: 'run' as const, runId: 'directPower', side: 'strong' as const };
    const wide = resolveConfig(DEFAULT_GAME_CONFIG, { run: { plays: RUN_LIBRARY, carrierRoles: ['RB', 'QB', 'WR', 'TE'] }, plays: { entries: [dp] } });
    const narrow = resolveConfig(DEFAULT_GAME_CONFIG, { run: { plays: RUN_LIBRARY }, plays: { entries: [dp] } });
    const fresh = createPlay(wide, { seed: 1, down: 1, distance: 10, yardsToGoal: 70 });
    const wr = fresh.disks.find((d) => d.side === 'offense' && d.role === 'WR')!;
    const s = calledState(fresh, 'dp', wide, wr.id);
    const line = runLine(s, wide);
    expect(line[0]).toEqual(wr.pos);
    const back = runLine(calledState(fresh, 'dp', wide), wide);
    expect(back[0]).not.toEqual(wr.pos);
    const svg = playDiagram(fresh, 'dp', wide, undefined, (id) => `rd-${id}`, wr.id);
    expect(walk(svg).filter((n) => n.attrs.class === `rd-${wr.id}`).length).toBe(2);
    // Not allowed by the config: he is ignored and the back is drawn, as the engine plays it.
    expect(runLine(calledState(fresh, 'dp', narrow, wr.id), narrow)[0]).toEqual(back[0]);
  });
});
