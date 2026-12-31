/**
 * A coach in words (docs/decisions/hidden_parts.md, "Your coach has a personality"): each leaning of a staff's style, a
 * short name for it and what it does, sized by the settings the league plays by. Every number is his own (`Style`);
 * nothing here changes one. Pure.
 */
import { NORMAL_RATES, type AdaptRates } from './speed';
import type { FranchiseState, TeamId } from '../../franchise/types';
import { DEFAULT_ALMANAC_CONFIG, schemeName, STYLE_WORDS } from '../almanac';
import { leagueOf } from '../saved';
import { DEFAULT_ADAPT_CONFIG, leagueStyle } from './learn';
import { DEFAULT_CALLER_CONFIG, type Style } from './staff';

export type CoachTraitId = 'runLean' | 'trust' | 'curiosity' | 'copycat' | 'scheme' | 'mutation' | 'risk' | 'drift' | 'explore';
export interface CoachTrait { id: CoachTraitId; label: string; word: string; says: string }

/** The coach of a team as he is now: the saved league's, or the one a new league will give it. Null in a league without staffs. */
export function coachOf(state: FranchiseState, team: TeamId): Style | null {
  const l = leagueOf(state);
  return l ? l.adapt?.staffs[team]?.style ?? null : leagueStyle(state.seed, team);
}

const A = DEFAULT_ADAPT_CONFIG;
/** New plays he practices in an offseason, and in one after a rule change (as `adaptOffseason` counts them). */
export const ideasOf = (s: Pick<Style, 'curiosity'>, changed = false): number => Math.min(A.invent.maxTried, Math.round(A.invent.maxIdeas * s.curiosity * (changed ? A.invent.ruleChangeBoost : 1)));
/** How far he moves the run share before film speaks, in calls of 100 (held to the caller's cap). */
export const runLeanOf = (s: Pick<Style, 'runLean'>): number => 100 * Math.max(-DEFAULT_CALLER_CONFIG.runLeanCap, Math.min(DEFAULT_CALLER_CONFIG.runLeanCap, s.runLean));

/** A side the league has switched off (./speed.ts). */
const STILL = { offense: 'Offenses don’t adapt in this league', defense: 'Defenses don’t adapt in this league' };

const tier = (v: number, [lo, hi]: readonly [number, number]): 0 | 1 | 2 => (v < lo ? 0 : v > hi ? 2 : 1);
const x = (v: number): string => `${Math.round(v * 100) / 100}`;
const times = (v: number, more: string, less: string, same: string): string => (v > 1.005 ? more : v < 0.995 ? less : same);

/** Everything about a coach a person can set or meet, in the order it matters, at the speed the league's two sides adapt (`rates`, ./speed.ts). `all`: the four leanings nobody has until the coach dials give them one, too. */
export function coachTraits(s: Style, all = false, rates: AdaptRates = NORMAL_RATES): CoachTrait[] {
  const { offense: ro, defense: rd } = rates;
  const cut = DEFAULT_ALMANAC_CONFIG.style, lean = Math.round(runLeanOf(s)), n = ideasOf({ curiosity: s.curiosity * ro }), n2 = ideasOf({ curiosity: s.curiosity * ro }, true), copycat = s.copycat * ro, copy = Math.round(100 * Math.min(1, copycat)), copies = copycat > 1 ? Math.round(A.copy.max * copycat) : A.copy.max;
  const near = (v = 1): number => (Math.abs(v - 1) < 0.005 ? 1 : v), mutation = near(s.mutation), risk = near(s.risk), drift = near(s.drift), explore = near(s.explore);
  const out: (CoachTrait & { extra?: boolean })[] = [
    { id: 'runLean', label: 'Run or pass', word: STYLE_WORDS.runLean[tier(s.runLean, cut.runLean)], says: lean ? `Calls ${Math.abs(lean)} ${lean > 0 ? 'more' : 'fewer'} run${Math.abs(lean) === 1 ? '' : 's'} in 100 than the usual coach, until film says otherwise.` : 'Runs as often as the usual coach, until film says otherwise.' },
    { id: 'trust', label: 'Trust in film', word: STYLE_WORDS.trust[tier(s.trust, cut.trust)], says: `What worked on film moves his calls ${x(s.trust)} times as hard as standard.` },
    { id: 'curiosity', label: 'New plays', word: STYLE_WORDS.curiosity[tier(s.curiosity, cut.curiosity)], says: n2 ? `Tries ${n || 'no'} new play${n === 1 ? '' : 's'} an offseason, ${n2} after a rule change.${n ? ' Most don’t make it.' : ''}` : ro ? 'Never tries a new play.' : `${STILL.offense}, so he draws up nothing new.` },
    { id: 'copycat', label: 'Copying', word: STYLE_WORDS.copycat[tier(s.copycat, cut.copycat)], says: ro ? `Takes up another team’s play that works ${copy}% of the time he sees one that suits his team, at most ${copies} an offseason.` : `${STILL.offense}, so he copies nothing.` },
    ...(s.scheme ? [{ id: 'scheme' as const, label: 'Defense', word: schemeName(s.scheme), says: rd ? `The defense he leans to. Every offseason he moves${rd < 1 ? ' a little' : ''} toward what held up.` : `The defense he leans to. ${STILL.defense}, so it stays.` }] : []),
    { id: 'risk', label: 'Fourth down', word: times(risk, 'Bold', 'Careful', 'By the chart'), says: risk === 1 ? 'Goes for it when the standard chart does, until film says otherwise.' : `Goes for it from ${x(risk)} times the standard distance, until film says otherwise.`, extra: risk === 1 },
    { id: 'mutation', label: 'Size of his ideas', word: times(mutation, 'Big changes', 'Small changes', 'Standard'), says: mutation === 1 ? 'His new plays change as much as anyone’s.' : `His new plays change ${x(mutation)} times as much as standard.`, extra: mutation === 1 },
    { id: 'drift', label: 'Defense drift', word: times(drift, 'Restless', 'Settled', 'Standard'), says: !rd ? `${STILL.defense}, so his stays where it is.` : drift === 1 ? 'His defense wanders as far as anyone’s each offseason.' : `His defense wanders ${x(drift)} times as far as standard each offseason.`, extra: drift === 1 },
    { id: 'explore', label: 'Habit', word: times(explore, 'Creature of habit', 'Goes by the film', 'Standard'), says: `${x(Math.min(100, 100 * DEFAULT_CALLER_CONFIG.adaptive.explore * explore))} calls in 100 go by the usual odds, whatever film says.`, extra: explore === 1 },
  ];
  // Offenses that don't adapt have no ideas to size, and film moves nothing.
  return out.filter((t) => (all || !t.extra) && (ro || t.id !== 'mutation')).map(({ extra: _e, ...t }) => (ro ? t : { ...t, says: t.says.replace(', until film says otherwise', '') }));
}
