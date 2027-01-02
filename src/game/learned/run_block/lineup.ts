/**
 * Run blocker v defender (docs/decisions/learned_matchups.md): one blocker, one defender, and a back who carries the
 * ball at a gap the blocker knows and the defender doesn't. This file is who they are and where they stand. The back
 * isn't learning: he runs at the gap and then straight up, and makes no moves, so what he gains is what the block gave him.
 */
import {
  DEFAULT_GAME_CONFIG, EXTRA_RUN_PLAYS, applyPresnapInputs, createPlay, nextFloat, resolveConfig,
  type Body, type DeepPartial, type GameConfig, type LayeredConfig, type StepInput, type PlaySetup, type PlayState, type Ratings, type ResolvedConfig, type Stone,
} from '../../../../engine/src';
import { laneBase, type Range } from '../matchup';
import { engineLayers } from '../mode';
import { LANE_YDS, type Situation } from '../situation';

export type BlockSide = 'blocker' | 'defender';
export interface BlockMan { ratings: Partial<Ratings>; body: Body }
/** One rep's draw: the two men, and where they, the gap and the back are. Yards across are from the ball. */
export interface BlockRep { blocker: BlockMan; defender: BlockMan; /** A lineman's feet or a linebacker's; a lineman's or an end's. */ defenderRole: 'DL' | 'LB'; blockerRole: 'OL' | 'TE'; defenderX: number; defenderDepth: number; gapX: number; backX: number }

export const BLOCK = {
  playId: 'learned_run_block',
  runId: 'directPower',
  blockerRatings: ['speed', 'acceleration', 'agility', 'strength', 'runBlock', 'awareness'] as readonly (keyof Ratings)[],
  defenderRatings: ['speed', 'acceleration', 'agility', 'strength', 'blockShedding', 'tackling', 'awareness'] as readonly (keyof Ratings)[],
  rating: { lo: 15, hi: 95 } as Range,
  blockerBody: { heightIn: { lo: 70, hi: 81 }, weightLb: { lo: 230, hi: 370 } },
  defenderBody: { heightIn: { lo: 69, hi: 81 }, weightLb: { lo: 210, hi: 370 } },
  /** The gap: this far to either side of the blocker (half a line split is the nearest). */
  gap: { lo: 0.8, hi: 3.5 } as Range,
  /** The defender: over the blocker or shaded, this far to either side; on the line or off it. */
  shadeYds: 1.6,
  depth: { lo: 0, hi: 5 } as Range,
  /** The back starts behind the ball, up to this far to either side. */
  backOffYds: 2.5,
  backDepthYds: 5,
  maxRepMs: 7000,
  stallMs: 1800,
};
const mid = (r: Range): number => (r.lo + r.hi) / 2;

/** Everything about a rep, each thing drawn on its own. */
export function drawBlock(seed: number): BlockRep {
  let rng = (seed ^ 0x1f83d9ab) >>> 0;
  const u = (): number => { const r = nextFloat(rng); rng = r.state; return r.value; };
  u();
  const at = (r: Range): number => r.lo + u() * (r.hi - r.lo), whole = (r: Range): number => Math.round(at(r));
  const man = (keys: readonly (keyof Ratings)[], b: { heightIn: Range; weightLb: Range }): BlockMan => {
    const ratings: Partial<Ratings> = {};
    for (const k of keys) ratings[k] = whole(BLOCK.rating);
    return { ratings, body: { heightIn: whole(b.heightIn), weightLb: whole(b.weightLb) } };
  };
  const blocker = man(BLOCK.blockerRatings, BLOCK.blockerBody), defender = man(BLOCK.defenderRatings, BLOCK.defenderBody);
  const blockerRole = u() < 0.5 ? 'OL' as const : 'TE' as const, defenderRole = u() < 0.5 ? 'DL' as const : 'LB' as const;
  const defenderX = (2 * u() - 1) * BLOCK.shadeYds;
  // Half of them on the line, as most blocks start there.
  const off = u(), defenderDepth = off < 0.5 ? 0 : BLOCK.depth.lo + (2 * off - 1) * (BLOCK.depth.hi - BLOCK.depth.lo);
  const gapX = (u() < 0.5 ? -1 : 1) * at(BLOCK.gap), backX = (2 * u() - 1) * BLOCK.backOffYds;
  return { blocker, defender, blockerRole, defenderRole, defenderX, defenderDepth, gapX, backX };
}

const packs = (['DL', 'LB'] as const).map((role) => ({ id: `block_${role}`, label: role, counts: { DL: role === 'DL' ? 1 : 0, LB: role === 'LB' ? 1 : 0, CB: 0, S: 0 } }));

/** One config for each pair of positions; where they stand is set on the lined-up play (`lineUpBlock`), so configs are few and kept. */
function layerOf(r: Pick<BlockRep, 'blockerRole' | 'defenderRole'>, base: GameConfig = DEFAULT_GAME_CONFIG): DeepPartial<LayeredConfig> {
  const line = r.blockerRole === 'OL';
  return {
    run: { plays: [...base.run.plays.filter((p) => p.id !== BLOCK.runId), ...EXTRA_RUN_PLAYS.filter((p) => p.id === BLOCK.runId)] },
    plays: { entries: [...base.plays.entries.filter((p) => p.id !== BLOCK.playId), { id: BLOCK.playId, label: 'Run block', type: 'run', runId: BLOCK.runId, side: 'strong' }] },
    formation: {
      offenseCount: 3, defenseCount: 1, lineCount: line ? 1 : 0, receiverRoles: line ? ['RB'] : ['RB', 'TE'],
      defensePackageId: `block_${r.defenderRole}`, defensePackages: packs,
      // The passer the engine needs stands aside and does nothing.
      qbSpot: { x: 7, y: 5 }, backSpots: [{ x: 0, y: BLOCK.backDepthYds }], ...(line ? {} : { receiverSpots: [null, { x: 0, y: 0 }] }),
    },
    qb: { policy: 'player' },
    defense: { policy: 'stand' },
    yac: { maxMs: BLOCK.maxRepMs, stallMs: BLOCK.stallMs, carrier: { control: 'player' } },
    sim: { maxPlayDurationMs: BLOCK.maxRepMs },
    next: { bc: { reach: { sticks: false } } },
  };
}
const made = new Map<string, ResolvedConfig>();
export function blockConfig(r: Pick<BlockRep, 'blockerRole' | 'defenderRole'>): ResolvedConfig {
  const key = `${r.blockerRole}|${r.defenderRole}`;
  let c = made.get(key);
  if (!c) made.set(key, (c = resolveConfig(laneBase(), ...engineLayers(), layerOf(r))));
  return c;
}

export const blockIds = (s: Pick<PlayState, 'disks'>): { blocker: string; defender: string; back: string } => {
  const find = (ok: (d: Stone) => boolean): string => s.disks.find(ok)!.id;
  return { blocker: find((d) => d.role === 'OL' || d.role === 'TE'), defender: find((d) => d.side === 'defense'), back: find((d) => d.role === 'RB') };
};

/** Lined up with the play called, ready to snap. */
export function lineUpBlock(config: ResolvedConfig, seed: number, r: BlockRep, sit: Situation): PlayState {
  const at: PlaySetup = { down: sit.down, distance: sit.distance, yardsToGoal: Math.min(sit.yardsToGoal, LANE_YDS), seed: seed >>> 0 };
  const who = blockIds(createPlay(config, at));
  const s = applyPresnapInputs(createPlay(config, { ...at, ratings: { [who.blocker]: r.blocker.ratings, [who.defender]: r.defender.ratings }, bodies: { [who.blocker]: r.blocker.body, [who.defender]: r.defender.body } }), [{ type: 'callPlay', playId: BLOCK.playId }], config).state;
  const put = (d: Stone): Stone => {
    const pos = d.id === who.defender ? { x: s.spotX + r.defenderX, y: d.role === 'DL' || r.defenderDepth > 0 ? Math.max(onLineY(s, config, d), s.losY + r.defenderDepth) : onLineY(s, config, d) } : d.id === who.back ? { x: s.spotX + r.backX, y: d.pos.y } : d.id === who.blocker ? { x: s.spotX, y: d.pos.y } : d.pos;
    return { ...d, pos, home: pos };
  };
  return { ...s, disks: s.disks.map(put) };
}
const onLineY = (s: PlayState, config: ResolvedConfig, d: Stone): number => s.losY + config.sim.losGapYds + config.disks.roles[d.role].radiusYds;

/** The back: at the gap, then straight up through it. No reads, no moves. */
export function backInputs(s: PlayState, gapX: number): StepInput[] {
  const b = s.disks.find((d) => d.role === 'RB')!, short = s.losY - b.pos.y, dx = s.spotX + gapX - b.pos.x;
  const x = short > 0.5 ? dx : dx * 0.6, y = short > 0.5 ? short + 0.5 : 2, len = Math.sqrt(x * x + y * y) || 1;
  return [{ type: 'pace', share: 1 }, { type: 'steer', x: x / len, y: y / len }];
}
export { mid };
