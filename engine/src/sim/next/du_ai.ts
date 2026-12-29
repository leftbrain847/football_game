/**
 * Engine-run defenders play the ball as a person can (`config.next.du.ai`; docs/decisions/ai_defender_moves.md): go up
 * for the pick, swat it down, or play it as they always did. One physics: the jump is the person's own (`jumpBoost`,
 * `leadQuality` in `du_ball.ts`; the beaten man's time on the ground is `next.du.jump`'s). This file only chooses.
 *
 * The choice is by what each way is worth to the defense in expected points: the contest's own odds with his jump in
 * it, times the game's own expected points after each ending (`duAiStakes`). No table of outcomes of its own. No play roll is spent choosing (his timing is a side draw), so a
 * throw nobody goes up for plays exactly as with the switch off. Never the person's man. Pure.
 */
import type { ResolvedConfig } from '../../config/game';
import { DECISIONS } from '../../config/learning';
import { distance } from '../../math/vec';
import { expectedPoints } from '../../policies/epaLookup';
import { timingSdMs } from '../aiMoves';
import { contestantsAt, contestOdds, type ContestBoost, type Flight } from '../contest';
import { noteDecision, sideDraw } from '../learning';
import { diskOf, passerOf, type PlayState, type Stone } from '../state';
import { engagementOf, lineActive } from '../trenches';
import { catchEdge, catchPlan } from './ct_catch';
import { jumpBoost, leadQuality } from './du_ball';
import { starContest } from './st_stars';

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

/**
 * How long before the ball he goes up: the ideal moment, missed by the timing error every engine-run player has
 * (`moves.ai.timing`, the carrier's own: a normal error that shrinks with `awareness`). Side draws: no roll.
 */
export function duAiLeadMs(d: Stone, rng: number, config: ResolvedConfig): number {
  // A normal error from three uniforms (sd of their sum is 1/2), as `aiMoves.ts` draws it.
  const z = (sideDraw(rng, `${d.id}|a`, 'ballPlay') + sideDraw(rng, `${d.id}|b`, 'ballPlay') + sideDraw(rng, `${d.id}|c`, 'ballPlay') - 1.5) * 2;
  return config.defender.playBall.idealMs + config.moves.ai.timing.biasMs + z * timingSdMs(d, config);
}

/**
 * What each ending of this throw is worth to the defense, in expected points: the offense's expected points after it,
 * negated, from the table the passer values his throw with (`qb.epa`, the one the league's EPA is shrunk toward).
 * `caught`: down where it lands (what he runs for after is `ai.beatenEpa`'s business; `scores`: in the end zone, where
 * nothing comes after). `incomplete`: the next down at the same spot, or the ball over on downs. `picked`: the
 * defense's ball where it lands (the touchback's spot in its end zone). On a try (`situation.tryPoints`) there is no
 * next snap: a catch in the end zone is the try's points, anything else nothing.
 */
export const duAiStakes = (state: PlayState, config: ResolvedConfig): DuAiStakes =>
  stakesAt(state, state.ball.status === 'inFlight' ? state.ball.to.y : state.losY, config);

export interface DuAiStakes { caught: number; incomplete: number; picked: number; scores: boolean }

/** `duAiStakes` for a ball that would come down at `toY`. */
export function stakesAt(state: PlayState, toY: number, config: ResolvedConfig): DuAiStakes {
  const { down, distance: dist, yardsToGoal, tryPoints } = state.situation;
  const T = config.qb.epa, len = config.sport.field.lengthYds, S = config.sport.series;
  const gain = toY - state.losY;
  const at = yardsToGoal - gain, scores = at <= 0;
  if (tryPoints !== undefined) return { caught: scores ? -tryPoints : 0, incomplete: 0, picked: 0, scores };
  const ep = (d: number, togo: number, ytg: number): number => expectedPoints(T, d, togo, ytg);
  /** The defense's ball, `own` yards from the goal it attacks. */
  const theirs = (own: number): number => ep(1, Math.min(S.yardsForFirstDown, own), own);
  const last = down >= S.downsPerSeries;
  const first = gain >= dist;
  const caught = scores ? (config.sport.scoring[config.sport.outcomeMapping.receiverWinsInGoal] ?? 0)
    : first ? ep(1, Math.min(S.yardsForFirstDown, at), at) : last ? -theirs(len - at) : ep(down + 1, dist - gain, at);
  const incomplete = last ? -theirs(len - yardsToGoal) : ep(down + 1, dist, yardsToGoal);
  // As `turnover` in series/series.ts spots it: where it was caught, or the touchback's spot.
  const picked = -theirs(scores ? S.touchbackYardsToGoal : Math.min(len - at, len - 1));
  return { caught: -caught, incomplete: -incomplete, picked: -picked, scores };
}

/** What a way of playing the ball is worth to the defense: he wins it (`mine`; `holds`: he keeps it), the offense does, or nobody. */
export function playWorth(mine: number, offense: number, holds: number, how: DuAiHow | null, V: DuAiStakes, config: ResolvedConfig): number {
  // Nothing comes after a catch in the end zone: a man on the ground there gives up no more.
  const beaten = how === null || V.scores ? 0 : config.next.du.ai.beatenEpa[how];
  // He wins it (a pick or a breakup), someone else or the ground does (a breakup), or it is caught (and he is on the ground).
  return mine * (holds * V.picked + (1 - holds) * V.incomplete) + (1 - mine - offense) * V.incomplete + offense * (V.caught - beaten);
}

/**
 * What each way of playing this ball is worth to him now, in expected points to the defense (`DECISIONS.ballPlay`
 * order): the contest's own odds with his jump in it, times what each ending is worth (`duAiStakes`), less what a man
 * beaten in the air gives up while he is on the ground (`ai.beatenEpa`, measured).
 */
export function duAiValues(state: PlayState, me: Stone, config: ResolvedConfig): number[] {
  const ball = state.ball;
  if (ball.status !== 'inFlight') return DECISIONS.ballPlay.map(() => 0);
  const leadMs = ball.arriveMs - state.timeMs, dt = Math.max(0, leadMs) / 1000;
  // Everyone where he will be when it comes down, as they are running now.
  const then: PlayState = { ...state, disks: state.disks.map((d) => ({ ...d, pos: { x: d.pos.x + d.vel.x * dt, y: d.pos.y + d.vel.y * dt } })) };
  const thrower = passerOf(state)?.id ?? null;
  const others = duAiBoosts(state, config).filter((b) => b.id !== me.id);
  const V = duAiStakes(state, config);
  // The contest as it will be settled (`arriveBall`): how the receiver goes for it, where the passer put it, whose style tells.
  const plan = catchPlan(then, config), edge = plan ? catchEdge(then, plan, ball.to, config) : undefined;
  const seen: Flight = { from: ball.from, style: ball.style, jumpable: true, ...(edge ? { catchEdge: edge } : {}), ...(ball.place ? { place: ball.place } : {}) };
  return DECISIONS.ballPlay.map((how) => {
    const mine: ContestBoost | null = how === 'play' ? null : jumpBoost(me, how, leadMs, config);
    const flight: Flight = { ...seen, boosts: mine ? [...others, mine] : others };
    const near = contestantsAt(then, ball.to, config, thrower, flight);
    const men = config.next.st.enabled ? starContest(near, then, ball.from, ball.to, config) : near;
    const { probabilities } = contestOdds(men, config, edge?.ground);
    let me_ = 0, offense = 0;
    men.forEach((c, i) => { if (c.id === me.id) me_ = probabilities[i] ?? 0; else if (c.side === 'offense') offense += probabilities[i] ?? 0; });
    const holds = mine?.interceptChance ?? config.resolution.interceptChance;
    return playWorth(me_, offense, holds, how === 'play' ? null : how, V, config);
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
  const now = state.timeMs, leadMs = ball.arriveMs - now;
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
    // The best of them; level, he plays it as always.
    for (let i = 1; i < values.length; i++) if (values[i]! > values[option]!) option = i;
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
