/**
 * Measuring the carrier's expected-points table (engine `moves.ai.ev.value`, docs/decisions/
 * carrier_by_expected_points.md): paired counterfactuals. League games are played with `moves.ai.ev` on (and any
 * `engine` layer on top); every snap is replayed from the play log, and at every point where an engine-run carrier
 * decides on a closing tackler the snap is forked on the same seed: once with no move, once per kind forced. Each
 * branch runs to the whistle and is scored in EPA (the league's `snapEpa`, the engine table alone). `fitTable` turns
 * the forks into the table the chooser reads. Nothing here is a pin: run it (`LONG=1 REPORT=1`,
 * move_ev_measure.test.ts) whenever the moves' odds or costs change, and write the table it prints into the config.
 */
import { AI_MOVE_KINDS, applyPlay, carrierOf, diskOf, EV_CELLS, evCellOf, freshNow, moveEstimates, readyBy, roomBehind, startSeries, step, threatOf, type AiMoveKind, type EvCell, type DeepPartial, type GameConfig, type PlayState, type ResolvedConfig } from '../../engine/src';
import { generateFranchise } from '../../src/franchise';
import { weekGames } from '../../src/franchise/season';
import { DEFAULT_LEAGUE_SIM_CONFIG, gameSeed, isKickRow, newSeason, playGame, replayPlay } from '../../src/league';
import { snapEpa } from '../../src/league/adapt/epa';

/** One branch of a fork: the snap's EPA and yards, whether it ended in a lost fumble, whether a tackle was broken after the fork. */
export interface Branch {
  epa: number; yds: number; fum: number; broke: number;
  /** The contact with the man he decided on: that man made the tackle; that man missed, was clipped off or was beaten by the move (`brokeHim`; `glanceHim`: a clip; `wrapHim`: he had him wrapped at some point). */
  byHim: number; brokeHim: number; glanceHim: number; wrapHim: number;
  /** Yards he made past where he stood at the decision, and how long the play ran on, ms. */
  ydsAfter: number; ms: number;
}
/** One decision, forked: what the carrier could see, the no-move branch, and each kind forced (`out`: the move's result, null if never sent). */
export interface Fork {
  call: string;
  est: Record<AiMoveKind, number>;
  fresh: Record<AiMoveKind, number>;
  ready: boolean;
  room: number;
  /** The table's cell he was in (`evCellOf`), his weight and the key ratings a move's worth might hang on. */
  cell: number;
  weightLb: number;
  role: string;
  headOn: number;
  closing: number;
  contactMs: number;
  /** Tacklers he had already decided on this carry. */
  prior: number;
  /** The option the chooser took in the game (`DECISIONS.move` index). */
  pick: number;
  none: Branch;
  /** The carrier's and the tackler's speed at the decision, yd/s, and the tackler's position. */
  speed: number;
  manRole: string;
  kinds: Record<AiMoveKind, Branch & { out: string | null }>;
}

/** The old chooser with its try pinned and one kind's lean far above the rest: the fork's first tick (nothing else in the config changes). */
const forced = (cfg: ResolvedConfig, kind: AiMoveKind | null): ResolvedConfig => {
  const ai = cfg.moves.ai;
  const lean = { ...ai.lean };
  for (const k of AI_MOVE_KINDS) lean[k] = { ...lean[k], prior: k === kind ? 0 : -60 };
  const attempt = kind ? { ...ai.attempt, min: 1, max: 1 } : { ...ai.attempt, min: 0, max: 0 };
  return { ...cfg, moves: { ...cfg.moves, ai: { ...ai, attempt, lean, ev: { ...ai.ev, enabled: false }, learn: { ...ai.learn, enabled: false } } } };
};

function scored(s: PlayState, cfg: ResolvedConfig): Pick<Branch, 'epa' | 'yds' | 'fum'> {
  const s0 = startSeries(cfg);
  const series = { ...s0, drive: { ...s0.drive, offense: 0 as const, down: s.situation.down, distance: s.situation.distance, yardsToGoal: s.situation.yardsToGoal, spotX: s.spotX } };
  const after = applyPlay(series, s, cfg, []);
  const nd = after.drive;
  const epa = snapEpa({}, s.situation, after.last?.outcome ?? 'continue', { down: nd.down, distance: nd.distance, yardsToGoal: nd.yardsToGoal, sameOffense: nd.offense === 0 });
  return { epa, yds: after.last?.yards ?? 0, fum: s.result?.kind === 'fumbleLost' ? 1 : 0 };
}

function finish(s0: PlayState, first: ResolvedConfig, cfg: ResolvedConfig, kind: AiMoveKind | null, himId: string): Branch & { out: string | null } {
  let s = step(s0, [], first);
  let out: string | null = null, broke = 0, byHim = 0, brokeHim = 0, glanceHim = 0, wrapHim = 0;
  const look = (x: PlayState): void => {
    for (const e of x.events) {
      if (out === null && e.type === 'move' && e.move === kind) out = e.outcome;
      if (e.type === 'brokenTackle') { broke = 1; if (e.defenderId === himId) { brokeHim = 1; if (e.glance) glanceHim = 1; } }
      if (e.type === 'tackle' && e.tacklerId === himId) byHim = 1;
      if (e.type === 'wrap' && e.tacklerId === himId) wrapHim = 1;
    }
  };
  look(s);
  for (let k = 0; k < 600 && s.phase !== 'resolved'; k++) { s = step(s, [], cfg); look(s); }
  const y0 = carrierOf(s0)?.pos.y ?? s0.losY;
  const dead = !s.result || s.result.kind === 'noContest' || s.result.kind === 'tipped' || s.result.kind === 'defenderWins' || s.result.kind === 'fumbleLost';
  return { ...scored(s, cfg), broke, out, byHim, brokeHim, glanceHim, wrapHim, ydsAfter: dead ? 0 : s.losY + (s.result?.yards ?? 0) - y0, ms: s.timeMs - s0.timeMs };
}

/** `games` league games (the first of a season) with the chooser on and `engine` on top, every move decision forked. */
export function forkDecisions(games: number, engine: DeepPartial<GameConfig> = {}, seed = 2027, ev = true): Fork[] {
  const f = generateFranchise(seed);
  const season = newSeason(f, DEFAULT_LEAGUE_SIM_CONFIG);
  const list = [];
  for (let w = 1; w <= season.schedule.weeks && list.length < games; w++) list.push(...weekGames(season.schedule, w));
  list.length = Math.min(list.length, games);
  const base = DEFAULT_LEAGUE_SIM_CONFIG.game;
  const layer = engine as { moves?: { ai?: { ev?: object } } };
  const config = { ...base, engine: { ...base.engine, ...engine, moves: { ...layer.moves, ai: { ...layer.moves?.ai, ev: { ...layer.moves?.ai?.ev, enabled: ev } } } } as typeof base.engine };
  const rows: Fork[] = [];
  for (const g of list) {
    const r = playGame(f, g.home, g.away, gameSeed(f, season.year, g.id), { config, log: true });
    const wh = r.log!;
    for (let i = 0; i < wh.plays.length; i++) {
      if (isKickRow(wh.plays[i]!)) continue;
      const states: PlayState[] = [];
      let cfg: ResolvedConfig | null = null;
      replayPlay(wh, i, { each: (s, c) => { states.push(s); cfg = c; } });
      if (!cfg) continue;
      const c: ResolvedConfig = cfg;
      for (let j = 0; j + 1 < states.length; j++) {
        const a = states[j]!, b = states[j + 1]!;
        const made = (b.decisions ?? []).slice(a.decisions?.length ?? 0).find((d) => d[1] === 'move');
        if (!made || a.phase !== 'live') continue;
        const carrier = carrierOf(a), threat = threatOf(a, c);
        const tackler = threat ? diskOf(a.disks, threat.defenderId) : undefined;
        if (!carrier || !threat || !tackler) continue;
        const kinds = {} as Fork['kinds'];
        const none = finish(a, forced(c, null), c, null, tackler.id);
        for (const k of AI_MOVE_KINDS) kinds[k] = finish(a, forced(c, k), c, k, tackler.id);
        const room = roomBehind(a, carrier, tackler, c.moves.ai.ev.behindYds);
        rows.push({
          call: a.call.type, est: moveEstimates(carrier, tackler, threat, c), fresh: freshNow(a, carrier, c), ready: readyBy(a, carrier, threat.contactMs), room, cell: evCellOf(carrier, room, threat.headOn, c), weightLb: carrier.body?.weightLb ?? c.body.neutral[carrier.role].weightLb, role: carrier.role,
          speed: Math.hypot(carrier.vel.x, carrier.vel.y), manRole: tackler.role, headOn: threat.headOn, closing: threat.closingYdsPerS, contactMs: threat.contactMs, prior: a.aiMove?.seen.length ?? 0, pick: made[2], none, kinds,
        });
      }
    }
  }
  return rows;
}

const mean = (xs: number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const seOf = (xs: number[]): number => { const m = mean(xs); return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(1, xs.length - 1) / Math.max(1, xs.length)); };

/** A cell's fit: the table's row, then what it was measured on (`n` decisions, `beats`, the whole value over no move and its standard error). */
export interface CellFit extends EvCell { n: number; beats: number; net: number; se: number }
export interface KindFit extends CellFit { cells: CellFit[]; /** The same when he had not recovered. */ netBusy: number; seBusy: number }
export interface TableFit { decisions: number; ready: number; brokeAnyway: number; /** The share of branches where a move was sent and held that had a tackle broken before the whistle (every kind pooled). */ brokeHeld: number; kinds: Record<AiMoveKind, KindFit> }

/**
 * How much a thin cell leans on the kind's own row: each is worth this many of its own samples (decisions for `sent`,
 * expected wins for `hit`, wins for `gain`, held moves for `held`). 0: every cell stands alone.
 */
export const SHRINK = { sent: 50, hit: 10, gain: 20, held: 40 };
export type Shrink = typeof SHRINK;
const ALONE: Shrink = { sent: 0, hit: 0, gain: 0, held: 0 };

function rowOf(rows: readonly Fork[], k: AiMoveKind): { sent: number; hit: number; gain: number; held: number; n: number; beats: number; expected: number; helds: number; net: number; se: number } {
  const d = (r: Fork): number => r.kinds[k].epa - r.none.epa;
  const n = rows.length;
  const beats = rows.filter((r) => r.kinds[k].out === 'beat');
  const sents = rows.filter((r) => r.kinds[k].out).length;
  const expected = rows.reduce((a, r) => a + r.est[k] * r.fresh[k], 0);
  const net = mean(rows.map(d));
  const gain = mean(beats.map(d));
  const helds = sents - beats.length;
  // What is left of the whole value once the wins are taken out, per move sent and held.
  const held = helds > 0 ? (beats.length * gain - n * net) / helds : 0;
  return { sent: n ? sents / n : 0, hit: expected > 0 ? beats.length / expected : 0, gain, held, n, beats: beats.length, expected, helds, net, se: seOf(rows.map(d)) };
}

/**
 * The table from the forks, over decisions with the carrier recovered, a row a cell (`evCellOf`: his weight class,
 * open field or help behind the man, square on or off his line): `sent` the share of planned moves sent, `hit` the
 * men beaten over the model's odds summed, `gain` the EPA over the no-move branch when he beat the man, and `held`
 * what is left of the cell's whole value once its wins are taken out, per move sent and held. With no shrinking
 * (`shrink` all 0) each row gives back its cell's measured value exactly at the average; `SHRINK` leans a thin cell on
 * the kind's own row.
 */
/**
 * What a beat is worth and a held move costs for a kind, measured against the carrier's own odds: the straight line of
 * a decision's points over no move on the chance he beats the man (his odds × the cell's `hit`, as the chooser reads
 * it). The chooser's value is that line (`beat` × `gain` − `held` × `held`: slope `gain` + `held`, −`sent` × `held`
 * at no chance), so these are the two numbers that make it say what the forks measured as his odds vary. The plain
 * averages (points when he beat the man; what is left per held move) are right at the average decision and read high
 * where the chooser moves: the men he is likeliest to beat are the men likeliest to miss him anyway, so a beat there
 * is worth less and a hold costs more. Neither is let under 0.
 */
export function byOdds(ready: readonly Fork[], k: AiMoveKind, cells: readonly Pick<EvCell, 'sent' | 'hit'>[]): { gain: number; held: number } {
  const x = ready.map((r) => { const V = cells[r.cell]!; return Math.min(V.sent, Math.max(0, r.est[k] * V.hit * r.fresh[k])); });
  const y = ready.map((r) => r.kinds[k].epa - r.none.epa);
  const mx = mean(x), my = mean(y);
  let sxy = 0, sxx = 0;
  for (let i = 0; i < x.length; i++) { sxy += (x[i]! - mx) * (y[i]! - my); sxx += (x[i]! - mx) ** 2; }
  const sent = mean(ready.map((r) => cells[r.cell]!.sent));
  if (!(sxx > 0) || !(sent > 0)) return { gain: 0, held: 0 };
  const slope = sxy / sxx, held = Math.max(0, -(my - slope * mx) / sent);
  return { gain: Math.max(0, slope - held), held };
}

/**
 * `shrinkBy`: a `Shrink` (thin cells lean on the kind's row by fixed counts; every number a cell's own), or `'odds'`
 * (`sent` and `hit` a cell as `SHRINK`; `gain` and `held` one pair a kind, measured against the carrier's odds,
 * `byOdds`): what the `moves.contact` table is fitted with.
 */
export function fitTable(rows: readonly Fork[], shrinkBy: Shrink | 'odds' = SHRINK): TableFit {
  const ready = rows.filter((r) => r.ready), busy = rows.filter((r) => !r.ready);
  const kinds = {} as Record<AiMoveKind, KindFit>;
  for (const k of AI_MOVE_KINDS) {
    const d = (r: Fork): number => r.kinds[k].epa - r.none.epa;
    const all = rowOf(ready, k);
    const shrink = shrinkBy === 'odds' ? SHRINK : shrinkBy;
    const cells: CellFit[] = [];
    for (let c = 0; c < EV_CELLS; c++) {
      const x = rowOf(ready.filter((r) => r.cell === c), k);
      const lean = (own: number, n: number, k0: number, parent: number): number => (n + k0 > 0 ? (own * n + parent * k0) / (n + k0) : parent);
      cells.push({
        sent: lean(x.sent, x.n, shrink.sent, all.sent), hit: lean(x.hit, x.expected, shrink.hit, all.hit), gain: lean(x.gain, x.beats, shrink.gain, all.gain), held: lean(x.held, x.helds, shrink.held, all.held),
        n: x.n, beats: x.beats, net: x.net, se: x.se,
      });
    }
    if (shrinkBy === 'odds') {
      const v = byOdds(ready, k, cells);
      for (const c of cells) { c.gain = v.gain; c.held = v.held; }
    }
    kinds[k] = { sent: all.sent, hit: all.hit, gain: all.gain, held: all.held, n: all.n, beats: all.beats, net: all.net, se: all.se, cells, netBusy: mean(busy.map(d)), seBusy: seOf(busy.map(d)) };
  }
  const held: number[] = [];
  for (const r of ready) for (const k of AI_MOVE_KINDS) if (r.kinds[k].out && r.kinds[k].out !== 'beat') held.push(r.kinds[k].broke);
  return { decisions: rows.length, ready: ready.length, brokeAnyway: mean(ready.map((r) => r.none.broke)), brokeHeld: mean(held), kinds };
}
export const fitAlone = (rows: readonly Fork[]): TableFit => fitTable(rows, ALONE);

export type Table = Record<AiMoveKind, readonly EvCell[]>;

/** What the table says a kind is worth at one decision (the chooser's `base`, config/moves.ts). */
export function predicted(r: Fork, k: AiMoveKind, table: Table): number {
  if (!r.ready) return 0;
  const V = table[k][r.cell]!;
  const beat = Math.min(V.sent, Math.max(0, r.est[k] * V.hit * r.fresh[k]));
  return beat * V.gain - (V.sent - beat) * V.held;
}

/** The table against forks it was not fitted on: what it predicted the chooser's picks were worth a decision, and what the forks measured; the same over the decisions where it moves; the picks by kind. */
export function calibration(rows: readonly Fork[], table: Table): { predicted: number; measured: number; se: number; none: number; movedPredicted: number; movedMeasured: number; movedSe: number; picks: Record<AiMoveKind, number> } {
  const exp: number[] = [], got: number[] = [], mExp: number[] = [], mGot: number[] = [];
  const picks = Object.fromEntries(AI_MOVE_KINDS.map((k) => [k, 0])) as Record<AiMoveKind, number>;
  let none = 0;
  for (const r of rows) {
    let best: AiMoveKind | null = null, v = 0;
    for (const k of AI_MOVE_KINDS) { const p = predicted(r, k, table); if (p > v) { v = p; best = k; } }
    if (!best) none++;
    else { picks[best]++; mExp.push(v); mGot.push(r.kinds[best].epa - r.none.epa); }
    exp.push(v);
    got.push(best ? r.kinds[best].epa - r.none.epa : 0);
  }
  return { predicted: mean(exp), measured: mean(got), se: seOf(got), none: none / Math.max(1, rows.length), movedPredicted: mean(mExp), movedMeasured: mean(mGot), movedSe: seOf(mGot), picks };
}
