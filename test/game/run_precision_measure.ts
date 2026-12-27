/**
 * Run precision, the sim's half: league games played with the play log, every snap with a ball carrier replayed
 * (`replayPlay`'s `each`) and measured from the engine's own states: how far apart the two men are when a tackle is
 * made or missed, how far a run block or a yac block engages from, how often two opponents stand inside each other,
 * and on a touchdown where the carrier's body is against the goal line.
 */
import { goalLineY, type PlayState, type ResolvedConfig } from '../../engine/src';
import { generateFranchise } from '../../src/franchise';
import { weekGames } from '../../src/franchise/season';
import { COL, DEFAULT_LEAGUE_SIM_CONFIG, gameSeed, isKickRow, newSeason, playGame, replayPlay, type GameSimConfig, type Warehouse } from '../../src/league';

export interface Dist { n: number; p50: number; p90: number; max: number; min: number; mean: number }
export const dist = (xs: number[]): Dist => {
  const s = [...xs].sort((a, b) => a - b), q = (p: number) => (s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))]! : NaN);
  return { n: s.length, p50: q(0.5), p90: q(0.9), max: s.length ? s[s.length - 1]! : NaN, min: s.length ? s[0]! : NaN, mean: s.length ? s.reduce((a, b) => a + b, 0) / s.length : NaN };
};

export interface SimPrecision {
  plays: number;
  carries: number;
  /** Center to center, yd, at the tick a tackle is made (the states before the step that made it). */
  tackleGap: number[];
  missGap: number[];
  /** Spot minus the carrier's body at a tackle, yd (forward progress). */
  fall: number[];
  /** Touchdowns: the carrier's body short of the goal line, yd (0 or less: he crossed). */
  tdShort: number[];
  tds: number;
  /** Run blocks: blocker to defender center distance at engagement; yac blocks the same. */
  runBlockGap: number[];
  yacBlockGap: number[];
  /** Per tick: opposing pairs closer than `overlapYds` (not in a block or engagement together), and carrier–defender ones. */
  overlapTicks: number;
  carrierOverlapTicks: number;
  ticks: number;
  /** Closest any defender came to the carrier on each carry before the whistle (yd), for carries ended by a tackle. */
  worst: { game: number; play: number; what: string; value: number }[];
}

export interface MeasureOptions { games?: number; seed?: number; overlapYds?: number; engine?: object }

const d2 = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

/** Logged league games (a 32-team league's first season, standard play). `game`: the league's game config (as shipped unless a test states its own). */
export function loggedGames(games: number, seed = 2027, engine: object = {}, game: GameSimConfig = DEFAULT_LEAGUE_SIM_CONFIG.game): Warehouse[] {
  const f = generateFranchise(seed);
  const s = newSeason(f, DEFAULT_LEAGUE_SIM_CONFIG);
  const list = [];
  for (let w = 1; w <= s.schedule.weeks && list.length < games; w++) list.push(...weekGames(s.schedule, w));
  list.length = Math.min(list.length, games);
  return list.map((g) => playGame(f, g.home, g.away, gameSeed(f, s.year, g.id), { config: game, log: true, engine }).log!);
}

export function measureSim(whs: Warehouse[], o: MeasureOptions = {}): SimPrecision {
  const ov = o.overlapYds ?? 0.6;
  const out: SimPrecision = { plays: 0, carries: 0, tackleGap: [], missGap: [], fall: [], tdShort: [], tds: 0, runBlockGap: [], yacBlockGap: [], overlapTicks: 0, carrierOverlapTicks: 0, ticks: 0, worst: [] };
  whs.forEach((wh, gi) => {
    for (let i = 0; i < wh.plays.length; i++) {
      if (isKickRow(wh.plays[i]!)) continue;
      out.plays++;
      const states: PlayState[] = [];
      let cfg: ResolvedConfig | null = null;
      replayPlay(wh, i, { each: (s, c) => { states.push(s); cfg = c; } });
      if (!cfg) continue;
      const C = cfg as ResolvedConfig;
      let carried = false;
      const seenEng = new Set<string>();
      for (let k = 1; k < states.length; k++) {
        const prev = states[k - 1]!, s = states[k]!;
        const by = new Map(prev.disks.map((d) => [d.id, d]));
        if (s.yac && s.phase === 'live') carried = true;
        for (const e of s.events) {
          if (e.type === 'tackle') {
            const t = by.get(e.tacklerId), c = by.get(e.carrierId);
            if (t && c) out.tackleGap.push(d2(t.pos, c.pos));
            const cNow = s.disks.find((d) => d.id === e.carrierId);
            if (cNow && s.ball.status === 'dead') out.fall.push(s.ball.pos.y - cNow.pos.y);
          } else if (e.type === 'brokenTackle') {
            const t = by.get(e.defenderId), c = prev.yac ? by.get(prev.yac.carrierId) : undefined;
            if (t && c) out.missGap.push(d2(t.pos, c.pos));
          } else if (e.type === 'block') {
            const a = by.get(e.blockerId), b = by.get(e.defenderId);
            if (a && b) out.yacBlockGap.push(d2(a.pos, b.pos));
          } else if (e.type === 'touchdown' && s.result?.kind === 'run' || e.type === 'touchdown' && prev.yac) {
            const c = s.disks.find((d) => d.id === e.scorerId);
            if (c) {
              const short = goalLineY(C.sport) - c.pos.y;
              out.tdShort.push(short);
              out.tds++;
              if (short > 0.5) out.worst.push({ game: gi, play: i, what: 'tdShort', value: short });
            }
          }
        }
        // Run-block engagements, each once, from the state before it was made.
        for (const e of s.line?.engagements ?? []) {
          const key = `${e.rusherId}|${e.blockerIds[0]}|${e.sinceMs}`;
          if (seenEng.has(key) || s.line?.mode !== 'run') continue;
          seenEng.add(key);
          const r = by.get(e.rusherId), b = by.get(e.blockerIds[0]!);
          if (r && b) out.runBlockGap.push(d2(r.pos, b.pos));
        }
        if (s.phase !== 'live') continue;
        out.ticks++;
        const engaged = new Set<string>();
        for (const e of s.line?.engagements ?? []) for (const b of e.blockerIds) engaged.add(`${b}|${e.rusherId}`);
        let any = false, carrierHit = false;
        const off = s.disks.filter((d) => d.side === 'offense'), def = s.disks.filter((d) => d.side === 'defense');
        for (const a of off)
          for (const b of def) {
            if (engaged.has(`${a.id}|${b.id}`) || a.block?.withId === b.id) continue;
            if (d2(a.pos, b.pos) < ov) {
              any = true;
              if (s.yac && a.id === s.yac.carrierId) carrierHit = true;
            }
          }
        if (any) out.overlapTicks++;
        if (carrierHit) out.carrierOverlapTicks++;
      }
      if (carried) out.carries++;
    }
  });
  out.worst.sort((a, b) => b.value - a.value);
  return out;
}
