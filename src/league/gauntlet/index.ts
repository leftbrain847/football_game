/**
 * The Daily Gauntlet (J, 2026-12-06): a daily, the same for everyone. The date (`YYYY-MM-DD`, the player's local day)
 * seeds a shared pool of wildly varied skill players (the sandbox's distributions at its widest limits); you draft 5
 * (1 QB, 2 WR, 1 TE, 1 RB) onto a team of average men (`averageLineup`) and run a list of stages, each with 1–3 bends
 * (sandbox presets, physics, house rules, commissioner rules) shown as short badges. A snap stage is one play from a
 * spot (first down or touchdown to advance); a season stage sims a small league (make the playoffs). Tries per stage
 * (or a shared pool) are config; XP earned by clears buys rating points between stages. Unlimited runs and redrafts;
 * your deepest run is the day's result.
 *
 * A run is fully described by its record (`GauntletRun`: date, spec, picks, attempts with their inputs, spends):
 * `runState` folds it, so a host can verify a run later by re-simming each attempt from its seed. Pure.
 */
import { DEFAULT_GAME_CONFIG, RATING_KEYS, deepMerge, runPlay, type DeepPartial, type SimEvent, type GameConfig, type RatingKey, type Ratings } from '../../../engine/src';
import { POSITION_SPECS, RATING_FLOOR, overallOf, toEngineRatings, type ChartSlot, type LineupPlayer, type Position, type TeamLineup } from '../../franchise';
import { DEFAULT_RATING_MAP } from '../../franchise/ratings';
import { FIRST_NAMES, LAST_NAMES } from '../../franchise/names';
import { deriveSeed } from '../../franchise/seeds';
import { averageLineup } from '../../game/rep';
import { finishPlay, newGame, nextPlay, theirCall } from '../../game/session';
import { setupOf } from '../challenge';
import { withRules } from '../rulebook';
import { RATING_GROUPS, SANDBOX_LIMITS, limitsOf, normalInv, sandboxEngine, standardDist, valueAt, type Dist, type RatingGroup } from '../sandbox';
import { DEFAULT_GAUNTLET, GAUNTLET_SPECS, type GauntletBend, type GauntletConfig, type GauntletPos, type GauntletSpec, type StageKind } from './config';

export * from './config';

/** Draft order of the picks: the QB, the two receivers, the tight end, the back. */
export const PICK_ORDER: readonly GauntletPos[] = ['QB', 'WR', 'WR', 'TE', 'RB'];
/** The chart slot each pick starts at (in `PICK_ORDER`). */
export const PICK_SLOTS: readonly ChartSlot[] = ['QB', 'X', 'Z', 'Y', 'RB'];

/** A player in the day's pool: his body and ratings on the franchise scale (past 0–100 when the draw says so). */
export interface PoolPlayer {
  id: string;
  pos: GauntletPos;
  firstName: string;
  lastName: string;
  jersey: number;
  heightIn: number;
  weightLb: number;
  ratings: Ratings;
  /** One or two words for his build ("Giant", "Burner"…). */
  tag: string;
  /** The draft round he comes out in (from 0). */
  round: number;
}

/** One stage, filled in for the day. */
export interface Stage {
  index: number;
  kind: StageKind;
  bends: GauntletBend[];
  /** Snap stages: where the ball is and how far to go (to go held to the goal line). */
  spot?: { yardsToGoal: number; distance: number };
}

export interface Gauntlet {
  date: string;
  spec: GauntletSpec;
  seed: number;
  pool: PoolPlayer[];
  stages: Stage[];
}

/** A small seeded stream (mulberry32). */
function stream(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
export const isDate = (d: string): boolean => { const m = DATE.exec(d); return !!m && Number(m[2]) >= 1 && Number(m[2]) <= 12 && Number(m[3]) >= 1 && Number(m[3]) <= 31; };

/** A standard normal from the stream. */
const gauss = (r: () => number): number => normalInv(Math.min(1 - 1e-9, Math.max(1e-9, r())));

/** The rating groups a position uses (any of its keys in the position's baseline). */
export function groupsOf(pos: Position): RatingGroup[] {
  const base = POSITION_SPECS[pos].baseline;
  return (Object.keys(RATING_GROUPS) as RatingGroup[]).filter((g) => g !== 'kicking' && (RATING_GROUPS[g] as readonly RatingKey[]).some((k) => base[k] !== undefined));
}

/** A measure's standard distribution with its IQR widened, held to the sandbox's limits (or `hold`). */
function wide(pos: Position, m: RatingGroup | 'heightIn' | 'weightLb', scale: number, hold?: readonly [number, number]): Dist {
  const d = standardDist(pos, m), [lo, hi] = hold ?? limitsOf(pos, m);
  return { median: d.median, p25: d.median - (d.median - d.p25) * scale, p75: d.median + (d.p75 - d.median) * scale, min: lo, max: hi };
}

const TAGS: Record<RatingGroup, string> = {
  athletic: 'Burner', power: 'Bulldozer', blocking: 'Road grader', rushing: 'Brawler', receiving: 'Glue hands',
  coverage: 'Smart', passing: 'Cannon', carrying: 'Slippery', kicking: 'Leg',
};

/** One pool player, drawn from his own seed, his talent from slice `slice` of `slices` of the talent curve. */
function drawPlayer(seed: number, pos: GauntletPos, n: number, round: number, slice: number, slices: number, cfg: GauntletConfig): PoolPlayer {
  const r = stream(seed), V = cfg.variance;
  const groups = groupsOf(pos);
  const weightZ = gauss(r) * V.bodySpread;
  const heightZ = V.heightWithWeight * weightZ + Math.sqrt(1 - V.heightWithWeight ** 2) * gauss(r) * V.bodySpread;
  const talent = normalInv(Math.min(1 - 1e-6, Math.max(1e-6, (slice + r()) / slices))) * V.talentSd;
  const raw = groups.map(() => gauss(r) * V.spread);
  const ath = groups.indexOf('athletic');
  if (ath >= 0) raw[ath]! -= V.weightSpeedTrade * weightZ;
  const mean = raw.reduce((a, x) => a + x, 0) / raw.length;
  const z = Object.fromEntries(groups.map((g, i) => [g, raw[i]! - mean + talent])) as Record<RatingGroup, number>;
  const ratings = {} as Ratings;
  for (const k of RATING_KEYS) {
    const g = (Object.keys(RATING_GROUPS) as RatingGroup[]).find((x) => (RATING_GROUPS[x] as readonly RatingKey[]).includes(k))!;
    const base = POSITION_SPECS[pos].baseline[k];
    if (base === undefined || z[g] === undefined) { ratings[k] = base ?? RATING_FLOOR; continue; }
    const d = wide(pos, g, V.iqrScale), v = valueAt(d, z[g] + gauss(r) * V.keyNoise) - d.median + base;
    ratings[k] = Math.round(Math.min(d.max, Math.max(d.min, v)));
  }
  const heightIn = Math.round(valueAt(wide(pos, 'heightIn', V.heightIqrScale, V.heightIn), heightZ));
  const weightLb = Math.round(valueAt(wide(pos, 'weightLb', V.weightIqrScale, V.weightLb), weightZ));
  const top = groups.reduce((a, g) => (z[g] > z[a] ? g : a), groups[0]!);
  const tag = weightZ > cfg.tagBodyZ ? 'Giant' : weightZ < -cfg.tagBodyZ ? 'Featherweight' : TAGS[top];
  const [lo, hi] = POSITION_SPECS[pos].numbers[0] ?? [1, 99];
  return {
    id: `g-${pos}-${n}`, pos, tag, round, heightIn, weightLb, ratings,
    firstName: FIRST_NAMES[Math.floor(r() * FIRST_NAMES.length)]!, lastName: LAST_NAMES[Math.floor(r() * LAST_NAMES.length)]!,
    jersey: lo + ((n * 7 + Math.floor(r() * (hi - lo + 1))) % (hi - lo + 1)),
  };
}

/**
 * The day's pool: `cfg.pool` players at each drafted position, the same for everyone that day. Man n of a position
 * comes out in round n mod rounds (one round a pick); a round's men at a position take one slice each of the talent
 * curve, in a seeded order, so every round has stars and busts.
 */
export function gauntletPool(seed: number, cfg: GauntletConfig = DEFAULT_GAUNTLET): PoolPlayer[] {
  const out: PoolPlayer[] = [], rounds = PICK_ORDER.length;
  for (const pos of ['QB', 'WR', 'TE', 'RB'] as const) {
    const per = Math.max(1, Math.ceil(cfg.pool[pos] / rounds));
    for (let n = 0; n < cfg.pool[pos]; n++) {
      const round = n % rounds, j = Math.floor(n / rounds);
      const slice = (j + (deriveSeed(seed, 'slice', pos, round) % per)) % per;
      out.push(drawPlayer(deriveSeed(seed, 'pool', pos, n), pos, n, round, slice, per, cfg));
    }
  }
  return out;
}

/** Draws `count` bends for a stage of `kind`: different groups, preferring ones the stage before didn't use. */
function drawBends(r: () => number, kind: StageKind, count: number, before: readonly GauntletBend[], cfg: GauntletConfig): GauntletBend[] {
  const used = new Set(before.map((b) => b.id));
  const order = cfg.bends.filter((b) => b.kinds.includes(kind)).map((b) => ({ b, k: r() + (used.has(b.id) ? 1 : 0) })).sort((a, b) => a.k - b.k).map((x) => x.b);
  const out: GauntletBend[] = [], groups = new Set<string>();
  for (const b of order) {
    if (out.length >= count) break;
    if (groups.has(b.group)) continue;
    groups.add(b.group);
    out.push(b);
  }
  return out;
}

/** The day's gauntlet for a spec. Same date and spec, same gauntlet; the pool is shared by every spec that day. */
export function dailyGauntlet(date: string, spec: GauntletSpec = GAUNTLET_SPECS.breaking, cfg: GauntletConfig = DEFAULT_GAUNTLET): Gauntlet {
  if (!isDate(date)) throw new Error(`not a date: ${date}`);
  const day = deriveSeed(0x9a017e7, 'gauntlet', date);
  const seed = deriveSeed(spec.salt, 'gauntlet', date);
  const r = stream(seed);
  const stages: Stage[] = [];
  spec.stages.forEach((t, index) => {
    const bends = drawBends(r, t.kind, Math.max(0, Math.min(3, t.bends)), stages[index - 1]?.bends ?? [], cfg);
    const pick = (range: [number, number] | undefined): number => (range ? range[0] + Math.floor(r() * (range[1] - range[0] + 1)) : 0);
    const stage: Stage = { index, kind: t.kind, bends };
    if (t.kind === 'snap') {
      const yardsToGoal = pick(t.yardsToGoal ?? [65, 65]), distance = pick(t.distance ?? [10, 10]);
      stage.spot = spotOn(bends, yardsToGoal, distance, cfg);
    }
    stages.push(stage);
  });
  return { date, spec, seed, pool: gauntletPool(day, cfg), stages };
}

/** The bends' engine settings (sandbox + commissioner rules), without the spot. */
export function bendsLayer(bends: readonly GauntletBend[]): DeepPartial<GameConfig> {
  const { sandbox, rulebook } = setupOf(bends);
  return deepMerge(withRules({}, rulebook) as GameConfig, sandboxEngine(sandbox) as GameConfig) as DeepPartial<GameConfig>;
}

/** A spot held inside the stage's field (a short field brings the ball in), to go held to the goal line. */
function spotOn(bends: readonly GauntletBend[], yardsToGoal: number, distance: number, cfg: GauntletConfig): { yardsToGoal: number; distance: number } {
  const len = deepMerge(DEFAULT_GAME_CONFIG, bendsLayer(bends) as GameConfig).sport.field.lengthYds;
  const ytg = Math.max(1, Math.min(yardsToGoal, Math.floor(len - cfg.spotMarginYds)));
  const toGo = Math.max(distance, ...bends.map((b) => b.toGo ?? 0));
  return { yardsToGoal: ytg, distance: Math.max(1, Math.min(toGo, ytg)) };
}

/** What every gauntlet game needs: ratings past 100 and below 0 count, and bodies as heavy as the pool's. */
export const GAUNTLET_ENGINE: DeepPartial<GameConfig> = {
  ratings: { overdrive: SANDBOX_LIMITS.engine.overdrive, underdrive: SANDBOX_LIMITS.engine.underdrive },
  body: { maxUnits: SANDBOX_LIMITS.engine.maxUnits },
};

/** The engine layer a stage plays under: the gauntlet's, the bends', and a snap stage's spot. */
export function stageLayer(stage: Stage): DeepPartial<GameConfig> {
  let out = deepMerge(GAUNTLET_ENGINE as GameConfig, bendsLayer(stage.bends) as GameConfig);
  if (stage.spot) out = deepMerge(out, { sport: { series: { startYardsToGoal: stage.spot.yardsToGoal, yardsForFirstDown: stage.spot.distance } } } as unknown as GameConfig);
  return out as DeepPartial<GameConfig>;
}

/** The stage as words: "Gain 7 from the 40" / "Score from the 6" / "Make the playoffs". */
export function stageGoal(stage: Stage, fieldYds = 100): string {
  if (!stage.spot) return 'Make the playoffs';
  const { yardsToGoal: y, distance: d } = stage.spot;
  const own = fieldYds - y, at = y === fieldYds / 2 ? 'midfield' : y > fieldYds / 2 ? `your ${own}` : `their ${y}`;
  return d >= y ? `Score from ${at === 'midfield' ? 'midfield' : `the ${y}`}` : `Gain ${d} from ${at}`;
}

/** Picks as pool ids in `PICK_ORDER`. What's wrong with them, in words (none: a legal draft). */
export function draftProblems(pool: readonly PoolPlayer[], picks: readonly string[]): string[] {
  const out: string[] = [];
  if (picks.length !== PICK_ORDER.length) out.push(`Draft ${PICK_ORDER.length} players: a QB, two WRs, a TE and an RB.`);
  if (new Set(picks).size !== picks.length) out.push('Each player once.');
  picks.forEach((id, i) => {
    const p = pool.find((x) => x.id === id);
    if (!p) out.push(`Pick ${i + 1} isn’t in today’s pool.`);
    else if (p.pos !== PICK_ORDER[i]) out.push(`Pick ${i + 1} should be a ${PICK_ORDER[i]}.`);
  });
  return out;
}

/** A spend of XP between stages: `points` rating points on one pick's group, made after `afterStage` stages cleared. */
export interface Spend { afterStage: number; pick: number; group: RatingGroup; points: number }

/** Points already bought on each pick's groups. */
export function boughtOf(spends: readonly Spend[]): Record<string, number>[] {
  const out = PICK_ORDER.map(() => ({} as Record<string, number>));
  for (const s of spends) { const b = out[s.pick]; if (b) b[s.group] = (b[s.group] ?? 0) + s.points; }
  return out;
}

/** The XP `points` more points cost on a group that already has `bought`. */
export function spendCost(bought: number, points: number, cfg: GauntletConfig = DEFAULT_GAUNTLET): number {
  const C = cfg.xp.cost;
  let total = 0;
  for (let k = bought; k < bought + points; k++) total += C.base + Math.floor(k / C.stepEvery) * C.step;
  return total;
}

/** A pick's ratings with the spends on him (each key of a group up by its points, held to the sandbox's limit). */
export function spentRatings(p: PoolPlayer, bought: Record<string, number>): Ratings {
  const out = { ...p.ratings };
  for (const [g, pts] of Object.entries(bought)) for (const k of RATING_GROUPS[g as RatingGroup] as readonly RatingKey[]) {
    if (POSITION_SPECS[p.pos].baseline[k] === undefined) continue;
    out[k] = Math.min(limitsOf(p.pos, g as RatingGroup)[1], out[k] + pts);
  }
  return out;
}

/** Engine ratings map for the pool: the franchise map with the sandbox's top and bottom, so a 200 counts. */
export const GAUNTLET_RATING_MAP = { ...DEFAULT_RATING_MAP, max: SANDBOX_LIMITS.engine.ratingMapMax, min: SANDBOX_LIMITS.engine.ratingMapMin };

/** A pick as a lineup player (engine ratings, his body). */
export function lineupPlayer(p: PoolPlayer, bought: Record<string, number> = {}): LineupPlayer {
  const ratings = toEngineRatings(p.pos, spentRatings(p, bought), GAUNTLET_RATING_MAP);
  return { id: p.id, firstName: p.firstName, lastName: p.lastName, jersey: p.jersey, position: p.pos, ratings, overall: overallOf(p.pos, ratings), body: { heightIn: p.heightIn, weightLb: p.weightLb } };
}

/** Your team: average men everywhere, your five starting at QB, X, Z, Y and RB (with the spends on them). */
export function gauntletLineup(pool: readonly PoolPlayer[], picks: readonly string[], spends: readonly Spend[] = [], teamId = 'gauntlet'): TeamLineup {
  if (draftProblems(pool, picks).length) throw new Error(draftProblems(pool, picks).join(' '));
  const base = averageLineup(teamId), bought = boughtOf(spends);
  const slots = { ...base.slots };
  const mine = picks.map((id, i) => lineupPlayer(pool.find((x) => x.id === id)!, bought[i]));
  PICK_SLOTS.forEach((s, i) => { slots[s] = [mine[i]!, ...base.slots[s]]; });
  return { teamId, slots, pool: [...mine, ...base.pool] };
}

/** One try of a stage, as the record keeps it. `inputs`: what the host needs to replay it (a snap's live inputs). */
export interface Attempt {
  stage: number; n: number; seed: number; cleared: boolean; outcome: string; yards?: number; inputs?: readonly unknown[];
  /** A season stage's game plan id (`GauntletConfig.plans`; absent: the first). */
  plan?: string;
}

/** A whole run: everything that decides it. */
export interface GauntletRun {
  date: string; spec: string; picks: string[]; attempts: Attempt[]; spends: Spend[];
  /** Your picks in the order you made them (the AI drafts around them: ./draft.ts `draftBoard`). */
  draft?: string[];
  /** Ended by hand ("End this run"): over where it stands, falling on the stage up, recorded like any finish. */
  ended?: boolean;
}

/** End a run where it stands (J, 2026-12-06: to the result and the day's best, as finishing does). */
export const endRun = (run: GauntletRun): GauntletRun => ({ ...run, ended: true });

export const newRun = (g: Gauntlet, picks: readonly string[], draft?: readonly string[]): GauntletRun => {
  const p = draftProblems(g.pool, picks);
  if (p.length) throw new Error(p.join(' '));
  return { date: g.date, spec: g.spec.id, picks: [...picks], attempts: [], spends: [], ...(draft ? { draft: [...draft] } : {}) };
};

/** Try n (from 1) of a stage's seed: the same for everyone, so a run can be checked by re-simming it. */
export const attemptSeed = (g: Pick<Gauntlet, 'seed'>, stage: number, n: number): number => deriveSeed(g.seed, 'stage', stage, 'try', n);

export interface RunState {
  /** Stages cleared (the run's depth), and the index of the stage up now (= cleared until the run is over). */
  cleared: number;
  stage: number;
  /** Try number up next on this stage (from 1). */
  nextTry: number;
  triesLeft: number;
  over: boolean;
  /** Every stage cleared. */
  won: boolean;
  /** The try each cleared stage took (1 = first try), and the stage you fell on, if any. */
  tries: number[];
  fell: number | null;
  xp: { earned: number; spent: number; left: number };
}

/** XP earned after these clears (stage kinds in order). */
export function xpEarned(kinds: readonly StageKind[], cfg: GauntletConfig = DEFAULT_GAUNTLET): number {
  const X = cfg.xp;
  const snaps = kinds.filter((k) => k === 'snap').length, seasons = kinds.length - snaps;
  return Math.floor(snaps / Math.max(1, X.snapEvery)) * X.snapAmount + seasons * X.seasonAmount;
}

/** The run folded: where it stands. Pure: the record in, the state out. */
export function runState(g: Gauntlet, run: GauntletRun, cfg: GauntletConfig = DEFAULT_GAUNTLET): RunState {
  const T = g.spec.tries ?? cfg.tries;
  let cleared = 0, misses = 0, stageMisses = 0, fell: number | null = null;
  const tries: number[] = [];
  for (const a of run.attempts) {
    if (a.cleared) { tries.push(a.n); cleared++; stageMisses = 0; } else { misses++; stageMisses++; }
  }
  const left = T.mode === 'refill' ? T.perStage - stageMisses : T.shared - misses;
  const won = cleared >= g.stages.length;
  const over = won || left <= 0 || !!run.ended;
  if (over && !won) fell = cleared;
  const earned = xpEarned(g.stages.slice(0, cleared).map((s) => s.kind), cfg);
  const spent = spendsCost(run.spends, cfg);
  return { cleared, stage: Math.min(cleared, g.stages.length - 1), nextTry: stageMisses + 1, triesLeft: Math.max(0, left), over, won, tries, fell, xp: { earned, spent, left: earned - spent } };
}

/** The XP a list of spends costs, in order (later points on a group cost more). */
export function spendsCost(spends: readonly Spend[], cfg: GauntletConfig = DEFAULT_GAUNTLET): number {
  const bought = PICK_ORDER.map(() => ({} as Record<string, number>));
  let total = 0;
  for (const s of spends) { const b = bought[s.pick]; if (!b) continue; total += spendCost(b[s.group] ?? 0, s.points, cfg); b[s.group] = (b[s.group] ?? 0) + s.points; }
  return total;
}

/** The next try's result added to the run. Refused when the run is over or the try isn't the one up. */
export function addAttempt(g: Gauntlet, run: GauntletRun, a: Omit<Attempt, 'stage' | 'n' | 'seed'>, cfg: GauntletConfig = DEFAULT_GAUNTLET): GauntletRun {
  const st = runState(g, run, cfg);
  if (st.over) throw new Error('the run is over');
  const attempt: Attempt = { stage: st.stage, n: st.nextTry, seed: attemptSeed(g, st.stage, st.nextTry), ...a };
  return { ...run, attempts: [...run.attempts, attempt] };
}

/** What's wrong with a spend now (none: allowed). */
export function spendProblems(g: Gauntlet, run: GauntletRun, s: Spend, cfg: GauntletConfig = DEFAULT_GAUNTLET): string[] {
  const st = runState(g, run, cfg), X = cfg.xp, out: string[] = [];
  if (st.over) out.push('The run is over.');
  if (s.afterStage !== st.cleared) out.push('Spend between stages.');
  if (!Number.isInteger(s.points) || s.points < 1) out.push('Whole points, at least one.');
  if (!Number.isInteger(s.pick) || s.pick < 0 || s.pick >= PICK_ORDER.length) { out.push('Pick one of your five.'); return out; }
  if (!X.groups.includes(s.group) || !groupsOf(PICK_ORDER[s.pick]!).includes(s.group)) out.push('He has no ratings in that group.');
  const b = boughtOf(run.spends)[s.pick]!, onGroup = b[s.group] ?? 0, onPlayer = Object.values(b).reduce((a, x) => a + x, 0);
  if (onGroup + s.points > X.maxPerGroup) out.push(`At most ${X.maxPerGroup} points on one group of one player.`);
  if (onPlayer + s.points > X.maxPerPlayer) out.push(`At most ${X.maxPerPlayer} points on one player.`);
  if (spendCost(onGroup, s.points, cfg) > st.xp.left) out.push('Not enough XP.');
  return out;
}

export function addSpend(g: Gauntlet, run: GauntletRun, s: Spend, cfg: GauntletConfig = DEFAULT_GAUNTLET): GauntletRun {
  const p = spendProblems(g, run, s, cfg);
  if (p.length) throw new Error(p.join(' '));
  return { ...run, spends: [...run.spends, s] };
}

/** One square per stage reached: cleared on the first try, the second, later; the stage you fell on. */
export function runSquares(st: Pick<RunState, 'tries' | 'fell'>, cfg: GauntletConfig = DEFAULT_GAUNTLET): string {
  const S = cfg.squares;
  const marks = st.tries.map((n) => (n <= 1 ? S.first : n === 2 ? S.second : S.later));
  const fell = st.fell !== null ? S.fell : '';
  if (marks.length <= cfg.shareMaxSquares) return marks.join('') + fell;
  // A long run: each square with its count ("🟩×18 🟨×3 🟥").
  const counts = [S.first, S.second, S.later].map((sq) => [sq, marks.filter((m) => m === sq).length] as const).filter(([, n]) => n > 0);
  return [...counts.map(([sq, n]) => `${sq}×${n}`), ...(fell ? [fell] : [])].join(' ');
}

/** A stage's badges in one line: "🌙 Moon · 🚫 No passes". */
export const badgeLine = (bends: readonly Pick<GauntletBend, 'icon' | 'badge'>[]): string => bends.map((b) => `${b.icon} ${b.badge}`.trim()).join(' · ');

/** What a stage is called ("Stage", or the spec's own word). */
export const unitOf = (spec: Pick<GauntletSpec, 'unit'>): string => spec.unit ?? 'Stage';

/** The text to share: no names, no links. */
export function shareText(g: Gauntlet, st: RunState, cfg: GauntletConfig = DEFAULT_GAUNTLET): string {
  const m = DATE.exec(g.date)!;
  const day = `${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(m[2]) - 1]} ${Number(m[3])}`;
  const lines = [`${g.spec.title} · ${day}`, st.won ? `Cleared all ${g.stages.length}` : `${unitOf(g.spec)} ${st.cleared} of ${g.stages.length}`, runSquares(st, cfg)];
  if (st.fell !== null) lines.push(`Fell to ${badgeLine(g.stages[st.fell]!.bends)}`);
  return lines.join('\n');
}

/** Your best run per day and gauntlet (local only). Plain JSON, kept by the client. */
export interface GauntletBest { depth: number; of: number; squares: string; picks: string[]; misses: number }
export interface GauntletHistory { best: Record<string, GauntletBest> }

export const historyKey = (date: string, spec: string): string => `${spec}:${date}`;
export const emptyGauntletHistory = (): GauntletHistory => ({ best: {} });

/** A finished (or any) run recorded: kept when deeper than the day's best, or as deep with fewer misses. */
export function recordRun(h: GauntletHistory, g: Gauntlet, run: GauntletRun, cfg: GauntletConfig = DEFAULT_GAUNTLET): { history: GauntletHistory; best: boolean } {
  const st = runState(g, run, cfg), key = historyKey(g.date, g.spec.id), old = h.best[key];
  const misses = run.attempts.filter((a) => !a.cleared).length;
  const row: GauntletBest = { depth: st.cleared, of: g.stages.length, squares: runSquares(st, cfg), picks: [...run.picks], misses };
  if (old && (old.depth > row.depth || (old.depth === row.depth && old.misses <= row.misses))) return { history: h, best: false };
  return { history: { best: { ...h.best, [key]: row } }, best: true };
}

/** A saved history read back: anything malformed is dropped, never thrown. */
export function readGauntletHistory(raw: string | null): GauntletHistory {
  const out = emptyGauntletHistory();
  if (!raw) return out;
  try {
    const j = JSON.parse(raw) as { best?: unknown };
    if (!j || typeof j.best !== 'object' || j.best === null) return out;
    for (const [k, v] of Object.entries(j.best as Record<string, unknown>)) {
      const x = v as Record<string, unknown> | null;
      if (!x || typeof x['depth'] !== 'number' || typeof x['of'] !== 'number' || typeof x['squares'] !== 'string' || typeof x['misses'] !== 'number'
        || !Array.isArray(x['picks']) || !(x['picks'] as unknown[]).every((p) => typeof p === 'string')) continue;
      out.best[k] = { depth: x['depth'], of: x['of'], squares: x['squares'], picks: x['picks'] as string[], misses: x['misses'] };
    }
    return out;
  } catch {
    return out;
  }
}

/** A pick's overall at his slot, for the draft cards. */
export const poolOverall = (p: PoolPlayer): number => overallOf(p.pos, p.ratings);

/** A snap stage is cleared by a first down or a touchdown. */
export const snapCleared = (outcome: string): boolean => outcome === 'firstDown' || outcome === 'touchdown';

/** The one-snap game's flow: your one drive of one snap, none for them. */
export const SNAP_FLOW = { drivesPerTeam: 1, theirDrives: 0, snapLimit: 1 } as const;

/**
 * A snap stage played headless with the engine's QB and carrier (no person): the stage's base game, your team
 * against average men, the try's seed. For tests and for checking a stage plays; a person's try is the game screen's.
 */
export function simSnapStage(g: Gauntlet, stage: Stage, picks: readonly string[], seed: number, spends: readonly Spend[] = []): { outcome: string; yards: number; cleared: boolean } {
  const base = deepMerge(DEFAULT_GAME_CONFIG, stageLayer(stage) as GameConfig);
  const lineups = [gauntletLineup(g.pool, picks, spends), averageLineup('gauntlet-defense')] as const;
  const game = newGame(seed, base);
  const n = nextPlay(game, base, null, lineups, [], true);
  const playId = theirCall(game, base);
  // The play's events, every tick (a house rule reads them: "no forward passes" needs the throw).
  const events: SimEvent[] = [];
  const r = runPlay({ config: n.config, setup: n.setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId } }, { tick: 1, input: { type: 'snap' } }], inputsAt: (st) => { events.push(...st.events); return []; }, log: false });
  const { record } = finishPlay(game, r.state, playId, n.config, SNAP_FLOW, { events, onField: {} });
  return { outcome: record.outcome, yards: record.yards, cleared: snapCleared(record.outcome) };
}
