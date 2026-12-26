/**
 * Engine-run defenders play the ball as a person can (`config.next.du.ai`; docs/decisions/ai_defender_moves.md): go up
 * for the pick, swat it down, or play it as they always did. One physics: the jump is the person's own (`jumpBoost`,
 * `leadQuality` in `du_ball.ts`; the beaten man's time on the ground is `next.du.jump`'s). This file only chooses.
 *
 * The choice is by what each way is worth to the defense in expected points (`ai.value`), from the contest's own odds
 * with his jump in it: no table of outcomes of its own. No play roll is spent choosing (his timing is a side draw), so a
 * throw nobody goes up for plays exactly as with the switch off. Never the person's man. Pure.
 */
import type { ResolvedConfig } from '../../config/game';
import { DECISIONS } from '../../config/learning';
import { distance } from '../../math/vec';
import { contestantsAt, contestOdds, type ContestBoost, type Flight } from '../contest';
import { noteDecision, sideDraw } from '../learning';
import { ratingDelta } from '../ratings';
import { diskOf, passerOf, type PlayState, type Stone } from '../state';
import { engagementOf, lineActive } from '../trenches';
import { jumpBoost, leadQuality } from './du_ball';

export type DuAiHow = 'pick' | 'swat';

/** One engine-run defender's call on one throw. */
export interface DuAiCall {
  /** The throw it is for (its launch time). */
  launchMs: number;
  /** How long before the ball gets there he means to go, ms. */
  leadMs: number;
  /** When he chose (absent: not yet), and what: a jump, or `null` = he plays it as always. */
  atMs?: number;
  how?: DuAiHow | null;
}
export type DuAiCalls = Readonly<Record<string, DuAiCall>>;

export const duAiOn = (config: ResolvedConfig): boolean => config.next.du.enabled && config.next.du.ai.enabled && config.resolution.winner !== 'nearest';

/** How long before the ball he goes up: the ideal moment, off by his own error on this throw (a side draw: no roll). */
export function duAiLeadMs(d: Stone, rng: number, config: ResolvedConfig): number {
  const T = config.next.du.ai.timing;
  const err = Math.max(T.minErrMs, T.errMs * (1 - T.perAwareness * ratingDelta(d, 'awareness', config.ratings)));
  return config.defender.playBall.idealMs + (2 * sideDraw(rng, d.id, 'ballPlay') - 1) * err;
}

/** What each way of playing this ball is worth to him now, in expected points to the defense against the catch (`DECISIONS.ballPlay` order). */
export function duAiValues(state: PlayState, me: Stone, config: ResolvedConfig): number[] {
  const A = config.next.du.ai, ball = state.ball;
  if (ball.status !== 'inFlight') return DECISIONS.ballPlay.map(() => 0);
  const leadMs = ball.arriveMs - state.timeMs, dt = Math.max(0, leadMs) / 1000;
  // Everyone where he will be when it comes down, as they are running now.
  const then: PlayState = { ...state, disks: state.disks.map((d) => ({ ...d, pos: { x: d.pos.x + d.vel.x * dt, y: d.pos.y + d.vel.y * dt } })) };
  const thrower = passerOf(state)?.id ?? null;
  const others = duAiBoosts(state, config).filter((b) => b.id !== me.id);
  // On fourth down an incompletion already hands the ball over.
  const pick = state.situation.down >= 4 ? A.value.breakup : A.value.pick;
  return DECISIONS.ballPlay.map((how) => {
    const mine: ContestBoost | null = how === 'play' ? null : jumpBoost(me, how, leadMs, config);
    const flight: Flight = { from: ball.from, style: ball.style, boosts: mine ? [...others, mine] : others };
    const men = contestantsAt(then, ball.to, config, thrower, flight);
    const { probabilities } = contestOdds(men, config);
    let me_ = 0, offense = 0;
    men.forEach((c, i) => { if (c.id === me.id) me_ = probabilities[i] ?? 0; else if (c.side === 'offense') offense += probabilities[i] ?? 0; });
    const holds = mine?.interceptChance ?? config.resolution.interceptChance;
    const beaten = how === 'play' ? 0 : (config.next.du.jump[how].beatenStunMs / 1000) * A.value.beatenPerS;
    // He wins it (a pick or a breakup), someone else or the ground does (a breakup), or it is caught (and he is on the ground).
    return me_ * (holds * pick + (1 - holds) * A.value.breakup) + (1 - me_ - offense) * A.value.breakup - offense * beaten;
  });
}

/** The edges of the engine-run men who went up for the ball in the air now. */
export function duAiBoosts(state: PlayState, config: ResolvedConfig): ContestBoost[] {
  const ball = state.ball, calls = state.duAi;
  if (!calls || ball.status !== 'inFlight') return [];
  const out: ContestBoost[] = [];
  for (const id of Object.keys(calls).sort()) {
    const c = calls[id]!, d = diskOf(state.disks, id);
    if (d && c.how && c.atMs !== undefined && c.launchMs === ball.launchMs) out.push(jumpBoost(d, c.how, ball.arriveMs - c.atMs, config));
  }
  return out;
}

/** One tick with a pass in the air, before it can arrive: each free engine-run defender near where it comes down chooses, once, at his moment. */
export function duAiTick(state: PlayState, config: ResolvedConfig): PlayState {
  const ball = state.ball;
  if (!duAiOn(config) || state.phase !== 'live' || ball.status !== 'inFlight' || ball.lateral !== null || ball.tip) return state;
  const A = config.next.du.ai, now = state.timeMs, leadMs = ball.arriveMs - now;
  let s = state;
  for (const d of state.disks) {
    if (d.side !== 'defense' || d.dormant || d.id === state.human?.id || d.block || (d.stunUntilMs !== null && d.stunUntilMs > now)) continue;
    if (lineActive(state) && engagementOf(state.line, d.id) !== undefined) continue;
    // The person's own range (`duBallMoves`).
    if (distance(d.pos, ball.to) > config.defender.playBall.rangeYds) continue;
    let call = s.duAi?.[d.id];
    if (call?.launchMs !== ball.launchMs) call = { launchMs: ball.launchMs, leadMs: duAiLeadMs(d, state.rng, config) };
    else if (call.atMs !== undefined) continue;
    if (leadMs > call.leadMs) {
      if (s.duAi?.[d.id] !== call) s = { ...s, duAi: { ...s.duAi, [d.id]: call } };
      continue;
    }
    const values = duAiValues(s, d, config);
    let option = 0;
    for (let i = 1; i < values.length; i++) if (values[i]! > values[option]! && values[i]! >= values[0]! + A.minEdge) option = i;
    const how = option === 0 ? null : (DECISIONS.ballPlay[option] as DuAiHow);
    s = noteDecision({ ...s, duAi: { ...s.duAi, [d.id]: { ...call, atMs: now, how } } }, [d.id, 'ballPlay', option]);
    // The same event a person's jump writes down: who, how well timed, and which.
    if (how) s = { ...s, events: [...s.events, { type: 'jump', defenderId: d.id, timeMs: now, quality: leadQuality(leadMs, config) ?? 0, how }] };
  }
  return s;
}

/** The ball has come down: a man who went up and was beaten to it is out of the play for a moment, as a person's is. `before`: the tick's state with it in the air. */
export function duAiCatchTick(before: PlayState, after: PlayState, config: ResolvedConfig): PlayState {
  const calls = before.duAi, ball = before.ball;
  if (!calls || !after.duAi || ball.status !== 'inFlight' || (after.ball.status === 'inFlight' && after.ball.launchMs === ball.launchMs)) return after;
  const { duAi: _done, ...rest } = after;
  void _done;
  if (rest.phase !== 'live' || rest.ball.status !== 'held') return rest;
  const J = config.next.du.jump;
  return { ...rest, disks: rest.disks.map((d) => { const c = calls[d.id]; return c?.how && c.launchMs === ball.launchMs ? { ...d, stunUntilMs: rest.timeMs + J[c.how].beatenStunMs } : d; }) };
}
