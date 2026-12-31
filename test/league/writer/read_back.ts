/**
 * Reads a printed line back and works out again, from the facts it points at, everything it claims. It knows nothing
 * of the phrases (words.ts) or the pairs (pairs.ts): it knows English shapes ("A 24–17 loss at Boise" says we lost,
 * there, by that) and does its own arithmetic. A sentence no rule understands is itself a failure, so a new phrase
 * can't claim something nobody checks.
 */
import type { Story } from '../../../src/league/writer/threads';
import type { Fact, Item, Take, When } from '../../../src/league/writer/types';

const SMALL = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const ORD = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];
/** "three", "3", "third", "1,204" → a number. */
export const value = (s: string): number => {
  const w = s.toLowerCase(), i = SMALL.indexOf(w), o = ORD.indexOf(w);
  return i >= 0 ? i : o > 0 ? o : Number(w.replace(/,/g, '').replace(/(st|nd|rd|th)$/, ''));
};
/** "$4.2 million" and "$850,000" → thousands. */
const dollars = (s: string): number => (s.includes('million') ? Math.round(parseFloat(s.slice(1)) * 10) * 100 : Number(s.slice(1).replace(/,/g, '')) / 1000);

const NUM = `(?:\\d[\\d,]*(?:st|nd|rd|th)?|${[...SMALL, ...ORD.slice(1)].reverse().map((w) => `[${w[0]!.toUpperCase()}${w[0]}]${w.slice(1)}`).join('|')})\\b`;
const POSITIONS: Record<string, string[]> = {
  quarterback: ['QB'], 'running back': ['RB'], receiver: ['WR', 'X', 'Z', 'H'], 'tight end': ['TE', 'Y'], tackle: ['OT'], 'left tackle': ['LT'], 'right tackle': ['RT'], guard: ['OG'], 'left guard': ['LG'], 'right guard': ['RG'],
  center: ['C'], 'defensive end': ['DE', 'LE', 'RE'], 'defensive tackle': ['DT', 'LDT', 'RDT'], linebacker: ['LB'], 'outside linebacker': ['WLB', 'SLB'], 'middle linebacker': ['MLB'],
  corner: ['CB', 'CB1', 'CB2'], 'nickel corner': ['NB'], safety: ['S'], 'free safety': ['FS'], 'strong safety': ['SS'], kicker: ['K'], punter: ['P'],
};
const POS = `(?<pos>${Object.keys(POSITIONS).sort((a, b) => b.length - a.length).join('|')})`;
const UNIT: Record<string, string> = {
  'passing yard': 'py', 'rushing yard': 'ry', 'receiving yard': 'cy', 'touchdown pass': 'pt', 'rushing touchdown': 'rt', 'receiving touchdown': 'ct', sack: 'sk', tackle: 'tk', 'interceptions? thrown': 'pi', interception: 'ik',
};
const DEED: [string, string][] = [
  ['threw for N yards', 'py'], ['ran for N yards', 'ry'], ['caught passes for N yards', 'cy'], ['made N tackles?', 'tk'], ['(?<!and )had N sacks?', 'sk'], ['had N interceptions?', 'ik'],
  ['ran for N touchdowns?', 'rt'], ['caught N touchdowns?', 'ct'], ['threw N touchdown pass(?:es)?', 'pt'], ['threw N interceptions?', 'pi'],
];

type Data = string | number | boolean | undefined;
const d = (f: Fact | undefined, k: string): Data => f?.data[k];
const num = (f: Fact | undefined, k: string): number => Number(d(f, k));
const isBefore = (a: When, b: When): boolean => a.year < b.year || (a.year === b.year && a.week < b.week);
const tally = (gs: readonly Fact[]): string => { const c = (x: (g: Fact) => boolean): number => gs.filter(x).length, t = c((g) => num(g, 'us') === num(g, 'them')); return `${c((g) => num(g, 'us') > num(g, 'them'))}–${c((g) => num(g, 'us') < num(g, 'them'))}${t ? `–${t}` : ''}`; };

export interface Ground { cited: Fact[]; now: Fact[]; when: When; city: string; take?: Take; story?: Story; text: string }
type G = Record<string, string>;
/** A shape, and whether the facts bear it out. More than one may match a sentence; all that do must hold. */
type Rule = [RegExp, (g: G, c: Ground, s: string) => boolean];

const of = (c: Ground, ...kinds: string[]): Fact | undefined => c.now.find((f) => kinds.includes(f.kind));
const gameNow = (c: Ground): Fact | undefined => of(c, 'game');
/** The fact that has a week's score in it. */
const scored = (c: Ground): Fact | undefined => of(c, 'game', 'champion', 'old_team');
const scoreOf = (f: Fact | undefined, hi: string, lo: string): boolean => !!f && Math.max(num(f, 'us'), num(f, 'them')) === value(hi) && Math.min(num(f, 'us'), num(f, 'them')) === value(lo);
const won = (f: Fact | undefined): boolean => num(f, 'us') > num(f, 'them');
const lost = (f: Fact | undefined): boolean => num(f, 'us') < num(f, 'them');
const old = (c: Ground, kind: string): Fact | undefined => c.cited.filter((f) => f.kind === kind && isBefore(f.when, c.when)).sort((a, b) => (isBefore(a.when, b.when) ? 1 : -1))[0];
const man = (c: Ground): Fact | undefined => c.cited.find((f) => f.players.length > 0);
const recordOf = (f: Fact | undefined, s: string): boolean => { const [w, l, t] = s.split('–').map(Number); return num(f, 'w') === w && num(f, 'l') === l && (Number(d(f, 't')) || 0) === (t ?? 0); };
const deal = (c: Ground): Fact | undefined => of(c, 'kept', 'signed', 'check_in') ?? c.cited.find((f) => (f.kind === 'kept' || f.kind === 'signed') && f.when.year === c.when.year);
const money = (s: string, f: Fact | undefined): boolean => Math.abs(dollars(s) - num(f, 'apy')) <= (s.includes('million') ? 50 : 0);
const season = (c: Ground): Fact[] => c.cited.filter((f) => f.kind === 'game' && f.when.year === c.when.year && f.when.week < 100).sort((a, b) => a.when.week - b.when.week);
const since = (c: Ground): number => c.when.year - num(man(c), 'joined');

/** N and M are numbers, S a score, R a record, CASH money, POS a position. A letter used in two alternatives is one value: whichever matched. */
function rule(shape: string, holds: Rule[1]): Rule {
  const seen = new Map<string, number>();
  const src = shape.replace(/\bN\b/g, `(?<n>${NUM})`).replace(/\bM\b/g, `(?<m>${NUM})`).replace(/\bS\b/g, '(?<hi>\\d+)–(?<lo>\\d+)').replace(/\bR\b/g, '(?<r>\\d+–\\d+(?:–\\d+)?)')
    .replace(/\bCASH\b/g, '(?<cash>\\$[\\d.,]*\\d(?: million)?)').replace(/\bPOS\b/g, POS)
    .replace(/\(\?<(\w+)>/g, (_, k: string) => { const i = seen.get(k) ?? 0; seen.set(k, i + 1); return i ? `(?<${k}__${i}>` : `(?<${k}>`; });
  return [new RegExp(src), (g, c, s) => { const one: G = {}; for (const [k, v] of Object.entries(g)) if (v !== undefined) one[k.split('__')[0]!] ??= v; return holds(one, c, s); }];
}
const n = (g: G): number => value(g['n']!);
const m = (g: G): number => value(g['m']!);

export const RULES: Rule[] = [
  // --- a game: who won, by what
  rule('\\b[Aa]n? S win', (g, c) => won(gameNow(c)) && scoreOf(gameNow(c), g['hi']!, g['lo']!)),
  rule('\\b[Aa]n? S loss', (g, c) => lost(gameNow(c)) && scoreOf(gameNow(c), g['hi']!, g['lo']!)),
  rule('^(?<who>.+) (?:beat|won) (?:.+ )?in week N(?:, too)?, S', (g, c, s) => { const f = c.cited.find((x) => x.kind === 'game' && x.when.year === c.when.year && x.when.week === n(g)); return !!f && isBefore(f.when, c.when) && scoreOf(f, g['hi']!, g['lo']!) && d(f, 'vs') === d(gameNow(c), 'vs') && (g['who'] === c.city ? won(f) : lost(f)) && !/ beat .* beat /.test(s); }),
  rule('and again now, S', (g, c) => { const f = c.cited.find((x) => x.kind === 'game' && x.when.year === c.when.year && isBefore(x.when, c.when)); return scoreOf(gameNow(c), g['hi']!, g['lo']!) && won(f) === won(gameNow(c)); }),
  rule('^(?<who>.+) won this one,? S$', (g, c) => scoreOf(gameNow(c), g['hi']!, g['lo']!) && (g['who'] === c.city ? won(gameNow(c)) : lost(gameNow(c)))),
  rule('^Two games with .+ this year, two (?<w>wins|losses): S and (?<r>\\d+–\\d+)$', (g, c) => { const both = season(c).filter((f) => d(f, 'vs') === d(gameNow(c), 'vs')); return both.length === 2 && scoreOf(both[0], g['hi']!, g['lo']!) && scoreOf(both[1], ...(g['r']!.split('–') as [string, string])) && both.every(g['w'] === 'wins' ? won : lost); }),
  rule('^(?:The last time these two played, in (?<y>\\d{4}), )(?<who>.+) won S$', (g, c) => { const f = old(c, 'game'); return f?.when.year === value(g['y']!) && scoreOf(f, g['hi']!, g['lo']!) && (g['who'] === c.city ? won(f) : lost(f)); }),
  rule('^(?<who>.+) won S the last time, in (?<y>\\d{4})', (g, c) => { const f = old(c, 'game'); return f?.when.year === value(g['y']!) && lost(f) && scoreOf(f, g['hi']!, g['lo']!) && g['who'] !== c.city; }),
  rule('beat .+ S the last time, in (?<y>\\d{4})$', (g, c) => { const f = old(c, 'game'); return f?.when.year === value(g['y']!) && won(f) && scoreOf(f, g['hi']!, g['lo']!); }),
  rule('^This time it was S to ', (g, c) => won(gameNow(c)) && scoreOf(gameNow(c), g['hi']!, g['lo']!)),
  rule('^This time it lost, S$', (g, c) => lost(gameNow(c)) && scoreOf(gameNow(c), g['hi']!, g['lo']!)),
  rule('^In (?<y>\\d{4}) .+ lost to .+, S$', (g, c) => { const f = old(c, 'game'); return f?.when.year === value(g['y']!) && lost(f) && scoreOf(f, g['hi']!, g['lo']!); }),
  rule('^This was S, the other way$', (g, c) => won(gameNow(c)) && scoreOf(gameNow(c), g['hi']!, g['lo']!)),
  rule('^(?<who>.+) lost to .+ in (?<y>\\d{4}), S, and won this one (?<r>\\d+–\\d+)$', (g, c) => { const f = old(c, 'game'); return f?.when.year === value(g['y']!) && won(f) && scoreOf(f, g['hi']!, g['lo']!) && lost(gameNow(c)) && scoreOf(gameNow(c), ...(g['r']!.split('–') as [string, string])); }),
  rule('^(?!It |They )(?<who>.+) beat (?!.*(?: in week | playoffs| the last time))(?<whom>.+?),? S(?: and is R)?$', (g, c) => { const f = scored(c); return (g['who'] === c.city ? won(f) : g['whom'] === c.city && lost(f)) && scoreOf(f, g['hi']!, g['lo']!) && (!g['r'] || recordOf(f, g['r'])); }),
  rule('^(?:The final was |It beat .+, )S', (g, c) => won(scored(c)) && scoreOf(scored(c), g['hi']!, g['lo']!)),
  rule('beat .+ S in the (?:N round|final)', (g, c) => won(scored(c)) && scoreOf(scored(c), g['hi']!, g['lo']!) && (g['n'] ? n(g) === num(gameNow(c), 'round') : of(c, 'champion') !== undefined)),
  rule('^They beat .+ S$', (g, c) => lost(gameNow(c)) && scoreOf(gameNow(c), g['hi']!, g['lo']!)),
  rule('^(?<who>.+) beat them S and is R$', (g, c) => won(gameNow(c)) && scoreOf(gameNow(c), g['hi']!, g['lo']!) && recordOf(gameNow(c), g['r']!)),
  rule('came in at R and (?<w>lost|won anyway), S$', (g, c) => { const f = gameNow(c); return [num(f, 'vw'), num(f, 'vl'), ...(num(f, 'vt') ? [num(f, 'vt')] : [])].join('–') === g['r'] && scoreOf(f, g['hi']!, g['lo']!) && (g['w'] === 'lost' ? won(f) : lost(f)); }),
  rule('had been R$', (g, c) => { const f = gameNow(c); return [num(f, 'vw'), num(f, 'vl'), ...(num(f, 'vt') ? [num(f, 'vt')] : [])].join('–') === g['r']; }),
  rule('(?:^| )(?:lost to .+?,?|won it|won the final) S(?: and is R)?$', (g, c) => { const f = scored(c); return (lost(f) && scoreOf(f, g['hi']!, g['lo']!) && (!g['r'] || recordOf(f, g['r']))) || c.cited.some((x) => isBefore(x.when, c.when) && lost(x) && scoreOf(x, g['hi']!, g['lo']!)); }),
  rule('^(?<who>.+) got to the final and lost it, S', (g, c) => lost(gameNow(c)) && d(gameNow(c), 'final') === true && scoreOf(gameNow(c), g['hi']!, g['lo']!)),
  rule(' won S in the N round of the playoffs, and the season is over$', (g, c) => lost(gameNow(c)) && scoreOf(gameNow(c), g['hi']!, g['lo']!) && n(g) === num(gameNow(c), 'round')),
  rule('^The season ended S against .+, in the N round$', (g, c) => lost(gameNow(c)) && scoreOf(gameNow(c), g['hi']!, g['lo']!) && n(g) === num(gameNow(c), 'round')),
  rule('^An? R season ended in the N round, S to ', (g, c) => lost(gameNow(c)) && recordOf(gameNow(c), g['r']!) && scoreOf(gameNow(c), g['hi']!, g['lo']!) && n(g) === num(gameNow(c), 'round')),
  rule('^An? R team is still playing$', (g, c) => won(gameNow(c)) && recordOf(gameNow(c), g['r']!) && c.when.week > 100),
  rule('^The season goes on$', (_, c) => won(gameNow(c)) && c.when.week > 100 && d(gameNow(c), 'final') === false),
  rule('^In the N round it was (?<a>.+) (?<x>\\d+), (?<b>.+) (?<y>\\d+)$', (g, c) => g['a'] === c.city && value(g['x']!) === num(gameNow(c), 'us') && value(g['y']!) === num(gameNow(c), 'them') && n(g) === num(gameNow(c), 'round')),
  rule('^(?<x>\\d+) points were enough, because .+ had (?<y>\\d+)$', (g, c) => won(gameNow(c)) && value(g['x']!) === num(gameNow(c), 'us') && value(g['y']!) === num(gameNow(c), 'them')),
  rule('^An? (?:N)-point (?<w>win over|loss to) .+, S, for R$', (g, c) => { const f = gameNow(c); return n(g) === Math.abs(num(f, 'us') - num(f, 'them')) && scoreOf(f, g['hi']!, g['lo']!) && recordOf(f, g['r']!) && (g['w'] === 'win over' ? won(f) : lost(f)); }),
  rule('put up (?<x>\\d+) on .+ and gave back (?<y>\\d+)$', (g, c) => value(g['x']!) === num(gameNow(c), 'us') && value(g['y']!) === num(gameNow(c), 'them')),
  rule('^.+ scored (?<x>\\d+), .+ (?<y>\\d+)$', (g, c) => value(g['x']!) === num(gameNow(c), 'them') && value(g['y']!) === num(gameNow(c), 'us')),
  rule('finished S$|^Nobody won, (?<r>\\d+–\\d+)$', (g, c) => of(c, 'playoffs') !== undefined || num(gameNow(c), 'us') === num(gameNow(c), 'them') && scoreOf(gameNow(c), ...((g['r'] ?? `${g['hi']}–${g['lo']}`).split('–') as [string, string]))),
  rule('^(?:That is|The record is|The record went to|(?!The rest).+ is) R$', (g, c) => recordOf(gameNow(c) ?? of(c, 'playoffs', 'season'), g['r']!)),
  // A result beside the rest of the year.
  rule('^After as many games last year it was R$|^A year ago, at this point, it was R$', (g, c) => tally(c.cited.filter((f) => f.kind === 'game' && f.when.year === c.when.year - 1 && f.when.week < 100).sort((a, b) => a.when.week - b.when.week)) === g['r'] && c.cited.filter((f) => f.kind === 'game' && f.when.year === c.when.year - 1).length === season(c).length),
  rule('is R after an? S (?<w>win over|loss to) ', (g, c) => recordOf(gameNow(c), g['r']!) && scoreOf(gameNow(c), g['hi']!, g['lo']!) && (g['w'] === 'win over' ? won(gameNow(c)) : lost(gameNow(c)))),
  rule('is (?<a>[\\d–]+) at home and (?<b>[\\d–]+) away$', (g, c) => tally(season(c).filter((f) => d(f, 'home') === true)) === g['a'] && tally(season(c).filter((f) => d(f, 'home') === false)) === g['b'] && season(c).length === num(gameNow(c), 'w') + num(gameNow(c), 'l') + (Number(d(gameNow(c), 't')) || 0)),
  rule('^It is the N loss by three points or fewer this year$|is R, and N of the losses were by three points or fewer$', (g, c) => season(c).filter((f) => lost(f) && num(f, 'them') - num(f, 'us') <= 3).length === n(g) && (!g['r'] || recordOf(gameNow(c), g['r']))),
  rule('^The latest was S to ', (g, c) => lost(gameNow(c)) && scoreOf(gameNow(c), g['hi']!, g['lo']!)),
  rule('had not held anyone under (?<x>\\d+) this year$', (g, c) => { const was = season(c).filter((f) => f !== gameNow(c)).map((f) => num(f, 'them')); return Math.min(...was) === value(g['x']!) && num(gameNow(c), 'them') < value(g['x']!); }),
  rule('has (?<w>beaten|lost to) them N times in a row$', (g, c) => { const run = c.cited.filter((f) => f.kind === 'game' && d(f, 'vs') === d(gameNow(c), 'vs')); return run.length === n(g) && run.every(g['w'] === 'beaten' ? won : lost); }),
  // Points, against the rest of the year.
  rule('^(?<x>\\d+) points is the most .+ has (?<w>scored|allowed) this year$', (g, c) => { const k = g['w'] === 'scored' ? 'us' : 'them', gs = season(c); return value(g['x']!) === num(gameNow(c), k) && gs.every((f) => f === gameNow(c) || num(f, k) < value(g['x']!)) && tally(gs) === [d(gameNow(c), 'w'), d(gameNow(c), 'l'), ...(d(gameNow(c), 't') ? [d(gameNow(c), 't')] : [])].join('–'); }),
  rule('^(?:The most before it was|It had been) (?<x>\\d+)$', (g, c, s) => Math.max(...season(c).filter((f) => f !== gameNow(c)).map((f) => num(f, s.startsWith('The') ? 'us' : 'them'))) === value(g['x']!)),
  rule('had not scored more than (?<x>\\d+) in a game this year$', (g, c) => Math.max(...season(c).filter((f) => f !== gameNow(c)).map((f) => num(f, 'us'))) === value(g['x']!)),
  rule('^Against .+ it had (?<x>\\d+)$', (g, c) => num(gameNow(c), 'us') === value(g['x']!)),
  rule('^Nobody had scored more than (?<x>\\d+) on .+ this year$', (g, c) => Math.max(...season(c).filter((f) => f !== gameNow(c)).map((f) => num(f, 'them'))) === value(g['x']!)),
  rule('^(?!In ).+ had (?<x>\\d+)$', (g, c) => (gameNow(c) && !man(c) ? [num(gameNow(c), 'them'), num(gameNow(c), 'us')].includes(value(g['x']!)) : true)),
  // Two halves of a season.
  rule('^(?!The year before|Last year|The record|After as many|A year ago)(?:.+ was|The first part of the season was) (?<a>\\d[\\d–]*–\\d+)(?: and then went (?<b>[\\d–]+))?$', (g, c) => { const gs = season(c), k = g['a']!.split('–').reduce((a, x) => a + Number(x), 0); return tally(gs.slice(0, k)) === g['a'] && (!g['b'] || tally(gs.slice(k)) === g['b']) && c.text.includes(tally(gs.slice(k))); }),
  rule('^(?:It has gone|The rest of it is) (?<b>[\\d–]+)(?: since)?$', (g, c) => { const gs = season(c), k = g['b']!.split('–').reduce((a, x) => a + Number(x), 0); return tally(gs.slice(-k)) === g['b'] && gs.at(-1) === gameNow(c); }),
  rule('^That is R, and (?<w>home|the playoffs)$', (g, c) => recordOf(of(c, 'playoffs'), g['r']!) && d(of(c, 'playoffs'), 'made') === (g['w'] !== 'home')),
  // Runs, places, the playoffs.
  rule('(?:has (?<w1>won|lost) N in a row|last N have all been (?<w2>wins|losses)|[Ii]t is N straight (?<w3>win|loss)|^That is N straight (?<w4>loss)|^(?:That is N in a row|It is a run of N now|Make it N straight)$|N in a row now, and (?<w5>none))', (_, c, s) => { const f = of(c, 'streak'), x = value(new RegExp(NUM, 'i').exec(s.replace(/^It is a run/, ''))![0]); return !!f && d(f, 'over') === false && num(f, 'n') === x && (/lost|loss|none/.test(s) ? d(f, 'won') === false : d(f, 'won') === true); }),
  rule('(?:had (?<w>won|lost) N straight|ended a run of M (?<v>wins?|loss(?:es)?)|^The (?<k>\\d+|\\w+) before this one were all (?<u>wins|losses))', (g, c) => { const f = of(c, 'streak'), w = /^w/.test(g['w'] ?? g['v'] ?? g['u'] ?? ''); return !!f && d(f, 'over') === true && num(f, 'n') === value((g['n'] ?? g['m'] ?? g['k'])!) && d(f, 'won') === w; }),
  rule('^It (?<w>lost|won) this one$', (g, c) => d(of(c, 'streak'), 'over') === true && d(of(c, 'streak'), 'won') === (g['w'] === 'lost')),
  rule('is first in the division|That is first in the division|belongs to (?!someone)', (_, c) => d(of(c, 'first_place'), 'took') === true),
  rule('not first in the division|was first in the division|belongs to someone else|^A week ago it was first$', (_, c) => d(of(c, 'first_place'), 'took') === false || num(of(c, 'first_place'), 'was') === 1),
  rule('^A week ago it was N$', (g, c) => num(of(c, 'first_place'), 'was') === n(g)),
  rule('(?:^It is N now|.+ is N in the division)$', (g, c) => (d(of(c, 'first_place'), 'took') === true ? 1 : num(of(c, 'first_place'), 'place')) === n(g)),
  rule('[Ii]n the (?<y>\\d{4}) playoffs', (g, c) => value(g['y']!) === num(of(c, 'rematch'), 'year')),
  rule('^In the \\d{4} playoffs (?<who>.+) had won, S$|^(?<who2>.+) beat (?:them|.+) in the \\d{4} playoffs, (?<r>\\d+–\\d+)$', (g, c) => { const f = of(c, 'rematch'), who = (g['who'] ?? g['who2'])!; return scoreOf(f, ...((g['r'] ?? `${g['hi']}–${g['lo']}`).split('–') as [string, string])) && (who === c.city || who === `${c.city} had` ? won(f) : lost(f)); }),
  rule('playoffs it was S to |had beaten them in the \\d{4} playoffs, (?<r>\\d+–\\d+)', (g, c) => won(of(c, 'rematch')) && scoreOf(of(c, 'rematch'), ...((g['r'] ?? `${g['hi']}–${g['lo']}`).split('–') as [string, string]))),
  rule('^They played again this week$', (_, c) => of(c, 'rematch') !== undefined),
  rule('(?:seeded N$|as the N seed$)', (g, c) => d(of(c, 'playoffs'), 'made') === true && num(of(c, 'playoffs'), 'seed') === n(g)),
  rule('N years in a row without the playoffs$|^M years without the playoffs$', (g, c) => { const f = of(c, 'playoffs'), v = value((g['n'] ?? g['m'])!); return d(f, 'made') === false && Array.from({ length: v }, (_, i) => c.when.year - i).every((y) => c.cited.some((x) => x.kind === 'playoffs' && x.when.year === y && d(x, 'made') === false)); }),
  rule('after N years? without them$', (g, c) => d(of(c, 'playoffs'), 'made') === true && c.cited.filter((x) => x.kind === 'playoffs' && d(x, 'made') === false).length === n(g)),
  rule('(?:in the playoffs|first time) since (?<y>\\d{4})$|first time in the playoffs since (?<y>\\d{4})$', (g, c) => c.cited.some((x) => x.kind === 'playoffs' && x.when.year === value(g['y']!) && d(x, 'made') === true) && c.cited.filter((x) => x.kind === 'playoffs' && d(x, 'made') === false && x.when.year > value(g['y']!) && x.when.year < c.when.year).length === c.when.year - value(g['y']!) - 1),
  rule('is in the playoffs at R', (g, c) => recordOf(of(c, 'playoffs'), g['r']!)),
  rule('^.+ finished R$', (g, c, s) => (of(c, 'playoffs') && !s.includes(' and ') ? recordOf(of(c, 'playoffs'), g['r']!) : num(gameNow(c), 'us') === num(gameNow(c), 'them'))),
  rule('no playoffs this year$', (_, c) => d(of(c, 'playoffs'), 'made') === false),
  rule('(?:That is the end of the season|The season is over at R), N in the division$', (g, c) => d(of(c, 'playoffs'), 'made') === false && num(of(c, 'playoffs'), 'place') === n(g) && (!g['r'] || recordOf(of(c, 'playoffs'), g['r']))),
  rule('^(?:The regular season ended R|.+ finished R(?: and is in|, and there are))', (g, c) => recordOf(of(c, 'playoffs'), g['r']!)),
  // The year.
  rule('(?<!and then )(?:went|^This one was|^The record was) R(?: and| anyway|, |$)', (g, c) => recordOf(of(c, 'season') ?? of(c, 'playoffs'), g['r']!) ),
  rule('(?:^This one was R, |and finished )N in the division$', (g, c) => num(of(c, 'season'), 'place') === n(g)),
  rule('^(?:The year before it was|Last year was) R$', (g, c) => { const f = of(c, 'season'); return [num(f, 'pw'), num(f, 'pl'), ...(num(f, 'pt') ? [num(f, 'pt')] : [])].join('–') === g['r']; }),
  rule('scored (?<x>[\\d,]+) points and allowed (?<y>[\\d,]+)$', (g, c) => value(g['x']!) === num(of(c, 'season'), 'pf') && value(g['y']!) === num(of(c, 'season'), 'pa')),
  rule('was outscored over the year, (?<x>\\d+) to (?<y>\\d+), and went R anyway$', (g, c) => { const f = of(c, 'season'); return value(g['x']!) === num(f, 'pa') && value(g['y']!) === num(f, 'pf') && num(f, 'pf') < num(f, 'pa') && num(f, 'w') > num(f, 'l'); }),
  rule('outscored the people it played, (?<x>\\d+) to (?<y>\\d+)', (g, c) => { const f = of(c, 'season'); return value(g['x']!) === num(f, 'pf') && value(g['y']!) === num(f, 'pa') && num(f, 'pf') > num(f, 'pa'); }),
  rule('went R, the same as last year$', (g, c) => { const f = of(c, 'season'); return recordOf(f, g['r']!) && num(f, 'pw') === num(f, 'w') && num(f, 'pl') === num(f, 'l') && (num(f, 'pt') || 0) === (num(f, 't') || 0); }),
  rule('^None of the N seasons before it had as many wins$', (g, c) => d(of(c, 'season'), 'best') === true && num(of(c, 'season'), 'before') === n(g)),
  rule('^All N seasons before it had more wins$', (g, c) => d(of(c, 'season'), 'worst') === true && num(of(c, 'season'), 'before') === n(g)),
  rule('^It is the first title$|had never won one$', (_, c) => num(of(c, 'champion'), 'titles') === 1),
  rule('(?:^That is|has) N titles?(?: now)?$', (g, c) => num(of(c, 'champion'), 'titles') === n(g)),

  // --- how they came
  rule('(?<!that )\\b[Pp]ick (?<x>[\\d,]+)(?! ago)', (g, c) => num(man(c), 'pick') === value(g['x']!)),
  rule('(?:in the|a|the) N[- ]round(?: |$)(?! of the playoffs| it was)', (g, c, s) => /round (?:of the playoffs|it was)/.test(s) || c.when.week > 100 && !man(c) || num(man(c), 'round') === n(g)),
  rule('(?<x>[\\d,]+) players (?:went|were picked) before', (g, c) => num(man(c), 'pick') - 1 === value(g['x']!)),
  rule('^(?:He was (?:a \\w+-round pick|pick [\\d,]+)|.+ took him in the \\w+ round|He was still there at pick [\\d,]+) in (?<y>\\d{4})$', (g, c) => num(man(c), 'joined') === value(g['y']!) && d(man(c), 'how') === 'drafted'),
  rule('(?:[Pp]ick [\\d,]+|picked before .+|players were picked before him) in (?<y>\\d{4})|^In (?<z>\\d{4}), [\\d,]+ players', (g, c) => num(man(c), 'joined') === value((g['y'] ?? g['z'])!)),
  rule('round, N years? ago$', (g, c) => since(c) === n(g)),
  rule('^He came N years? ago, as a free agent$|^A trade brought him, M years? ago$', (g, c) => since(c) === value((g['n'] ?? g['m'])!) && d(man(c), 'how') === (g['n'] ? 'signed' : 'traded')),
  rule('^He (?:signed here in|has been here since) (?<y>\\d{4})$', (g, c) => num(man(c), 'joined') === value(g['y']!) && d(man(c), 'how') === 'signed'),
  rule('^He came in a trade in (?<y>\\d{4})$', (g, c) => num(man(c), 'joined') === value(g['y']!) && d(man(c), 'how') === 'traded'),
  rule('(?:this year, made|picked in the \\w+ round this year|was pick [\\d,]+ this year)', (_, c) => since(c) === 0),
  rule('^He starts at POS$|starts right away|already made him a starter', (_, c) => d(of(c, 'drafted'), 'starts') === true),
  rule('^.+ took him$|so .+ took him$', (_, c) => of(c, 'drafted') !== undefined),
  rule('(?<!playing )from (?<school>[A-Z][\\w. ]+?)(?:, in the \\w+ round| for .+|, a .+)?$', (g, c) => [d(man(c), 'origin'), d(man(c), 'fromName'), d(man(c), 'from')].includes(g['school']) || d(gameNow(c), 'vsName') === g['school'] || c.now.some((f) => d(f, 'name') === g['school'])),
  rule('(?:for|gave .+|took|deal,|got him is|got .+ a new deal,) N years?(?: |$|,)', (g, c) => num(deal(c), 'years') === n(g)),
  rule('(?<!is signed )for N more(?:$|,)|took N more$', (g, c) => num(of(c, 'kept', 'signed'), 'years') === n(g)),
  rule('^He will be (?<x>\\d+) in the last of them$', (g, c) => { const f = of(c, 'kept', 'signed'); return num(f, 'age') + num(f, 'years') - 1 === value(g['x']!); }),
  rule('CASH', (g, c) => money(g['cash']!, of(c, 'contract_year') ?? deal(c))),
  rule('signed before the season|before the season(?:,|$)', (_, c) => deal(c)?.when.year === c.when.year || of(c, 'check_in') !== undefined),
  rule('(?<!before it )(?<!it )(?<!this week )(?:is|was) (?<x>\\d+)(?: and|$)|at (?<y>\\d+)(?:$|, after)|, (?<z>\\d+)$|(?<w>\\d+) years old', (g, c, s) => { const x = value((g['x'] ?? g['y'] ?? g['z'] ?? g['w'])!); return /rated|points|scored|\d–/.test(s) || c.cited.some((f) => num(f, 'age') === x || num(f, 'now') === x || num(f, 'was') === x) || !man(c); }),
  rule('^.+ (?:was here before|had let .+ go|used to be here)', (_, c) => d(of(c, 'signed'), 'back') === true),
  rule('traded with|came in a trade from', (_, c) => of(c, 'traded_for') !== undefined),
  rule('^There is a new one|^The deal was up for|could have left|kept him for|kept (?!him).+, at|signed to stay|signed for N more|a new deal|^He signed for|^He took', (_, c) => of(c, 'kept', 'contract_year', 'signed') !== undefined || deal(c) !== undefined),
  rule('has been here N seasons?|^After M seasons? here|^It has been (?<x>\\w+) seasons? here|^That is (?<y>\\w+) seasons? ago$|still here (?<z>\\w+) seasons? later|^(?<v>[\\w]+) seasons? after he came', (g, c) => num(man(c), 'seasons') === value((g['n'] ?? g['m'] ?? g['x'] ?? g['y'] ?? g['z'] ?? g['v'])!)),
  rule('(?<!first )came in (?<y>\\d{4})', (g, c) => num(man(c), 'joined') === value(g['y']!)),
  rule('started (?<x>[\\w,]+) of (?<y>\\d+) games', (g, c) => { const f = of(c, 'kept', 'player_season'); return (num(f, 'started') || num(f, 'starts')) === value(g['x']!) && num(f, 'of') === value(g['y']!); }),
  rule('^(?<x>\\w+) starts? in (?<y>\\d+) games', (g, c) => num(of(c, 'kept'), 'started') === value(g['x']!) && num(of(c, 'kept'), 'of') === value(g['y']!)),
  rule('started every game|^All (?<x>\\d+) games|he started all (?<y>\\d+)$', (g, c) => { const f = of(c, 'kept', 'player_season'), k = num(f, 'of'); return (num(f, 'started') || num(f, 'starts')) === k && (!(g['x'] ?? g['y']) || value((g['x'] ?? g['y'])!) === k); }),
  rule('last year of his deal|last season .+ is signed for|^He is signed for one more', (_, c) => of(c, 'contract_year') !== undefined),
  rule('(?<a>rated|is) (?<x>\\d+)(?: now)?$|^A year ago it was (?<y>\\d+)$|^Last year it was (?<z>\\d+)$|(?:was rated|rated) (?<w>\\d+)', (g, c) => { const f = of(c, 'growth'); return !f || [num(f, 'was'), num(f, 'now'), num(f, 'age')].includes(value((g['x'] ?? g['y'] ?? g['z'] ?? g['w'])!)); }),
  rule('(?:Last year|A year ago) it was (?<x>\\d+)$|was rated (?<y>\\d+) last year|^Last year .+ was rated (?<z>\\d+)$', (g, c) => num(of(c, 'growth'), 'was') === value((g['x'] ?? g['y'] ?? g['z'])!)),
  rule('^(?:He|.+) is (?<x>\\d+) (?:now, )?and rated (?<y>\\d+)$', (g, c) => num(of(c, 'growth'), 'age') === value(g['x']!) && num(of(c, 'growth'), 'now') === value(g['y']!)),
  rule('^This year it is (?<x>\\d+)$|^.+ is rated (?<y>\\d+)$', (g, c) => num(of(c, 'growth'), 'now') === value((g['x'] ?? g['y'])!)),

  // --- the job
  rule('(?:is first at|up to first at|has the job at|took the job at|^The) POS (?:now|from|is)|^He has the job at (?<p2>.+)$', (_, c) => of(c, 'won_job') !== undefined),
  rule('^(?<a>.+) took the job at .+ from (?<b>.+)$|^(?:.+, where )?(?<b2>.+?) had been$|^(?<b3>.+) was, and has left$|^(?<b4>.+) is gone$', (g, c) => { const f = of(c, 'won_job'), b = g['b'] ?? g['b2'] ?? g['b3'] ?? g['b4']; return (!f && of(c, 'left') !== undefined) || (d(f, 'from') === b && (!(g['b3'] ?? g['b4']) || d(f, 'gone') === true)); }),
  rule('no longer first at [^:]+(?:: (?<b>.+) is)?$|lost his place at .+ to (?<b>.+)$', (g, c) => of(c, 'lost_job') !== undefined && (!g['b'] || d(of(c, 'lost_job'), 'to') === g['b'])),
  rule('^(?<b>[A-Z][\\w.\'-]+ [^:]+) is$', (g, c) => d(of(c, 'lost_job'), 'to') === g['b']),
  rule('never started before|(?:made|came) (?:the|his) first start(?! in week)|first start of his career|for the first time$|His first start came', (_, c) => of(c, 'first_start', 'first_touchdown') !== undefined),
  rule('played N games? (?:without a start|before anyone)', (g, c) => num(of(c, 'first_start'), 'games') === n(g)),
  rule('^He started this one, at|^.+ was the first$|^He started (?:at|against) ', (_, c) => of(c, 'first_start') !== undefined),
  rule('(?:^With (?<a>.+?) hurt,|^(?<b>.+) was hurt, so| for (?<e>.+), who is hurt$)', (g, c) => d(of(c, 'stand_in'), 'for') === (g['a'] ?? g['b'] ?? g['e'])),
  rule('has started N games?(?: so far)?$', (g, c) => num(of(c, 'check_in'), 'starts') === n(g)),
  rule('^He has not started a game$', (_, c) => num(of(c, 'check_in'), 'starts') === 0),

  rule('starts at POS now$|has moved .+, to POS$', (g, c) => POSITIONS[g['pos']!]!.includes(String(d(of(c, 'moved'), 'slot')))),
  // Somewhere else.
  rule('^.+ had N .+ for (?<v>[A-Z][^,]+?)(?: this year)?$', (g, c) => !of(c, 'elsewhere') || (num(of(c, 'elsewhere'), 'n') === n(g) && d(of(c, 'elsewhere'), 'withName') === g['v'])),
  rule('^That was for (?<v>[A-Z].+)$', (g, c) => d(of(c, 'elsewhere'), 'withName') === g['v']),
  rule('did not play for anyone this year$', (_, c) => d(of(c, 'elsewhere'), 'none') === true && num(of(c, 'elsewhere'), 'games') === 0),
  // How much he is used, and last year passed.
  rule('has N (?:carries|carry|catches|catch) (?:for (?<x>[\\d,]+) yards )?in the last (?<k>\\w+) games', (g, c) => { const f = of(c, 'usage'); return num(f, 'n') === n(g) && num(f, 'games') === value(g['k']!) && (!g['x'] || num(f, 'yards') === value(g['x'])); }),
  rule('^In the N before that he had M(?: for (?<x>[\\d,]+))?$', (g, c) => { const f = of(c, 'usage'); return num(f, 'before') === n(g) && num(f, 'nBefore') === m(g) && (!g['x'] || num(f, 'yardsBefore') === value(g['x'])); }),
  rule('had N (?:carries|carry|catches|catch) in M games(?:, for (?<x>[\\d,]+) yards)?$', (g, c) => { const f = of(c, 'usage'); return num(f, 'nBefore') === n(g) && num(f, 'before') === m(g) && (!g['x'] || num(f, 'yardsBefore') === value(g['x'])); }),
  rule('^In the N since he has M, for (?<x>[\\d,]+)', (g, c) => { const f = of(c, 'usage'); return num(f, 'games') === n(g) && num(f, 'n') === m(g) && num(f, 'yards') === value(g['x']!); }),
  rule('^In the N since he has none$', (g, c) => num(of(c, 'usage'), 'games') === n(g) && num(of(c, 'usage'), 'n') === 0),
  rule('has N .+ in M games$|^This year he has N, after M games$', (g, c) => { const f = of(c, 'passed_last'); return num(f, 'n') === n(g) && num(f, 'games') === m(g); }),
  rule('^Last year he had N in M$', (g, c) => num(of(c, 'passed_last'), 'last') === n(g) && num(of(c, 'passed_last'), 'lastGames') === m(g)),
  rule('^Last year (?!he|it|was).+ had N ', (g, c) => num(of(c, 'passed_last'), 'last') === n(g)),
  // --- games
  ...DEED.map(([re, st]): Rule => rule(`${re}(?! last (?:year|season)| this year\\.)`, (g, c, s) => /ast (?:year|season)/.test(s) || c.now.some((f) => ['big_game', 'poor_game', 'player_season', 'elsewhere'].includes(f.kind) && d(f, 'st') === st && num(f, 'n') === n(g)))),
  // The rest of his day.
  rule('caught N pass(?:es)? for (?<x>[\\d,]+) yards', (g, c) => c.now.some((f) => f.kind === 'big_game' && num(f, 'rc') === n(g) && num(f, 'n') === value(g['x']!) && d(f, 'st') === 'cy')),
  rule('yards(?: \\w+)? and N touchdowns?', (g, c) => c.now.some((f) => f.kind === 'big_game' && num(f, ({ ry: 'rt', cy: 'ct', py: 'pt' } as Record<string, string>)[String(d(f, 'st'))]!) === n(g))),
  rule('touchdowns? (?:and|and had) N yards|touchdown pass(?:es)? and M yards', (g, c) => c.now.some((f) => f.kind === 'big_game' && num(f, ({ rt: 'ry', ct: 'cy', pt: 'py' } as Record<string, string>)[String(d(f, 'st'))]!) === value((g['n'] ?? g['m'])!))),
  rule('tackles? and had N sacks?', (g, c) => c.now.some((f) => f.kind === 'big_game' && num(f, 'sk') === n(g))),
  rule('Nobody else in the league had more than N this week$|The next best in the league this week was M$', (g, c) => { const f = of(c, 'big_game'); return num(f, 'rank') === 1 && num(f, 'next') === value((g['n'] ?? g['m'])!) && num(f, 'next') < num(f, 'n'); }),
  rule('Nobody in the league had more|more than anyone in the league', (_, c) => c.now.some((f) => ['big_game', 'player_season'].includes(f.kind) && num(f, 'rank') === 1)),
  rule('(?:^His best this year had been|had not had more than) (?<x>[\\w,]+)', (g, c) => { const f = of(c, 'big_game'), st = String(d(f, 'st')), v = value(g['x']!); return v < num(f, 'n') && c.cited.some((x) => x.kind === 'big_game' && x.when.year === c.when.year && isBefore(x.when, c.when) && (d(x, 'st') === st ? num(x, 'n') : num(x, st)) === v); }),
  rule('(?:good for|usual is) about (?<x>[\\d,]+)', (g, c) => Math.round(num(of(c, 'big_game'), 'usual')) === value(g['x']!)),
  rule('the most of his career|He has never had more', (_, c) => d(of(c, 'big_game'), 'best') === true),
  rule('(?:^It is his N game of M or more this year|^That is N games of M or more this year)(?:, and .+ won (?<w>.+))?$', (g, c) => {
    const f = of(c, 'big_game')!, his = [100, 300, 15, 4, 3, 2].includes(m(g)) ? c.cited.filter((x) => x.kind === 'big_game' && x.players[0] === f.players[0] && x.when.year === c.when.year && (d(x, 'st') === d(f, 'st') ? num(x, 'n') : num(x, String(d(f, 'st')))) >= m(g)) : [];
    const wins = his.filter((x) => won(season(c).find((s) => s.when.week === x.when.week))).length;
    return his.length === n(g) && (!g['w'] || (g['w'] === 'them all' ? wins === his.length : wins === (g['w'].startsWith('none') ? 0 : value(g['w'].split(' ')[0]!))));
  }),
  rule('caught N of the passes', (g, c) => num(of(c, 'poor_game'), 'n') === n(g) && d(of(c, 'poor_game'), 'st') === 'pi'),
  rule(', and .+ won anyway, S$', (g, c) => won(gameNow(c)) && scoreOf(gameNow(c), g['hi']!, g['lo']!)),
  rule('first touchdown of (?:his|a) career|scored for the first time', (_, c) => of(c, 'first_touchdown') !== undefined),
  rule('in game N$', (g, c) => num(of(c, 'first_touchdown'), 'games') === n(g)),
  ...Object.entries(UNIT).flatMap(([u, st]): Rule[] => [
    rule(`(?<!\\w)N (?<c>career )?${u}(?:e?s)?(?! this week)(?<rest>.*)$`, (g, c, s) => {
      if ((st === 'sk' && /tackles? and had/.test(s)) || (st === 'ik' && / thrown/.test(g['rest']!))) return true;
      if (st === 'ik' && (/ thrown/.test(g['rest']!) || /threw/.test(s))) return true;
      if (/^From /.test(s) || (st === 'tk' && /POS/.test(s))) return true;
      const past = /^(?:What .+ did last year|His best year)|[Ll]ast (?:year|season)|^In \d{4} he|The most before/.test(s);
      const facts = c.cited.filter((f) => (past ? isBefore(f.when, c.when) && f.kind === 'player_season' : !isBefore(f.when, c.when)));
      if (of(c, 'passed_last') && [num(of(c, 'passed_last'), 'n'), num(of(c, 'passed_last'), 'last')].includes(n(g))) return true;
      return facts.some((f) => d(f, 'st') === st && num(f, 'n') === n(g) && (!g['c'] || f.kind === 'milestone'));
    }),
    rule(`more ${u}s this week than .+, with N`, (g, c) => d(of(c, 'big_game'), 'st') === st && num(of(c, 'big_game'), 'n') === n(g)),
    rule(`more ${u}s than .+, with N$`, (g, c) => d(of(c, 'player_season'), 'st') === st && num(of(c, 'player_season'), 'n') === n(g)),
    rule(`^From N ${u}s? to M`, (g, c) => d(of(c, 'player_season'), 'st') === st && num(of(c, 'player_season'), 'prev') === n(g) && num(of(c, 'player_season'), 'n') === m(g)),
  ]),
  rule('used to play|his old team', (_, c) => of(c, 'old_team') !== undefined),
  rule('(?:his old team, and (?<w>won|lost)|^(?!In )(?<who>.+) won,) S$', (g, c) => scoreOf(of(c, 'old_team', 'game'), g['hi']!, g['lo']!) && (g['w'] ? (g['w'] === 'won' ? won(of(c, 'old_team')) : lost(of(c, 'old_team'))) : true)),

  // --- hurt and back
  rule('(?:out|miss|for|it is) N weeks?(?: with|$| against)', (g, c) => num(of(c, 'injury'), 'weeks') === n(g) && d(of(c, 'injury'), 'seasonEnding') !== true),
  rule('season is over(?<!and the season is over)$|not play again|This year is over', (_, c) => d(of(c, 'injury'), 'seasonEnding') === true),
  rule('got hurt|is hurt again|also got hurt', (_, c) => of(c, 'injury') !== undefined || of(c, 'player_season') !== undefined),
  rule('(?:It is|with|he has) an? (?<what>[a-zA-Z ]+)$', (g, c) => !of(c, 'injury') || String(d(of(c, 'injury'), 'what')).replace(/_/g, ' ') === g['what'] || g['what']!.includes('run of')),
  rule('^He was hurt in (?<y>\\d{4}), too$', (g, c) => old(c, 'injury')?.when.year === value(g['y']!) && value(g['y']!) < c.when.year),
  rule('is hurt again$', (_, c) => old(c, 'injury')?.when.year === c.when.year),
  rule('missed N games?(?:$|,)|^M games? went by without', (g, c) => num(of(c, 'return'), 'missed') === value((g['n'] ?? g['m'])!)),
  rule('can play again next week|ready for the next one', (_, c) => of(c, 'return') !== undefined),
  rule('(?:went|was) R (?:without|in them)', (g, c) => tally(season(c).filter((f) => isBefore(old(c, 'injury')!.when, f.when))) === g['r'] && season(c).filter((f) => isBefore(old(c, 'injury')!.when, f.when)).length === num(of(c, 'return'), 'missed')),

  // --- the year, a man at a time, and how it ends
  rule('N in the league$|was M in the league', (g, c, s) => { const x = value((g['n'] ?? g['m'])!), f = /last (?:year|season)|\d{4}/.test(s) || !of(c, 'player_season', 'elsewhere') ? c.cited.find((y) => y.kind === 'player_season' && isBefore(y.when, c.when)) : of(c, 'player_season', 'elsewhere'); return num(f, 'rank') === x; }),
  rule('led the league', (_, c) => num(of(c, 'player_season'), 'rank') === 1),
  rule('in N starts?$', (g, c) => num(of(c, 'player_season'), 'starts') === n(g)),
  rule('^The year before it was (?<x>[\\d,]+|[a-z]+)$', (g, c) => num(of(c, 'player_season'), 'prev') === value(g['x']!)),
  rule('has retired|retired at|and has retired', (_, c) => of(c, 'retired') !== undefined),
  rule('starter here for N seasons?$|started here for M seasons?', (g, c) => c.cited.filter((f) => f.kind === 'player_season' && f.players[0] === man(c)!.players[0] && num(f, 'starts') * 2 >= num(f, 'of')).length === value((g['n'] ?? g['m'])!)),
  rule('(?:^His best year here was|^In) (?<y>\\d{4})(?:: | he was )', (g, c) => { const ys = c.cited.filter((f) => f.kind === 'player_season'); return ys.some((f) => f.when.year === value(g['y']!) && num(f, 'rank') === Math.min(...ys.map((x) => num(x, 'rank') || Infinity))); }),
  rule('is with (?<b>.+) now$', (g, c) => d(of(c, 'left'), 'toName') === g['b']),
  rule('^.+ released |was not kept$|^.+ traded (?!with)', (_, c, s) => d(of(c, 'left'), 'way') === (/released/.test(s) ? 'released' : /kept/.test(s) ? 'expired' : 'traded')),
  rule('is gone$', (_, c) => of(c, 'left') !== undefined || d(of(c, 'won_job'), 'gone') === true),
  // His position, whenever it is said.
  rule('(?:, (?:an?|the)|is an?|at|the|^The) POS\\b', (g, c, s) => { if (/tackles?\b/.test(g['pos']!) && /made/.test(s)) return true; const ok = POSITIONS[g['pos']!]!; return c.now.some((f) => ok.includes(String(d(f, 'pos'))) || ok.includes(String(d(f, 'slot')))); }),
];

const asked = (g: G, c: Ground): boolean => !!c.story && c.story.turns.some((t) => t.when.year === value(g['y']!));
const answer = (c: Ground, how: string): boolean => !!c.story && c.story.turns.some((t) => t.answer?.how === how && t.answer.when.year === c.when.year && t.answer.when.week === c.when.week);
const open = (c: Ground, asks: string): boolean => !!c.story && c.story.asks === asks && !c.story.turns.at(-1)!.answer;
const shape = (c: Ground, ...kinds: string[]): boolean => !!c.story && c.story.turns.some((t) => (kinds as string[]).includes(t.kind));

/** A story's sentence: what the threads say, and the years counted again from the facts. */
export const STORIES: Rule[] = [
  rule('^In (?<y>\\d{4}), (?<x>\\d+) players were picked before him$', (g, c) => value(g['y']!) === num(man(c), 'joined') && value(g['x']!) === num(man(c), 'pick') - 1),
  rule('^He (?:was pick (?<x>\\d+)|came) in (?<y>\\d{4})', (g, c) => value(g['y']!) === num(man(c), 'joined') && (!g['x'] || value(g['x']) === num(man(c), 'pick'))),
  // The job is his when he starts the games he can play: hurt weeks don't count against him (threads.ts).
  rule('^He has a job now$|his first year with the job$', (_, c) => { const f = of(c, 'player_season'); return shape(c, 'late_pick') && num(f, 'starts') > 0 && num(f, 'starts') * 2 >= (num(f, 'games') || num(f, 'of')); }),
  rule('as a free agent', (_, c) => d(man(c), 'how') !== 'drafted'),
  rule('It took N years?(?: to get the job|, and he has the job)|been here N years? without the job$', (g, c) => since(c) === n(g)),
  rule('^That is N years? now without a job$', (g, c) => since(c) === n(g)),
  rule('^(?:It cost|That was for) CASH$|^The deal was CASH a year$|at CASH a year, he has', (g, c) => c.cited.some((f) => (f.kind === 'kept' || f.kind === 'signed') && money(g['cash']!, f))),
  rule('(?:it has bought|he has) N (?<u>[a-z ]+)$', (g, c) => { const y = c.story!.turns.find((t) => t.asks === 'was_it_right' && t.answer?.when.year === c.when.year)!.when.year, his = c.cited.filter((f) => f.players[0] === c.story!.player && f.kind === 'player_season' && f.when.year >= y), st = Object.entries(UNIT).find(([u]) => g['u']!.startsWith(u))?.[1]; return n(g) === his.reduce((a, f) => a + (/^starts?$/.test(g['u']!) ? num(f, 'starts') : d(f, 'st') === st ? num(f, 'n') : 0), 0); }),
  rule('yet to have a job here$|never had a job here$', (_, c) => shape(c, 'high_pick')),
  rule('(?:^Ask again after|the answer comes in|^Whether that is wise,) (?<y>\\d{4})', (g, c) => { const f = c.cited.find((x) => x.kind === 'kept' || x.kind === 'signed'); return open(c, 'was_it_right') && !!f && value(g['y']!) === f.when.year + Math.min(2, num(f, 'years')) - 1; }),
  rule('^He is (?<x>\\d+), and the answer', (g, c) => num(man(c), 'age') === value(g['x']!)),
  rule('signed in (?<y>\\d{4}) for CASH a year$|^CASH a year, .+ said to .+ in (?<y>\\d{4})$', (g, c) => c.cited.some((f) => (f.kind === 'kept' || f.kind === 'signed') && f.when.year === value(g['y']!) && money(g['cash']!, f))),
  rule('N games? of M .+ or more(?: since)?$|^He has not had a game of M ', (g, c, s) => { const y = c.story!.turns.at(-1)!.when.year, st = UNIT[Object.keys(UNIT).find((u) => s.includes(u))!]!; return c.cited.filter((f) => f.kind === 'big_game' && f.when.year >= y && (d(f, 'st') === st ? num(f, 'n') : num(f, st)) >= m(g)).length === (g['n'] ? n(g) : 0) && [100, 300, 15, 3].includes(m(g)); }),
  rule('^He was hurt, and he has the job again$', (_, c) => shape(c, 'comeback')),
  rule('^He had the job before he was hurt$', (_, c) => c.story?.turns.some((t) => t.asks === 'is_he_the_same') === true),
  rule('^He is (?<x>\\d+), and this was his N season here$', (g, c) => num(man(c), 'age') === value(g['x']!) && num(man(c), 'seasons') + 1 === n(g)),
  rule('^It is not the first year he was among the best$|^He has been one of the best in the league for years$', (_, c) => shape(c, 'the_star')),
  rule('N years in a row', (g, c) => shape(c, 'the_constant') && n(g) >= 3),
  rule('^He has been here before$', (_, c) => shape(c, 'came_home')),
  rule('(?:won the job|won|hurt) in (?<y>\\d{4})', asked),
  rule('He has$|^He has kept the job|^the question was', (_, c) => answer(c, 'kept_it')),
  rule('question was whether he would keep it$', (_, c) => answer(c, 'kept_it')),
  rule('has not kept it$|^He does not have it now$', (_, c) => answer(c, 'lost_it')),
  rule('and he is back from it$', (_, c) => answer(c, 'came_back')),
  rule('^He got hurt, came back, and has the job he had$', (_, c) => answer(c, 'same')),
  rule('did not play here again', (_, c) => answer(c, 'never')),
  rule('has not played since', (_, c) => open(c, 'will_he_be_back')),
  rule('came back from his injury$|same player is not settled yet$', (_, c) => open(c, 'is_he_the_same')),
  rule('^Before this year he had never had more than (?<x>[\\w,]+) here$|^His best here before it was (?<x>[\\w,]+)$', (g, c) => {
    const now = of(c, 'player_season'), st = String(d(now, 'st')), old_ = c.cited.filter((f) => f.kind === 'player_season' && f.players[0] === now!.players[0] && f.when.year < c.when.year);
    // Every season since he came is there to be looked at.
    return new Set(old_.map((f) => f.when.year)).size === c.when.year - num(now, 'joined') && value(g['x']!) === Math.max(...old_.map((f) => (d(f, 'st') === st ? num(f, 'n') : Number(d(f, st)) || 0))) && value(g['x']!) < num(now, 'n');
  }),
  rule('^He is (?<x>\\d+)$|^He did it at (?<x>\\d+)$', (g, c) => shape(c, 'broke_out') && num(man(c), 'age') === value(g['x']!)),
  rule('^He had the job a year ago$', (_, c) => shape(c, 'lost_the_job')),
  rule('lost the job in (?<y>\\d{4}), and he has it back$', (g, c) => asked(g, c) && answer(c, 'got_it_back')),
  rule('broke out in (?<y>\\d{4})|^So (?<y>\\d{4}) was|^So far (?<y>\\d{4}) stands', asked),
  rule('has done it again$|was no accident$', (_, c) => answer(c, 'did_it_again')),
  rule('has not come again$|stands alone$', (_, c) => answer(c, 'one_year')),
  rule('started together N seasons in a row$', (g, c) => c.story?.kind === 'the_line' && n(g) === new Set(c.story.beats.map((id) => Number(/\d{4}/.exec(id)![0])).filter((y) => y <= c.story!.opened.year)).size),
  rule('^In N seasons? here he had M |^He had M .+ here, over N seasons?$', (g, c) => {
    const his = c.cited.filter((x) => x.kind === 'player_season' && x.players[0] === man(c)!.players[0]).sort((a, b) => a.when.year - b.when.year), st = String(d(his.filter((x) => num(x, 'n') > 0).at(-1), 'st'));
    const last = Math.max(...his.map((x) => x.when.year));
    // Every year since he came, or the total isn't one.
    return c.when.week === 0 && last === c.when.year - 1 && his.length === n(g) && last - num(man(c), 'joined') + 1 === n(g) && his.reduce((a, x) => a + (d(x, 'st') === st ? num(x, 'n') : Number(d(x, st)) || 0), 0) === m(g);
  }),
  rule('^(?:His best day was N .+, against (?<v>.+) in (?<y>\\d{4})|The day to remember is (?<y>\\d{4}), against (?<v>.+): N .+)$', (g, c) => c.cited.some((f) => f.kind === 'big_game' && num(f, 'n') === n(g) && f.when.year === value(g['y']!) && d(f, 'vsName') === g['v'])),
  rule('^He won N titles? here$|^There were N titles? in it$', (g, c) => num(of(c, 'retired'), 'titles') === n(g)),
  rule('^.+ last started a game here in (?<y>\\d{4})$', (g, c) => Math.max(...c.cited.filter((f) => f.kind === 'player_season' && num(f, 'starts') > 0).map((f) => f.when.year)) === value(g['y']!)),
  rule('the numbers he had before he was hurt$', (_, c) => answer(c, 'not_quite')),
  rule('part of a line that had started together since (?<y>\\d{4})$', (g, c) => c.story?.kind === 'the_line' && c.story.beats.some((id) => id.includes(`.${g['y']}.`)) && c.story.beats.every((id) => Number(/\d{4}/.exec(id)![0]) >= value(g['y']!))),
];
/** A question asked again, or a story opened with no news, has its own headline. */
export const STORY_HEADLINES: Rule[] = [
  rule(', still waiting$', (_, c) => open(c, 'will_it_ever_come')), rule('^The .+ deal, so far$', (_, c) => open(c, 'was_it_right')),
  rule('^Still no ', (_, c) => open(c, 'will_he_be_back')), rule(', since the injury$', (_, c) => open(c, 'is_he_the_same')), rule('^The same line, again$', (_, c) => c.story?.kind === 'the_line'), rule('^Whatever happened to ', (_, c) => c.story?.closed !== null),
];

const test = (c: Ground, k: string): number => Number(c.take?.test[k]);
const record_ = (c: Ground): string => [test(c, 'w'), test(c, 'l'), ...(test(c, 't') ? [test(c, 't')] : [])].join('–');
/** An opinion says what the take says; what it stands on and what became of it are counted again. */
export const TAKES: Rule[] = [
  rule(' is (?<x>\\d+)(?: and| now)', (g, c) => test(c, 'age') === value(g['x']!)),
  rule('signed for N years?', (g, c) => test(c, 'years') === n(g)),
  rule('CASH', (g, c) => Math.abs(dollars(g['cash']!) - test(c, 'apy')) <= 50),
  rule('(?:starting here in|by the end of|has before|job before|than that by|than [\\d,]+ by|win more than \\w+ in|at most in|win at least \\w+ in|have it by|be one in|starter here in|place back in|again by|league by|^By|record in|again in|count on|deal through|year through|to the end of|place here before) (?<y>\\d{4})', (g, c) => test(c, 'by') === value(g['y']!)),
  rule('will start here every year through|will be a starter here to the end of|will not lose his place here before', (_, c) => c.take!.kind === 'deal_will_pay'),
  rule('^He will start (?:at least half of the games this year|half of the games or more this year|at least half of the season)$', (_, c) => c.take!.kind === 'will_keep_job'),
  rule('will not be a starter by then$|will not be starting here that long$|I would not count on', (_, c) => c.take!.kind === 'deal_too_long'),
  rule('takes .+ to (?<x>\\d+)$|will be (?<x>\\d+) in the last year of his new deal$', (g, c) => test(c, 'age') + test(c, 'years') - 1 === value(g['x']!)),
  rule('^N years? for .+, who is (?<x>\\d+)$', (g, c) => test(c, 'years') === n(g) && test(c, 'age') === value(g['x']!)),
  rule('has .+ for N years? now$', (g, c) => test(c, 'years') === n(g)),
  rule('on the bench for now$|does not start yet$', (_, c) => c.take!.kind === 'pick_will_start'),
  rule(', pick (?<x>\\d+), is on the bench for now$', (g, c) => test(c, 'pick') === value(g['x']!)),
  rule('^He will have a starting job before', (_, c) => c.take!.kind === 'pick_will_start'),
  rule('^He will not have a starting job before', (_, c) => c.take!.kind === 'wont_start'),
  rule('^Pick (?<x>\\d+) was', (g, c) => test(c, 'pick') === value(g['x']!)),
  rule('^It has been N seasons? for .+, all of them as a backup$', (g, c) => test(c, 'waited') === n(g)),
  rule('^(?:.+ is the new|The) POS(?: is|$)', (g, c) => POSITIONS[g['pos']!]!.includes(String(c.take!.test['slot']))),
  rule('^At (?<x>\\d+), .+ is out for the year$', (g, c) => test(c, 'age') === value(g['x']!) && c.take!.kind === 'wont_be_same'),
  rule('^The best of .+ was (?<y>\\d{4}), when he was N in the league$', (g, c) => test(c, 'peak') === n(g) && test(c, 'peak_year') === value(g['y']!)),
  rule('had N .+, at (?<x>\\d+)$', (g, c) => test(c, 'n') === n(g) && test(c, 'age') === value(g['x']!)),
  rule('^An? R record, and N points? fewer', (g, c) => test(c, 'points') === -n(g) && g['r'] === record_(c)),
  rule('is R, and N points? ahead of', (g, c) => test(c, 'points') === n(g) && g['r'] === record_(c)),
  rule('^Add up every game and .+ is N points? ahead$', (g, c) => test(c, 'points') === n(g)),
  rule('^The record (?:says|is) R$|did not earn R$|more than R$', (g, c) => g['r'] === record_(c)),
  rule('^The points say N better', (g, c) => test(c, 'points') === n(g)),
  rule('(?<w>lose|win) at least half of the N to come$', (g, c) => test(c, 'left') === n(g) && c.take!.kind === (g['w'] === 'lose' ? 'record_flatters' : 'better_than_record')),
  rule('^The points (?<w>did not earn|earned more)', (g, c) => c.take!.kind === (g['w']!.includes('not') ? 'will_slip' : 'will_climb')),
  rule('went R, and the points earned N wins?$', (g, c) => g['r'] === record_(c) && test(c, 'earned') === n(g)),
  rule('will not win more than N in|will win N at most in', (g, c) => c.take!.kind === 'will_slip' && test(c, 'earned') === n(g)),
  rule('will win at least N in ', (g, c) => c.take!.kind === 'will_climb' && test(c, 'earned') === n(g)),
  // A better year than this one, by its number.
  rule('^He will have a better year than that by', (_, c) => c.take!.kind === 'next_step'),
  rule('^He will have a year of more than N by', (g, c) => c.take!.kind === 'next_step' && test(c, 'n') === n(g)),
  // The first month, the runs.
  rule('had N .+ this week, and it is not his first big day of the year$', (g, c) => { const days = c.cited.filter((f) => f.kind === 'big_game' && f.when.year === c.when.year); return days.length >= 2 && num(days.find((f) => f.when.week === c.when.week), 'n') === n(g); }),
  rule('^Week N, and .+ has had two big days$', (g, c) => c.when.week === n(g) && c.cited.filter((f) => f.kind === 'big_game' && f.when.year === c.when.year).length === 2),
  rule('^He will not (?:end the year|be) in the top N in (?<u>[a-z ]+?)(?: when the year ends)?$', (g, c) => c.take!.kind === 'hot_start' && test(c, 'top') === n(g) && Object.entries(UNIT).some(([u, st]) => g['u']!.startsWith(u) && st === c.take!.test['st'])),
  rule('has had two big days in N weeks?$', (g, c) => c.when.week === n(g) && c.cited.filter((f) => f.kind === 'big_game' && f.when.year === c.when.year).length === 2),
  rule('^That will not last, and he will finish outside the top N in (?<u>[a-z ]+)$', (g, c) => c.take!.kind === 'hot_start' && test(c, 'top') === n(g) && Object.entries(UNIT).some(([u, st]) => g['u']!.startsWith(u) && st === c.take!.test['st'])),
  rule('^After N games?', (g, c) => test(c, 'games') === n(g)),
  rule('(?<who>.+) is R$', (g, c) => g['who']!.endsWith(c.city) && g['r'] === record_(c)),
  rule('^This team will make the playoffs$|^This is a playoff team$', (_, c) => c.take!.kind === 'playoffs_yes'),
  rule('^There will be no playoffs here this year$|^This team will miss the playoffs$', (_, c) => c.take!.kind === 'playoffs_no'),
  rule('^That is N (?<w>wins|losses) in a row$', (g, c) => test(c, 'n') === n(g) && c.take!.kind === (g['w'] === 'wins' ? 'run_ends' : 'slide_ends')),
  rule('has (?<w>won|lost) N straight$', (g, c) => test(c, 'n') === n(g) && c.take!.kind === (g['w'] === 'won' ? 'run_ends' : 'slide_ends')),
  rule('will (?<w>win|lose) (?:at least )?one of the next N games?$', (g, c) => test(c, 'next') === n(g) && c.take!.kind === (g['w'] === 'lose' ? 'run_ends' : 'slide_ends')),
  rule(' is R now$', (g, c) => recordOf(gameNow(c), g['r']!)),
  rule('^It finished R$', (g, c) => recordOf(of(c, 'playoffs', 'season'), g['r']!)),
  rule('^He had N .+ this year$', (g, c) => num(of(c, 'player_season'), 'n') === n(g)),
  rule(' (?<w>beat|lost to) .+, S$', (g, c) => (g['w'] === 'beat' ? won(gameNow(c)) : lost(gameNow(c))) && scoreOf(gameNow(c), g['hi']!, g['lo']!)),
  rule('was pick (?<x>\\d+)$', (g, c) => test(c, 'pick') === value(g['x']!)),
  rule('been here N seasons? and has never had the job$', (g, c) => test(c, 'waited') === n(g)),
  rule('won the job at POS over the summer$', (g, c) => POSITIONS[g['pos']!]!.includes(String(c.take!.test['slot']))),
  rule('done for the year$', (_, c) => c.take!.kind === 'wont_be_same'),
  rule('was N in the league in (?<y>\\d{4})', (g, c) => test(c, 'peak') === n(g) && test(c, 'peak_year') === value(g['y']!)),
  rule('the top N', (g, c) => test(c, 'top') === n(g)),
  rule('went from N .+ to M$', (g, c) => test(c, 'prev') === n(g) && test(c, 'n') === m(g)),
  rule('(?:is|^.+ went) R(?: and| but|,)', (g, c) => [test(c, 'w'), test(c, 'l'), ...(test(c, 't') ? [test(c, 't')] : [])].join('–') === g['r']),
  rule('been outscored by N$', (g, c) => test(c, 'points') === -n(g)),
  rule('by N points? in total$|has outscored people by N$', (g, c) => test(c, 'points') === n(g)),
  rule('(?<w>lose|win) at least half of its last N$', (g, c) => test(c, 'left') === n(g) && c.take!.kind === (g['w'] === 'lose' ? 'record_flatters' : 'better_than_record')),
  // Settled.
  rule('I was wrong$|and I was wrong$|^That was wrong$|^Wrong about ', (_, c) => c.take!.settled?.right === false),
  rule('^That held up$|^Right about ', (_, c) => c.take!.settled?.right === true),
  rule('I wrote(?::| that| of| this of) ?|^That was .+, (?:in|before|after)', (_, c) => c.take!.settled !== null),
  rule('(?:^In|\\bin) week N(?: |$|,)', (g, c) => c.take!.made.week === n(g) && c.take!.made.year === c.when.year),
  rule('^In (?<y>\\d{4}) I wrote|(?:that|wrote this of .+|That was .+,) in (?<y>\\d{4})', (g, c) => c.take!.made.year === value(g['y']!)),
  rule('[Bb]efore the season', (_, c) => c.take!.made.year === c.when.year && c.take!.made.week === 0),
  rule('[Aa]fter last season', (_, c) => c.take!.made.year === c.when.year - 1 && c.take!.made.week >= 100),
  rule('^He is gone$', (_, c) => of(c, 'left') !== undefined), rule('^He has retired$', (_, c) => of(c, 'retired') !== undefined),
  rule('^He won the job after week N$', (g, c) => c.cited.find((f) => f.kind === 'won_job')?.when.week === n(g)), rule('^He lost the job after week N$', (g, c) => c.cited.find((f) => f.kind === 'lost_job')?.when.week === n(g)),
  rule('^He lost the job over the summer$', (_, c) => c.cited.some((f) => f.kind === 'lost_job' && d(f, 'summer') === true)),
  rule('^He won the job over the summer$', (_, c) => c.cited.some((f) => f.kind === 'won_job' && d(f, 'summer') === true)),
  rule('^He did not start a game this year$', (_, c) => (num(of(c, 'player_season'), 'starts') || 0) === 0),
  rule('^He started (?<x>\\w+) of (?<z>\\d+)$', (g, c) => num(of(c, 'player_season'), 'starts') === value(g['x']!) && num(of(c, 'player_season'), 'of') === value(g['z']!)),
  rule('^He had N .+, M in the league$', (g, c) => num(of(c, 'player_season'), 'n') === n(g) && num(of(c, 'player_season'), 'rank') === m(g)),
  rule('^He had N .+, and that was not in the top', (g, c) => num(of(c, 'player_season'), 'n') === n(g) && d(of(c, 'player_season'), 'rank') === undefined),
  rule('^The rest of it went (?<a>\\d+)–(?<b>\\d+)', (g, c) => num(of(c, 'season'), 'w') - test(c, 'w') === Number(g['a']) && num(of(c, 'season'), 'l') - test(c, 'l') === Number(g['b'])),
  rule('^It went from (?<a>[\\d–]+) to (?<b>[\\d–]+)$', (g, c) => recordOf(of(c, 'season'), g['b']!) && [test(c, 'w'), test(c, 'l'), ...(test(c, 't') ? [test(c, 't')] : [])].join('–') === g['a']),
  // Headlines.
  rule('^(?:A doubt about |A word for )|, (?:and|by) (?<y>\\d{4})$', (g, c) => !g['y'] || test(c, 'by') === value(g['y'])),
  rule('^(?:What|A word on) (?<r>[\\d–]+)(?: is worth)?$', (g, c) => g['r'] === [test(c, 'w'), test(c, 'l'), ...(test(c, 't') ? [test(c, 't')] : [])].join('–')),
];

/** Headlines are short, so each has a rule for its whole shape. */
export const HEADLINES: Rule[] = [
  rule('^(?!.*: )(?<a>.+?) (?<x>\\d+), (?<b>.+) (?<y>\\d+)$', (g, c) => { const f = scored(c), ours = g['a'] === c.city; return (ours ? num(f, 'us') : num(f, 'them')) === value(g['x']!) && (ours ? num(f, 'them') : num(f, 'us')) === value(g['y']!); }),
  rule('^(?<a>[\\d–]+), then (?<b>[\\d–]+)$', (g, c) => { const gs = season(c), k = g['a']!.split('–').reduce((a, x) => a + Number(x), 0); return tally(gs.slice(0, k)) === g['a'] && tally(gs.slice(k)) === g['b']; }),
  rule('^(?<x>\\d+) points(?<w> allowed)?, the most this year$', (g, c) => { const k = g['w'] ? 'them' : 'us'; return num(gameNow(c), k) === value(g['x']!) && season(c).every((f) => f === gameNow(c) || num(f, k) < value(g['x']!)); }),
  rule(', this time$', (_, c) => { const f = old(c, 'game'); return won(f) !== won(gameNow(c)) && d(f, 'vs') === d(gameNow(c), 'vs'); }),
  rule('^S over |^Past .+, (?<r>\\d+–\\d+)$|^.+ beaten, (?<q>\\d+–\\d+)$', (g, c) => won(scored(c)) && scoreOf(scored(c), ...((g['r'] ?? g['q'] ?? `${g['hi']}–${g['lo']}`).split('–') as [string, string]))),
  rule('^R, with .+ beaten$', (g, c) => won(gameNow(c)) && recordOf(gameNow(c), g['r']!)),
  rule('^R, after losing to ', (g, c) => lost(gameNow(c)) && recordOf(gameNow(c), g['r']!)),
  rule('^N points? better than |^By M points?, over ', (g, c) => won(gameNow(c)) && value((g['n'] ?? g['m'])!) === num(gameNow(c), 'us') - num(gameNow(c), 'them')),
  rule('did not score$|to nothing$', (_, c) => num(gameNow(c), 'them') === 0),
  rule('^The first win, over ', (_, c) => won(gameNow(c)) && num(gameNow(c), 'w') === 1),
  rule('^The first loss, to ', (_, c) => lost(gameNow(c)) && num(gameNow(c), 'l') === 1),
  rule('^Lost to .+, S$|^(?<r>\\d+–\\d+), the wrong way$|^Out, (?<q>\\d+–\\d+)$', (g, c) => lost(gameNow(c)) && scoreOf(gameNow(c), ...((g['r'] ?? g['q'] ?? `${g['hi']}–${g['lo']}`).split('–') as [string, string]))),
  rule('^N points? (?:short of|behind) |^Lost to .+, by M points?$|^Second, by (?<k>.+) points?$', (g, c) => lost(gameNow(c)) && value((g['n'] ?? g['m'] ?? g['k'])!) === num(gameNow(c), 'them') - num(gameNow(c), 'us')),
  rule('^(?<x>\\d+) points were not enough$|^(?<y>\\w+) points against ', (g, c) => lost(gameNow(c)) && value((g['x'] ?? g['y'])!) === num(gameNow(c), 'us')),
  rule('^No points against ', (_, c) => num(gameNow(c), 'us') === 0),
  rule('^(?<x>\\d+) each$|^A tie with ', (g, c) => num(gameNow(c), 'us') === num(gameNow(c), 'them') && (!g['x'] || value(g['x']) === num(gameNow(c), 'us'))),
  rule(' out, .+ through$', (_, c) => won(gameNow(c)) && c.when.week > 100),
  rule('^It ends against |goes on, .+ does not$', (_, c) => lost(gameNow(c)) && c.when.week > 100),
  rule('^One game short$', (_, c) => lost(gameNow(c)) && d(gameNow(c), 'final') === true),
  rule('^.+ won it$|^The last game of the year, won$|^Nobody left to beat$', (_, c) => of(c, 'champion') !== undefined),
  rule('^N straight (?<w>win|loss)|^.+ has won M straight$|^(?<k>\\w+) in a row$|^(?<j>\\w+) lost in a row$', (g, c) => { const f = of(c, 'streak'); return d(f, 'over') === false && num(f, 'n') === value((g['n'] ?? g['m'] ?? g['k'] ?? g['j'])!) && d(f, 'won') === !(g['w'] === 'loss' || g['j']); }),
  rule('^The run stops at N$|^A win, after M loss(?:es)?$|^The losing stops at (?<k>\\w+)$', (g, c, s) => { const f = of(c, 'streak'); return d(f, 'over') === true && num(f, 'n') === value((g['n'] ?? g['m'] ?? g['k'])!) && d(f, 'won') === s.startsWith('The run'); }),
  rule('is first$|^Top of the division$', (_, c) => d(of(c, 'first_place'), 'took') === true),
  rule('^Not first any more$', (_, c) => d(of(c, 'first_place'), 'took') === false),
  rule('^N years without the playoffs$', (g, c) => d(of(c, 'playoffs'), 'made') === false && c.cited.filter((x) => x.kind === 'playoffs' && d(x, 'made') === false).length === n(g)),
  rule('^The playoffs, after N years?$', (g, c) => d(of(c, 'playoffs'), 'made') === true && c.cited.filter((x) => x.kind === 'playoffs' && d(x, 'made') === false).length === n(g)),
  rule('^In, for the first time since (?<y>\\d{4})$', (g, c) => c.cited.some((x) => x.kind === 'playoffs' && x.when.year === value(g['y']!) && d(x, 'made') === true)),
  rule('^(?:.+ is in|The playoffs), at R$', (g, c) => d(of(c, 'playoffs'), 'made') === true && recordOf(of(c, 'playoffs'), g['r']!)),
  rule('^R, and home$|^The season stops at (?<q>[\\d–]+)$', (g, c) => d(of(c, 'playoffs'), 'made') === false && recordOf(of(c, 'playoffs'), (g['r'] ?? g['q'])!)),
  rule('^R, all told$|^The year was (?<q>[\\d–]+)$', (g, c) => recordOf(of(c, 'season'), (g['r'] ?? g['q'])!)),
  rule('^(?:From )?(?<a>\\d+–[\\d–]+) (?:last year,|to) (?<b>[\\d–]+)(?: this one)?$', (g, c) => { const f = of(c, 'season'); return recordOf(f, g['b']!) && [num(f, 'pw'), num(f, 'pl'), ...(num(f, 'pt') ? [num(f, 'pt')] : [])].join('–') === g['a']; }),
  // Men.
  rule(', with pick (?<x>[\\d,]+)$|^(?<y>[\\d,]+) names before ', (g, c) => (g['x'] ? value(g['x']) : value(g['y']!) + 1) === num(of(c, 'drafted'), 'pick')),
  rule('^The N round brought ', (g, c) => num(of(c, 'drafted'), 'round') === n(g)),
  rule(' signs$|, from [A-Z]', (_, c) => of(c, 'signed') !== undefined),
  rule('^CASH a year for |, for (?<c2>\\$[\\d.,]*\\d(?: million)?) a year$', (g, c) => money((g['cash'] ?? g['c2'])!, of(c, 'signed', 'kept'))),
  rule('(?<!The same line|\\d), again$', (_, c) => d(of(c, 'signed'), 'back') === true),
  rule(', by trade$|comes over from ', (_, c) => of(c, 'traded_for') !== undefined),
  rule(' stays(?:$|,)', (_, c) => of(c, 'kept') !== undefined),
  rule('^N more for ', (g, c) => num(of(c, 'kept'), 'years') === n(g)),
  rule('^One year left for ', (_, c) => of(c, 'contract_year') !== undefined),
  rule('^N years of ', (g, c) => num(of(c, 'tenure'), 'seasons') === n(g)),
  rule(', (?<x>\\d+) to (?<y>\\d+)$', (g, c) => num(of(c, 'growth'), 'was') === value(g['x']!) && num(of(c, 'growth'), 'now') === value(g['y']!)),
  rule('gets the job$|moves up$', (_, c) => of(c, 'won_job') !== undefined),
  rule('^(?<a>.+) in, (?<b>.+) out$', (g, c) => { const f = of(c, 'won_job'), h = of(c, 'lost_job'), [a, b] = f ? [d(f, 'name'), d(f, 'from')] : [d(h, 'to'), d(h, 'name')]; return String(a).toLowerCase().endsWith(g['a']!.toLowerCase()) && String(b).toLowerCase().endsWith(g['b']!.toLowerCase()); }),
  rule('loses his place$', (_, c) => of(c, 'lost_job') !== undefined),
  rule('^(?!.*, ).+ starts$|^A first start for ', (_, c) => of(c, 'first_start') !== undefined),
  rule('^N games, then a start$', (g, c) => num(of(c, 'first_start'), 'games') === n(g)),
  rule('^(?<a>.+) in for (?<b>.+)$', (g, c) => String(d(of(c, 'stand_in'), 'for')).endsWith(g['b']!)),
  rule(', half a season in$', (_, c) => of(c, 'check_in') !== undefined),
  rule('^The .+ game$', (_, c) => { const f = of(c, 'big_game'); return num(f, 'n') >= 2.5 * num(f, 'bar'); }),
  rule('^(?<x>[\\d,]+) .+, one man$', (g, c) => num(of(c, 'big_game'), 'n') === value(g['x']!)),
  rule(', and nobody close$', (_, c) => { const f = of(c, 'big_game'); return num(f, 'rank') === 1 && num(f, 'n') >= 1.5 * num(f, 'next'); }),
  rule('(?:yards|tackles|sacks|interceptions|touchdowns|passes) at (?<v>[A-Z].+)$|^.+ at (?<v>[A-Z].+): ', (g, c) => d(gameNow(c), 'home') === false && d(gameNow(c), 'vsName') === g['v']),
  rule('^R, again$', (g, c) => { const f = of(c, 'season'); return recordOf(f, g['r']!) && num(f, 'pw') === num(f, 'w') && num(f, 'pl') === num(f, 'l'); }),
  rule('^The most .+ has had$', (_, c) => d(of(c, 'big_game'), 'best') === true),
  rule(', and lost$', (_, c) => lost(gameNow(c))),
  ...DEED.map(([re, st]): Rule => rule(re, (g, c) => c.now.some((f) => ['big_game', 'poor_game'].includes(f.kind) && d(f, 'st') === st && num(f, 'n') === n(g)))),
  ...Object.entries(UNIT).map(([u, st]): Rule => rule(`N ${u}(?:e?s)?(?<rest>.*)$`, (g, c, s) => (st === 'ik' && /threw/.test(s)) || (st === 'ik' && / thrown|^s? thrown/.test(g['rest']!)) || c.now.some((f) => d(f, 'st') === st && num(f, 'n') === n(g)))),
  rule(': N (?:carries|carry|catches|catch), then M$', (g, c) => num(of(c, 'usage'), 'nBefore') === n(g) && num(of(c, 'usage'), 'n') === m(g)),
  rule(', N (?:carries|carry|catches|catch) in M games$', (g, c) => num(of(c, 'usage'), 'n') === n(g) && num(of(c, 'usage'), 'games') === m(g)),
  rule(', already past last year$', (_, c) => num(of(c, 'passed_last'), 'n') > num(of(c, 'passed_last'), 'last')),
  rule(', somewhere else$', (_, c) => of(c, 'elsewhere') !== undefined),
  rule(', at POS$', (g, c) => POSITIONS[g['pos']!]!.includes(String(d(of(c, 'moved'), 'slot')))),
  rule('^The first one for ', (_, c) => of(c, 'first_touchdown') !== undefined),
  rule(' reaches N$', (g, c) => num(of(c, 'milestone'), 'n') === n(g)),
  rule('against his old team$', (_, c) => of(c, 'old_team') !== undefined),
  rule('^N weeks? without | out M weeks?$', (g, c) => num(of(c, 'injury'), 'weeks') === value((g['n'] ?? g['m'])!)),
  rule('is done for the year$', (_, c) => d(of(c, 'injury'), 'seasonEnding') === true),
  rule(' again, after N games?$', (g, c) => num(of(c, 'return'), 'missed') === n(g)),
  rule('^R without ', (g, c) => tally(season(c).filter((f) => isBefore(old(c, 'injury')!.when, f.when))) === g['r']),
  rule(', N starts?$', (g, c) => num(of(c, 'player_season'), 'starts') === n(g)),
  rule('^Nobody had more than ', (_, c) => num(of(c, 'player_season'), 'rank') === 1),
  rule(' retires$|^The last of ', (_, c) => of(c, 'retired') !== undefined),
  rule(' is gone$', (_, c) => of(c, 'left') !== undefined),
  rule('^(?<x>\\d+) to (?<y>\\d+)$', (g, c) => num(gameNow(c), 'us') === value(g['x']!) && num(gameNow(c), 'them') === value(g['y']!)),
  rule('^(?!Lost|Out|Past|.*beaten|[\\d–]+, then).+, S$|^S, (?!the wrong|with|after|all|and|then|again)', (g, c) => scoreOf(gameNow(c), g['hi']!, g['lo']!)),
  rule('^(?:No game this week|A week off|.+ did not play)$', (_, c) => !gameNow(c)),
];

/** Sentences, without the full stop. "St. Louis" is not two; a quoted line is taken out first. */
export const sentences = (s: string): string[] => s.split(/(?<!\bSt)\.(?:\s+|$)/).filter(Boolean);

/** Everything wrong with a printed line, in words; empty when every claim holds. `all`: every fact there is. */
export function readBack(item: Item, headline: boolean, when: When, city: string, all: ReadonlyMap<string, Fact>, book: { take?: Take; story?: Story; ran?: string } = {}): string[] {
  const wrong: string[] = [], cited = item.facts.map((id) => all.get(id)).filter((f): f is Fact => !!f);
  if (cited.length < item.facts.length) wrong.push(`points at a fact that isn't there: "${item.text}"`);
  const ground: Ground = { cited, now: cited.filter((f) => f.when.year === when.year && f.when.week === when.week), when, city, text: item.text, ...(item.take ? { take: book.take } : {}), ...(item.thread ? { story: book.story } : {}) };
  if (/[!“”{}]|undefined|NaN|null| {2}|\bAn? (?:8|11|18)\b(?<!An (?:8|11|18))/.test(item.text)) wrong.push(`a mark, a hole or a slip: "${item.text}"`);
  if (cited.some((f) => isBefore(when, f.when))) wrong.push(`knows the future: "${item.text}"`);
  // A line he quotes is the line that ran, word for word; what is left is read like any other.
  const quoted = /"([^"]+)"/.exec(item.text)?.[1];
  if (quoted !== undefined && !book.ran?.includes(quoted)) wrong.push(`quotes what never ran: "${quoted}"`);
  const text = item.text.replace(/: "[^"]+"/, '.').replace(/"[^"]+" /, '');
  if (item.take && !book.take) wrong.push(`"${text}" points at no opinion`);
  for (const s of headline ? [text] : sentences(text)) {
    const own = item.take ? TAKES : headline ? [...HEADLINES, ...(item.thread ? STORY_HEADLINES : [])] : RULES;
    // A story's own sentences are read as a story's; the news before them as news.
    const rules = item.thread && !headline && STORIES.some(([re]) => re.test(s)) && !RULES.some(([re, holds]) => { const h = re.exec(s); return h && holds((h.groups ?? {}) as G, ground, s); }) ? STORIES : own;
    // A name alone claims nothing but the man.
    let read = headline && cited.some((f) => [String(d(f, 'name')), String(d(f, 'name')).split(' ').slice(1).join(' ')].some((x) => x.toLowerCase() === s.toLowerCase())) ? 1 : 0;
    for (const [re, holds] of rules) {
      const hit = re.exec(s);
      if (!hit) continue;
      read++;
      if (!holds((hit.groups ?? {}) as G, ground, s)) wrong.push(`"${s}" is not what the facts say (${re.source.slice(0, 70)})`);
    }
    if (!read) wrong.push(`"${s}" says something nobody checks`);
    // Every name in it belongs to the facts it points at.
    let rest = s.replaceAll(city, '');
    const words: string[] = [];
    for (const f of cited) for (const v of ['name', 'withName', 'vsName', 'fromName', 'toName', 'from', 'to', 'for', 'origin', 'what']) {
      const x = String(d(f, v) ?? '').replace(/_/g, ' ');
      if (x) { words.push(x); if (x.includes(' ')) words.push(x.split(' ').slice(1).join(' ')); }
    }
    for (const y of words.sort((a, b) => b.length - a.length)) rest = rest.replaceAll(y, '').replaceAll(y[0]!.toUpperCase() + y.slice(1), '');
    const stray = [...rest.matchAll(/(?<=[a-z,’'] )[A-Z][a-z]+/g)].map((x) => x[0]);
    if (stray.length) wrong.push(`"${s}" names ${stray.join(', ')}, who isn't in its facts`);
  }
  return wrong;
}
