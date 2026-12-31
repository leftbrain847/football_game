/**
 * The writer's words: every phrase that can be printed, and the slots facts fill in them. Nothing here decides what is
 * worth saying (column.ts does); this only says it. The facts and their data: docs/decisions/writer_facts.md.
 *
 * The voice: dry, warm, exact. Past tense or no verb. No exclamation marks, no quotes from people, no feelings, crowds
 * or causes, because the league doesn't count those. A phrase says only what its slots carry; a word that claims more
 * ("plenty", "only", "again") stands behind a `when` that checks it. test/league/writer/words.test.ts reads finished
 * columns back and works every claim out again from the facts.
 *
 * Slots: `{vs}` is filled as it is; `{n#yard}` is a count and its noun ("three yards", "one yard"). Counts to ten are
 * words, scores and records are figures. A phrase whose slot has nothing in it is passed over, so a missing number
 * never needs a check of its own.
 */
import { ordinalWords } from '../../franchise/career/milestones';
import { injuryWords, STAT_UNITS, withCommas } from '../../franchise/career/memory';
import type { StatKey } from '../../franchise/career/stats';
import type { Fact } from './types';

/** What a `when` may look at: the fact's own data, and the values worked out from it (`slotsOf`). */
export type Raw = Readonly<Record<string, string | number | boolean | undefined>>;

/**
 * Where a phrase goes. `headline`: over the column. `item`: the first sentence on a subject, naming it. `also`: a second
 * fact about the same man ("He …") or the same game, right after it. `past`: how he came, said later on.
 */
export type Place = 'headline' | 'item' | 'also' | 'past';

export interface Phrase {
  id: string;
  /** The kind of fact it is for; `story.…` and `take.…` for a story's and an opinion's. */
  on: string;
  at: Place;
  text: string;
  /** What must be true for its words to be true. */
  when?: (r: Raw) => boolean;
  /** Joins two things one fact holds: as good as a pair (pairs.ts). */
  join?: boolean;
  /** The point it makes, when that is worth making about a man only now and then (`ColumnConfig.told`). */
  point?: string;
  /** A shape a reader remembers: it comes back only after this many columns, not the usual `gap`. */
  rest?: number;
  /** Nothing may follow it in its item: it isn't about this week's game, so "It ended a run" would point at the wrong thing. */
  alone?: boolean;
}

export interface Slots { raw: Raw; text(key: string): string | null }

const SMALL = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
/** Counts to ten in words, then figures. */
export const count = (n: number): string => (Number.isInteger(n) && n >= 0 && n <= 10 ? SMALL[n]! : withCommas(n));
const PLURALS: Readonly<Record<string, string>> = { carry: 'carries', loss: 'losses', catch: 'catches', pass: 'passes', 'touchdown pass': 'touchdown passes', 'straight loss': 'straight losses' };
export const counted = (n: number, noun: string): string => `${count(n)} ${n === 1 ? noun : PLURALS[noun] ?? `${noun}s`}`;

/** Positions and chart slots as a beat writer says them. */
const POS: Readonly<Record<string, string>> = {
  QB: 'quarterback', RB: 'running back', WR: 'receiver', TE: 'tight end', OT: 'tackle', OG: 'guard', C: 'center',
  DE: 'defensive end', DT: 'defensive tackle', LB: 'linebacker', CB: 'corner', S: 'safety', K: 'kicker', P: 'punter',
  X: 'receiver', Z: 'receiver', H: 'receiver', Y: 'tight end', LT: 'left tackle', LG: 'left guard', RG: 'right guard', RT: 'right tackle',
  LE: 'defensive end', RE: 'defensive end', LDT: 'defensive tackle', RDT: 'defensive tackle', WLB: 'outside linebacker', SLB: 'outside linebacker', MLB: 'middle linebacker',
  CB1: 'corner', CB2: 'corner', NB: 'nickel corner', FS: 'free safety', SS: 'strong safety',
};

/** What a man did in a stat, as a verb phrase. */
const DID: Partial<Record<StatKey, (n: number) => string>> = {
  py: (n) => `threw for ${withCommas(n)} yards`, ry: (n) => `ran for ${withCommas(n)} yards`, cy: (n) => `caught passes for ${withCommas(n)} yards`,
  pt: (n) => `threw ${counted(n, 'touchdown pass')}`, rt: (n) => `ran for ${counted(n, 'touchdown')}`, ct: (n) => `caught ${counted(n, 'touchdown')}`,
  tk: (n) => `made ${counted(n, 'tackle')}`, sk: (n) => `had ${counted(n, 'sack')}`, ik: (n) => `had ${counted(n, 'interception')}`,
  rc: (n) => `caught ${counted(n, 'pass')}`, pi: (n) => `threw ${counted(n, 'interception')}`, bt: (n) => `broke ${counted(n, 'tackle')}`,
};
/** The rest of his day beside its main number: "ran for 369 yards and four touchdowns". Only what a fan would add. */
function dayOf(st: StatKey, r: Raw): string | null {
  const n = r['n'], did = num(n) ? DID[st]?.(n) : undefined, k = (key: StatKey): number => (num(r[key]) ? r[key] : 0);
  if (!did) return null;
  const tds = (key: StatKey): string => (k(key) > 0 ? ` and ${counted(k(key), 'touchdown')}` : '');
  switch (st) {
    case 'ry': return did + tds('rt');
    case 'cy': return (k('rc') > 0 ? `caught ${counted(k('rc'), 'pass')} for ${withCommas(n as number)} yards` : did) + tds('ct');
    case 'py': return did + tds('pt');
    case 'rt': return did + (k('ry') >= 50 ? ` and ${withCommas(k('ry'))} yards` : '');
    case 'ct': return did + (k('cy') >= 50 ? ` and had ${withCommas(k('cy'))} yards` : '');
    case 'pt': return did + (k('py') >= 100 ? ` and ${withCommas(k('py'))} yards` : '');
    case 'tk': return did + (k('sk') > 0 ? ` and had ${counted(k('sk'), 'sack')}` : '');
    default: return did;
  }
}
const UNITS: Partial<Record<StatKey, readonly [string, string]>> = { ...STAT_UNITS, pi: ['interception thrown', 'interceptions thrown'], bt: ['broken tackle', 'broken tackles'] };

export const units = (st: unknown, n: unknown): string | null => UNITS[st as StatKey]?.[n === 1 ? 0 : 1] ?? null;
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
/** Money a year, from thousands: "$4.2 million", "$850,000". */
export const money = (thousands: number): string => (thousands >= 1000 ? `$${(Math.round(thousands / 100) / 10).toFixed(1).replace(/\.0$/, '')} million` : `$${withCommas(thousands)},000`);
export const record = (w: unknown, l: unknown, t: unknown): string | undefined => (num(w) && num(l) ? `${w}–${l}${num(t) && t > 0 ? `–${t}` : ''}` : undefined);

export const lastOf = (full: string): string => full.trim().split(' ').slice(1).join(' ') || full.trim();

/** A name in full, and its last part: "Dale Okafor", "Okafor". */
export function nameOf(data: Raw): { full: string; last: string } | null {
  const full = data['name'];
  if (typeof full !== 'string' || !full.trim()) return null;
  return { full: full.trim(), last: lastOf(full) };
}

/** Everything a phrase about this fact may use. `city`: our team's. `full`: name him in full. `extra`: a story's or an opinion's own values. */
export function slotsOf(f: Fact | null, city: string, full: boolean, extra: Raw = {}): Slots {
  const raw: Record<string, string | number | boolean | undefined> = { ...(f?.data ?? {}), ...extra };
  const { us, them, w, l, t } = raw, year = f?.when.year;
  if (num(us) && num(them)) Object.assign(raw, { hi: Math.max(us, them), lo: Math.min(us, them), margin: Math.abs(us - them) });
  raw['rec'] = record(w, l, t);
  raw['theirs'] = record(raw['vw'], raw['vl'], raw['vt']);
  raw['prior'] = record(raw['pw'], raw['pl'], raw['pt']);
  if (num(f?.data['last'])) raw['lastN'] = f?.data['last'];
  if (num(raw['pick'])) raw['others'] = raw['pick'] - 1;
  if (num(raw['joined']) && year !== undefined) raw['since'] ??= year - raw['joined'];
  if (num(raw['starts']) && num(raw['of'])) raw['sat'] = raw['of'] - raw['starts'];
  if (num(raw['age']) && num(raw['years'])) raw['endAge'] = raw['age'] + raw['years'] - 1;
  if (num(raw['narrow'])) raw['narrowNth'] = ordinalWords(raw['narrow']);
  if (num(raw['times'])) raw['timesNth'] = ordinalWords(raw['times']);
  // The other man in it, by his last name. (`from` and `to` of a signing are teams, with their city beside them.)
  for (const [k, city] of [['from', 'fromName'], ['to', 'toName'], ['for', '']] as const) { const v = raw[k]; if (typeof v === 'string' && v.includes(' ') && !raw[city]) raw[`${k}Last`] = lastOf(v); }
  const who = nameOf(raw);
  raw['known'] = !!who;
  // Two men here share a last name: both names, every time.
  const short = who && (raw['shared'] === true ? who.full : who.last);

  const text = (key: string): string | null => {
    const [k, noun] = key.split('#') as [string, string | undefined], v = raw[k];
    if (noun !== undefined) return num(v) ? counted(v, noun) : null;
    switch (k) {
      case 'team': return city;
      case 'vs': return typeof raw['vsName'] === 'string' ? raw['vsName'] : null;
      case 'last': return short ?? null;
      case 'name': return who ? (full ? who.full : short) : null;
      case 'pos': case 'slot': return typeof v === 'string' ? POS[v] ?? null : null;
      case 'did': return num(raw['n']) ? DID[raw['st'] as StatKey]?.(raw['n']) ?? null : null;
      // A man's whole day, for a sentence; a headline keeps to the number (`did`).
      case 'day': return dayOf(raw['st'] as StatKey, raw);
      case 'units': return units(raw['st'], raw['n']);
      case 'what': return typeof v === 'string' ? injuryWords(v) : null;
      case 'apy': case 'dealApy': case 'askedApy': return num(v) ? money(v) : null;
      case 'round': case 'rank': case 'place': case 'seed': return num(v) ? ordinalWords(v) : null;
      case 'next': case 'us': case 'them': case 'hi': case 'lo': case 'pf': case 'pa': case 'pick': case 'metHi': case 'metLo': case 'bestBefore': case 'usual': case 'highUs': case 'highThem': case 'gHi': case 'gLo': return num(v) ? withCommas(v) : null;
      case 'joined': case 'year': case 'age': case 'endAge': case 'age_then': case 'by': case 'asked': case 'peak_year': case 'lineSince': case 'now': case 'metYear': case 'metWeek': case 'firstWeek': case 'hurtLast': case 'dryLast': case 'askYear': case 'bestYear': case 'dayYear': case 'lastStart': return num(v) ? String(v) : null;
      case 'was': return num(v) ? (f?.kind === 'first_place' ? ordinalWords(v) : String(v)) : null;
      case 'lyRank': case 'bestRank': case 'peak': return num(v) ? ordinalWords(v) : null;
      case 'yunits': return units(raw['yst'], raw['yards']);
      case 'fromPos': return typeof raw['from'] === 'string' ? POS[raw['from']] ?? null : null;
      case 'sumUnits': return units(raw['sumSt'], raw['sumN']);
      case 'beforeUnits': return units(raw['st'], raw['nBefore']);
      case 'statUnits': return units(raw['st'], 2);
      case 'prevUnits': return units(raw['st'], raw['prev']);
      case 'boughtUnits': return units(raw['boughtSt'], raw['bought']);
      case 'markUnits': return units(raw['markSt'], 2);
      case 'dayUnits': return units(raw['daySt'], raw['dayN']);
      case 'lyUnits': return units(raw['lySt'], raw['lyN']);
      case 'bestUnits': return units(raw['bestSt'], raw['bestN']);
      // The score as a clause: "a 26–23 win", "at Seattle".
      case 'resultLong': return num(us) && num(them) && us !== them ? (us > them ? `${city} beat ${raw['vsName']}, ${us}–${them}` : `${raw['vsName']} beat ${city}, ${them}–${us}`) : null;
      case 'resultWith': return num(us) && num(them) && us !== them ? `a ${raw['hi']}–${raw['lo']} ${us > them ? 'win over' : 'loss to'} ${raw['vsName']}` : null;
      case 'yearAgo': case 'atHome': case 'onRoad': return typeof v === 'string' ? v : null;
      case 'lowThem': return num(v) ? withCommas(v) : null;
      case 'result': return num(raw['gHi']) && num(raw['gLo']) && !raw['gTie'] && !raw['said'] ? `a ${raw['gHi']}–${raw['gLo']} ${raw['gWon'] ? 'win' : 'loss'}` : null;
      case 'at': return typeof raw['vsName'] === 'string' && typeof raw['home'] === 'boolean' ? `${raw['home'] ? 'against' : 'at'} ${raw['vsName']}` : null;
      case 'splitA': case 'splitB': case 'without': return typeof v === 'string' ? v : null;
      default: return num(v) ? count(v) : typeof v === 'string' && v ? v : null;
    }
  };
  return { raw, text };
}

// --- the phrases ----------------------------------------------------------------------------------------------------

/** A group of phrases for one kind that share a condition. New ones go on the end: a phrase's id is its place. */
export const say = (on: string, at: Place, group: string, texts: readonly string[], when?: Phrase['when']): Phrase[] =>
  texts.map((text, i) => ({ id: `${on}/${at}/${group}/${i}`, on, at, text, ...(when ? { when } : {}), ...(JOINS.has(group) ? { join: true } : {}), ...(POINTS[group] ? { point: POINTS[group] } : {}), ...(ALONE.has(`${on}/${group}`) ? { alone: true } : {}), ...(OWNING.has(on) && at !== 'headline' ? { rest: 0 } : LONG_RESTS.has(`${on}/${at}/${group}/${i}`) ? { rest: 120 } : RESTS.has(`${on}/${at}/${group}/${i}`) ? { rest: 60 } : {}) }));
/** Groups whose phrases put together two things that came in one fact: where he was picked and what he became, his age and his years. */
const JOINS = new Set(['late', 'late_starts', 'long', 'seasons', 'started', 'rookie', 'new', 'every', 'waited', 'up', 'prior', 'odd', 'unlucky', 'best', 'worst', 'win_good', 'loss_bad', 'over']);
/** The points made about a man now and then, by group. */
const POINTS: Readonly<Record<string, string>> = {
  late: 'came', late_starts: 'came', rookie: 'came', new: 'came', came: 'came', waited: 'came',
  paid: 'paid', paid_little: 'paid', high: 'high', high_them: 'high', met: 'met', paid_over: 'paid', stat: 'last_year', stat_over: 'last_year', again: 'hurt', started: 'first_start', times: 'times', times_all: 'times', times_none: 'times', times_nth: 'times',
  split_so_far: 'split', year_ago: 'year_ago', places: 'places', narrow: 'narrow', low: 'low', run_with: 'run_with', run_with_lost: 'run_with',
};
/** Dry the first time, a tic by the third: about two seasons apart, and more. */
const RESTS = new Set([
  'big_game/headline/lost/0', 'big_game/headline/huge/0', 'big_game/headline/best/0', 'big_game/headline/huge/1', 'big_game/headline/far/0', 'big_game/item/top/0', 'big_game/item/top_many/0', 'big_game/item/top_said/0', 'big_game/item/top_said/1', 'game/headline/met/0', 'game/item/win/3', 'game/headline/loss/1', 'champion/headline/any/2', 'player_season/item/paid_little/0', 
  'kept/item/stat/1', 'streak/also/loss/2', 'season/item/odd/0', 'injury/item/twice/0', 'drafted/item/late/1',
]);
/** Owning up to an opinion never goes unsaid because its words are worn; the least lately used go first all the same. */
const OWNING = new Set(['take.right', 'take.wrong', 'take.came']);
const LONG_RESTS = new Set(['player_season/item/up/1', 'player_season/item/every/0', 'big_game/item/usual/0', 'big_game/item/usual/1']);
const ALONE = new Set(['game/year_ago', 'game/places', 'game/narrow', 'game/low', 'game/run_with', 'game/run_with_lost', 'game/split_so_far', 'game/high', 'game/high_them', 'game/met_said', 'game/met_said_lost', 'game/met_turned', 'game/met_turned_lost']);

export type Is = (r: Raw) => boolean;
export const n = (r: Raw, k: string): number => (num(r[k]) ? r[k] : NaN);
export const yes = (k: string): Is => (r) => r[k] === true;
export const no = (k: string): Is => (r) => r[k] === false;
export const is = (k: string, ...vs: (string | number)[]): Is => (r) => vs.includes(r[k] as string);
export const from = (k: string, least: number): Is => (r) => n(r, k) >= least;
const upTo = (k: string, most: number): Is => (r) => n(r, k) <= most;
export const has = (k: string): Is => (r) => r[k] !== undefined;
export const not = (f: Is): Is => (r) => !f(r);
export const all = (...fs: Is[]): Is => (r) => fs.every((f) => f(r));

const tied: Is = yes('tie');
/** The day was in the number his position is known by: a back's most catches aren't "the most he has had". */
const MAIN_DAY: Readonly<Record<string, string>> = { QB: 'py', RB: 'ry', WR: 'cy', TE: 'cy' };
const mainDay: Is = (r) => (MAIN_DAY[String(r['pos'])] ?? r['st']) === r['st'];
/** A headline of two halves needs them under it (`under`: the item's words). */
const splitTold: Is = (r) => typeof r['under'] !== 'string' || r['under'].includes(String(r['splitA']));
const won = all(yes('won'), not(tied)), lost = all(no('won'), not(tied));
const inSeason = not(has('round')), inPlayoffs = has('round');
/** A field goal or less, and three touchdowns or more. */
const close = upTo('margin', 3), wide = from('margin', 21);

/** The score is already in this column (it rode on a man's line). */
const unsaid = not(yes('said'));

/** The record isn't last year's over again. */
const changed: Is = (r) => ['w', 'l', 't'].some((k) => r[k] !== r[`p${k}`]);

/** The line under the headline says it too (`under`: its words), so a headline is never a riddle. */
const told = (k: string): Is => (r) => r['under'] === undefined || String(r['under']).includes(String(r[k]));

const TEAM: Phrase[] = [
  // A game beside another one: the line worth having. (`met`: the last time these two played.)
  ...say('game', 'headline', 'split_so_far', ['{splitA}, then {splitB}'], all(inSeason, has('splitA'), splitTold)),
  ...say('game', 'headline', 'any', ['{vs} {them}, {team} {us}'], lost),
  ...say('game', 'headline', 'any_won', ['{team} {us}, {vs} {them}'], won),
  ...say('game', 'headline', 'high', ['{us} points, the most this year'], all(inSeason, has('highUs'))),
  ...say('game', 'headline', 'high_them', ['{them} points allowed, the most this year'], all(inSeason, has('highThem'))),
  ...say('game', 'headline', 'met', ['{vs}, this time'], all(told('metHi'), inSeason, has('metHi'), (r) => (won(r) && r['metWon'] === false) || (lost(r) && r['metWon'] === true))),
  ...say('game', 'headline', 'win', ['{hi}–{lo} over {vs}', '{rec}, with {vs} beaten', '{vs} beaten, {hi}–{lo}'], all(won, inSeason)),
  ...say('game', 'headline', 'win_close', ['{margin#point} better than {vs}', 'By {margin#point}, over {vs}'], all(won, inSeason, close)),
  ...say('game', 'headline', 'win_wide', ['{margin#point} better than {vs}'], all(won, inSeason, wide)),
  ...say('game', 'headline', 'win_nil', ['{vs} did not score', '{us} to nothing'], all(won, inSeason, is('them', 0))),
  ...say('game', 'headline', 'win_first', ['The first win, over {vs}'], all(won, inSeason, is('w', 1), from('l', 1))),
  ...say('game', 'headline', 'loss', ['Lost to {vs}, {hi}–{lo}', '{hi}–{lo}, the wrong way', '{rec}, after losing to {vs}'], all(lost, inSeason)),
  ...say('game', 'headline', 'loss_close', ['{margin#point} short of {vs}', 'Lost to {vs}, by {margin#point}'], all(lost, inSeason, close)),
  ...say('game', 'headline', 'loss_wide', ['{margin#point} behind {vs}'], all(lost, inSeason, wide)),
  ...say('game', 'headline', 'loss_scored', ['{us} points were not enough'], all(lost, inSeason, from('us', 27))),
  ...say('game', 'headline', 'loss_dry', ['{us#point} against {vs}'], all(lost, inSeason, from('us', 2), upTo('us', 10))),
  ...say('game', 'headline', 'loss_nil', ['No points against {vs}'], all(lost, inSeason, is('us', 0))),
  ...say('game', 'headline', 'first_loss', ['The first loss, to {vs}'], all(lost, inSeason, is('l', 1), from('w', 2))),
  ...say('game', 'headline', 'tie', ['{us} each', 'A tie with {vs}'], tied),
  ...say('game', 'headline', 'on', ['{vs} out, {team} through', 'Past {vs}, {hi}–{lo}'], all(won, inPlayoffs, no('final'))),
  ...say('game', 'headline', 'out', ['It ends against {vs}', 'Out, {hi}–{lo}', '{vs} goes on, {team} does not'], all(lost, inPlayoffs, no('final'))),
  ...say('game', 'headline', 'final_lost', ['One game short', 'Second, by {margin#point}'], all(lost, yes('final'))),

  ...say('game', 'item', 'split_so_far', ['{team} was {splitA}. It has gone {splitB} since.', 'The first part of the season was {splitA}. The rest of it is {splitB}.'], all(inSeason, has('splitA'))),
  ...say('game', 'item', 'turned_won', ['{vs} won {metHi}–{metLo} the last time, in {metYear}. This time it was {hi}–{lo} to {team}.', 'In {metYear} {team} lost to {vs}, {metHi}–{metLo}. This was {hi}–{lo}, the other way.'], all(won, unsaid, inSeason, no('metSame'), no('metWon'))),
  ...say('game', 'item', 'turned_lost', ['{team} beat {vs} {metHi}–{metLo} the last time, in {metYear}. This time it lost, {hi}–{lo}.', '{vs} lost to {team} in {metYear}, {metHi}–{metLo}, and won this one {hi}–{lo}.'], all(lost, unsaid, inSeason, no('metSame'), yes('metWon'))),
  ...say('game', 'item', 'again_won', ['{team} beat {vs} in week {metWeek}, {metHi}–{metLo}, and again now, {hi}–{lo}.', 'Two games with {vs} this year, two wins: {metHi}–{metLo} and {hi}–{lo}.'], all(won, unsaid, inSeason, yes('metSame'), yes('metWon'))),
  ...say('game', 'item', 'again_lost', ['{vs} won in week {metWeek}, {metHi}–{metLo}, and again now, {hi}–{lo}.', 'Two games with {vs} this year, two losses: {metHi}–{metLo} and {hi}–{lo}.'], all(lost, unsaid, inSeason, yes('metSame'), no('metWon'))),
  ...say('game', 'item', 'even', ['{vs} won in week {metWeek}, {metHi}–{metLo}. {team} won this one, {hi}–{lo}.'], all(won, unsaid, inSeason, yes('metSame'), no('metWon'))),
  ...say('game', 'item', 'evened', ['{team} beat {vs} in week {metWeek}, {metHi}–{metLo}. {vs} won this one, {hi}–{lo}.'], all(lost, unsaid, inSeason, yes('metSame'), yes('metWon'))),
  ...say('game', 'item', 'met_said', ['{team} beat {vs} in week {metWeek}, too, {metHi}–{metLo}.'], all(won, inSeason, yes('said'), yes('metSame'), yes('metWon'))),
  ...say('game', 'item', 'met_said_lost', ['{vs} won in week {metWeek}, too, {metHi}–{metLo}.'], all(lost, inSeason, yes('said'), yes('metSame'), no('metWon'))),
  ...say('game', 'item', 'met_turned', ['The last time these two played, in {metYear}, {vs} won {metHi}–{metLo}.'], all(won, yes('said'), no('metSame'), no('metWon'))),
  ...say('game', 'item', 'met_turned_lost', ['The last time these two played, in {metYear}, {team} won {metHi}–{metLo}.'], all(lost, yes('said'), no('metSame'), yes('metWon'))),
  ...say('game', 'item', 'high', ['{us} points is the most {team} has scored this year. The most before it was {highUs}.', '{team} had not scored more than {highUs} in a game this year. Against {vs} it had {us}.'], all(inSeason, has('highUs'))),
  ...say('game', 'item', 'high_them', ['{them} points is the most {team} has allowed this year. It had been {highThem}.', 'Nobody had scored more than {highThem} on {team} this year. {vs} had {them}.'], all(inSeason, has('highThem'))),
  // A plain result beside the rest of the year, so a week is never only its score.
  ...say('game', 'item', 'year_ago', ['{resultLong}. {team} is {rec}. After as many games last year it was {yearAgo}.', '{team} is {rec} after {resultWith}. A year ago, at this point, it was {yearAgo}.'], all(inSeason, not(tied), unsaid, has('yearAgo'))),
  ...say('game', 'item', 'places', ['{resultLong}. {team} is {atHome} at home and {onRoad} away.'], all(inSeason, not(tied), unsaid, has('atHome'))),
  ...say('game', 'item', 'narrow', ['{resultLong}. It is the {narrowNth} loss by three points or fewer this year.', '{team} is {rec}, and {narrow} of the losses were by three points or fewer. The latest was {hi}–{lo} to {vs}.'], all(lost, inSeason, unsaid, has('narrow'))),
  ...say('game', 'item', 'low', ['{resultLong}. {team} had not held anyone under {lowThem} this year.'], all(won, inSeason, unsaid, has('lowThem'))),
  ...say('game', 'item', 'run_with', ['{resultLong}. {team} has beaten them {runWith} times in a row.'], all(won, unsaid, from('runWith', 3))),
  ...say('game', 'item', 'run_with_lost', ['{resultLong}. {team} has lost to them {runWith} times in a row.'], all(lost, unsaid, from('runWith', 3))),
  ...say('game', 'item', 'win_good', ['{vs} came in at {theirs} and lost, {hi}–{lo}. {team} is {rec}.', '{vs} had been {theirs}. {team} beat them {hi}–{lo} and is {rec}.'], all(won, inSeason, unsaid, (r) => n(r, 'vw') >= n(r, 'vl') + 3)),
  ...say('game', 'item', 'loss_bad', ['{vs} came in at {theirs} and won anyway, {hi}–{lo}. {team} is {rec}.', '{vs} had been {theirs}. They beat {team} {hi}–{lo}.'], all(lost, inSeason, unsaid, (r) => n(r, 'vl') >= n(r, 'vw') + 3)),
  ...say('game', 'item', 'win', [
    '{team} beat {vs} {hi}–{lo} and is {rec}.',
    '{us} points were enough, because {vs} had {them}. That is {rec}.',
    'A {margin}-point win over {vs}, {hi}–{lo}, for {rec}.',
    '{team} put up {us} on {vs} and gave back {them}. That is {rec}.',
    '{team} beat {vs}, {hi}–{lo}. The record is {rec}.',
  ], all(won, inSeason, unsaid, yes('first'))),
  ...say('game', 'item', 'loss', [
    '{vs} won it {hi}–{lo}. The record is {rec}.',
    '{team} lost to {vs} {hi}–{lo} and is {rec}.',
    '{vs} scored {them}, {team} {us}. The record went to {rec}.',
    'A {margin}-point loss to {vs}, {hi}–{lo}, for {rec}.',
    '{team} lost to {vs}, {hi}–{lo}. The record is {rec}.',
  ], all(lost, inSeason, unsaid, yes('first'))),
  ...say('game', 'item', 'tie', ['{team} and {vs} finished {hi}–{lo}. The record is {rec}.', 'Nobody won, {hi}–{lo}. {team} is {rec}.'], tied),
  ...say('game', 'item', 'on', ['{team} beat {vs} {hi}–{lo} in the {round} round of the playoffs.', 'In the {round} round it was {team} {us}, {vs} {them}. The season goes on.', 'A {rec} team is still playing. It beat {vs}, {hi}–{lo}.'], all(won, inPlayoffs, no('final'))),
  ...say('game', 'item', 'out', ['{vs} won {hi}–{lo} in the {round} round of the playoffs, and the season is over.', 'The season ended {hi}–{lo} against {vs}, in the {round} round.', 'A {rec} season ended in the {round} round, {hi}–{lo} to {vs}.'], all(lost, inPlayoffs, no('final'))),
  ...say('game', 'item', 'final_lost', ['{vs} won the final {hi}–{lo}.', '{team} got to the final and lost it, {hi}–{lo}, to {vs}.'], all(lost, yes('final'))),

  ...say('champion', 'headline', 'any', ['{team} won it', 'The last game of the year, won', 'Nobody left to beat']),
  ...say('champion', 'item', 'first', ['{team} beat {vs} {hi}–{lo} in the final. It is the first title.', 'The final was {hi}–{lo} over {vs}. {team} had never won one.'], is('titles', 1)),
  ...say('champion', 'item', 'more', ['{team} beat {vs} {hi}–{lo} in the final. That is {titles#title}.', 'The final was {hi}–{lo} over {vs}. {team} has {titles#title} now.'], from('titles', 2)),

  ...say('streak', 'headline', 'win', ['{n#straight win}', '{team} has won {n} straight', '{n} in a row'], all(yes('won'), no('over'))),
  ...say('streak', 'headline', 'loss', ['{n#straight loss}', '{n} lost in a row'], all(no('won'), no('over'))),
  ...say('streak', 'headline', 'ended', ['The run stops at {n}'], all(yes('won'), yes('over'))),
  ...say('streak', 'headline', 'relief', ['A win, after {n#loss}', 'The losing stops at {n}'], all(no('won'), yes('over'))),
  ...say('streak', 'item', 'win', ['{team} has won {n} in a row.', 'The last {n} have all been wins.', 'It is {n#straight win} for {team}.'], all(yes('won'), no('over'))),
  ...say('streak', 'item', 'loss', ['{team} has lost {n} in a row.', 'The last {n} have all been losses.', 'It is {n#straight loss} for {team}.'], all(no('won'), no('over'))),
  ...say('streak', 'item', 'ended', ['{team} had won {n} straight. It lost this one.', 'The {n} before this one were all wins.'], all(yes('won'), yes('over'))),
  ...say('streak', 'item', 'relief', ['{team} had lost {n} straight. It won this one.', 'The {n} before this one were all losses.'], all(no('won'), yes('over'))),
  ...say('streak', 'also', 'win', ['That is {n} in a row.', 'It is a run of {n} now.', 'Make it {n} straight.'], all(yes('won'), no('over'))),
  ...say('streak', 'also', 'loss', ['That is {n#straight loss}.', '{team} has lost {n} in a row.', 'It is {n} in a row now, and none of them wins.'], all(no('won'), no('over'))),
  ...say('streak', 'also', 'ended', ['It ended a run of {n#win}.', '{team} had won {n} straight.'], all(yes('won'), yes('over'))),
  ...say('streak', 'also', 'relief', ['It ended a run of {n#loss}.', '{team} had lost {n} straight.'], all(no('won'), yes('over'))),
  ...say('first_place', 'headline', 'took', ['{team} is first', 'Top of the division'], yes('took')),
  ...say('first_place', 'headline', 'gave', ['Not first any more'], no('took')),
  ...say('first_place', 'item', 'took', ['{team} is first in the division. A week ago it was {was}.', 'First place in the division belongs to {team} now.'], yes('took')),
  ...say('first_place', 'item', 'gave', ['{team} was first in the division a week ago. It is {place} now.', 'First place in the division belongs to someone else now.'], no('took')),
  ...say('first_place', 'also', 'took', ['{team} is first in the division now.', 'That is first in the division. A week ago it was {was}.'], yes('took')),
  ...say('first_place', 'also', 'gave', ['{team} is not first in the division any more.', '{team} is {place} in the division. A week ago it was first.'], no('took')),
  ...say('rematch', 'item', 'had_lost', ['{vs} beat {team} in the {year} playoffs, {hi}–{lo}. They played again this week.'], (r) => n(r, 'us') < n(r, 'them')),
  ...say('rematch', 'item', 'had_won', ['{team} beat {vs} in the {year} playoffs, {hi}–{lo}. They played again this week.'], (r) => n(r, 'us') > n(r, 'them')),
  ...say('rematch', 'also', 'had_lost', ['In the {year} playoffs {vs} had won, {hi}–{lo}.', '{vs} beat them in the {year} playoffs, {hi}–{lo}.'], (r) => n(r, 'us') < n(r, 'them')),
  ...say('rematch', 'also', 'had_won', ['In the {year} playoffs it was {hi}–{lo} to {team}.', '{team} had beaten them in the {year} playoffs, {hi}–{lo}.'], (r) => n(r, 'us') > n(r, 'them')),

  ...say('playoffs', 'headline', 'split', ['{splitA}, then {splitB}'], all(has('splitA'), splitTold)),
  ...say('playoffs', 'headline', 'in', ['{team} is in, at {rec}', 'The playoffs, at {rec}'], yes('made')),
  ...say('playoffs', 'headline', 'out', ['{rec}, and home', 'The season stops at {rec}'], no('made')),
  ...say('playoffs', 'item', 'split', ['{team} was {splitA} and then went {splitB}. That is {rec}, and home.'], all(has('splitA'), no('made'))),
  ...say('playoffs', 'item', 'split_in', ['{team} was {splitA} and then went {splitB}. That is {rec}, and the playoffs.'], all(has('splitA'), yes('made'))),
  ...say('playoffs', 'item', 'in', ['{team} finished {rec} and is in the playoffs, seeded {seed}.', 'The regular season ended {rec}. The playoffs come next, as the {seed} seed.'], yes('made')),
  ...say('playoffs', 'item', 'out', ['{team} finished {rec}, and there are no playoffs this year.', 'The season is over at {rec}, {place} in the division.'], no('made')),
  ...say('playoffs', 'headline', 'dry_ends', ['The playoffs, after {dry#year}', 'In, for the first time since {dryLast}'], all(yes('made'), has('dry'))),
  ...say('playoffs', 'headline', 'dry', ['{dryNow} years without the playoffs'], all(no('made'), has('dry'))),
  ...say('playoffs', 'item', 'dry_ends', ['{team} is in the playoffs at {rec}, after {dry#year} without them.'], all(yes('made'), has('dry'))),
  ...say('playoffs', 'item', 'dry', ['{team} finished {rec}. That is {dryNow} years in a row without the playoffs.'], all(no('made'), has('dry'))),
  ...say('playoffs', 'also', 'dry_ends', ['{team} is in the playoffs, after {dry#year} without them.', 'It is the first time in the playoffs since {dryLast}.'], all(yes('made'), has('dry'))),
  ...say('playoffs', 'also', 'dry', ['That is {dryNow} years in a row without the playoffs.', '{team} has not been in the playoffs since {dryLast}.'], all(no('made'), has('dry'))),
  ...say('playoffs', 'also', 'in', ['{team} is in the playoffs, seeded {seed}.', 'The playoffs are next, as the {seed} seed.'], yes('made')),
  ...say('playoffs', 'also', 'out', ['There are no playoffs this year.', 'That is the end of the season, {place} in the division.'], no('made')),
  ...say('season', 'headline', 'any', ['{rec}, all told', 'The year was {rec}']),
  ...say('season', 'headline', 'prior', ['{prior} last year, {rec} this one', 'From {prior} to {rec}'], all(has('pw'), changed)),
  ...say('season', 'headline', 'same', ['{rec}, again'], all(has('pw'), not(changed))),
  ...say('season', 'item', 'any', ['{team} went {rec} and finished {place} in the division.', 'Over the year {team} scored {pf} points and allowed {pa}. The record was {rec}.']),
  ...say('season', 'item', 'odd', ['{team} was outscored over the year, {pa} to {pf}, and went {rec} anyway.'], (r) => n(r, 'pf') < n(r, 'pa') && n(r, 'w') > n(r, 'l')),
  ...say('season', 'item', 'unlucky', ['{team} outscored the people it played, {pf} to {pa}, and went {rec}.'], (r) => n(r, 'pf') > n(r, 'pa') && n(r, 'w') < n(r, 'l')),
  ...say('season', 'item', 'prior', ['{team} went {rec}. The year before it was {prior}.', 'Last year was {prior}. This one was {rec}, {place} in the division.'], all(has('pw'), changed)),
  ...say('season', 'item', 'same', ['{team} went {rec}, the same as last year.'], all(has('pw'), not(changed))),
  ...say('season', 'item', 'best', ['{team} went {rec}. None of the {before} seasons before it had as many wins.'], all(yes('best'), from('before', 3))),
  ...say('season', 'item', 'worst', ['{team} went {rec}. All {before} seasons before it had more wins.'], all(yes('worst'), from('before', 3))),
];

/** Somebody recorded how he came; a man who was here before the first season just is here. */
const cameHere: Is = is('how', 'drafted', 'signed', 'traded');
/** Late in the draft. */
const late = from('round', 5);
/** His season so far or the one just over, beside the money. */
const paid = has('dealApy');
const counts: Is = all(has('n'), from('starts', 1), yes('tells'));
const lineman: Is = all(not(yes('tells')), from('starts', 1));

const MEN: Phrase[] = [
  // How they came.
  ...say('drafted', 'headline', 'any', ['{last}, with pick {pick}', 'The {round} round brought {last}']),
  ...say('drafted', 'headline', 'late', ['{others} names before {last}'], late),
  ...say('drafted', 'item', 'any', [
    '{team} took {name}, a {pos} from {origin}, in the {round} round. He was pick {pick}.',
    '{name} came in the {round} round, pick {pick}. He is a {pos} from {origin}.',
    'Pick {pick} was {name}, a {pos}. That is the {round} round.',
  ]),
  ...say('drafted', 'item', 'late', ['{others} players went before {name}, a {pos}. {team} took him in the {round} round.', '{name}, a {pos}, was still there at pick {pick}, so {team} took him.'], late),
  ...say('drafted', 'item', 'starts', ['{name}, pick {pick}, starts right away at {pos}.', '{team} took {name} in the {round} round and has already made him a starter. He is a {pos}.'], yes('starts')),
  ...say('drafted', 'item', 'late_starts', ['{others} players went before {name}. He starts at {pos}.'], all(late, yes('starts'))),
  ...say('signed', 'headline', 'any', ['{last} signs', '{apy} a year for {last}', '{last}, from {fromName}']),
  ...say('signed', 'headline', 'back', ['{last}, again'], yes('back')),
  ...say('signed', 'item', 'any', [
    '{name}, a {pos}, signed for {years#year} at {apy} a year.',
    '{team} gave {name} {years#year} at {apy} a year. He is a {pos}, {age} years old.',
  ], not(yes('back'))),
  ...say('signed', 'item', 'from', ['{name} came over from {fromName} for {years#year}. He is a {pos}.', '{fromName} lost {name} to {team}, for {years#year} at {apy} a year.'], not(yes('back'))),
  ...say('signed', 'item', 'long', ['{name} is {age} and signed for {years#year}, at {apy} a year. He will be {endAge} in the last of them.'], all(from('years', 3), from('age', 28), not(yes('back')))),
  ...say('signed', 'item', 'back', ['{name} was here before, and now he is again, for {years#year}.', '{team} had let {name} go, and now has him again, for {years#year} at {apy} a year.'], yes('back')),
  ...say('traded_for', 'headline', 'any', ['{last}, by trade', '{last} comes over from {fromName}']),
  ...say('traded_for', 'item', 'any', ['{team} traded with {fromName} for {name}, a {pos}.', '{name} came in a trade from {fromName}. He is a {pos}, {age} years old.']),

  // Who stayed.
  ...say('kept', 'headline', 'any', ['{last} stays', '{years} more for {last}', '{last} stays, for {apy} a year']),
  ...say('kept', 'item', 'stat', [
    '{name} signed for {years#year} at {apy} a year. Last season he had {lyN} {lyUnits}.',
    'What {name} did last year was {lyN} {lyUnits}. What it got him is {years#year} at {apy} a year.',
  ], has('lyN')),
  ...say('kept', 'item', 'rank', ['{name} was {lyRank} in the league last year, with {lyN} {lyUnits}. He signed to stay, at {apy} a year.', '{team} kept {name}, at {apy} a year. He had {lyN} {lyUnits} last season, {lyRank} in the league.'], has('lyRank')),
  ...say('kept', 'item', 'long', ['{name} is {age} and signed for {years} more. He will be {endAge} in the last of them.'], all(from('years', 2), from('age', 28))),
  ...say('kept', 'item', 'seasons', ['{name} has been here {seasons#season} and signed for {years} more, at {apy} a year.', 'After {seasons#season} here, {name} took {years} more.'], all(from('seasons', 2), from('years', 2))),
  ...say('kept', 'item', 'started', ['{name} started {started} of {of} games last year. {team} kept him for {years} more, at {apy} a year.', '{started} starts in {of} games got {name} a new deal, {years#year} at {apy} a year.'], all(from('started', 5), from('years', 2), (r) => n(r, 'started') < n(r, 'of'))),
  ...say('kept', 'item', 'every', ['{name} started every game last year. {team} kept him for {years} more, at {apy} a year.', 'All {of} games last year had {name} in them from the start. He signed for {years} more.'], all(from('years', 2), (r) => n(r, 'started') === n(r, 'of'))),
  ...say('kept', 'item', 'late', ['{name} was pick {pick} in {joined}. He has a new deal, for {years#year} at {apy} a year.', '{others} players were picked before {name} in {joined}. He just signed for {apy} a year.'], all(late, from('since', 1))),
  ...say('kept', 'item', 'any', ['{name} could have left. He took {years#year} here instead, at {apy} a year.', 'The deal was up for {name}, {age}. There is a new one, for {years#year} at {apy} a year.']),
  ...say('contract_year', 'headline', 'any', ['One year left for {last}']),
  ...say('contract_year', 'item', 'any', ['{name} is in the last year of his deal, at {apy}.', 'This is the last season {name} is signed for.']),
  ...say('contract_year', 'item', 'stat', ['{name} had {lyN} {lyUnits} last year. He is signed for one more, at {apy}.'], has('lyN')),
  ...say('tenure', 'headline', 'any', ['{seasons} years of {last}']),
  ...say('tenure', 'item', 'any', ['{name} came in {joined}. That is {seasons#season} ago.'], cameHere),
  ...say('tenure', 'item', 'here', ['It has been {seasons#season} here for {name}, who is {age}.']),
  ...say('tenure', 'item', 'late', ['{name} was pick {pick} in {joined}, and he is still here {seasons#season} later.'], late),
  ...say('growth', 'headline', 'any', ['{last}, {was} to {now}'], yes('up')),
  ...say('growth', 'item', 'any', ['{name} is rated {now}. Last year it was {was}.', 'Last year {name} was rated {was}. This year it is {now}.'], yes('up')),
  ...say('growth', 'item', 'late', ['{name} was a {round}-round pick rated {was} a year ago. He is {now} now.'], all(late, from('since', 1), yes('up'))),

  ...say('growth', 'headline', 'down', ['{last}, {was} to {now}'], no('up')),
  ...say('growth', 'item', 'down', ['{name} is {age} and rated {now}. A year ago it was {was}.', '{name} was rated {was} last year. He is {age} now, and rated {now}.'], no('up')),

  // The job.
  ...say('won_job', 'headline', 'any', ['{last} gets the job', '{last} moves up']),
  ...say('won_job', 'headline', 'over', ['{last} in, {fromLast} out'], has('fromLast')),
  ...say('won_job', 'item', 'any', ['{name} is first at {slot} now.', '{team} moved {name} up to first at {slot}.'], not(has('fromLast'))),
  ...say('won_job', 'item', 'over', ['{name} is first at {slot} now, where {from} had been.', '{name} took the job at {slot} from {from}.'], not(yes('gone'))),
  ...say('won_job', 'item', 'after', ['{from} is gone. The {slot} is {name} now.', '{name} is first at {slot} now. {from} was, and has left.'], yes('gone')),
  ...say('won_job', 'item', 'late', ['{name}, pick {pick} in {joined}, is first at {slot} now.', 'Pick {pick} in {joined} was {name}. He has the job at {slot}.'], all(late, from('since', 1))),
  ...say('lost_job', 'headline', 'any', ['{last} loses his place']),
  ...say('lost_job', 'headline', 'over', ['{toLast} in, {last} out'], has('toLast')),
  ...say('lost_job', 'item', 'any', ['{name} is no longer first at {slot}.'], not(has('toLast'))),
  ...say('lost_job', 'item', 'to', ['{name} lost his place at {slot} to {to}.', '{name} is no longer first at {slot}: {to} is.']),
  ...say('lost_job', 'item', 'stat', ['{name} had {lyN} {lyUnits} last year. He is no longer first at {slot}.'], has('lyN')),
  ...say('lost_job', 'item', 'paid', ['{name} signed for {dealApy} a year before the season. He is no longer first at {slot}.'], paid),
  ...say('first_start', 'headline', 'any', ['{last} starts', 'A first start for {last}']),
  ...say('first_start', 'headline', 'waited', ['{games} games, then a start'], from('games', 10)),
  ...say('first_start', 'item', 'any', ['{name} started at {slot} {at}, {result}. He had never started before.', '{name} made the first start of his career, at {slot}.']),
  ...say('first_start', 'item', 'new', ['{name}, pick {pick} this year, made his first start, at {slot}.', '{name} was pick {pick} this year. He made his first start {at}, {result}.'], is('since', 0)),
  ...say('first_start', 'item', 'waited', ['{name} had played {games#game} without a start. He started this one, at {slot}.', '{name} came in {joined} and played {games#game} before anyone started him. {vs} was the first.'], all(from('games', 10), from('since', 1))),
  ...say('first_start', 'item', 'late', ['{others} players were picked before {name} in {joined}. He started {at}, for the first time.', 'Pick {pick} in {joined} was {name}. His first start came {at}, {result}.'], all(late, from('since', 1))),
  ...say('stand_in', 'headline', 'any', ['{last} in for {forLast}']),
  ...say('stand_in', 'item', 'said', ['With {for} hurt, {name} started at {slot}.']),
  ...say('stand_in', 'item', 'any', ['With {for} hurt, {name} started at {slot}, {result}.', '{for} was hurt, so the {slot} was {name}.', '{name} started at {slot} for {for}, who is hurt. It was {result}.']),

  // Games: the man first, the score as a clause.
  ...say('big_game', 'headline', 'any', ['{last}, {n} {units}', '{last} {did}', '{n} {units} for {last}', '{last} and {n} {units}', '{last}: {n} {units}']),
  ...say('big_game', 'headline', 'where', ['{last} {did} {at}', '{n} {units} {at}', '{last} {at}: {n} {units}']),
  ...say('big_game', 'headline', 'huge', ['The {last} game', '{n} {units}, one man'], (r) => n(r, 'n') >= 2.5 * n(r, 'bar')),
  ...say('big_game', 'headline', 'far', ['{last}, and nobody close'], all(is('rank', 1), (r) => n(r, 'n') >= 1.5 * n(r, 'next'), is('st', 'py', 'ry', 'cy'))),
  ...say('big_game', 'headline', 'best', ['The most {last} has had'], all(yes('best'), mainDay)),
  ...say('big_game', 'headline', 'lost', ['{last} {did}, and lost'], all(no('gWon'), no('gTie'))),
  ...say('big_game', 'item', 'game', ['{name} {day} {at}, {result}.', '{at}, {name} {day}. It was {result}.', '{name}, the {pos}, {day} {at}, {result}.', '{name} {day}. The game was {result} {at}.']),
  ...say('big_game', 'item', 'plain', ['{name} {day} {at}.', '{name}, the {pos}, {day} {at}.', '{at}, {name} {day}.']),
  ...say('big_game', 'item', 'top_said', ['{name} {day}. Nobody in the league had more this week.', '{name} {day}, more than anyone in the league this week.'], is('rank', 1)),
  ...say('big_game', 'item', 'top', ['{name} {day} {at}, {result}. Nobody in the league had more this week.'], is('rank', 1)),
  ...say('big_game', 'item', 'top_many', ['Nobody in the league had more {units} this week than {name}, with {n} in {result}.'], all(is('rank', 1), from('n', 2))),
  ...say('big_game', 'item', 'next', ['{name} {day} {at}, {result}. Nobody else in the league had more than {next} this week.', '{name} {day} {at}. The next best in the league this week was {next}.'], all(is('rank', 1), (r) => n(r, 'next') < n(r, 'n'), is('st', 'py', 'ry', 'cy'))),
  ...say('big_game', 'item', 'best', ['{name} {day} {at}, the most of his career. It was {result}.', '{name} {day} {at}, {result}. He has never had more.'], yes('best')),
  ...say('big_game', 'item', 'year_high', ['{name} {day} {at}, {result}. His best this year had been {yearHigh}.', '{name} {day} {at}. He had not had more than {yearHigh} in a game this year.'], has('yearHigh')),
  ...say('big_game', 'item', 'usual', ['{name} {day} {at}, {result}. He has been good for about {usual} a game.', '{name} {day} {at}. His usual is about {usual}.'], all((r) => n(r, 'n') >= 2 * n(r, 'usual'), is('st', 'py', 'ry', 'cy'))),
  ...say('big_game', 'item', 'times', ['{name} {day} {at}. It is his {timesNth} game of {mark} or more this year, and {team} won {timesWon} of them.'], all(from('times', 3), from('timesWon', 1), (r) => n(r, 'timesWon') < n(r, 'times'))),
  ...say('big_game', 'item', 'times_all', ['{name} {day} {at}. That is {times#game} of {mark} or more this year, and {team} won them all.'], all(from('times', 3), (r) => n(r, 'timesWon') === n(r, 'times'))),
  ...say('big_game', 'item', 'times_none', ['{name} {day} {at}. That is {times#game} of {mark} or more this year, and {team} won none of them.'], all(from('times', 3), is('timesWon', 0))),
  ...say('big_game', 'item', 'times_nth', ['{name} {day} {at}, {result}. It is his {timesNth} game of {mark} or more this year.'], from('times', 3)),
  ...say('big_game', 'item', 'paid', ['{name} {day} {at}. He signed before the season for {dealApy} a year.', '{name}, who signed for {dealApy} a year before the season, {day} {at}, {result}.'], all(paid, (r) => n(r, 'dealApy') >= 15000 || n(r, 'dealApy') <= 2000)),
  ...say('big_game', 'item', 'late', ['{name} {day} {at}, {result}. In {joined}, {others} players were picked before him.', '{name}, pick {pick} in {joined}, {day} {at}, {result}.'], all(late, from('since', 1))),
  ...say('big_game', 'item', 'rookie', ['{name}, picked in the {round} round this year, {day} {at}, {result}.'], all(is('since', 0), has('round'))),
  ...say('big_game', 'also', 'any', ['He {day}.', 'He also {day}.']),
  ...say('poor_game', 'headline', 'any', ['{n} {units} for {last}', '{last} {did}']),
  ...say('poor_game', 'item', 'any', ['{name} {did} {at}, {result}.', '{vs} caught {n} of the passes {name} threw. It was {result}.']),
  ...say('poor_game', 'item', 'won', ['{name} {did}, and {team} won anyway, {gHi}–{gLo}.'], yes('gWon')),
  ...say('poor_game', 'also', 'any', ['He also {did}.', 'He {did} as well.']),
  ...say('first_touchdown', 'headline', 'any', ['The first one for {last}']),
  ...say('first_touchdown', 'item', 'any', ['{name} scored the first touchdown of his career, in {result} {at}.', 'The first touchdown of a career went to {name}, in game {games}.']),
  ...say('first_touchdown', 'also', 'any', ['He also scored the first touchdown of his career.', 'He scored for the first time, too.']),
  // How much he is used, and a season already past the last one.
  ...say('usage', 'headline', 'any', ['{last}: {nBefore} {beforeUnits}, then {n}', '{last}, {n} {units} in {games#game}']),
  ...say('usage', 'item', 'less', ['{name} has {n} {units} for {yards} yards in the last {games#game}. In the {before} before that he had {nBefore} for {yardsBefore}.', '{name} had {nBefore} {beforeUnits} in {before#game}, for {yardsBefore} yards. In the {games} since he has {n}, for {yards}.'], all(no('more'), from('n', 1))),
  ...say('usage', 'item', 'none', ['{name} had {nBefore} {beforeUnits} in {before#game}, for {yardsBefore} yards. In the {games} since he has none.'], all(no('more'), is('n', 0))),
  ...say('usage', 'item', 'more', ['{name} had {nBefore} {beforeUnits} in {before#game}. In the {games} since he has {n}, for {yards} yards.', '{name} has {n} {units} in the last {games#game}. In the {before} before that he had {nBefore}.'], yes('more')),
  ...say('passed_last', 'headline', 'any', ['{last}, already past last year']),
  ...say('passed_last', 'item', 'any', ['{name} has {n} {units} in {games#game}. Last year he had {lastN} in {lastGames}.', 'Last year {name} had {lastN} {units}. This year he has {n}, after {games#game}.']),
  ...say('won_job', 'also', 'any', ['He is first at {slot} now.'], not(has('fromLast'))),
  ...say('won_job', 'also', 'over', ['He is first at {slot} now, in for {from}.']),
  ...say('moved', 'headline', 'any', ['{last}, at {slot}']),
  ...say('moved', 'item', 'any', ['{name}, a {fromPos}, starts at {slot} now.', '{team} has moved {name}, a {fromPos}, to {slot}.']),
  ...say('milestone', 'headline', 'any', ['{n} {units} for {last}', '{last} reaches {n}']),
  ...say('milestone', 'item', 'any', ['{name} passed {n} career {units}, in {result} {at}.', 'The career total for {name} went past {n} {units}.'], is('st', 'py', 'ry', 'cy')),
  ...say('milestone', 'item', 'exact', ['{name} reached {n} career {units}, in {result} {at}.'], not(is('st', 'py', 'ry', 'cy'))),
  ...say('milestone', 'item', 'late', ['{name} has {n} career {units}. {others} players were picked before him.', '{name}, pick {pick} in {joined}, has reached {n} career {units}.'], late),
  ...say('milestone', 'also', 'any', ['He is past {n} career {units}.', 'That makes {n} {units} in his career, or a few more.'], is('st', 'py', 'ry', 'cy')),
  ...say('milestone', 'also', 'exact', ['He has {n} career {units} now.'], not(is('st', 'py', 'ry', 'cy'))),
  ...say('old_team', 'headline', 'any', ['{last} against his old team']),
  ...say('old_team', 'item', 'won', ['{name} used to play for {vs}. {team} won, {hi}–{lo}.', '{name} started against {vs}, his old team, and won {hi}–{lo}.'], all(unsaid, (r) => n(r, 'us') > n(r, 'them'))),
  ...say('old_team', 'item', 'lost', ['{name} used to play for {vs}. {vs} won, {hi}–{lo}.', '{name} started against {vs}, his old team, and lost {hi}–{lo}.'], all(unsaid, (r) => n(r, 'us') < n(r, 'them'))),
  ...say('old_team', 'item', 'said', ['{name} started against {vs}, where he used to play.', 'The {pos} was {name}, who used to play for {vs}.'], yes('said')),
  ...say('old_team', 'also', 'any', ['He used to play for {vs}.', '{vs} is his old team.']),

  // Hurt and back.
  ...say('injury', 'headline', 'any', ['{weeks#week} without {last}', '{last} out {weeks#week}']),
  ...say('injury', 'headline', 'over', ['{last} is done for the year'], yes('seasonEnding')),
  ...say('injury', 'item', 'any', ['{name} got hurt {at} and will miss {weeks#week}.', '{name} got hurt {at}, {result}. He will miss {weeks#week}.', '{team} will be without {name} for {weeks#week}. It is a {what}.', '{name}, a {pos}, is out {weeks#week} with a {what}.']),
  ...say('injury', 'item', 'over', ['{name} got hurt {at}, and his season is over. It is a {what}.', '{name} will not play again this year. It is a {what}.'], yes('seasonEnding')),
  ...say('injury', 'item', 'stat', ['{name} is out {weeks#week}. He had {lyN} {lyUnits} last year.'], has('lyN')),
  ...say('injury', 'item', 'stat_over', ['{name} will not play again this year, with a {what}. He had {lyN} {lyUnits} last year.'], all(has('lyN'), yes('seasonEnding'))),
  ...say('injury', 'item', 'again', ['{name} is out {weeks#week}. He was hurt in {hurtLast}, too.'], all(has('hurtLast'), no('hurtSame'))),
  ...say('injury', 'item', 'twice', ['{name} is hurt again. This time it is {weeks#week}.'], yes('hurtSame')),
  ...say('injury', 'item', 'paid', ['{name} is out {weeks#week}. He signed before the season for {dealApy} a year.'], all(paid, from('dealApy', 10000))),
  ...say('injury', 'item', 'paid_over', ['{name} will not play again this year. He signed before the season for {dealApy} a year.'], all(paid, from('dealApy', 10000), yes('seasonEnding'))),
  ...say('injury', 'also', 'any', ['He also got hurt, and is out {weeks#week}.', 'He got hurt, too, and will miss {weeks#week}.']),
  ...say('injury', 'also', 'over', ['He also got hurt, and his season is over.'], yes('seasonEnding')),
  ...say('return', 'headline', 'any', ['{last} again, after {missed#game}']),
  ...say('return', 'headline', 'without', ['{without} without {last}'], has('without')),
  ...say('return', 'item', 'any', ['{name} can play again next week. He has missed {missed#game}.', '{missed#game} went by without {name}. He is ready for the next one.'], from('missed', 1)),
  ...say('return', 'item', 'without', ['{team} went {without} without {name}. He can play again next week.', '{name} missed {missed#game}, and {team} was {without} in them. He is ready for the next one.'], all(has('without'), from('missed', 2))),

  // The year, a man at a time.
  ...say('player_season', 'headline', 'any', ['{last}, {n} {units}'], counts),
  ...say('player_season', 'headline', 'line', ['{last}, {starts#start}'], lineman),
  ...say('player_season', 'headline', 'top', ['Nobody had more than {last}'], is('rank', 1)),
  ...say('player_season', 'item', 'paid', ['{name} had {n} {units} this year. He was paid {dealApy}.'], all(counts, paid, from('dealApy', 10000), not(upTo('rank', 32)))),
  ...say('player_season', 'item', 'paid_little', ['{dealApy} got {team} {n} {units} from {name}.', '{name} was {rank} in the league, with {n} {units}. He was paid {dealApy}.'], all(counts, paid, upTo('dealApy', 4000), upTo('rank', 10))),
  ...say('player_season', 'item', 'late', ['{name}, a {round}-round pick in {joined}, had {n} {units} this year.', '{others} players were picked before {name} in {joined}. This year he had {n} {units}.'], all(late, counts, from('since', 1))),
  ...say('player_season', 'item', 'rookie', ['{name}, picked in the {round} round this year, finished with {n} {units}.'], all(counts, is('since', 0), has('round'))),
  ...say('player_season', 'item', 'up', ['{name} had {n} {units}. The year before it was {prev}.', 'From {prev} {prevUnits} to {n}: that was the year for {name}.'], all(counts, (r) => n(r, 'prev') > 0 && Math.abs(n(r, 'n') - n(r, 'prev')) * 4 >= n(r, 'prev'))),
  ...say('player_season', 'item', 'rank', ['{name} finished with {n} {units}, {rank} in the league.', '{name} was {rank} in the league, with {n} {units}.'], all(counts, from('rank', 2), upTo('rank', 10))),
  ...say('player_season', 'item', 'first', ['{name} led the league with {n} {units}.'], is('rank', 1)),
  ...say('player_season', 'item', 'first_many', ['Nobody in the league had more {units} than {name}, with {n}.'], all(is('rank', 1), from('n', 2))),
  ...say('player_season', 'item', 'stat', ['{name} finished with {n} {units} in {starts#start}.'], counts),
  ...say('player_season', 'item', 'line', ['{name} started {starts} of {of} games at {pos}.'], all(lineman, (r) => n(r, 'starts') < n(r, 'of'))),
  ...say('player_season', 'item', 'whole', ['All {of} games began with {name} at {pos}.'], all(lineman, (r) => n(r, 'starts') === n(r, 'of'))),
  ...say('player_season', 'item', 'every', ['{name} played {pos}, so there is no number for him, except that he started all {of}.'], all(lineman, is('pos', 'OT', 'OG', 'C'), (r) => n(r, 'starts') === n(r, 'of'))),

  // A year somewhere else.
  ...say('elsewhere', 'headline', 'any', ['{last}, somewhere else']),
  ...say('elsewhere', 'item', 'stat', ['{name} had {n} {units} for {withName} this year.', '{name}, who left, had {n} {units} for {withName}.'], all(has('withName'), from('n', 1))),
  ...say('elsewhere', 'item', 'rank', ['{name} was {rank} in the league, with {n} {units}. That was for {withName}.'], all(has('withName'), upTo('rank', 10))),
  ...say('elsewhere', 'item', 'none', ['{name} left and did not play for anyone this year.'], all(yes('none'), is('games', 0))),

  // How it ends.
  ...say('retired', 'headline', 'any', ['{last} retires', 'The last of {last}']),
  ...say('retired', 'item', 'any', ['{name} retired at {age}.']),
  ...say('retired', 'item', 'seasons', ['{name} came in {joined} and retired at {age}.', '{seasons#season} after he came, {name} has retired.'], all(cameHere, from('seasons', 2))),
  ...say('retired', 'item', 'started', ['{name} retired at {age}. He was a starter here for {startedYears#season}.'], has('startedYears')),
  ...say('retired', 'item', 'late', ['{others} players were picked before {name} in {joined}. He started here for {startedYears#season} and has retired.'], all(late, from('startedYears', 2))),
  ...say('retired', 'item', 'best', ['{name} has retired. His best year here was {bestYear}: {bestN} {bestUnits}, {bestRank} in the league.'], has('bestYear')),
  ...say('left', 'headline', 'any', ['{last} is gone']),
  ...say('left', 'item', 'to', ['{name} is with {toName} now.']),
  ...say('left', 'item', 'best', ['{name} is gone. In {bestYear} he was {bestRank} in the league here, with {bestN} {bestUnits}.'], has('bestYear')),
  ...say('left', 'item', 'released', ['{team} released {name}.'], is('way', 'released')),
  ...say('left', 'item', 'expired', ['The deal {name} had was up, and he was not kept.'], is('way', 'expired')),
  ...say('left', 'item', 'traded', ['{team} traded {name}.'], is('way', 'traded')),
];

/**
 * How a man came, said later on, after his news. It rides on any fact about him, which carries `how`, `joined`, `round`
 * and `pick`; `on` is how he came.
 */
const PAST: Phrase[] = [
  ...say('drafted', 'past', 'came', ['He was a {round}-round pick in {joined}.', '{team} took him in the {round} round in {joined}.', 'He came in the {round} round, {since#year} ago.', 'He was pick {pick} in {joined}.'], from('since', 1)),
  ...say('drafted', 'past', 'late', ['In {joined}, {others} players were picked before him.', 'He was still there at pick {pick} in {joined}.'], all(late, from('since', 1))),
  ...say('signed', 'past', 'came', ['He signed here in {joined}.', 'He has been here since {joined}.', 'He came {since#year} ago, as a free agent.'], from('since', 1)),
  ...say('traded', 'past', 'came', ['He came in a trade in {joined}.', 'A trade brought him, {since#year} ago.'], from('since', 1)),
];

/** A week with nothing in it, said plainly: one line, as short as the week. */
/** When no headline fits: his name is enough. */
const NAME: Phrase[] = say('name', 'headline', 'any', ['{last}', '{name}']);
const QUIET: Phrase[] = say('quiet', 'headline', 'any', ['No game this week', 'A week off', '{team} did not play']);
/** When every other headline is worn. */
const SCORE: Phrase[] = [
  ...say('score', 'headline', 'any', ['{us} to {them}', '{hi}–{lo}, {vs}', '{vs}, {hi}–{lo}', '{team} and {vs}, {hi}–{lo}']),
  ...say('score', 'item', 'won', ['{team} beat {vs} {hi}–{lo}.', '{team} beat {vs}, {hi}–{lo}.'], won),
  ...say('score', 'item', 'lost', ['{team} lost to {vs} {hi}–{lo}.', '{team} lost to {vs}, {hi}–{lo}.'], lost),
];

export const PHRASES: readonly Phrase[] = [...TEAM, ...MEN, ...PAST, ...QUIET, ...SCORE, ...NAME];
