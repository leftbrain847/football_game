/**
 * Run blocker v defender: what each man can do and what he sees (docs/decisions/learned_matchups.md). Every option is
 * something his body can do; nothing here says when. A man sees only what he could see: the blocker knows the gap but not
 * where the back is until the back is level with him, and the defender sees the ball and is never told the gap.
 */
import { engagementOf, openActs, ratingDelta, diskParams, type StepInput, type PlayState, type ResolvedConfig, type Stone, type Vec } from '../../../../engine/src';
import type { Range } from '../matchup';
import { LANE_YDS, epaOf, type Situation } from '../situation';
import { BLOCK, blockIds, type BlockSide } from './lineup';

/** `x` in a way is toward the man's own + side (see `sideOf`), `y` is the way he is going: upfield for the blocker, at the backfield for the defender. */
export interface BlockOption {
  id: string; words: string; label: string;
  /** Only in a block, or only out of one; absent: either. */
  when?: 'held' | 'free';
  /** Runs at the other man: this far ahead of him (seconds), this far to a side of him (yards, + side). */
  atHim?: { leadS: number; sideYds: number };
  /** Defender: runs at the ball the same way. */
  atBall?: { leadS: number };
  /** Runs (or, in a block, works the block) this way. */
  way?: Vec;
  /** Blocks whoever he meets. */
  block?: boolean;
  stand?: boolean;
  shed?: -1 | 1;
  dive?: boolean;
}

export const BLOCKER_OPTIONS: readonly BlockOption[] = [
  { id: 'stand', words: 'stood there', label: 'Stand', stand: true },
  { id: 'at_him', words: 'went straight at him', label: 'Straight at him', when: 'free', atHim: { leadS: 0, sideYds: 0 }, block: true },
  { id: 'lead', words: 'met him where he was going', label: 'Cut him off', when: 'free', atHim: { leadS: 0.35, sideYds: 0 }, block: true },
  { id: 'gap_side', words: 'got between him and the gap', label: 'Gap side of him', when: 'free', atHim: { leadS: 0.15, sideYds: 0.9 }, block: true },
  { id: 'far_side', words: 'went to his far side', label: 'Far side of him', when: 'free', atHim: { leadS: 0.15, sideYds: -0.9 }, block: true },
  { id: 'climb', words: 'ran past him upfield', label: 'Run upfield', when: 'free', way: { x: 0, y: 1 }, block: false },
  { id: 'drive', words: 'drove him back', label: 'Drive him back', when: 'held', way: { x: 0, y: 1 }, block: true },
  { id: 'drive_away', words: 'drove him away from the gap', label: 'Drive him away from the gap', when: 'held', way: { x: -0.9, y: 0.44 }, block: true },
  { id: 'drive_across', words: 'drove him across the gap', label: 'Drive him across the gap', when: 'held', way: { x: 0.9, y: 0.44 }, block: true },
  { id: 'let_go', words: 'let him go', label: 'Let him go', when: 'held', way: { x: 0, y: 1 }, block: false },
];

export const DEFENDER_OPTIONS: readonly BlockOption[] = [
  { id: 'stand', words: 'stood there', label: 'Stand', stand: true },
  { id: 'ball', words: 'went for the ball', label: 'Go for the ball', when: 'free', atBall: { leadS: 0 } },
  { id: 'cut_off', words: 'went where the ball was going', label: 'Cut the ball off', when: 'free', atBall: { leadS: 0.45 } },
  { id: 'round_ball', words: 'went round the blocker, ball side', label: 'Round him, ball side', when: 'free', atHim: { leadS: 0.1, sideYds: 1.6 } },
  { id: 'round_far', words: 'went round the blocker, far side', label: 'Round him, far side', when: 'free', atHim: { leadS: 0.1, sideYds: -1.6 } },
  { id: 'give', words: 'backed off', label: 'Back off', when: 'free', way: { x: 0, y: -1 } },
  { id: 'slide_ball', words: 'slid toward the ball', label: 'Slide toward the ball', when: 'free', way: { x: 1, y: 0 } },
  { id: 'dive', words: 'dived at the ball', label: 'Dive', when: 'free', atBall: { leadS: 0 }, dive: true },
  { id: 'push_in', words: 'pushed the blocker back', label: 'Push him back', when: 'held', way: { x: 0, y: 1 } },
  { id: 'work_ball', words: 'worked the block toward the ball', label: 'Work toward the ball', when: 'held', way: { x: 0.9, y: 0.44 } },
  { id: 'work_far', words: 'worked the block the other way', label: 'Work the other way', when: 'held', way: { x: -0.9, y: 0.44 } },
  { id: 'shed_ball', words: 'threw him off, ball side', label: 'Throw him off, ball side', when: 'held', shed: 1 },
  { id: 'shed_far', words: 'threw him off, far side', label: 'Throw him off, far side', when: 'held', shed: -1 },
];
export const blockOptions = (side: BlockSide): readonly BlockOption[] => (side === 'blocker' ? BLOCKER_OPTIONS : DEFENDER_OPTIONS);

export interface BlockScene { config: ResolvedConfig; sit: Situation; /** The gap, yards across from the ball. Only the blocker is told. */ gapX: number }

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const men = (s: PlayState): { b: Stone; d: Stone; r: Stone } => {
  const id = blockIds(s), get = (x: string): Stone => s.disks.find((q) => q.id === x)!;
  return { b: get(id.blocker), d: get(id.defender), r: get(id.back) };
};
const heldBy = (s: PlayState): boolean => !!engagementOf(s.line, blockIds(s).defender);

/** A man's + side: the gap's side for the blocker, the ball's side for the defender. Everything he sees and does is mirrored by it. */
export function sideOf(s: PlayState, scene: BlockScene, side: BlockSide): 1 | -1 {
  const { b, d, r } = men(s);
  return side === 'blocker' ? (s.spotX + scene.gapX >= b.pos.x ? 1 : -1) : r.pos.x >= d.pos.x ? 1 : -1;
}

const unit = (v: number, r: Range): number => (v - (r.lo + r.hi) / 2) / ((r.hi - r.lo) / 2);
/** How many numbers a man sees. */
export const BLOCK_SEEN = 36 + BLOCK.blockerRatings.length + BLOCK.defenderRatings.length + 6;

/** What a man sees, as numbers near −1 to 1. `share`: how much of his pay is his job (0 to 1), and whether anything pays him at all. */
export function seeBlock(s: PlayState, scene: BlockScene, side: BlockSide, share: number, out: Float32Array, at = 0): void {
  const { config, sit, gapX } = scene, { b, d, r } = men(s), m = sideOf(s, scene, side), mine = side === 'blocker', me = mine ? b : d, him = mine ? d : b;
  const now = s.timeMs, e = engagementOf(s.line, d.id), id = blockIds(s);
  let k = at;
  const put = (v: number): void => { out[k++] = clamp(v, -2, 2); };
  const dx = (him.pos.x - me.pos.x) * m, dy = him.pos.y - me.pos.y;
  put(dx / 2); put(dy / 3); put(Math.sqrt(dx * dx + dy * dy) / 4 - 0.5);
  put((me.vel.x * m) / 6); put(me.vel.y / 6); put((him.vel.x * m) / 6); put(him.vel.y / 6);
  put((me.pos.y - s.losY) / 5);
  // The gap: the blocker's alone.
  const gx = mine ? (s.spotX + gapX - me.pos.x) * m : 0;
  put(gx / 3); put(mine ? gx - dx : 0); put(mine ? (dx > gx ? 1 : -1) : 0);
  // The back: the defender faces him; the blocker has his back to him until they are level.
  const seen = !mine || r.pos.y >= b.pos.y - 0.5, rx = seen ? (r.pos.x - me.pos.x) * m : 0, ry = seen ? r.pos.y - me.pos.y : 0;
  put(seen ? 1 : 0); put(rx / 3); put(ry / 5); put(seen ? (r.vel.x * m) / 8 : 0); put(seen ? r.vel.y / 8 : 0);
  put(seen ? Math.sqrt(rx * rx + ry * ry) / 4 - 0.5 : 0);
  // The block: on or not, for how long, which way it faces; and how soon he can try to throw him off again.
  put(e ? 1 : -1); put(e ? Math.min(2, (now - e.sinceMs) / 1000) : 0);
  const drive = e?.drive ?? { x: 0, y: 0 };
  put(drive.x * m); put(drive.y);
  put(e && !mine ? (openActs(s, id.defender, config).includes('shed') ? 1 : -1) : 0);
  put(d.stunUntilMs !== null && d.stunUntilMs > now ? 1 : 0);
  put((now - (s.snapTimeMs ?? now)) / 1500 - 1);
  // The job: how far the line is, the down, how far to score, and what going down here would be worth.
  const gained = seen ? r.pos.y - s.losY : 0;
  put((sit.distance - gained) / 4); put((sit.distance - gained) / 12); put(gained >= sit.distance ? 1 : -1);
  for (let q = 1; q <= 4; q++) put(sit.down === q ? 1 : 0);
  put(Math.min(sit.yardsToGoal, 100) / 50 - 1); put(epaOf(sit, gained) / 2); put((Math.min(sit.yardsToGoal, LANE_YDS) - gained) / 15 - 0.5);
  put(share * 2 - 1); put(1);
  for (const q of BLOCK.blockerRatings) put(ratingDelta(b, q, config.ratings));
  for (const q of BLOCK.defenderRatings) put(ratingDelta(d, q, config.ratings));
  put(unit(b.body?.heightIn ?? 76, BLOCK.blockerBody.heightIn)); put(unit(b.body?.weightLb ?? 300, BLOCK.blockerBody.weightLb));
  put(unit(d.body?.heightIn ?? 75, BLOCK.defenderBody.heightIn)); put(unit(d.body?.weightLb ?? 290, BLOCK.defenderBody.weightLb));
  put(diskParams(config, b).maxSpeed / 2 - 3.5); put(diskParams(config, d).maxSpeed / 2 - 3.5);
}

/** What is open to him now, one bit an option. */
export function openBlock(s: PlayState, config: ResolvedConfig, side: BlockSide): number {
  const held = heldBy(s), acts = side === 'defender' ? openActs(s, blockIds(s).defender, config) : [];
  let mask = 0;
  blockOptions(side).forEach((o, i) => {
    if (o.when && (o.when === 'held') !== held) return;
    if (o.shed && !acts.includes('shed')) return;
    if (o.dive && !acts.includes('tackle')) return;
    mask |= 1 << i;
  });
  return mask;
}

/** An option as inputs. `first`: a new look (something done once is done then, and not again while he holds the option). */
export function blockInputs(s: PlayState, scene: BlockScene, side: BlockSide, option: number, first: boolean): StepInput[] {
  const o = blockOptions(side)[option]!, { b, d, r } = men(s), mine = side === 'blocker', me = mine ? b : d, him = mine ? d : b, m = sideOf(s, scene, side);
  const held = heldBy(s), block = mine ? { block: o.block === true } : {};
  const go = (x: number, y: number): Vec => { const l = Math.sqrt(x * x + y * y); return l < 1e-6 ? { x: 0, y: 0 } : { x: x / l, y: y / l }; };
  // Standing in a block he still has his hands on him; he just isn't working it anywhere.
  if (o.stand) return [{ type: 'mind', id: me.id, go: { x: 0, y: 0 }, ...(mine ? { block: held } : {}) }];
  let to: Vec = { x: 0, y: 0 };
  if (o.atHim) to = go(him.pos.x + him.vel.x * o.atHim.leadS + o.atHim.sideYds * m - me.pos.x, him.pos.y + him.vel.y * o.atHim.leadS - me.pos.y);
  else if (o.atBall) to = go(r.pos.x + r.vel.x * o.atBall.leadS - me.pos.x, r.pos.y + r.vel.y * o.atBall.leadS - me.pos.y);
  else if (o.way) to = go(o.way.x * m, mine ? o.way.y : -o.way.y);
  else if (o.shed) to = go(o.shed * m, -0.5);
  const act = !first ? {} : o.shed ? { act: { do: 'shed' as const, dir: (o.shed * m) as -1 | 1 } } : o.dive ? { act: { do: 'tackle' as const } } : {};
  return [{ type: 'mind', id: me.id, go: to, ...block, ...act }];
}
