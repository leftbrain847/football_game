/**
 * The words for what takes years: the stories the writer follows (threads.ts) and the opinions he puts in print and
 * answers for (takes.ts). Same voice and rules as words.ts. `on` names the moment: `story.answered.can_he_keep_it.kept_it`,
 * `take.made.deal_too_long`.
 *
 * A story's sentence follows the news about its man, so it says "he"; only `story.back` (a question nobody has touched
 * for a long time) stands by itself. An opinion's last sentence is the opinion: that is the one quoted when it is
 * settled, so it names its year where it needs one and can be wrong; the
 * line that owns up names the man.
 */
import { all, from, has, is, n, no, not, say, yes, type Is, type Phrase } from './words';

const drafted = has('pick');
const made = (kind: string, texts: readonly string[], when?: Is): Phrase[] => say(`take.made.${kind}`, 'item', 'any', texts, when);

const STORIES: Phrase[] = [
  // What makes a man a story, and what a story turns into.
  ...['opened', 'turned'].flatMap((why) => [
    ...say(`story.${why}.late_pick`, 'also', 'drafted', ['In {joined}, {others} players were picked before him. He has a job now.', 'He was pick {pick} in {joined}, and this was his first year with the job.'], drafted),
    ...say(`story.${why}.late_pick`, 'also', 'signed', ['He came in {joined} as a free agent, and this was his first year with the job.'], not(drafted)),
    ...say(`story.${why}.long_wait`, 'also', 'any', ['He came in {joined}. It took {since#year} to get the job.', 'He had been here {since#year} without the job.'], from('since', 2)),
    ...say(`story.${why}.high_pick`, 'also', 'any', ['He was pick {pick} in {joined}, and he has yet to have a job here.'], drafted),
    ...say(`story.${why}.one_that_stayed`, 'also', 'any', ['Ask again after {askYear}.', 'He is {age}, and the answer comes in {askYear}.', 'Whether that is wise, {askYear} will tell.']),
    ...say(`story.${why}.big_signing`, 'also', 'any', ['Ask again after {askYear}.', 'He is {age}, and the answer comes in {askYear}.']),
    ...say(`story.${why}.comeback`, 'also', 'any', ['He was hurt, and he has the job again.']),
    ...say(`story.${why}.last_years`, 'also', 'any', ['He is {age}, and this was his {seasonNth} season here.']),
    ...say(`story.${why}.the_star`, 'also', 'any', ['It is not the first year he was among the best.', 'He has been one of the best in the league for years.']),
    ...say(`story.${why}.the_constant`, 'also', 'any', ['He has been a starter here {rows#year} in a row.', 'That is {rows#year} in a row as a starter.'], from('rows', 3)),
    ...say(`story.${why}.came_home`, 'also', 'any', ['He has been here before.']),
  ]),
  ...['opened', 'turned'].flatMap((why) => [
    ...say(`story.${why}.broke_out`, 'also', 'any', ['Before this year he had never had more than {bestBefore} here.', 'His best here before it was {bestBefore}.'], (r) => n(r, 'n') > n(r, 'bestBefore') && r['bestBefore'] !== r['prev']),
    ...say(`story.${why}.broke_out`, 'also', 'age', ['He is {age}.', 'He did it at {age}.'], (r) => r['bestBefore'] === r['prev']),
    ...say(`story.${why}.lost_the_job`, 'also', 'any', ['He had the job a year ago.']),
  ]),
  // The answers.
  ...say('story.answered.will_he_get_it_back.got_it_back', 'also', 'any', ['He lost the job in {asked}, and he has it back.']),
  ...say('story.answered.can_he_do_it_again.did_it_again', 'also', 'any', ['He broke out in {asked}, and he has done it again.', 'So {asked} was no accident.']),
  ...say('story.answered.can_he_do_it_again.one_year', 'also', 'any', ['He broke out in {asked}. It has not come again.', 'So far {asked} stands alone.']),
  ...say('story.answered.can_he_keep_it.kept_it', 'also', 'any', ['He won the job in {asked}, and the question was whether he would keep it. He has.', 'He has kept the job he won in {asked}.']),
  ...say('story.answered.can_he_keep_it.lost_it', 'also', 'any', ['He won the job in {asked} and has not kept it.']),
  ...say('story.answered.will_it_ever_come.it_came', 'also', 'any', ['He was pick {pick} in {joined}. It took {since#year}, and he has the job.'], drafted),
  // The answer is what the money bought.
  ...['right', 'wrong', 'not_really'].flatMap((how) => [
    ...say(`story.answered.was_it_right.${how}`, 'also', 'counted', ['The deal was {askedApy} a year. So far it has bought {bought} {boughtUnits}.', 'Since he signed, at {askedApy} a year, he has {bought} {boughtUnits}.'], all(from('bought', 1), from('boughtYears', 2))),
    ...say(`story.answered.was_it_right.${how}`, 'also', 'once', ['It cost {askedApy}.', 'That was for {askedApy}.'], all(from('bought', 1), is('boughtYears', 1))),
    ...say(`story.answered.was_it_right.${how}`, 'also', 'starts', ['The deal was {askedApy} a year. So far it has bought {startsSince#start}.'], not(from('bought', 1))),
  ]),
  ...say('story.answered.will_he_be_back.came_back', 'also', 'any', ['He was hurt in {asked}, and he is back from it.'], (r) => n(r, 'asked') < n(r, 'nowYear')),
  ...say('story.answered.is_he_the_same.same', 'also', 'any', ['He got hurt, came back, and has the job he had.']),
  ...say('story.answered.is_he_the_same.not_quite', 'also', 'any', ['He has the job back, but not the numbers he had before he was hurt.']),
  ...say('story.answered.is_he_the_same.lost_it', 'also', 'any', ['He had the job before he was hurt. He does not have it now.']),
  // The end of a story: what he did here, in his own numbers.
  ...say('story.sum', 'also', 'any', ['In {sumSeasons#season} here he had {sumN} {sumUnits}.', 'He had {sumN} {sumUnits} here, over {sumSeasons#season}.'], from('sumSeasons', 2)),
  ...say('story.day', 'also', 'any', ['His best day was {dayN} {dayUnits}, against {dayVs} in {dayYear}.', 'The day to remember is {dayYear}, against {dayVs}: {dayN} {dayUnits}.']),
  ...say('story.titles', 'also', 'any', ['He won {titles#title} here.'], from('titles', 1)),
  ...say('story.titles', 'also', 'more', ['There were {titles#title} in it.'], from('titles', 2)),
  ...say('story.faded', 'item', 'any', ['{name} last started a game here in {lastStart}.']),
  ...say('story.faded', 'headline', 'any', ['Whatever happened to {last}']),
  // It ends with the question open.
  ...say('story.never.will_he_be_back', 'also', 'any', ['He did not play here again after he was hurt in {asked}.']),
  ...say('story.never.will_it_ever_come', 'also', 'any', ['He was pick {pick} in {joined} and never had a job here.'], drafted),
  // A question left open a long time, asked again.
  ...say('story.back.will_it_ever_come', 'item', 'any', ['{name} was pick {pick} in {joined}. That is {since#year} now without a job.'], all(drafted, from('since', 2))),
  ...say('story.back.was_it_right', 'item', 'some', ['{name} signed in {asked} for {askedApy} a year. He has had {days#game} of {mark} {markUnits} or more since.', '{askedApy} a year, {team} said to {name} in {asked}. So far: {days#game} of {mark} {markUnits} or more.'], from('days', 1)),
  ...say('story.back.was_it_right', 'item', 'none', ['{name} signed in {asked} for {askedApy} a year. He has not had a game of {mark} {markUnits} since.'], is('days', 0)),
  ...say('story.back.will_he_be_back', 'item', 'any', ['{name} has not played since he was hurt in {asked}.']),
  ...say('story.back.is_he_the_same', 'item', 'any', ['{name} came back from his injury. Whether he is the same player is not settled yet.']),
  ...say('story.back.will_it_ever_come', 'headline', 'any', ['{last}, still waiting']),
  ...say('story.back.was_it_right', 'headline', 'any', ['The {last} deal, so far']),
  ...say('story.back.will_he_be_back', 'headline', 'any', ['Still no {last}']),
  ...say('story.back.is_he_the_same', 'headline', 'any', ['{last}, since the injury']),
  // Men who line up together.
  ...say('story.opened.the_line', 'item', 'any', ['{men} have started together {together#season} in a row.']),
  ...say('story.opened.the_line', 'headline', 'any', ['The same line, again']),
  ...say('story.closed.the_line', 'also', 'any', ['He was part of a line that had started together since {lineSince}.']),
];

const TAKES: Phrase[] = [
  ...made('deal_too_long', [
    "{name} is {age} and signed for {years#year}. I don't think he will be starting here in {by}.",
    '{name} will be {age_then} in the last year of his new deal. He will not be a starter by then.',
    'A new deal takes {name} to {age_then}. He will not be starting here that long.',
    "{years#year} for {name}, who is {age}. I would not count on {by}.",
  ]),
  ...made('deal_will_pay', [
    '{name} signed for {years#year} at {apy} a year. He will start here every year through {by}.',
    '{name} is {age}, with a new deal through {by}. He will be a starter here to the end of {by}.',
    '{team} has {name} for {years#year} now. He will not lose his place here before {by} is over.',
  ]),
  ...made('pick_will_start', [
    '{name} was pick {pick}. He will have a starting job here by the end of {by}.',
    '{name}, pick {pick}, is on the bench for now. He will have a starting job before {by} is over.',
    'Pick {pick} was {name}, and he does not start yet. He will have a job here by the end of {by}.',
  ]),
  ...made('wont_start', [
    "{name} has been here {waited#season} and has never had the job. I don't think he will have it by {by}, either.",
    'It has been {waited#season} for {name}, all of them as a backup. He will not have a starting job before {by} is over.',
  ]),
  ...made('will_keep_job', [
    '{name} won the job at {slot} over the summer. He will start at least half of the games this year.',
    '{name} is the new {slot}. He will start half of the games or more this year.',
    'The {slot} is {name} now. He will start at least half of the season.',
  ]),
  ...made('wont_be_same', [
    "{name} is {age} and done for the year. I don't think he will be a starter here in {by}.",
    'At {age}, {name} is out for the year. He will not have his place back in {by}.',
  ]),
  ...made('best_behind', [
    "{name} was {peak} in the league in {peak_year} and is {age} now. He won't be in the top {top} again by {by}.",
    'The best of {name} was {peak_year}, when he was {peak} in the league. He will not see the top {top} again by {by}.',
  ]),
  ...made('next_step', [
    '{name} went from {prev} {units} to {n}. He will have a better year than that by {by}.',
    '{name} had {n} {units}, at {age}. He will have a year of more than {n} by {by}.',
  ]),
  // The first month.
  ...made('hot_start', [
    '{name} had {n} {units} this week, and it is not his first big day of the year. He will not end the year in the top {top} in {statUnits}.',
    'Week {week}, and {name} has had two big days. He will not be in the top {top} in {statUnits} when the year ends.',
    '{name} has had two big days in {week#week}. That will not last, and he will finish outside the top {top} in {statUnits}.',
  ]),
  ...made('playoffs_yes', [
    '{team} is {rec}. This team will make the playoffs.',
    'After {games#game} {team} is {rec}. This is a playoff team.',
  ]),
  ...made('playoffs_no', [
    '{team} is {rec}. There will be no playoffs here this year.',
    'After {games#game} {team} is {rec}. This team will miss the playoffs.',
  ]),
  // A run, and the next few games.
  ...made('run_ends', [
    'That is {n} wins in a row. {team} will lose one of the next {next#game}.',
    '{team} has won {n} straight. It will lose at least one of the next {next#game}.',
  ]),
  ...made('slide_ends', [
    'That is {n} losses in a row. {team} will win one of the next {next#game}.',
    '{team} has lost {n} straight. It will win at least one of the next {next#game}.',
  ]),
  ...made('record_flatters', [
    '{team} is {rec} and has been outscored by {behind}. This team will lose at least half of its last {left}.',
    'A {rec} record, and {behind#point} fewer than the people it played. This team will lose at least half of the {left} to come.',
  ], from('behind', 1)),
  ...say('take.made.record_flatters', 'item', 'thin', [
    '{team} is {rec}, and all of that by {points#point} in total. This team will lose at least half of its last {left}.',
    'Add up every game and {team} is {points#point} ahead. The record says {rec}. This team will lose at least half of the {left} to come.',
  ], from('points', 1)),
  ...made('better_than_record', [
    '{team} is {rec} but has outscored people by {points}. This team will win at least half of its last {left}.',
    '{team} is {rec}, and {points#point} ahead of the people it played. This team will win at least half of the {left} to come.',
  ]),
  ...made('will_slip', [
    '{team} went {rec}, and the points earned {earned#win}. It will not win more than {earned} in {by}.',
    'The points did not earn {rec}. {team} will win {earned} at most in {by}.',
  ]),
  ...made('will_climb', [
    '{team} went {rec}, and the points earned {earned#win}. It will win at least {earned} in {by}.',
    'The points earned more than {rec}. {team} will win at least {earned} in {by}.',
  ]),
  ...say('take.doubt', 'headline', 'any', ['A doubt about {last}']),
  ...say('take.doubt', 'headline', 'later', ['{last}, and {by}'], (r) => n(r, 'by') > n(r, 'nowYear')),
  ...say('take.hope', 'headline', 'any', ['A word for {last}']),
  ...say('take.hope', 'headline', 'later', ['{last}, by {by}'], (r) => n(r, 'by') > n(r, 'nowYear')),
  ...say('take.team', 'headline', 'any', ['What {rec} is worth', 'A word on {rec}']),

  // Owning up. `{ran}` is when, `{quote}` the line that ran, `{came}` what the facts came to.
  ...say('take.right', 'item', 'man', ['{ran} I wrote of {name}: "{quote}" {came}', 'I wrote this of {name} {ranLow}: "{quote}" That held up. {came}', '"{quote}" That was {name}, {ranLow}. {came}'], yes('known')),
  ...say('take.wrong', 'item', 'man', ['{ran} I wrote of {name}: "{quote}" I was wrong. {came}', 'I wrote this of {name} {ranLow}: "{quote}" That was wrong. {came}', '"{quote}" That was {name}, {ranLow}, and I was wrong. {came}'], yes('known')),
  ...say('take.right', 'item', 'team', ['{ran} I wrote: "{quote}" {came}', '"{quote}" I wrote that {ranLow}. {came}'], no('known')),
  ...say('take.wrong', 'item', 'team', ['{ran} I wrote: "{quote}" I was wrong. {came}', '"{quote}" I wrote that {ranLow}, and I was wrong. {came}'], no('known')),
  ...say('take.right', 'headline', 'man', ['Right about {last}'], yes('known')),
  ...say('take.wrong', 'headline', 'man', ['Wrong about {last}'], yes('known')),
  /** What it came to: the numbers that settled it. */
  ...say('take.came', 'also', 'gone', ['He is gone.'], (r) => r['settledBy'] === 'left'),
  ...say('take.came', 'also', 'retired', ['He has retired.'], (r) => r['settledBy'] === 'retired'),
  ...say('take.came', 'also', 'starts', ['He started {starts} of {of}.'], all(from('starts', 1), (r) => r['settledBy'] === 'player_season', not(yes('ranked')), not(yes('passed')))),
  ...say('take.came', 'also', 'none', ['He did not start a game this year.'], all((r) => r['starts'] === 0 && r['settledBy'] === 'player_season', not((r) => r['ranked'] === true))),
  // A job that changed hands settles it, however few games he started: the column said so at the time. (After that week's game, facts.ts.)
  ...say('take.came', 'also', 'took', ['He won the job after week {jobWeek}.'], all((r) => r['settledBy'] === 'won_job', from('jobWeek', 1))),
  ...say('take.came', 'also', 'took_summer', ['He won the job over the summer.'], all((r) => r['settledBy'] === 'won_job', is('jobWeek', 0))),
  ...say('take.came', 'also', 'lost', ['He lost the job after week {jobWeek}.'], all((r) => r['settledBy'] === 'lost_job', from('jobWeek', 1))),
  ...say('take.came', 'also', 'lost_summer', ['He lost the job over the summer.'], all((r) => r['settledBy'] === 'lost_job', is('jobWeek', 0))),
  ...say('take.came', 'also', 'ranked', ['He had {n} {units}, {rank} in the league.'], all((r) => r['ranked'] === true, has('rank'))),
  ...say('take.came', 'also', 'unranked', ['He had {n} {units}, and that was not in the top {top}.'], all((r) => r['ranked'] === true, not(has('rank')))),
  ...say('take.came', 'also', 'nothing', ['He did not start a game this year.'], (r) => r['settledBy'] === 'season' && r['known'] === true),
  ...say('take.came', 'also', 'rest', ['The rest of it went {rest}.'], has('rest')),
  ...say('take.came', 'also', 'passed', ['He had {n} {units} this year.'], yes('passed')),
  ...say('take.came', 'also', 'berth', ['It finished {rec}.'], (r) => r['take'] === 'playoffs_yes' || r['take'] === 'playoffs_no'),
  ...say('take.came', 'also', 'run_lost', ['{team} lost to {vs}, {hi}–{lo}.'], all((r) => r['settledBy'] === 'game', no('won'), not(yes('tie')), not(yes('said')))),
  ...say('take.came', 'also', 'run_won', ['{team} beat {vs}, {hi}–{lo}.'], all((r) => r['settledBy'] === 'game', yes('won'), not(yes('said')))),
  ...say('take.came', 'also', 'run_now', ['{team} is {rec} now.'], all((r) => r['settledBy'] === 'game', (r) => r['said'] === true || r['tie'] === true)),
  ...say('take.came', 'also', 'next', ['It went from {rec0} to {rec}.'], has('rec0')),
];

export const YEARS: readonly Phrase[] = [...STORIES, ...TAKES];
