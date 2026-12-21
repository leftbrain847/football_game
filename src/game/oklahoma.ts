/**
 * Oklahoma Run (J, 2026-12-21: "Oklahoma drill + cube_game = endless field of tacklers spawning and your rb making them
 * miss with moves that add points for broken tackles and combos"): the pure side. One back runs up an endless field at
 * full speed; tacklers spawn in rows ahead, read him, close and lunge. Steering slips a man for a Shake; a move that is
 * live when a tackler gets his hands on you breaks the tackle if it is a move that beats his kind. One tackle ends the run.
 *
 * Deterministic: the seed decides every spawn; time is ticks; no clock, no `Math.random()`, no I/O. The state is
 * mutated in place by `stepRun` (one tick), so a run replays bit for bit from its seed and inputs.
 * Units: yards and seconds. The back runs toward +y; +x is his right as the camera behind him shows it.
 */
import { drawer } from '../../engine/src/math/rng';

/** The moves the back has here: the game's carrier moves that make a man miss (src/game/moves.ts `FLICK_MOVES`). */
export const OK_MOVES = ['juke', 'spin', 'stiffArm', 'truck', 'hurdle'] as const;
export type OkMove = (typeof OK_MOVES)[number];

/** Tackler kinds; each is beaten by its own set of moves (`TacklerSpec.beatenBy`). */
export const OK_KINDS = ['backer', 'diver', 'big', 'safety'] as const;
export type OkKind = (typeof OK_KINDS)[number];

export interface TacklerSpec {
  /** Word on the how-to card and the HUD. */
  name: string;
  /** Moves that break his tackle when one is live as he gets his hands on you. Any other move (or none): you're down. */
  beatenBy: readonly OkMove[];
  /** He starts reacting (closing on you) when you are this many yards from him. */
  reactYds: number;
  /** How fast he comes downhill once he reacts, yd/s. */
  closeYps: number;
  /** How fast he can slide across to cut you off, yd/s. */
  slideYps: number;
  /** How far ahead (s) he aims at where you're going. */
  leadS: number;
  /** He lunges when you are this close, yards. */
  lungeYds: number;
  /** A lunge lasts this long; if it doesn't get you in that time he's on the turf. */
  lungeMs: number;
  /** His reach during the lunge (centre to centre with your body radius added), yards. Standing: `bodyYds`. */
  reachYds: number;
  bodyYds: number;
  /** Spawn weight, and the first level (0 = the first 100 yards) he appears from. */
  weight: number;
  fromLevel: number;
  /** His drawn size against a neutral body (the client scales the figure). */
  size: number;
}

export interface OkMoveSpec {
  /** How long the move is live, ms. */
  activeMs: number;
  /** No other move until this long after it starts, ms. */
  cooldownMs: number;
  /** His forward speed is multiplied by this while it's live. */
  speedKeep: number;
  /** Juke: yards across over the move. */
  sideYds: number;
  /** Points for a tackle it breaks (before the combo). */
  points: number;
  /** Word that pops when it breaks one. */
  word: string;
}

export interface OkPace {
  label: string;
  /** Runner speed and tackler counts are multiplied by these. */
  speed: number;
  density: number;
}

export interface OklahomaConfig {
  tickMs: number;
  field: {
    /** Sideline to the middle, yards (a real field: 53⅓ wide). */
    halfWidthYds: number;
    /** Rows spawn this far ahead of him. */
    spawnAheadYds: number;
    /** Rows this far apart at level 0, shrinking by `rowGapPerLevel` to `rowGapMin`. */
    rowGapYds: number;
    rowGapPerLevel: number;
    rowGapMin: number;
    /** A man this far behind him is gone. */
    cleanupBehindYds: number;
    /** No one in the first this many yards. */
    safeStartYds: number;
    /** A touchdown (and a level) every this many yards. */
    levelYds: number;
    /** Two men in a row stand at least this far apart. */
    minGapYds: number;
    /** Every this many rows one man is dropped right on his line: no running straight forever. */
    aimEvery: number;
  };
  runner: {
    speedYps: number;
    perLevelYps: number;
    maxYps: number;
    lateralYps: number;
    lateralAccel: number;
    lateralFriction: number;
    radiusYds: number;
  };
  density: { base: number; perLevel: number; max: number; maxPerRow: number };
  tacklers: Record<OkKind, TacklerSpec>;
  moves: Record<OkMove, OkMoveSpec>;
  scoring: {
    perYard: number;
    /** A man who came for you and missed (his lunge ran out, or he came within `shakeYds` and you got past him) while no move was live: you slipped him by steering. */
    shake: number;
    shakeYds: number;
    /** Breaks and shakes within this long of the last one chain; the chain multiplies points (×1, ×2 … to `comboMax`). */
    comboWindowS: number;
    comboMax: number;
    /** A chain that has used this many different moves gets `variety` once per new kind past it. */
    varietyFrom: number;
    variety: number;
    touchdown: number;
  };
  paces: Record<'rookie' | 'pro' | 'allPro', OkPace>;
}

export const DEFAULT_OKLAHOMA: OklahomaConfig = {
  tickMs: 1000 / 60,
  field: {
    halfWidthYds: 26.65,
    spawnAheadYds: 48,
    rowGapYds: 9,
    rowGapPerLevel: 0.8,
    rowGapMin: 5.5,
    cleanupBehindYds: 10,
    safeStartYds: 22,
    levelYds: 100,
    minGapYds: 4,
    aimEvery: 3,
  },
  runner: { speedYps: 7.4, perLevelYps: 0.45, maxYps: 10.5, lateralYps: 7, lateralAccel: 48, lateralFriction: 11, radiusYds: 0.45 },
  density: { base: 1.3, perLevel: 0.4, max: 4, maxPerRow: 5 },
  tacklers: {
    backer: { name: 'Backer', beatenBy: ['juke', 'spin', 'stiffArm', 'truck'], reactYds: 11, closeYps: 3.2, slideYps: 3.6, leadS: 0.35, lungeYds: 2.1, lungeMs: 420, reachYds: 1.35, bodyYds: 0.5, weight: 5, fromLevel: 0, size: 1 },
    diver: { name: 'Diver', beatenBy: ['hurdle', 'juke'], reactYds: 13, closeYps: 4.2, slideYps: 3.4, leadS: 0.45, lungeYds: 3.2, lungeMs: 480, reachYds: 1.7, bodyYds: 0.5, weight: 3, fromLevel: 0, size: 0.95 },
    big: { name: 'Big man', beatenBy: ['juke', 'spin', 'hurdle'], reactYds: 8, closeYps: 2.2, slideYps: 2.4, leadS: 0.25, lungeYds: 1.9, lungeMs: 380, reachYds: 1.45, bodyYds: 0.75, weight: 2, fromLevel: 1, size: 1.3 },
    safety: { name: 'Safety', beatenBy: ['stiffArm', 'spin', 'truck', 'juke'], reactYds: 18, closeYps: 4.8, slideYps: 5.2, leadS: 0.6, lungeYds: 2.4, lungeMs: 400, reachYds: 1.4, bodyYds: 0.45, weight: 2, fromLevel: 2, size: 0.95 },
  },
  moves: {
    juke: { activeMs: 340, cooldownMs: 560, speedKeep: 0.85, sideYds: 2.4, points: 100, word: 'Juked him!' },
    spin: { activeMs: 420, cooldownMs: 700, speedKeep: 0.75, sideYds: 0, points: 150, word: 'Spun free!' },
    stiffArm: { activeMs: 380, cooldownMs: 620, speedKeep: 0.9, sideYds: 0, points: 125, word: 'Stiff-arm!' },
    truck: { activeMs: 320, cooldownMs: 600, speedKeep: 0.95, sideYds: 0, points: 175, word: 'TRUCK!' },
    hurdle: { activeMs: 520, cooldownMs: 760, speedKeep: 0.9, sideYds: 0, points: 200, word: 'Over the top!' },
  },
  scoring: { perYard: 1, shake: 40, shakeYds: 3, comboWindowS: 2.6, comboMax: 8, varietyFrom: 3, variety: 150, touchdown: 500 },
  paces: {
    rookie: { label: 'Rookie', speed: 0.88, density: 0.75 },
    pro: { label: 'Pro', speed: 1, density: 1 },
    allPro: { label: 'All-Pro', speed: 1.1, density: 1.3 },
  },
};

export type TacklerState = 'set' | 'closing' | 'lunging' | 'beaten' | 'missed' | 'tackler';

export interface Tackler {
  id: string;
  kind: OkKind;
  x: number;
  y: number;
  /** His velocity, yd/s (the client faces him along it). */
  vx: number;
  vy: number;
  state: TacklerState;
  /** The closest he has come to you, yards (a near miss counts as a shake). */
  closest: number;
  /** Tick his lunge began, or he went down. */
  sinceTick: number;
}

export interface LiveMove {
  kind: OkMove;
  dir: -1 | 1;
  startTick: number;
  /** He broke a tackle with it (one move can break more than one man). */
  landed: boolean;
}

export type OkEvent =
  | { type: 'move'; move: OkMove; dir: -1 | 1 }
  | { type: 'lunge'; id: string }
  | { type: 'broken'; id: string; move: OkMove; points: number; combo: number }
  | { type: 'shake'; id: string; points: number; combo: number }
  | { type: 'variety'; points: number; kinds: number }
  | { type: 'touchdown'; level: number; points: number }
  | { type: 'tackled'; id: string; by: OkKind; move: OkMove | null };

export interface RunState {
  cfg: OklahomaConfig;
  pace: OkPace;
  seed: number;
  tick: number;
  x: number;
  y: number;
  vx: number;
  level: number;
  alive: boolean;
  score: number;
  yardPoints: number;
  combo: number;
  /** Tick of the chain's last break or shake. */
  comboTick: number;
  bestCombo: number;
  chainKinds: OkMove[];
  broken: number;
  shakes: number;
  move: LiveMove | null;
  cooldownUntil: number;
  tacklers: Tackler[];
  nextId: number;
  genY: number;
  rows: number;
  /** This tick's events (cleared at the start of every tick). */
  events: OkEvent[];
  rng: () => number;
}

export interface RunInput {
  /** −1 … 1: full left … full right. */
  steer: number;
  /** A move asked for this tick (ignored while one is cooling down). */
  move?: { kind: OkMove; dir?: -1 | 1 } | null;
}

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

export const levelAt = (y: number, cfg: OklahomaConfig = DEFAULT_OKLAHOMA): number => Math.max(0, Math.floor(y / cfg.field.levelYds));

/** His forward speed at `y`, yd/s (before a move's `speedKeep`). */
export function runSpeed(y: number, cfg: OklahomaConfig, pace: OkPace): number {
  return Math.min(cfg.runner.maxYps, (cfg.runner.speedYps + cfg.runner.perLevelYps * levelAt(y, cfg)) * pace.speed);
}

export function createRun(seed: number, paceKey: keyof OklahomaConfig['paces'] = 'pro', cfg: OklahomaConfig = DEFAULT_OKLAHOMA): RunState {
  return {
    cfg, pace: cfg.paces[paceKey], seed: seed >>> 0, tick: 0,
    x: 0, y: 0, vx: 0, level: 0, alive: true,
    score: 0, yardPoints: 0, combo: 0, comboTick: -1e9, bestCombo: 0, chainKinds: [], broken: 0, shakes: 0,
    move: null, cooldownUntil: 0,
    tacklers: [], nextId: 1, genY: cfg.field.safeStartYds, rows: 0,
    events: [], rng: drawer(seed >>> 0),
  };
}

/** Ticks a span of ms lasts. */
const ticks = (ms: number, cfg: OklahomaConfig): number => Math.round(ms / cfg.tickMs);

/** The live move's sideways offset (a juke's hop) from its start to `tick`, yards; eased so the hop ends where it lands. */
export function hopAt(m: LiveMove | null, tick: number, cfg: OklahomaConfig): number {
  if (!m || m.kind !== 'juke') return 0;
  const spec = cfg.moves.juke;
  const t = clamp((tick - m.startTick) / ticks(spec.activeMs, cfg), 0, 1);
  return m.dir * spec.sideYds * (t * t * (3 - 2 * t));
}

/** Is a move live (still inside its active window) at this tick? */
export const moveLive = (s: RunState): boolean => !!s.move && s.tick - s.move.startTick < ticks(s.cfg.moves[s.move.kind].activeMs, s.cfg);

function pickKind(s: RunState): OkKind {
  const open = OK_KINDS.filter((k) => s.cfg.tacklers[k].fromLevel <= s.level);
  const total = open.reduce((a, k) => a + s.cfg.tacklers[k].weight, 0);
  let r = s.rng() * total;
  for (const k of open) {
    r -= s.cfg.tacklers[k].weight;
    if (r < 0) return k;
  }
  return open[open.length - 1]!;
}

/** Spawn rows until the field is filled `spawnAheadYds` ahead of him. */
function spawn(s: RunState): void {
  const F = s.cfg.field, D = s.cfg.density;
  while (s.genY < s.y + F.spawnAheadYds) {
    const lv = levelAt(s.genY, s.cfg);
    const want = Math.min(D.max, (D.base + D.perLevel * lv) * s.pace.density);
    let n = Math.floor(want) + (s.rng() < want - Math.floor(want) ? 1 : 0);
    n = clamp(n, 1, D.maxPerRow);
    const xs: number[] = [];
    s.rows++;
    // Every few rows one man stands right on his line (where he is now, give or take a yard).
    if (s.rows % F.aimEvery === 0) xs.push(clamp(s.x + (s.rng() * 2 - 1), -F.halfWidthYds + 1, F.halfWidthYds - 1));
    for (let tries = 0; xs.length < n && tries < n * 8; tries++) {
      const x = (s.rng() * 2 - 1) * (F.halfWidthYds - 1);
      if (xs.every((o) => Math.abs(o - x) >= F.minGapYds)) xs.push(x);
    }
    for (const x of xs) {
      s.tacklers.push({ id: `t${s.nextId++}`, kind: pickKind(s), x, y: s.genY + s.rng() * 2, vx: 0, vy: 0, state: 'set', closest: Infinity, sinceTick: s.tick });
    }
    s.genY += Math.max(F.rowGapMin, F.rowGapYds - F.rowGapPerLevel * lv);
  }
}

/** Add points for a break or a shake to the chain: the chain's multiplier, and the variety bonus. */
function chain(s: RunState, base: number, kind: OkMove | null): { points: number; combo: number } {
  const S = s.cfg.scoring;
  if (s.tick - s.comboTick > ticks(S.comboWindowS * 1000, s.cfg)) {
    s.combo = 0;
    s.chainKinds = [];
  }
  s.combo++;
  s.comboTick = s.tick;
  s.bestCombo = Math.max(s.bestCombo, s.combo);
  const points = base * Math.min(s.combo, S.comboMax);
  s.score += points;
  if (kind && !s.chainKinds.includes(kind)) {
    s.chainKinds.push(kind);
    if (s.chainKinds.length >= S.varietyFrom) {
      s.score += S.variety;
      s.events.push({ type: 'variety', points: S.variety, kinds: s.chainKinds.length });
    }
  }
  return { points, combo: s.combo };
}

/** One tick. Mutates `s` and returns it; `s.events` holds what happened this tick. */
export function stepRun(s: RunState, input: RunInput): RunState {
  s.events = [];
  if (!s.alive) return s;
  const cfg = s.cfg, R = cfg.runner, F = cfg.field, dt = cfg.tickMs / 1000;
  s.tick++;

  // A move, if none is cooling down.
  if (input.move && s.tick >= s.cooldownUntil) {
    const dir = input.move.dir ?? 1;
    s.move = { kind: input.move.kind, dir, startTick: s.tick, landed: false };
    s.cooldownUntil = s.tick + ticks(cfg.moves[input.move.kind].cooldownMs, cfg);
    s.events.push({ type: 'move', move: input.move.kind, dir });
  }
  const live = moveLive(s);
  if (!live && s.move && s.tick - s.move.startTick >= ticks(cfg.moves[s.move.kind].activeMs, cfg)) s.move = null;

  // Steering: toward the stick's share of his top sideways speed; friction with the stick centred.
  const steer = clamp(input.steer, -1, 1);
  const target = steer * R.lateralYps;
  if (Math.abs(steer) > 0.02) s.vx += clamp(target - s.vx, -R.lateralAccel * dt, R.lateralAccel * dt);
  else s.vx -= s.vx * Math.min(1, R.lateralFriction * dt);
  const hopBefore = hopAt(s.move, s.tick - 1, cfg);
  const hopNow = hopAt(s.move, s.tick, cfg);
  s.x = clamp(s.x + s.vx * dt + (hopNow - hopBefore), -F.halfWidthYds + R.radiusYds, F.halfWidthYds - R.radiusYds);
  const keep = live && s.move ? cfg.moves[s.move.kind].speedKeep : 1;
  const dy = runSpeed(s.y, cfg, s.pace) * keep * dt;
  s.y += dy;
  s.yardPoints += dy * cfg.scoring.perYard;

  // A touchdown every `levelYds`: the level goes up.
  const lv = levelAt(s.y, cfg);
  if (lv > s.level) {
    s.level = lv;
    s.score += cfg.scoring.touchdown;
    s.events.push({ type: 'touchdown', level: lv, points: cfg.scoring.touchdown });
  }

  spawn(s);

  // The tacklers.
  const speed = runSpeed(s.y, cfg, s.pace);
  for (const t of s.tacklers) {
    const spec = cfg.tacklers[t.kind];
    const ahead = t.y - s.y;
    if (t.state === 'set' && ahead > 0 && ahead < spec.reactYds) t.state = 'closing';
    if (t.state === 'closing' || t.state === 'lunging') {
      // Aim where he'll be: his sideways speed, `leadS` (or the time to meet, if less) ahead.
      const meet = Math.max(0, ahead) / (speed + spec.closeYps);
      const aimX = s.x + s.vx * Math.min(spec.leadS, meet);
      const lunge = t.state === 'lunging' ? 1.6 : 1;
      t.vx = clamp((aimX - t.x) * 6, -spec.slideYps * lunge, spec.slideYps * lunge);
      t.vy = -spec.closeYps * lunge;
      t.x += t.vx * dt;
      t.y += t.vy * dt;
    }
    const d = Math.hypot(t.x - s.x, t.y - s.y);
    t.closest = Math.min(t.closest, d);
    if (t.state === 'closing' && d < spec.lungeYds) {
      t.state = 'lunging';
      t.sinceTick = s.tick;
      s.events.push({ type: 'lunge', id: t.id });
    }
    if (t.state === 'closing' || t.state === 'lunging' || t.state === 'set') {
      const reach = (t.state === 'lunging' ? spec.reachYds : spec.bodyYds) + R.radiusYds;
      if (d < reach) {
        const m = live && s.move ? s.move : null;
        if (m && spec.beatenBy.includes(m.kind)) {
          t.state = 'beaten';
          t.sinceTick = s.tick;
          m.landed = true;
          s.broken++;
          const c = chain(s, cfg.moves[m.kind].points, m.kind);
          s.events.push({ type: 'broken', id: t.id, move: m.kind, ...c });
        } else {
          t.state = 'tackler';
          t.sinceTick = s.tick;
          s.alive = false;
          s.events.push({ type: 'tackled', id: t.id, by: t.kind, move: m ? m.kind : null });
          break;
        }
      }
    }
    // A lunge that runs out, or a man who came for you and is now behind you, is a miss: a shake if he got close and no move was live.
    const ranOut = t.state === 'lunging' && s.tick - t.sinceTick >= ticks(spec.lungeMs, cfg);
    const past = (t.state === 'closing' || t.state === 'lunging') && t.y < s.y - R.radiusYds - spec.bodyYds;
    if (ranOut || past) {
      const lunged = t.state === 'lunging';
      t.state = 'missed';
      t.sinceTick = s.tick;
      if (!live && (lunged || t.closest < cfg.scoring.shakeYds)) {
        s.shakes++;
        const c = chain(s, cfg.scoring.shake, null);
        s.events.push({ type: 'shake', id: t.id, ...c });
      }
    }
  }
  s.tacklers = s.tacklers.filter((t) => t.y > s.y - F.cleanupBehindYds);
  return s;
}

/** The run's points: yards plus everything else. */
export const total = (s: RunState): number => Math.floor(s.score + s.yardPoints);

/** The live chain's multiplier as shown (×1 with no chain, or once the window has run out). */
export function comboShown(s: RunState): number {
  return s.tick - s.comboTick > ticks(s.cfg.scoring.comboWindowS * 1000, s.cfg) ? 0 : s.combo;
}

/** How much of a move's cooldown is left, 0–1 (1 = just started). */
export function cooldownLeft(s: RunState): number {
  if (!s.move && s.tick >= s.cooldownUntil) return 0;
  const m = s.move;
  const full = m ? ticks(s.cfg.moves[m.kind].cooldownMs, s.cfg) : 1;
  return clamp((s.cooldownUntil - s.tick) / full, 0, 1);
}

/** The moves that beat a kind, as words (the how-to card and the cue). */
export const beatenWords = (k: OkKind, cfg: OklahomaConfig = DEFAULT_OKLAHOMA): string =>
  cfg.tacklers[k].beatenBy.map((m) => OK_MOVE_WORDS[m]).join(' · ');

export const OK_MOVE_WORDS: Record<OkMove, string> = { juke: 'Juke', spin: 'Spin', stiffArm: 'Stiff-arm', truck: 'Truck', hurdle: 'Hurdle' };
