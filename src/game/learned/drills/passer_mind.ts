/**
 * What the passer and the rusher see and can do (docs/decisions/learned_matchups.md). Same rules as every learned man: a
 * mind starts empty, he sees only what he could see at that moment, and nothing here says when to throw. `seePass` takes
 * any passer, any man he might throw to and any rusher by id, so the same mind works in a full play: he looks at each man he
 * could throw to, one at a time (`lookAround`).
 */
import { aimAt, armTopSpeed, diskParams, engagementOf, openActs, ratingDelta, type PlayerInput, type PlayState, type Ratings, type ResolvedConfig, type StepInput, type Stone } from '../../../../engine/src';
import type { MindRow, Side } from '../drill';
import type { Range } from '../matchup';
import { forward, scratchOf, type Net, type Scratch } from '../net';
import type { Situation } from '../situation';

/** The ratings and bodies drawn for each man, each on its own. */
export const PASS_RATINGS = {
  passer: ['throwPower', 'throwAccuracy', 'awareness', 'speed', 'acceleration', 'elusiveness'],
  rusher: ['speed', 'acceleration', 'agility', 'strength', 'tackling'],
  target: ['speed', 'acceleration', 'routeRunning', 'hands'],
  cover: ['speed', 'acceleration', 'agility', 'coverage'],
} as const satisfies Record<string, readonly (keyof Ratings)[]>;
export const PASS_BODIES: Record<'passer' | 'rusher', { heightIn: Range; weightLb: Range }> = {
  passer: { heightIn: { lo: 69, hi: 79 }, weightLb: { lo: 185, hi: 255 } },
  rusher: { heightIn: { lo: 70, hi: 80 }, weightLb: { lo: 215, hi: 340 } },
};

/** Who is who in a look. In a full play: the passer, the man he is looking at, the rusher nearest to getting there (none at 7 on 7), the man nearest the receiver. */
export interface Cast { passer: string; target: string; rusher: string | null; cover: string | null; /** The rusher can't come yet (else worked out: in a block, or down after a dive that missed). */ stuck?: boolean }

export interface PasserOption { id: string; words: string; /** Which way he moves: + toward the rusher's side, and upfield. */ go?: { x: number; y: number }; /** How hard he throws: a share of his arm's top. */ throw?: { speed: number; style: 'touch' | 'bullet' }; away?: boolean }
export const PASSER_OPTIONS: readonly PasserOption[] = [
  { id: 'hold', words: 'held it', go: { x: 0, y: 0 } },
  { id: 'slide_away', words: 'slid away from the rush', go: { x: -1, y: 0 } },
  { id: 'slide_at', words: 'slid toward the rush', go: { x: 1, y: 0 } },
  { id: 'step_up', words: 'stepped up', go: { x: -0.35, y: 0.94 } },
  { id: 'back_up', words: 'backed up', go: { x: -0.35, y: -0.94 } },
  { id: 'lob', words: 'lobbed it', throw: { speed: 0.55, style: 'touch' } },
  { id: 'touch', words: 'threw it with touch', throw: { speed: 0.75, style: 'touch' } },
  { id: 'hard', words: 'fired it', throw: { speed: 1, style: 'bullet' } },
  { id: 'away', words: 'threw it away', away: true },
];
export interface RusherOption { id: string; words: string; /** Runs at the passer, `leadS` ahead of him, `shadeYds` to a side (+ the side he came from). */ leadS?: number; shadeYds?: number; dive?: boolean }
export const RUSHER_OPTIONS: readonly RusherOption[] = [
  { id: 'stand', words: 'stood there' },
  { id: 'attack', words: 'went straight at him', leadS: 0, shadeYds: 0 },
  { id: 'lead', words: 'cut him off', leadS: 0.4, shadeYds: 0 },
  { id: 'near_side', words: 'kept to his own side', leadS: 0.15, shadeYds: 1.8 },
  { id: 'far_side', words: 'came round the far side', leadS: 0.15, shadeYds: -1.8 },
  { id: 'dive', words: 'dived', leadS: 0, shadeYds: 0, dive: true },
];
const DIVE = RUSHER_OPTIONS.findIndex((o) => o.dive), STEP_UP = 3, TOUCH = 6, HARD = 7, ALL = (1 << PASSER_OPTIONS.length) - 1;

/** How the mind panel groups them. */
export const PASS_ROWS: Record<Side, readonly MindRow[]> = {
  back: [{ label: 'Hold it', of: [0] }, { label: 'Slide', of: [1, 2] }, { label: 'Step up', of: [3] }, { label: 'Back up', of: [4] }, { label: 'Lob', of: [5] }, { label: 'Touch', of: [6] }, { label: 'Fire it', of: [7] }, { label: 'Throw away', of: [8] }],
  tackler: [{ label: 'Stand', of: [0] }, { label: 'Attack', of: [1] }, { label: 'Cut him off', of: [2] }, { label: 'Own side', of: [3] }, { label: 'Far side', of: [4] }, { label: 'Dive', of: [5] }],
};

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const man = (s: PlayState, id: string | null): Stone | undefined => (id === null ? undefined : s.disks.find((d) => d.id === id));
const gap = (a: { x: number; y: number }, b: { x: number; y: number }): number => { const x = a.x - b.x, y = a.y - b.y; return Math.sqrt(x * x + y * y); };

const stuck = (s: PlayState, r: Stone, who: Cast): boolean => !!who.stuck || !!engagementOf(s.line, r.id) || (r.stunUntilMs !== null && r.stunUntilMs > s.timeMs);

/** The defender nearest the receiver who isn't the rusher. */
export function castOf(s: PlayState, passer: string, target: string, rusher: string | null): Cast {
  const t = man(s, target)!;
  let cover: string | null = null, near = Infinity;
  for (const d of s.disks) { if (d.side !== 'defense' || d.id === rusher) continue; const g = gap(d.pos, t.pos); if (g < near) { near = g; cover = d.id; } }
  return { passer, target, rusher, cover };
}

/** +1 when the rusher is to the passer's right (with no rusher, the receiver), −1 when he is to his left: both men see everything mirrored by it. */
export const passMirror = (s: PlayState, c: Cast): 1 | -1 => ((man(s, c.rusher) ?? man(s, c.target)!).pos.x >= man(s, c.passer)!.pos.x ? 1 : -1);

const RATED = ['passer', 'rusher', 'target', 'cover'] as const;
const FIELD = 53;
export const PASS_SEEN = FIELD + RATED.reduce((n, k) => n + PASS_RATINGS[k].length, 0);

/** What he sees, as numbers near −1 to 1. The rusher has his back to the throw: nothing about the receiver, the man on him or the clock. */
export function seePass(s: PlayState, C: ResolvedConfig, sit: Situation, side: Side, who: Cast, out: Float32Array, at = 0): void {
  const q = man(s, who.passer)!, t = man(s, who.target)!, r = man(s, who.rusher), c = man(s, who.cover), m = passMirror(s, who), W = C.sport.field.widthYds;
  let k = at;
  const put = (x: number): void => { out[k++] = clamp(x, -2, 2); };
  const passing = side === 'back', since = s.timeMs - (s.snapTimeMs ?? s.timeMs);
  // The rush: where he is, how he is moving, how long until he is there. No rusher looks like one who stays blocked.
  const dx = r ? (r.pos.x - q.pos.x) * m : 3, dy = r ? r.pos.y - q.pos.y : 6, d = Math.sqrt(dx * dx + dy * dy) || 1e-6, vx = r?.vel.x ?? 0, vy = r?.vel.y ?? 0;
  put(dx / 4); put(dy / 5); put(d / 4 - 1); put(-(dx * m * (vx - q.vel.x) + dy * (vy - q.vel.y)) / d / 6); put((vx * m) / 6); put(vy / 6);
  put((Math.max(0, d - 1.8) / (r ? diskParams(C, r).maxSpeed : 7.5)) * 2 - 1); put(!r || stuck(s, r, who) ? 1 : -1);
  put((q.vel.x * m) / 5); put(q.vel.y / 5); put((s.losY - q.pos.y) / 4 - 1); put(((q.pos.x - s.spotX) * m) / 5);
  put(since / 2000 - 1);
  if (passing) {
    // His clock.
    const left = C.sim.pocketTimerMs - since;
    put(left / 1500 - 1); put(1 - Math.min(1, left / 500));
    // The man he is looking at: where he is, where he is going, how much of his route is left.
    const line = s.losY + sit.distance, path = t.path, w = path?.waypoints[path.index], next = path?.waypoints[path.index + 1];
    put(((t.pos.x - q.pos.x) * m) / 15); put((t.pos.y - q.pos.y) / 12 - 1); put((t.vel.x * m) / 8); put(t.vel.y / 8);
    put((t.pos.y - line) / 6);
    put(w ? gap(t.pos, w) / 6 - 1 : -1); put(next ? 1 : w ? 0 : -1);
    put(w && next ? ((next.x - w.x) * m) / 10 : 0); put(w && next ? (next.y - w.y) / 10 : 0);
    // Where he would meet a ball thrown now with touch, and one fired: how long it takes, how deep, and who is nearer to it.
    const arm = armTopSpeed(q, C);
    for (const o of [TOUCH, HARD]) {
      const th = PASSER_OPTIONS[o]!.throw!, a = aimAt(q, t, s, C, th.style, undefined, arm * th.speed), air = (a.ticks * C.sim.tickMs) / 1000, near = s.disks.reduce<Stone | undefined>((b, e) => (e.side === 'defense' && e.id !== who.rusher && (!b || gap(e.pos, a.target) < gap(b.pos, a.target)) ? e : b), undefined), his = near ? gap(near.pos, a.target) : 12;
      put(air - 1); put((a.target.y - line) / 5); put(a.target.y >= line ? 1 : -1); put(gap(t.pos, a.target) / 8 - 1);
      put(his / 6 - 1); put((his - (near ? diskParams(C, near).maxSpeed * air : 0)) / 5);
      put(gap(q.pos, a.target) / 20 - 1); put(Math.min(a.target.x, W - a.target.x) / 5 - 1);
    }
    // The man on him.
    if (c) { put(gap(c.pos, t.pos) / 3 - 1); put(((c.pos.x - t.pos.x) * m) / 4); put((c.pos.y - t.pos.y) / 4); put((c.vel.x * t.vel.x + c.vel.y * t.vel.y) / 80); }
    else { put(2); put(0); put(0); put(0); }
  } else for (let i = 0; i < 31; i++) put(0);
  // The job.
  for (let n = 2; n <= 4; n++) put(sit.down === n ? 1 : 0);
  put(sit.distance / 10 - 1); put(sit.yardsToGoal / 50 - 1);
  for (const key of RATED) { const d = passing || key === 'passer' || key === 'rusher' ? man(s, who[key]) : undefined; for (const rating of PASS_RATINGS[key]) put(d ? ratingDelta(d, rating, C.ratings) : 0); }
  const wide = (x: number | undefined, b: Range): number => (x === undefined ? 0 : ((x - (b.lo + b.hi) / 2) * 2) / (b.hi - b.lo));
  for (const [x, b] of [[q, PASS_BODIES.passer], [r, PASS_BODIES.rusher]] as const) { put(wide(x?.body?.heightIn, b.heightIn)); put(wide(x?.body?.weightLb, b.weightLb)); }
  if (k - at !== PASS_SEEN) throw new Error(`He sees ${k - at} numbers, not ${PASS_SEEN}`);
}

/** He still has the ball: after the throw there is nothing left for either man to decide. */
export const holding = (s: PlayState, passer: string): boolean => s.phase === 'live' && !s.yac && s.ball.status === 'held' && s.ball.carrierId === passer;

/** The options open to him now, one bit each. */
export function openPass(s: PlayState, C: ResolvedConfig, side: Side, who: Cast): number {
  if (!holding(s, who.passer)) return 1;
  // He stays behind the line: across it he is a runner, which is another matchup.
  if (side === 'back') return man(s, who.passer)!.pos.y > s.losY - 1.5 ? ALL & ~(1 << STEP_UP) : ALL;
  const r = man(s, who.rusher);
  return !r || stuck(s, r, who) ? 1 : 0b011111 | (openActs(s, r.id, C).includes('tackle') ? 1 << DIVE : 0);
}

/** The way a rusher's option sends him (length 1). */
function runTo(s: PlayState, o: RusherOption, who: Cast, m: 1 | -1): { x: number; y: number } {
  const q = man(s, who.passer)!, r = man(s, who.rusher)!, lead = o.leadS ?? 0, shade = (o.shadeYds ?? 0) * m * Math.min(1, gap(q.pos, r.pos) / 3);
  const x = q.pos.x + q.vel.x * lead + shade - r.pos.x, y = q.pos.y + q.vel.y * lead - r.pos.y, l = Math.sqrt(x * x + y * y);
  return l > 1e-6 ? { x: x / l, y: y / l } : { x: 0, y: -1 };
}

/** The option as orders for his man. */
export function passOrders(s: PlayState, C: ResolvedConfig, side: Side, option: number, who: Cast): StepInput[] {
  const q = man(s, who.passer)!, m = passMirror(s, who);
  if (side === 'back') {
    const o = PASSER_OPTIONS[option]!;
    if (o.away) return [{ type: 'mind', id: q.id, act: { do: 'throwAway' } }];
    if (o.throw) return [{ type: 'mind', id: q.id, act: { do: 'throw', to: who.target, style: o.throw.style, speedYdsPerS: armTopSpeed(q, C) * o.throw.speed } }];
    return [{ type: 'mind', id: q.id, go: { x: o.go!.x * m, y: o.go!.y } }];
  }
  const r = man(s, who.rusher), o = RUSHER_OPTIONS[option]!;
  if (!r) return [];
  if (o.leadS === undefined) return [{ type: 'mind', id: r.id, go: { x: 0, y: 0 } }];
  return [{ type: 'mind', id: r.id, go: runTo(s, o, who, m), ...(o.dive ? { act: { do: 'tackle' as const } } : {}) }];
}

const last = <K extends PlayerInput['type']>(yours: readonly PlayerInput[], type: K): Extract<PlayerInput, { type: K }> | undefined => [...yours].reverse().find((i) => i.type === type) as Extract<PlayerInput, { type: K }> | undefined;
/** The way his thumb points, if it is on the stick (or has just let go: 0, 0). */
const stickOf = (yours: readonly PlayerInput[]): { x: number; y: number } | undefined => last(yours, 'qbMove') ?? last(yours, 'defSteer') ?? last(yours, 'steer');

/** How little a held rusher moves the way a person points him. */
const LEAN = 0.01;
/** A rusher a person is leaning goes, now that nobody holds him. */
export function letGo(s: PlayState, who: Cast): StepInput[] {
  const r = man(s, who.rusher), go = r && s.minds?.[r.id]?.go;
  if (!r || !go || stuck(s, r, who)) return [];
  const l = Math.sqrt(go.x * go.x + go.y * go.y);
  return l > 0 && l <= LEAN * 1.5 ? [{ type: 'mind', id: r.id, go: { x: go.x / LEAN, y: go.y / LEAN } }] : [];
}

/** A person's thumbs as orders for his man. */
export function passThumbs(s: PlayState, C: ResolvedConfig, side: Side, yours: readonly PlayerInput[], who: Cast): StepInput[] {
  const id = side === 'back' ? who.passer : who.rusher, out: StepInput[] = yours.filter((i) => i.type === 'snap');
  if (!id) return out;
  const st = stickOf(yours), r = man(s, who.rusher), held = side === 'tackler' && !!r && stuck(s, r, who);
  // Held up: his stick is kept as a lean, and he goes that way the moment he is free (`letGo`).
  if (held) return st ? [...out, { type: 'mind', id, go: { x: st.x * LEAN, y: st.y * LEAN } }] : out;
  if (st) out.push({ type: 'mind', id, go: { x: st.x, y: st.y } });
  for (const i of yours) {
    if (side === 'tackler') { if (i.type === 'defAction') out.push({ type: 'mind', id, act: { do: 'tackle' } }); continue; }
    const more = (i.type === 'throw' || i.type === 'throwAt') ? { ...(i.style ? { style: i.style } : {}), ...(i.speedYdsPerS ? { speedYdsPerS: i.speedYdsPerS } : {}) } : {};
    if (i.type === 'throw') out.push({ type: 'mind', id, act: { do: 'throw', to: i.receiverId, ...more } });
    else if (i.type === 'throwAt') out.push({ type: 'mind', id, act: { do: 'throw', to: { x: i.x, y: i.y }, ...more } });
    else if (i.type === 'throwAway') out.push({ type: 'mind', id, act: { do: 'throwAway' } });
  }
  return out;
}
/** The option a person's thumbs come closest to. */
export function passRead(s: PlayState, C: ResolvedConfig, side: Side, yours: readonly PlayerInput[], who: Cast): number {
  const open = openPass(s, C, side, who), m = passMirror(s, who), q = man(s, who.passer)!;
  if (open === 1) return 0;
  const t = last(yours, 'throw') ?? last(yours, 'throwAt');
  if (side === 'back' && t) {
    const hard = t.speedYdsPerS ? t.speedYdsPerS / armTopSpeed(q, C) : t.style === 'bullet' ? 1 : 0.75;
    return hard > 0.88 ? HARD : hard > 0.65 ? TOUCH : TOUCH - 1;
  }
  if (side === 'back' && last(yours, 'throwAway')) return PASSER_OPTIONS.length - 1;
  if (side === 'tackler' && last(yours, 'defAction')) return DIVE;
  const r = man(s, who.rusher), me = side === 'back' ? q : r!, st = stickOf(yours) ?? me.vel, len = Math.sqrt(st.x * st.x + st.y * st.y);
  if (len < 0.3) return 0;
  let best = 0, top = -Infinity;
  for (let o = 1; o < (side === 'back' ? TOUCH - 1 : DIVE); o++) {
    const go = side === 'back' ? { x: PASSER_OPTIONS[o]!.go!.x * m, y: PASSER_OPTIONS[o]!.go!.y } : runTo(s, RUSHER_OPTIONS[o]!, who, m), v = (go.x * st.x + go.y * st.y) / len;
    if (v > top) { top = v; best = o; }
  }
  return best;
}

const spaces = new Map<string, Scratch>();
const space = (n: Net): Scratch => { const k = `${n.hidden}/${n.outputs}`; let s = spaces.get(k); if (!s) spaces.set(k, (s = scratchOf(n))); return s; };
const seen = new Float32Array(PASS_SEEN + 1);
/**
 * The passer with more than one man to throw to (a full play, 7 on 7): he prices every option looking at each man in turn
 * and takes the best of them all, so keeping the ball is worth what it is worth with the best man still to come. With
 * one man it is the drill. `share`: how much of his pay is his job, as in `seeAll`. `worth[i][option]`; NaN: not open.
 */
export function lookAround(net: Net, s: PlayState, C: ResolvedConfig, sit: Situation, passer: string, targets: readonly string[], rusher: string | null, share: number): { option: number; target: string; worth: number[][] } {
  let option = 0, target = targets[0]!, top = -Infinity;
  const worth = targets.map((id) => {
    const who = castOf(s, passer, id, rusher), open = openPass(s, C, 'back', who);
    seePass(s, C, sit, 'back', who, seen);
    seen[PASS_SEEN] = share * 2 - 1;
    const q = forward(net, seen, 0, space(net));
    return PASSER_OPTIONS.map((_, o) => { const v = open & (1 << o) ? q[o]! : NaN; if (v > top) { top = v; option = o; target = id; } return v; });
  });
  return { option, target, worth };
}
