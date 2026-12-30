/**
 * Reads a printed line back and works out again, from the facts it points at, everything it claims. It knows nothing
 * of the phrases (words.ts): it knows English shapes ("A–B over C" says we won, by that, against them). A sentence no
 * rule understands is itself a failure, so a new phrase can't claim something nobody checks.
 */
import type { Names } from '../../../src/league/writer/column';
import type { Fact, Item, When } from '../../../src/league/writer/types';

const SMALL = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const ORD = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];
export const value = (s: string): number => {
  const w = s.toLowerCase(), i = SMALL.indexOf(w), o = ORD.indexOf(w);
  return i >= 0 ? i : o > 0 ? o : Number(w.replace(/,/g, '').replace(/(st|nd|rd|th)$/, ''));
};
const NUM = `(?:[\\d,]*\\d|${SMALL.join('|')})`, WHO = `[A-Z][\\w'-]+(?: [A-Z][\\w'-]+)?`;
const POS: Record<string, string> = { quarterback: 'QB', 'running back': 'RB', receiver: 'WR', 'tight end': 'TE', tackle: 'OT', guard: 'OG', center: 'C', 'defensive end': 'DE', 'defensive tackle': 'DT', linebacker: 'LB', corner: 'CB', safety: 'S', kicker: 'K', punter: 'P' };

/** The facts a sentence is checked against. `f`: this week's. `o`: how he came. */
interface Ground { f: Fact | undefined; o: Fact | undefined; when: When; names: Names; us: string }
type Groups = Record<string, string | undefined>;
type Rule = [RegExp, (g: Groups, c: Ground) => boolean];

const d = (f: Fact | undefined, k: string): string | number | boolean | undefined => f?.data[k];
const eq = (said: string | undefined, f: Fact | undefined, k: string): boolean => said !== undefined && value(said) === d(f, k);
const is = (c: Ground, ...kinds: string[]): boolean => !!c.f && kinds.includes(c.f.kind);
const game = (c: Ground): boolean => is(c, 'game');
const we = (c: Ground): number => d(c.f, 'us') as number;
const they = (c: Ground): number => d(c.f, 'them') as number;
const wonIt = (c: Ground): boolean => game(c) && we(c) > they(c);
const lostIt = (c: Ground): boolean => game(c) && we(c) < they(c);
const score = (g: Groups, c: Ground): boolean => value(g['hi']!) === Math.max(we(c), they(c)) && value(g['lo']!) === Math.min(we(c), they(c));
const by = (n: string | undefined, c: Ground): boolean => value(n!) === Math.abs(we(c) - they(c));
const back = (c: Ground): number => (c.o ? c.when.year - c.o.when.year : NaN);
const STATS: Rule[] = ([
  ['threw for (?<n>N) yards', 'py'], ['ran for (?<n>N) yards', 'ry'], ['caught passes for (?<n>N) yards', 'cy'], ['made (?<n>N) tackles?', 'tk'], ['had (?<n>N) sacks?', 'sk'],
  ['had (?<n>N) interceptions?', 'ik'], ['ran for (?<n>N) touchdowns?', 'rt'], ['caught (?<n>N) touchdowns?', 'ct'], ['threw (?<n>N) touchdown pass(?:es)?', 'pt'], ['caught (?<n>N) pass(?:es)?', 'rc'],
] as const).map(([re, st]) => [rx(`\\b${re}\\b`), (g, c) => is(c, 'big_game') && d(c.f, 'st') === st && eq(g['n'], c.f, 'n')]);
const CAREER: Record<string, string> = { 'passing yard': 'py', 'rushing yard': 'ry', 'receiving yard': 'cy', 'touchdown passes': 'pt', 'rushing touchdown': 'rt', 'receiving touchdown': 'ct', sack: 'sk', tackle: 'tk', interception: 'ik', catche: 'rc' };

/** N is a number and P a name inside a rule. */
function rx(s: string): RegExp { return new RegExp(s.replace(/\bN\b/g, NUM).replace(/\bP\b/g, WHO), 'i'); }
const SCORE = '(?<hi>\\d+)–(?<lo>\\d+)';
const season = (c: Ground): boolean => d(c.f, 'season') === true;

export const RULES: Rule[] = [
  // Games: who won, by what.
  [rx(`${SCORE}(?:,)? over `), (g, c) => wonIt(c) && score(g, c)],
  [rx(` beat [^.]*${SCORE}`), (g, c) => wonIt(c) && score(g, c)],
  [rx(` beaten, ${SCORE}`), (g, c) => wonIt(c) && score(g, c)],
  [rx(`(?:lost to|loss to|won it) [^.]*?${SCORE}`), (g, c) => lostIt(c) && score(g, c)],
  [rx(`${SCORE} to |${SCORE.replace('hi', 'hi2').replace('lo', 'lo2')}, (?:the wrong way|and .* had the)`), (g, c) => lostIt(c) && score({ hi: g['hi'] ?? g['hi2'], lo: g['lo'] ?? g['lo2'] }, c)],
  [rx(`${SCORE}, and the record`), (g, c) => wonIt(c) && score(g, c)],
  [rx('had the (?<n>\\d+)$'), (g, c) => lostIt(c) && value(g['n']!) === they(c)],
  [rx('(?:past .*, to|by way of|a win over|the first win|back from .* with a win|a good trip|visited and beaten)'), (_, c) => wonIt(c)],
  [rx('(?:had the better of|beaten by|nothing to bring home|did not pay|, after |^lost)'), (_, c) => is(c, 'return') || lostIt(c)],
  [rx('(?:back from .* with|a good trip to|visited and)'), (_, c) => d(c.f, 'home') === false],
  [rx('(?:bring home from|the trip to)'), (_, c) => d(c.f, 'home') === false],
  [rx('first win'), (_, c) => wonIt(c) && d(c.f, 'w') === 1],
  [rx('overtime'), (_, c) => d(c.f, 'ot') === true && (wonIt(c) || lostIt(c))],
  [rx('^lost in overtime'), (_, c) => lostIt(c)],
  [rx('(?:to beat|, in overtime)'), (_, c) => wonIt(c)],
  [rx('(?<n>N) points? (?:was|were) plenty'), (g, c) => wonIt(c) && by(g['n'], c)],
  [rx('^by (?<n>N) points?, over'), (g, c) => wonIt(c) && by(g['n'], c)],
  [rx('(?<n>N) points? better than'), (g, c) => wonIt(c) && by(g['n'], c)],
  [rx('(?<n>N) points? (?:short|behind)'), (g, c) => lostIt(c) && by(g['n'], c)],
  [rx('(?:short|lost,) by (?<n>N) points?'), (g, c) => lostIt(c) && by(g['n'], c)],
  [rx(', by (?<n>N) points?$'), (g, c) => game(c) && by(g['n'], c)],
  // "Boise by 24" in a headline: the city named is the winner or the beaten side as the week's reader knows; only the size is said.
  [rx('^[A-Z][\\w. ]+ by (?<n>N)$'), (g, c) => lostIt(c) && by(g['n'], c)],
  [rx('an? (?<n>N)-point (?<w>win|loss)'), (g, c) => by(g['n'], c) && (g['w'] === 'win' ? wonIt(c) : lostIt(c))],
  [rx('(?<n>\\d+) points, and .* well beaten'), (g, c) => wonIt(c) && value(g['n']!) === we(c) && we(c) - they(c) >= 14],
  [rx('well beaten by'), (_, c) => they(c) - we(c) >= 14],
  [rx('held to (?<n>\\d+)|^(?<m>\\d+) points were all'), (g, c) => game(c) && value((g['n'] ?? g['m'])!) === they(c)],
  [rx('did not score'), (_, c) => they(c) === 0],
  [rx('^(?<n>\\d+) to nothing'), (g, c) => they(c) === 0 && value(g['n']!) === we(c)],
  [rx('^(?<n>\\d+) points were not enough'), (g, c) => lostIt(c) && value(g['n']!) === we(c)],
  [rx('^(?<n>\\d+) points were enough, because .* had (?<m>\\d+)'), (g, c) => wonIt(c) && value(g['n']!) === we(c) && value(g['m']!) === they(c)],
  [rx('^(?<n>\\d+) points against'), (g, c) => value(g['n']!) === we(c)],
  [rx('^no points against'), (_, c) => we(c) === 0],
  [rx('(?<n>\\d+) points for and (?<m>\\d+) against'), (g, c) => value(g['n']!) === we(c) && value(g['m']!) === they(c)],
  [rx(' put up (?<n>\\d+) on .* gave back (?<m>\\d+)'), (g, c) => value(g['n']!) === we(c) && value(g['m']!) === they(c)],
  [rx('scored (?<n>\\d+), .* (?<m>\\d+)$'), (g, c) => value(g['n']!) === they(c) && value(g['m']!) === we(c)],
  [rx('^(?<a>[A-Z][\\w. ]+) (?<n>\\d+), (?<b>[A-Z][\\w. ]+) (?<m>\\d+)$'), (g, c) => game(c) && value(g['a'] === c.us ? g['n']! : g['m']!) === we(c) && value(g['a'] === c.us ? g['m']! : g['n']!) === they(c)],
  [rx('^(?<n>\\d+) each|level with'), (_, c) => we(c) === they(c)],
  // Any record: "for 5–3", "is 5–3", "that is 5–3", "to 5–3", "and 5–3 on the year", "5–3, after Boise".
  [/(?:\bfor|\bis|makes it|went to|over .*, and|past .*, to|a win over .*, and) (?<w>\d+)–(?<l>\d+)(?:–(?<t>\d+))?(?= on the year|$)/i, (g, c) => eq(g['w'], c.f, 'w') && eq(g['l'], c.f, 'l') && value(g['t'] ?? '0') === (d(c.f, 't') ?? 0)],
  [/^(?<w>\d+)–(?<l>\d+)(?:–(?<t>\d+))?, (?:by way of|after)/, (g, c) => eq(g['w'], c.f, 'w') && eq(g['l'], c.f, 'l') && value(g['t'] ?? '0') === (d(c.f, 't') ?? 0)],

  // Arrivals.
  [rx('pick (?<n>N)\\b(?! of)'), (g, c) => eq(g['n'], is(c, 'drafted') ? c.f : c.o, 'pick')],
  [rx('(?<n>\\w+)[- ]round(?! in)'), (g, c) => eq(g['n'], is(c, 'drafted') ? c.f : c.o, 'round')],
  [rx('(?<n>N) players (?:went|were picked) before'), (g, c) => value(g['n']!) === ((is(c, 'drafted') ? d(c.f, 'pick') : d(c.o, 'pick')) as number) - 1],
  [rx('took him there'), (_, c) => is(c, 'drafted')],
  [rx('pick (?<n>N) of (?<y>\\d{4})'), (g, c) => eq(g['n'], c.o, 'pick') && value(g['y']!) === c.o?.when.year],
  [rx('(?<n>\\w+)[- ]round(?: pick)? in (?<y>\\d{4})'), (g, c) => eq(g['n'], c.o, 'round') && value(g['y']!) === c.o?.when.year],
  [rx('in the (?<n>\\w+) round, (?<m>N) years? ago'), (g, c) => eq(g['n'], c.o, 'round') && value(g['m']!) === back(c)],
  [rx('^In (?<y>\\d{4}), '), (g, c) => value(g['y']!) === c.o?.when.year],
  [rx('(?:signed here in|been here since) (?<y>\\d{4})'), (g, c) => c.o?.kind === 'signed' && value(g['y']!) === c.o.when.year],
  [rx('came (?<m>N) years? ago, as a free agent'), (g, c) => c.o?.kind === 'signed' && value(g['m']!) === back(c)],
  [rx(' (?:signs|adds \\w+|is new here)$|^New at|has a new team'), (_, c) => is(c, 'signed')],
  [rx('(?:for|gave .*|runs|and has|deal for) (?<n>N) years?'), (g, c) => is(c, 'signed', 'kept') && eq(g['n'], c.f, 'years')],
  [rx('(?<n>N) more$'), (g, c) => is(c, 'kept') && eq(g['n'], c.f, 'years')],
  [rx(' (?:stays|is not going anywhere)$|^More of|keeps|signed again| kept |had the chance to leave'), (_, c) => is(c, 'kept')],
  [rx('(?:been here|after) (?<n>N) seasons?'), (g, c) => is(c, 'kept', 'retired') && eq(g['n'], c.f, 'seasons')],
  [rx('(?:: )(?<n>N) seasons?, and done'), (g, c) => is(c, 'retired') && eq(g['n'], c.f, 'seasons')],

  // The work.
  [rx(' starts$|gets a turn|first start|from the first snap|started at|had not done that before'), (_, c) => is(c, 'first_start') || (is(c, 'big_game') && d(c.f, 'best') === true)],
  ...STATS,
  [rx('(?:never had more|most of his career|no game of his|the best of|had not done that before)'), (_, c) => is(c, 'first_start') || d(c.f, 'best') === true],
  [rx('^(?:Mostly|A day for) '), (_, c) => is(c, 'big_game')],
  [rx('(?<n>N) (?:career )?(?<u>passing yard|rushing yard|receiving yard|touchdown passes|rushing touchdown|receiving touchdown|sack|tackle|interception|catche)s?\\b.*(?:career|one man)|(?<n2>N) career (?<u2>passing yard|rushing yard|receiving yard|touchdown passes|rushing touchdown|receiving touchdown|sack|tackle|interception|catche)s?'),
    (g, c) => is(c, 'milestone') && eq(g['n'] ?? g['n2'], c.f, 'n') && CAREER[(g['u'] ?? g['u2'])!.toLowerCase()] === d(c.f, 'st')],
  [rx('^(?<n>[\\d,]+) for |reaches (?<m>[\\d,]+)$'), (g, c) => is(c, 'milestone') && eq(g['n'] ?? g['m'], c.f, 'n')],
  [rx(' sits$|a new man where|lost his place|no longer the first'), (_, c) => is(c, 'lost_job')],

  // Hurt and back.
  [rx('(?:out|miss|without \\D*? for) (?<n>N) weeks?'), (g, c) => is(c, 'injury') && !season(c) && eq(g['n'], c.f, 'weeks')],
  [rx('^(?<n>N) weeks? without'), (g, c) => is(c, 'injury') && !season(c) && eq(g['n'], c.f, 'weeks')],
  [rx(' (?:is|got) hurt'), (_, c) => is(c, 'injury')],
  [rx('done for the year|this season$|his season is over|the season ended early'), (_, c) => is(c, 'injury') && season(c)],
  [rx('the injury is an? (?<n>.+)$'), (g, c) => String(d(c.f, 'what')).replace(/_/g, ' ') === g['n']],
  [rx(' is back$|played again|he is back|returned$| again, after'), (_, c) => is(c, 'return')],
  [rx('(?:after|missing|missed) (?<n>N) games?|^(?<m>N) games? went by without'), (g, c) => is(c, 'return') && eq(g['n'] ?? g['m'], c.f, 'missed')],

  // Endings.
  [rx('retire[sd]|is finished$|^the last of|has stopped playing|that was it for'), (_, c) => is(c, 'retired')],
  [rx('\\b(?:at|is) (?<n>\\d+)\\b(?!–)'), (g, c) => is(c, 'retired', 'signed') && eq(g['n'], c.f, 'age')],
  [rx(' is gone$|next year$'), (_, c) => is(c, 'left')],
  [rx('released|was let go'), (_, c) => d(c.f, 'how') === 'released'],
  [rx('contract ran out|deal was up'), (_, c) => d(c.f, 'how') === 'expired'],
  [rx('traded|in a trade'), (_, c) => d(c.f, 'how') === 'traded'],
  // A week with nothing in it: true when nothing is cited.
  [rx('^(?:a quiet week|nothing to add this week|no news, which is news|nothing much|a week off from the news)$'), (_, c) => !c.f],
];

export const sentences = (s: string): string[] => s.split(/(?<!\bSt)\.(?:\s+|$)/).filter(Boolean);

/** Everything wrong with a printed line, in words; empty when every claim holds. */
export function readBack(item: Item, when: When, team: string, facts: ReadonlyMap<string, Fact>, names: Names): string[] {
  const cited = item.facts.map((id) => facts.get(id)), wrong: string[] = [];
  if (cited.some((f) => !f)) wrong.push(`points at a fact that isn't there: ${item.facts.join(', ')}`);
  const ground: Ground = { f: cited[0], o: cited[1], when, names, us: names.team(team) };
  if (/[!“”"]|\{|\}|undefined|NaN|null/.test(item.text)) wrong.push('has a mark or a hole in it');
  const men = item.players.map((id) => names.player(id)!);
  for (const s of sentences(item.text)) {
    let read = 0;
    for (const [re, holds] of RULES) {
      const m = re.exec(s);
      if (!m) continue;
      read++;
      if (!holds(m.groups ?? {}, ground)) wrong.push(`"${s}" is not what the facts say (${re.source.slice(0, 60)})`);
    }
    if (!read) wrong.push(`"${s}" says something nobody checks`);
    const at = /\bat (?:the )?(quarterback|running back|receiver|tight end|tackle|guard|center|defensive end|defensive tackle|linebacker|corner|safety|kicker|punter)\b/i.exec(s);
    if (at && POS[at[1]!.toLowerCase()] !== String(d(ground.f, 'slot') ?? d(ground.f, 'pos')).replace(/\d+$/, '')) wrong.push(`"${s}": not his position`);
    // Every name in it is ours, theirs or his.
    let rest = s.replace(ground.us, '');
    for (const k of ['vs', 'from', 'to']) { const v = d(ground.f, k); if (typeof v === 'string') rest = rest.replaceAll(names.team(v), ''); }
    for (const p of men) rest = rest.replaceAll(`${p.first} ${p.last}`, '').replaceAll(p.last, '');
    const stray = [...rest.matchAll(/(?<!^)(?<![.?:] )\b[A-Z][a-z]+/g)].map((m) => m[0]);
    if (stray.length) wrong.push(`"${s}" names ${stray.join(', ')}, who isn't in its facts`);
  }
  return wrong;
}
