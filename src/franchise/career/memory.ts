/**
 * A player's memory in plain words: each stored moment (a fact the sim produced) becomes one sentence. Phrasing
 * varies by the franchise seed, the player and the moment's place in his story, so two careers read differently,
 * but the same save always reads the same. Nothing is added beyond the facts.
 */
import { fullName } from '../player';
import { deriveSeed } from '../seeds';
import type { FranchiseState, PlayerId, TeamId } from '../types';
import { playerCareer, type Moment } from './record';
import type { StatKey } from './stats';

type Vars = Record<string, string>;

/** Phrase templates per moment kind; `{name}` slots are filled from the moment's facts. */
export const PHRASES: Record<string, readonly string[]> = {
  debut: ['Played his first game, against {vs}.', 'First game in the league, against {vs}.', 'Made his debut against {vs}.'],
  tdFirst: ['First career touchdown, a {yd}-yard {how}{bt}.', 'Scored for the first time, a {yd}-yard {how} against {vs}{bt}.', 'Found the end zone for the first time: a {yd}-yard {how}{bt}.'],
  td: ['A {yd}-yard touchdown {how} against {vs}{bt}.', 'Scored from {yd} yards out against {vs}, on a {how}{bt}.'],
  throwFirst: ['First career touchdown pass, {yd} yards to {to}.', 'Threw his first touchdown against {vs}, {yd} yards to {to}.'],
  throw: ['A {yd}-yard touchdown pass to {to} against {vs}.', 'Hit {to} for a {yd}-yard score against {vs}.'],
  big: ['{stat} against {vs}, a career best.', '{stat} against {vs}, his best game yet.'],
  moved: ['Moved from {from} to {to}.', 'Switched from {from} to {to}.', 'Started playing {to} after his time at {from}.'],
  starter: ['Named the starter at {pos}.', 'Took over as the starting {pos}.', 'Won the starting job at {pos}.'],
  up: ['Moved up to No. {d} at {pos}.', 'Climbed to No. {d} on the depth chart at {pos}.'],
  benched: ['Lost the starting job at {pos}.', 'Moved off the top of the depth chart at {pos}.'],
  traded: ['Traded from {from} to {to} for {for}.', 'Dealt by {from} to {to} for {for}.'],
  released: ['Released by {from}.', 'Cut by {from}.'],
  learned: ['Learned {pos}: now a {ovr}.', 'Finished learning {pos}, a {ovr} there now.'],
  hurt: ['Left the game against {vs} with a {what}; out {out}.', 'Hurt against {vs} in week {wk}: a {what}, out {out}.'],
  hurtSeason: ['A {what} against {vs} in week {wk} ended his season.', 'Lost for the season to a {what} against {vs}.'],
  back: ['Back from his {what} after missing {n}.', 'Returned from a {what}; missed {n}.'],
  mark: ['Reached {n} career {units} against {vs}.', 'Passed {n} career {units} against {vs}.'],
  long: ['A career-long {n}-yard {play} against {vs}.', 'Went {n} yards on a {play} against {vs}, the longest of his career.'],
};

/** A stat counted in milestones, as one and as many: "rushing yard", "rushing yards". */
export const STAT_UNITS: Partial<Record<StatKey, readonly [string, string]>> = {
  py: ['passing yard', 'passing yards'], ry: ['rushing yard', 'rushing yards'], cy: ['receiving yard', 'receiving yards'],
  pt: ['touchdown pass', 'touchdown passes'], rt: ['rushing touchdown', 'rushing touchdowns'], ct: ['receiving touchdown', 'receiving touchdowns'],
  sk: ['sack', 'sacks'], tk: ['tackle', 'tackles'], ik: ['interception', 'interceptions'], pa: ['pass', 'passes'], ra: ['carry', 'carries'], rc: ['catch', 'catches'],
};

/** A whole number with thousands commas, the same on every device: 1000 → "1,000". */
export function withCommas(n: number): string {
  const s = String(Math.abs(Math.round(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return n < 0 ? `-${s}` : s;
}

/** An injury id in words: `torn_ACL` → "torn ACL". */
export const injuryWords = (kind: string): string => kind.replace(/_/g, ' ');
const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

const STAT_WORDS: Partial<Record<StatKey, (n: number) => string>> = {
  py: (n) => `Threw for ${n} yards`, ry: (n) => `Ran for ${n} yards`, cy: (n) => `${n} receiving yards`,
  tk: (n) => `${n} tackles`, sk: (n) => `${count(n)} sacks`, ik: (n) => `${count(n)} interceptions`, bt: (n) => `Broke ${count(n, false)} tackles`,
};

const NUMBERS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
function count(n: number, capital = true): string {
  const w = NUMBERS[n] ?? String(n);
  return capital ? w.charAt(0).toUpperCase() + w.slice(1) : w;
}
const list = (xs: readonly string[]): string => (xs.length <= 1 ? xs[0] ?? 'nothing' : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

function fill(template: string, v: Vars): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => v[k] ?? '');
}

/** The sentence for one moment. The phrasing is picked by the franchise seed, the player and the moment itself, so it never shifts. */
export function sentenceOf(state: FranchiseState, playerId: PlayerId, m: Moment): string {
  const city = (id: TeamId): string => state.league.teams.find((t) => t.id === id)?.city ?? id;
  const v: Vars = {};
  let kind: string = m.k;
  switch (m.k) {
    case 'debut': v['vs'] = city(m.vs); break;
    case 'td': {
      v['vs'] = city(m.vs); v['yd'] = String(m.yd); v['how'] = m.how === 'run' ? 'run' : 'catch';
      v['bt'] = m.bt > 0 ? ` that broke ${count(m.bt, false)} tackle${m.bt === 1 ? '' : 's'}` : '';
      const to = m.to ? state.players[m.to] : undefined;
      v['to'] = to ? fullName(to) : 'a teammate';
      kind = m.how === 'throw' ? (m.first ? 'throwFirst' : 'throw') : m.first ? 'tdFirst' : 'td';
      break;
    }
    case 'big': v['vs'] = city(m.vs); v['stat'] = STAT_WORDS[m.st]?.(m.n) ?? `${m.n} ${m.st}`; break;
    case 'moved': v['from'] = m.from; v['to'] = m.to; break;
    case 'starter': case 'benched': v['pos'] = m.pos; break;
    case 'up': v['pos'] = m.pos; v['d'] = String(m.d); break;
    case 'traded': v['from'] = city(m.from); v['to'] = city(m.to); v['for'] = list(m.for); break;
    case 'released': v['from'] = city(m.from); break;
    case 'learned': v['pos'] = m.pos; v['ovr'] = String(m.ovr); break;
    case 'hurt': v['vs'] = city(m.vs); v['wk'] = String(m.wk); v['what'] = injuryWords(m.what); v['out'] = plural(m.out, 'week'); if (m.se) kind = 'hurtSeason'; break;
    case 'back': v['what'] = injuryWords(m.what); v['n'] = plural(m.n, 'game'); break;
    case 'mile':
      v['vs'] = city(m.vs); v['n'] = withCommas(m.n); v['units'] = STAT_UNITS[m.st]?.[1] ?? m.st; v['play'] = m.st === 'cy' ? 'catch' : 'run';
      kind = m.lg ? 'long' : 'mark';
      break;
  }
  const options = PHRASES[kind] ?? ['{kind}'];
  return fill(options[deriveSeed(state.seed, 'memory', playerId, JSON.stringify(m)) % options.length]!, v);
}

export interface MemoryLine { year: number; text: string }

/** His memory, oldest first, in words. */
export function memoryOf(state: FranchiseState, playerId: PlayerId): MemoryLine[] {
  return playerCareer(state, playerId).m.map((m) => ({ year: m.y, text: sentenceOf(state, playerId, m) }));
}

/** His latest moment in words, or null. */
export function latestMoment(state: FranchiseState, playerId: PlayerId): MemoryLine | null {
  const m = memoryOf(state, playerId);
  return m[m.length - 1] ?? null;
}

