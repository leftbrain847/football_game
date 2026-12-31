/**
 * Star styles off the field (lane ST's rules, engine `config.next.st`): what each one does and how to beat it, in words
 * whose numbers are the engine's own, and which style a man has. On the field at most `maxPerSide` men a side play one,
 * the ones furthest over their mark, so "has" is worked out as a snap would: from the team's lineups. Pure.
 */
import { STAR_STYLES, type NextStConfig, type StarStyle } from '../../../engine/src/config/next/st';
import { pickStars, starScore } from '../../../engine/src/sim/next/st_stars';
import type { Stone } from '../../../engine/src/sim/state';
import { DECISIONS, DEFAULT_GAME_CONFIG, NEXT_ALL_ON, resolveConfig, type ResolvedConfig } from '../../../engine/src';
import { CHART_SLOTS, fitAt, lineupOf, PACKAGE_IDS, PACKAGES, POSITION_SPECS, POSITIONS, ratingMapOf, repsOf, teamOfPlayer, type FranchiseState, type LineupPlayer, type PlayerId, type Position } from '../../franchise';
import { draftKnowledge } from '../../franchise/draft';
import { leagueOf } from '../../league/saved';
import { withChartInForce } from '../../league/store/charts';
import { STAR_WORDS } from './st';

export { STAR_STYLES, type StarStyle };

const pct = (share: number): string => `${Math.round(share * 100)}%`;
const secs = (ms: number): string => `${ms / 1000} second${ms === 1000 ? '' : 's'}`;

export interface StarText { name: string; /** Who can play it. */ who: string; /** What it does, one line. */ rule: string; beat: string }

/** Every style in words, from the settings the engine plays them with. */
export function starTexts(all: Pick<ResolvedConfig, 'next' | 'moves'> = DEFAULT_GAME_CONFIG as ResolvedConfig): Record<StarStyle, StarText> {
  const c = all.next.st;
  // The next move is never ready before the last is over, so the wait he is left with is the longer of the two.
  const kinds = DECISIONS.moveWon.map((k) => all.moves.moves[k]), wait = kinds.reduce((a, m) => a + Math.min(1, Math.max(m.durationMs / m.cooldownMs, c.shifty.cooldownFactor)), 0) / kinds.length;
  const who = (s: StarStyle): string => POSITIONS.filter((p) => { const r = POSITION_SPECS[p].engineRole; return r !== null && c.styles[s].roles.includes(r); }).join(', ');
  const say = (s: StarStyle, rule: string, beat: string): StarText => ({ name: STAR_WORDS[s].name, who: who(s), rule, beat });
  return {
    power: say('power', 'Once he is rolling, one tackler alone can’t bring him down. He runs through the first who tries, once a play.', `Put a second man within ${c.power.helpYds} yards, hit him before he gets going, or dive at his legs.`),
    burner: say('burner', `At full speed and headed upfield, he runs ${pct(c.burner.gear - 1)} faster still.`, 'Make him turn, get in his way, or keep a man deep.'),
    shifty: say('shifty', `After a move that beats his man, his next one is ready in about ${10 * Math.round(10 * wait)}% of the usual time.`, `Close in with two: a second man within ${c.shifty.helpYds} yards takes it away.`),
    possession: say('possession', 'Wins more contested catches, with a defender right on him.', 'Get a man under him, between him and the passer.'),
    hammer: say('hammer', 'When he hits a runner square and at speed, the runner stops there. Even a power back can’t run through him.', `Make him miss: he is out of the play ${pct(c.hammer.missStunFactor - 1)} longer.`),
    ballHawk: say('ballHawk', `On a throw in the air ${secs(c.ballHawk.airMs)} or more, he wins the ball more often and holds on to at least ${pct(c.ballHawk.interceptChance)} of those he wins.`, `Throw quick and hard, there in under ${secs(c.ballHawk.airMs)}.`),
    closer: say('closer', `Left one on one, after ${c.closer.afterS} seconds he gets off his block ${pct(c.closer.shedFactor - 1)} more often. Throws with him close miss by more.`, 'Double him, throw early, or run at him.'),
  };
}

/** The settings this league's games are played with, its own rules on top. */
export function starConfig(state: FranchiseState): ResolvedConfig {
  const rules = leagueOf(state)?.rules ?? NONE;
  let c = configs.get(rules);
  if (!c) configs.set(rules, (c = resolveConfig(DEFAULT_GAME_CONFIG, NEXT_ALL_ON, rules)));
  return c;
}
const NONE = {};
const configs = new WeakMap<object, ResolvedConfig>();

type Man = Pick<Stone, 'id' | 'side' | 'role' | 'ratings' | 'body'>;
function manAt(l: LineupPlayer, pos: Position): Man | null {
  const role = POSITION_SPECS[pos].engineRole, side = POSITION_SPECS[pos].side;
  return role && side !== 'special' ? { id: l.id, side, role, ratings: l.ratings, body: l.body } as Man : null;
}

/** The stars a team lines up with: a man in any of its offense or defense packages, by the style he has in most of them. */
export function starsOf(state: FranchiseState, teamId: string): Record<PlayerId, StarStyle> {
  let of = kept.get(state);
  if (!of) kept.set(state, (of = new Map()));
  let r = of.get(teamId);
  if (!r) of.set(teamId, (r = findStars(state, teamId)));
  return r;
}

/** Worked out once a state: stepping through a roster's cards asks for the same team each time. */
const kept = new WeakMap<FranchiseState, Map<string, Record<PlayerId, StarStyle>>>();

/** By the chart his team plays now: a staff may have changed it since the season began. */
function findStars(saved: FranchiseState, teamId: string): Record<PlayerId, StarStyle> {
  const state = withChartInForce(saved, teamId);
  const c = starConfig(state);
  if (!c.next.st.enabled) return {};
  const times: Record<PlayerId, Partial<Record<StarStyle, number>>> = {}, cache = new Map<string, LineupPlayer>();
  for (const pkg of PACKAGE_IDS) {
    if (PACKAGES[pkg].side === 'special') continue;
    const lineup = lineupOf(state, teamId, ratingMapOf(state), pkg, cache), men: Man[] = [];
    for (const slot of PACKAGES[pkg].slots) { const l = lineup.slots[slot][0], m = l && manAt(l, CHART_SLOTS[slot].position); if (m && !men.some((x) => x.id === m.id)) men.push(m); }
    for (const [id, style] of Object.entries(pickStars(men as Stone[], c))) { const t = (times[id] ??= {}); t[style] = (t[style] ?? 0) + 1; }
  }
  return Object.fromEntries(Object.entries(times).map(([id, t]) => [id, STAR_STYLES.reduce((a, b) => ((t[b] ?? 0) > (t[a] ?? 0) ? b : a))]));
}

/** Reads true ratings: a screen asks `starOnCard`. The style he is good enough for at his own position, by how far he is over its mark; null for none. */
export function styleFor(state: FranchiseState, id: PlayerId): StarStyle | null {
  const p = state.players[id], c = starConfig(state);
  if (!p || !c.next.st.enabled) return null;
  const f = fitAt(p, p.position, { reps: repsOf(state, id), map: ratingMapOf(state) });
  const m = manAt({ ...p, ratings: f.engine, overall: f.overall, body: { heightIn: p.heightIn, weightLb: p.weightLb } }, p.position);
  if (!m) return null;
  let best: StarStyle | null = null, over = 0;
  for (const s of STAR_STYLES) {
    const score = starScore(m, c.next.st.styles[s], c), by = score === null ? -1 : score - c.next.st.styles[s].from;
    if (by >= 0 && (best === null || by > over)) { best = s; over = by; }
  }
  return best;
}

export interface StarOnCard { style: StarStyle; /** He lines up as one of his team's stars; false: good enough, but he doesn't now (hurt, on the bench, no team, or others are ahead of him). */ plays: boolean }

/** His star style as the card shows it, or null. Always null for a prospect in the draft: it is read off his true ratings, which are still hidden. */
export function starOnCard(state: FranchiseState, id: PlayerId): StarOnCard | null {
  const p = state.players[id];
  if (!p || draftKnowledge(state)?.(p)) return null;
  const team = teamOfPlayer(state, id), plays = team && state.depthCharts[team] ? starsOf(state, team)[id] : undefined;
  if (plays) return { style: plays, plays: true };
  const style = styleFor(state, id);
  return style ? { style, plays: false } : null;
}
