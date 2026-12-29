/**
 * Where completions go when engine-run defenders play the ball (`next.du.ai`; docs/decisions/defender_completions.md).
 * League games are played one way and replayed from the play log. Nothing reads the switch before a ball is in the air,
 * so every throw is forked at the tick it goes up: the same throw, the same men, played to its end on the same `seeds`
 * draws under each variant. Beside it, what the passer thought of that throw as he let it go. Measures only; no pins.
 */
import { applyPlay, catchPlan, duAiValues, leadQuality, startSeries, deepMerge, diskParams, step, throwOptions, withJumpPhysics, createPlay, type DeepPartial, type GameConfig, type LayeredConfig, type PlayerInput, type PlayState, type ResolvedConfig, type SimEvent } from '../../engine/src';
import { COL, DEFAULT_LEAGUE_SIM_CONFIG, isKickRow, newWorld, pendingJobs, PLAY_KINDS, playGame, playJob, snapOf, startYear, withResults, type GameSimConfig, type Warehouse } from '../../src/league';
import { DEFAULT_NEXT_DU } from '../../engine/src/config/next/du';
import { snapEpa } from '../../src/league/adapt/epa';
import { generateFranchise } from '../../src/franchise';
import { smallFranchise } from './fixtures';

export type Variant = 'off' | 'stand' | 'on';
export const VARIANTS: readonly Variant[] = ['off', 'stand', 'on'];
export interface Ends { catch: number; int: number }
export interface Throw {
  game: number; row: number; down: number; dist: number; ytg: number; airYds: number; flightMs: number;
  /** The ball missed him: further from where the man it was for will be than he reaches (counted from the forks as they arrive). */
  offTarget: number;
  /** What the passer thought as he decided on it: a catch, a pick (`null`: a throw he was not offered). */
  saw: { pCatch: number; pInt: number } | null;
  /** He threw it with a rusher on him, or out of time. */
  pressured: boolean;
  /** Shares of the forks ending each way. */
  ends: Record<Variant, Ends>;
  /** With it on, a fork's average: men who went up (pick, swat) and how well timed; the nearest defender as it lands, yards. */
  picks: number; swats: number; quality: number; nearYds: number;
}

/** One man's choice with the switch on, and each way of playing it forced in his place, to the whistle on the same draws. */
export interface Choice {
  how: number; quality: number; yds: number;
  /** What he thought each way was worth to him (`duAiValues`), and what it was: the snap's EPA for the defense; catches; picks. */
  thought: number[]; paid: number[]; caught: number[]; picked: number[];
  call: string; height: string;
}

function defenseEpa(s: PlayState, cfg: ResolvedConfig): number {
  const s0 = startSeries(cfg), at = s.situation;
  const after = applyPlay({ ...s0, drive: { ...s0.drive, offense: 0 as const, down: at.down, distance: at.distance, yardsToGoal: at.yardsToGoal, spotX: s.spotX } }, s, cfg, []);
  const nd = after.drive;
  return -snapEpa({}, at, after.last?.outcome ?? 'continue', { down: nd.down, distance: nd.distance, yardsToGoal: nd.yardsToGoal, sameOffense: nd.offense === 0 });
}

/** Each choice made on the logged throws: `every` way in turn, on `seeds` draws each. */
export function choicesOf(wh: Warehouse, seeds: number): Choice[] {
  const out: Choice[] = [];
  for (let i = 0; i < wh.plays.length; i++) {
    // Not a try: it has no next down to score a choice by.
    if (isKickRow(wh.plays[i]!) || PLAY_KINDS[wh.plays[i]![COL.kind]!] === 'twoPoint') continue;
    const { config, setup, inputs } = snapOf(wh, i);
    const on = variantConfig(config, 'on');
    const byTick = new Map<number, PlayerInput[]>();
    for (const x of inputs) byTick.set(x.tick, [...(byTick.get(x.tick) ?? []), x.input]);
    let s = createPlay(on, setup);
    for (let k = 0; k < 4000 && s.phase !== 'resolved' && !s.yac; k++) {
      const was = s;
      s = step(s, byTick.get(s.tick) ?? [], on);
      if (s.ball.status !== 'inFlight' || s.ball.lateral || s.ball.tip) continue;
      for (const [id, c] of Object.entries(s.duAi ?? {})) {
        if (c.atMs === undefined || c.launchMs !== s.ball.launchMs || was.duAi?.[id]?.atMs !== undefined) continue;
        const me = s.disks.find((d) => d.id === id)!;
        const o: Choice = { how: c.how === 'pick' ? 1 : c.how === 'swat' ? 2 : 0, quality: leadQuality(s.ball.arriveMs - c.atMs, on) ?? 0, yds: Math.hypot(me.pos.x - s.ball.to.x, me.pos.y - s.ball.to.y), thought: duAiValues(s, me, on), paid: [0, 0, 0], caught: [0, 0, 0], picked: [0, 0, 0], call: catchPlan(s, on)?.call ?? '', height: s.ball.place?.height ?? '' };
        ([null, 'pick', 'swat'] as const).forEach((how, j) => {
          for (let k2 = 0; k2 < seeds; k2++) {
            let f: PlayState = { ...s, rng: (Math.imul(s.rng ^ (k2 + 1), 0x9e3779b1) + k2 * 0x6d2b79f5) >>> 0, duAi: { ...s.duAi, [id]: { ...c, how } } };
            for (let n = 0; n < 2000 && f.phase !== 'resolved'; n++) {
              f = step(f, [], on);
              if (f.events.some((e) => e.type === 'catch')) o.caught[j]! += 1 / seeds;
              if (f.events.some((e) => e.type === 'interception')) o.picked[j]! += 1 / seeds;
            }
            o.paid[j]! += defenseEpa(f, on) / seeds;
          }
        });
        out.push(o);
      }
    }
  }
  return out;
}

export const gameOf = (more: DeepPartial<GameConfig> = {}): GameSimConfig => ({ ...DEFAULT_LEAGUE_SIM_CONFIG.game, engine: deepMerge(DEFAULT_LEAGUE_SIM_CONFIG.game.engine as GameConfig, more) });
export const SWITCH_ON: DeepPartial<GameConfig> = { next: { du: { ai: { enabled: true } } } };

/** The logged snap's config with the defenders' ball play as the variant has it (`stand`: its physics, and nobody ever goes up). */
function variantConfig(c: ResolvedConfig, v: Variant): ResolvedConfig {
  // A film played with the switch on has its physics in the config already: back to the values they were laid under.
  const du = { ...c.next.du, flat: DEFAULT_NEXT_DU.flat, jump: DEFAULT_NEXT_DU.jump };
  if (v === 'off') return { ...c, next: { ...c.next, du: { ...du, ai: { ...du.ai, enabled: false } } } };
  const on = withJumpPhysics({ ...c, next: { ...c.next, du: { ...du, ai: { ...du.ai, enabled: true } } } } as unknown as LayeredConfig) as unknown as ResolvedConfig;
  // The physics laid in, then nobody asked: no engine-run man ever goes up.
  return v === 'on' ? on : { ...on, next: { ...on.next, du: { ...on.next.du, ai: { ...on.next.du.ai, enabled: false } } } };
}

export function throwsOf(wh: Warehouse, game: number, seeds: number): Throw[] {
  const out: Throw[] = [];
  for (let i = 0; i < wh.plays.length; i++) {
    if (isKickRow(wh.plays[i]!)) continue;
    const { config, setup, inputs } = snapOf(wh, i);
    const off = variantConfig(config, 'off');
    const byTick = new Map<number, PlayerInput[]>();
    for (const x of inputs) byTick.set(x.tick, [...(byTick.get(x.tick) ?? []), x.input]);
    let s = createPlay(off, setup), chose = s;
    for (let k = 0; k < 4000 && s.phase !== 'resolved' && !(s.ball.status === 'inFlight' && !s.ball.lateral); k++) { if (!s.qb.windup) chose = s; s = step(s, byTick.get(s.tick) ?? [], off); }
    if (s.phase === 'resolved' || s.ball.status !== 'inFlight' || s.loose || chose.yac) continue;
    const ball = s.ball, id = ball.targetId;
    const opt = throwOptions(chose, config).find((o) => o.receiverId === id);
    const t: Throw = {
      game, row: i, down: s.situation.down, dist: s.situation.distance, ytg: s.situation.yardsToGoal, airYds: ball.to.y - s.losY, flightMs: ball.arriveMs - ball.launchMs,
      offTarget: 0, saw: opt ? { pCatch: opt.pCatch, pInt: opt.pIntercept } : null, pressured: s.qb.pressuredSinceMs !== null,
      ends: { off: { catch: 0, int: 0 }, stand: { catch: 0, int: 0 }, on: { catch: 0, int: 0 } }, picks: 0, swats: 0, quality: 0, nearYds: 0,
    };
    let jumps = 0;
    for (const v of VARIANTS) {
      const cfg = variantConfig(config, v);
      for (let k = 0; k < seeds; k++) {
        let f: PlayState = { ...s, rng: (Math.imul(s.rng ^ (k + 1), 0x9e3779b1) + k * 0x6d2b79f5) >>> 0 }, was = f;
        const got: SimEvent[] = [];
        for (let n = 0; n < 1000 && f.phase !== 'resolved' && f.ball.status === 'inFlight'; n++) { was = f; f = step(f, [], cfg); got.push(...f.events); }
        if (got.some((e) => e.type === 'catch')) t.ends[v].catch += 1 / seeds;
        else if (got.some((e) => e.type === 'interception')) t.ends[v].int += 1 / seeds;
        if (v !== 'on') continue;
        for (const e of got) if (e.type === 'jump') { jumps++; if (e.how === 'pick') t.picks += 1 / seeds; else t.swats += 1 / seeds; t.quality += e.quality; }
        const to = was.ball.status === 'inFlight' ? was.ball.to : ball.to;
        t.nearYds += Math.min(...was.disks.filter((d) => d.side === 'defense').map((d) => Math.hypot(d.pos.x - to.x, d.pos.y - to.y))) / seeds;
        const me = was.disks.find((d) => d.id === id);
        if (me && Math.hypot(me.pos.x - ball.to.x, me.pos.y - ball.to.y) > diskParams(config, me).catchRadiusYds) t.offTarget += 1 / seeds;
      }
    }
    if (jumps) t.quality /= jumps;
    out.push(t);
  }
  return out;
}

/** `games` standard league games, played with `more` on top, each throw forked. */
export function measure(games: number, seed: number, seeds: number, more: DeepPartial<GameConfig> = {}): { throws: Throw[]; choices: Choice[]; points: number } {
  const f = smallFranchise(11), t = f.league.teams.map((x) => x.id);
  const throws: Throw[] = [], choices: Choice[] = [];
  let points = 0;
  for (let g = 0; g < games; g++) {
    const r = playGame(f, t[g % t.length]!, t[(g + 1 + (g >> 2) % (t.length - 1)) % t.length]!, seed + g, { config: gameOf(more), log: true });
    points += r.score[0] + r.score[1];
    throws.push(...throwsOf(r.log!, g, seeds));
    choices.push(...choicesOf(r.log!, seeds));
  }
  return { throws, choices, points };
}

/** The first `games` games of a 32-team league's season, from the box scores: completions, interceptions, points a game. */
export function leagueRates(games: number, seed: number, adaptive: boolean, more: DeepPartial<GameConfig> = {}): { games: number; complete: number; intercepted: number; points: number } {
  let year = startYear(newWorld(generateFranchise(seed), { adaptive }), { ...DEFAULT_LEAGUE_SIM_CONFIG, game: gameOf(more) });
  let n = 0, att = 0, done = 0, picked = 0, points = 0;
  while (n < games) {
    const week = pendingJobs(year);
    if (!week.length) break;
    const results = week.map((job) => playJob(year.context, job));
    year = withResults(year, results);
    for (const r of results) {
      n++; points += r.score[0] + r.score[1];
      for (const l of Object.values(r.box.lines)) { att += l.pa ?? 0; done += l.pc ?? 0; picked += l.pi ?? 0; }
    }
  }
  return { games: n, complete: done / att, intercepted: picked / att, points: points / n };
}
