/**
 * The one-on-one drill, the instrument for the engine's `moves.contact` (docs/decisions/move_contact_physics.md;
 * nothing is tuned to it): one carrier, one tackler, nobody else. The carrier is an engine-run back
 * at speed; the tackler stands a few yards ahead, a little off his line, closing; where and how fast is drawn from the
 * trial's own number (no clock, no `Math.random`). The carrier is made to use one kind of move (sent as the league's
 * carriers send it: his own timing, his own side) or none, under the league's engine settings, and the try is scored
 * the way the sources count it: did the first man to reach him miss (a try where the two never met is left out).
 *
 * `leagueMen` reads the men it is run with off a generated league: the average starting back, each position's average
 * starting defender, and the backs themselves. Nothing here is a pin: run it (`LONG=1 REPORT=1`,
 * move_ev_measure.test.ts) whenever a tackle's or a move's odds change.
 */
import { AI_MOVE_KINDS, createPlay, DEFAULT_GAME_CONFIG, deepMerge, diskOf, diskParams, resolveConfig, step, type AiMoveKind, type DeepPartial, type DiskRole, type GameConfig, type PlayState, type Ratings, type ResolvedConfig, type Stone } from '../../engine/src';
import { generateFranchise } from '../../src/franchise';
import { DEFAULT_LEAGUE_SIM_CONFIG } from '../../src/league';

/** A man in the drill: his engine role, his body and his ratings. */
export interface Man { role: DiskRole; weightLb: number; heightIn: number; ratings: Ratings; name?: string }

/** The share of the league's move decisions made on each position (40 forked league games, 7,750 decisions: LB 3,407, CB 1,915, DL 1,295, S 1,133). */
export const TACKLER_MIX: readonly (readonly [DiskRole, number])[] = [['LB', 0.44], ['CB', 0.25], ['DL', 0.17], ['S', 0.14]];

const POSITION_ROLE: Record<string, DiskRole> = { RB: 'RB', LB: 'LB', CB: 'CB', S: 'S', DE: 'DL', DT: 'DL' };

/** The league's starters (first on a depth-chart slot) at the positions the drill uses: every back, and each position's average man. */
export function leagueMen(seed = 4242): { backs: Man[]; back: Man; tacklers: Record<string, Man> } {
  const f = generateFranchise(seed);
  const by: Record<string, Man[]> = {};
  for (const dc of Object.values(f.depthCharts)) {
    const seen = new Set<string>();
    for (const ids of Object.values(dc.slots) as string[][]) {
      const p = ids[0] ? f.players[ids[0]] : undefined;
      const role = p ? POSITION_ROLE[p.position] : undefined;
      if (!p || !role || seen.has(p.id)) continue;
      seen.add(p.id);
      (by[role] ??= []).push({ role, weightLb: p.weightLb, heightIn: p.heightIn, ratings: p.ratings as Ratings, name: p.id });
    }
  }
  const average = (role: DiskRole): Man => {
    const men = by[role] ?? [];
    const mean = (of: (m: Man) => number): number => Math.round(men.reduce((a, m) => a + of(m), 0) / Math.max(1, men.length));
    const ratings = {} as Record<string, number>;
    for (const k of Object.keys(men[0]?.ratings ?? {})) ratings[k] = mean((m) => (m.ratings as unknown as Record<string, number>)[k] ?? 50);
    return { role, weightLb: mean((m) => m.weightLb), heightIn: mean((m) => m.heightIn), ratings: ratings as unknown as Ratings, name: `average ${role}` };
  };
  return { backs: by.RB ?? [], back: average('RB'), tacklers: Object.fromEntries(TACKLER_MIX.map(([r]) => [r, average(r)])) };
}

/** The league's engine settings with `layer` on top. */
export const drillConfig = (layer: DeepPartial<GameConfig> = {}): ResolvedConfig =>
  resolveConfig(deepMerge(deepMerge(DEFAULT_GAME_CONFIG, DEFAULT_LEAGUE_SIM_CONFIG.game.engine), layer));

/** The old chooser with its try pinned and one kind's lean far above the rest (or never a move): the drill's carrier does as told, timed as he would time it. */
export function forcedKind(cfg: ResolvedConfig, kind: AiMoveKind | null): ResolvedConfig {
  const ai = cfg.moves.ai;
  const lean = { ...ai.lean };
  for (const k of AI_MOVE_KINDS) lean[k] = { ...lean[k], prior: k === kind ? 0 : -60 };
  const attempt = kind ? { ...ai.attempt, min: 1, max: 1 } : { ...ai.attempt, min: 0, max: 0 };
  return { ...cfg, moves: { ...cfg.moves, ai: { ...ai, attempt, lean, ev: { ...ai.ev, enabled: false }, learn: { ...ai.learn, enabled: false } } } };
}

/** Four numbers in [0, 1) from a trial's number (a fixed integer hash; no engine rng is spent on the set-up). */
function draws(trial: number): [number, number, number, number] {
  const out: number[] = [];
  let x = (trial * 2654435761) >>> 0;
  for (let i = 0; i < 4; i++) {
    x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0;
    out.push(x / 4294967296);
  }
  return out as [number, number, number, number];
}

/**
 * How the drill sets the two men: the tackler `distYds` away (from, to: where the league's carriers decide, with
 * contact 0.38 s away in the middle and 0.76 s at the high tenth; further off the carrier has time to run away from him
 * and the try becomes a tail chase), up to `angleDeg` off the carrier's heading on
 * either side, the draw raised to `anglePower`: square on (cosine 0.95 or more), near it (0.75 or more), off his line
 * (0.5 or more) and from the side come out 30 / 30 / 23 / 17 in a hundred, where the league's own decisions on a man
 * not behind the carrier are 26 / 34 / 22 / 17 (40 forked games). The 13 in a hundred made on a man running him down
 * from behind are left out: a man set behind a back at speed mostly never reaches him. The tackler comes at this
 * share of his speed at the start (from, to: in those decisions a tackler carries 0.12 of his top speed at the carrier at the low
 * tenth, 0.47 at the middle, 0.92 at the high tenth); the carrier runs at `carrierYdsPerS` (their middle: 7.5).
 */
export const DRILL = { distYds: [2.5, 6], angleDeg: 75, anglePower: 1.2, tacklerSpeed: [0.05, 0.95], carrierYdsPerS: 7.5, ticks: 500 } as const;

/** One try: what happened between the carrier and the one man. */
export interface Try {
  /** The move's result (`null`: never sent, or no move asked for). */
  out: string | null;
  /** The two met: the man made a tackle, or missed one, or a move beat him. */
  met: boolean;
  /** The first thing the man did was miss: a move beat him, his tackle missed, glanced off or was torn out of, before any tackle of his. */
  miss: boolean;
  /** He never brought the carrier down. */
  away: boolean;
  /** Time to contact and the tackler's speed share when the move went (`null`: not sent). */
  sentAtMs: number | null;
}

/** The drill's play for one try, set: the two men placed, everyone else out of it. `null` if the play never reached a carry. */
export function setUp(play: ResolvedConfig, carrier: Man, tackler: Man, trial: number): { state: PlayState; him: string } | null {
  let s = step(createPlay(play, { seed: trial, down: 1, distance: 10, yardsToGoal: 80 }), [{ type: 'setRun', runId: 'insideZone', dir: 1 }, { type: 'snap' }], play);
  for (let i = 0; i < 80 && !s.yac; i++) s = step(s, [], play);
  const c = diskOf(s.disks, s.yac?.carrierId ?? '');
  if (!c) return null;
  const [u1, u2, u3, u4] = draws(trial);
  const at = { x: play.sport.field.widthYds / 2, y: c.pos.y };
  const dist = DRILL.distYds[0] + (DRILL.distYds[1] - DRILL.distYds[0]) * u1;
  const angle = ((DRILL.angleDeg * Math.PI) / 180) * u2 ** DRILL.anglePower * (u4 < 0.5 ? -1 : 1);
  const ahead = dist * Math.cos(angle), across = dist * Math.sin(angle);
  const him = s.disks.find((d) => d.side === 'defense')!.id;
  const body = (m: Man): Stone['body'] => ({ heightIn: m.heightIn, weightLb: m.weightLb });
  // He comes at the carrier at a share of his own top speed.
  const top = play.disks.roles[tackler.role].maxSpeed * (DRILL.tacklerSpeed[0] + (DRILL.tacklerSpeed[1] - DRILL.tacklerSpeed[0]) * u3);
  // He runs to cut the carrier off: at the spot on the carrier's line the two would reach together, each at his own
  // top speed (both are at it within a few yards); if he is too slow for there to be one, straight at him.
  const topOf = (m: Man, like: Stone): number => diskParams(play, { ...like, role: m.role, body: body(m), ratings: m.ratings }).maxSpeed;
  const ratio = topOf(tackler, s.disks.find((d) => d.id === him)!) / topOf(carrier, c), qa = 1 - ratio * ratio, qb = -2 * ahead, qc = dist * dist;
  const disc = qb * qb - 4 * qa * qc;
  const meet = Math.abs(qa) < 1e-9 ? qc / (2 * ahead) : disc >= 0 ? (-qb - Math.sqrt(disc)) / (2 * qa) : -1;
  const to = meet > 0 ? { x: -across, y: meet - ahead } : { x: -across, y: -ahead };
  const len = Math.hypot(to.x, to.y);
  const disks = s.disks.map((d): Stone =>
    d.id === c.id
      ? { ...d, role: carrier.role, body: body(carrier), ratings: carrier.ratings, pos: at, vel: { x: 0, y: DRILL.carrierYdsPerS } }
      : d.id === him
        ? { ...d, role: tackler.role, body: body(tackler), ratings: tackler.ratings, pos: { x: at.x + across, y: at.y + ahead }, vel: { x: (to.x / len) * top, y: (to.y / len) * top }, path: null, block: null, stunUntilMs: null }
        : { ...d, pos: { x: d.side === 'defense' ? 1 : play.sport.field.widthYds - 1, y: at.y - 30 }, vel: { x: 0, y: 0 }, path: null, block: null, dormant: true as const },
  );
  return { state: { ...s, disks, line: null, moves: undefined, aiMove: undefined }, him };
}

/** One one-on-one try (`kind` null: no move). `cfg` is the play's config; the chooser is forced inside. */
export function tryOne(cfg: ResolvedConfig, carrier: Man, tackler: Man, kind: AiMoveKind | null, trial: number): Try {
  const play = forcedKind(cfg, kind);
  const set = setUp(play, carrier, tackler, trial);
  if (!set) return { out: null, met: false, miss: false, away: false, sentAtMs: null };
  const him = set.him;
  let s = set.state;
  let out: string | null = null, first: 'miss' | 'tackle' | null = null, tackled = false, sentAtMs: number | null = null;
  for (let k = 0; k < DRILL.ticks && s.phase !== 'resolved'; k++) {
    s = step(s, [], play);
    for (const e of s.events) {
      if (e.type === 'move' && e.move === kind && out === null) { out = e.outcome; sentAtMs = e.timeMs; }
      if (e.type === 'brokenTackle' && e.defenderId === him && !first) first = 'miss';
      if (e.type === 'tackle' && e.tacklerId === him) { tackled = true; if (!first) first = 'tackle'; }
    }
  }
  return { out, met: first !== null, miss: first === 'miss', away: !tackled, sentAtMs };
}

/** A drill's tally over `trials` tries: `n` the ones where the two met (the rest are left out). */
export interface Tally { n: number; sent: number; beat: number; miss: number; away: number }

export function drill(cfg: ResolvedConfig, carrier: Man, tackler: Man, kind: AiMoveKind | null, trials: number, from = 1): Tally {
  const t: Tally = { n: 0, sent: 0, beat: 0, miss: 0, away: 0 };
  for (let i = 0; i < trials; i++) {
    const r = tryOne(cfg, carrier, tackler, kind, from + i);
    if (!r.met) continue;
    t.n++;
    if (r.out) t.sent++;
    if (r.out === 'beat') t.beat++;
    if (r.miss) t.miss++;
    if (r.away) t.away++;
  }
  return t;
}

/** The share of first tries missed against the league's mix of tacklers (`TACKLER_MIX`), each position's average man. */
export function missRate(cfg: ResolvedConfig, carrier: Man, tacklers: Record<string, Man>, kind: AiMoveKind | null, trials: number): { miss: number; away: number; beat: number; sent: number } {
  const out = { miss: 0, away: 0, beat: 0, sent: 0 };
  for (const [role, share] of TACKLER_MIX) {
    const t = drill(cfg, carrier, tacklers[role]!, kind, trials), n = Math.max(1, t.n);
    out.miss += (share * t.miss) / n;
    out.away += (share * t.away) / n;
    out.beat += (share * t.beat) / n;
    out.sent += (share * t.sent) / n;
  }
  return out;
}

