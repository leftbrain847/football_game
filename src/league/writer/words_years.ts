/**
 * The words for what takes years: the stories the writer follows (threads.ts) and the opinions he puts in print and
 * answers for (takes.ts). Same voice and rules as words.ts. `on` names the moment: `story.answered.can_he_keep_it.kept_it`,
 * `take.made.deal_too_long`.
 *
 * A story's sentence follows the news about its man, so it says "he"; only `story.back` (a question nobody has touched
 * for a long time) stands by itself. An opinion's last sentence is the opinion: that is the one quoted when it is
 * settled, so it names its man and its year and can be wrong.
 */
import { all, from, has, is, n, not, say, yes, type Is, type Phrase } from './words';

const drafted = has('pick');
/** An opinion about a man says his name again, because it is quoted alone later. */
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
    ...say(`story.${why}.comeback`, 'also', 'any', ['He had the job before he was hurt.']),
    ...say(`story.${why}.last_years`, 'also', 'any', ['He is {age}, and this was his {seasonNth} season here.']),
    ...say(`story.${why}.the_constant`, 'also', 'any', ['He has been a starter here {rows#year} in a row.', 'That is {rows#year} in a row as a starter.'], from('rows', 3)),
    ...say(`story.${why}.came_home`, 'also', 'any', ['He has been here before.']),
  ]),
  // The answers.
  ...say('story.answered.can_he_keep_it.kept_it', 'also', 'any', ['He won the job in {asked}, and the question was whether he would keep it. He has.', 'He has kept the job he won in {asked}.']),
  ...say('story.answered.can_he_keep_it.lost_it', 'also', 'any', ['He won the job in {asked} and has not kept it.']),
  ...say('story.answered.will_it_ever_come.it_came', 'also', 'any', ['He was pick {pick} in {joined}. It took {since#year}, and he has the job.'], drafted),
  ...say('story.answered.was_it_right.right', 'also', 'any', ['The deal was in {asked}. If starting is the test, it was right.']),
  ...say('story.answered.was_it_right.wrong', 'also', 'any', ['The deal was in {asked}. If starting is the test, it was a mistake.']),
  ...say('story.answered.will_he_be_back.came_back', 'also', 'any', ['He was hurt in {asked}, and he is back from it.'], (r) => n(r, 'asked') < n(r, 'nowYear')),
  ...say('story.answered.is_he_the_same.same', 'also', 'any', ['He got hurt, came back, and has the job he had.']),
  ...say('story.answered.is_he_the_same.not_quite', 'also', 'any', ['He has the job back, but not the numbers he had before he was hurt.']),
  ...say('story.answered.is_he_the_same.lost_it', 'also', 'any', ['He had the job before he was hurt. He does not have it now.']),
  // The end of a story: what he did here, in his own numbers.
  ...say('story.sum', 'also', 'any', ['In {sumSeasons#season} here he had {sumN} {sumUnits}.', 'He had {sumN} {sumUnits} here, over {sumSeasons#season}.'], from('sumSeasons', 2)),
  ...say('story.day', 'also', 'any', ['His best day was {dayN} {dayUnits}, against {dayVs} in {dayYear}.', 'The day to remember is {dayYear}, against {dayVs}: {dayN} {dayUnits}.']),
  ...say('story.faded', 'item', 'any', ['{name} last started a game here in {lastStart}.']),
  ...say('story.faded', 'headline', 'any', ['Whatever happened to {last}']),
  // It ends with the question open.
  ...say('story.never.will_he_be_back', 'also', 'any', ['He did not play here again after he was hurt in {asked}.']),
  ...say('story.never.will_it_ever_come', 'also', 'any', ['He was pick {pick} in {joined} and never had a job here.'], drafted),
  ...say('story.never.can_he_keep_it', 'also', 'any', ['He won the job in {asked}. Nobody will find out if he would have kept it.']),
  // A question left open a long time, asked again.
  ...say('story.back.can_he_keep_it', 'item', 'any', ['{name} won the job in {asked}. He has not lost it.', 'The job {name} won in {asked} is still his.']),
  ...say('story.back.will_it_ever_come', 'item', 'any', ['{name} was pick {pick} in {joined}. He is still waiting for a job.'], drafted),
  ...say('story.back.was_it_right', 'item', 'some', ['{name} signed in {asked} for {askedApy} a year. He has had {days#game} of {mark} {markUnits} or more since.', '{askedApy} a year, {team} said to {name} in {asked}. So far: {days#game} of {mark} {markUnits} or more.'], from('days', 1)),
  ...say('story.back.was_it_right', 'item', 'none', ['{name} signed in {asked} for {askedApy} a year. He has not had a game of {mark} {markUnits} since.'], is('days', 0)),
  ...say('story.back.will_he_be_back', 'item', 'any', ['{name} has not played since he was hurt in {asked}.']),
  ...say('story.back.is_he_the_same', 'item', 'any', ['{name} came back from his injury. Whether he is the same player is not settled yet.']),
  ...say('story.back.can_he_keep_it', 'headline', 'any', ['The job {last} won']),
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
  ...made('deal_too_long', ['{name} is {age} and signed for {years#year}. I don\'t think {last} will be starting here in {by}.', '{name} will be {age_then} in the last year of his deal. {last} will not be the starter in {by}.']),
  ...made('deal_will_pay', ['{name} signed for {years#year} at {apy} a year. {last} will start in every one of them.']),
  ...made('pick_will_start', ['{name} was pick {pick}. {last} will have a starting job here by the end of {by}.']),
  ...made('wont_start', ['{name} has been here {waited#season} and has never had the job. I don\'t think {last} will have it by {by}, either.']),
  ...made('will_keep_job', ['{name} won the job at {slot} over the summer. {last} will keep it this year.']),
  ...made('wont_be_same', ['{name} is {age} and done for the year. I don\'t think {last} will be a starter here in {by}.']),
  ...made('best_behind', ['{name} was {peak} in the league in {peak_year} and is {age} now. {last} won\'t be in the top {top} again by {by}.']),
  ...made('next_step', ['{name} went from {prev} {units} to {n}. {last} will be in the top {top} in the league by {by}.']),
  ...made('record_flatters', ['{team} is {rec} and has been outscored by {behind}. This team will lose at least half of its last {left}.'], from('behind', 1)),
  ...say('take.made.record_flatters', 'item', 'thin', ['{team} is {rec}, and all of that by {points#point} in total. This team will lose at least half of its last {left}.'], from('points', 1)),
  ...made('better_than_record', ['{team} is {rec} but has outscored people by {points}. This team will win at least half of its last {left}.']),
  ...made('will_slip', ['{team} went {rec}, and the points say it should have been worse. I expect a worse record in {by}.']),
  ...made('will_climb', ['{team} went {rec}, and the points say it should have been better. I expect a better record in {by}.']),
  ...say('take.doubt', 'headline', 'any', ['A doubt about {last}']),
  ...say('take.doubt', 'headline', 'later', ['{last}, and {by}'], (r) => n(r, 'by') > n(r, 'nowYear')),
  ...say('take.hope', 'headline', 'any', ['A word for {last}']),
  ...say('take.hope', 'headline', 'later', ['{last}, by {by}'], (r) => n(r, 'by') > n(r, 'nowYear')),
  ...say('take.team', 'headline', 'any', ['What {rec} is worth']),

  // Owning up. `{ran}` is when, `{quote}` the line that ran, `{came}` what the facts came to.
  ...say('take.right', 'item', 'any', ['{ran} I wrote: "{quote}" {came}', '{ran} I wrote: "{quote}" That held up. {came}', '"{quote}" I wrote that {ranLow}. {came}']),
  ...say('take.wrong', 'item', 'any', ['{ran} I wrote: "{quote}" I was wrong. {came}', '{ran} I wrote: "{quote}" That was wrong. {came}', '"{quote}" I wrote that {ranLow}, and I was wrong. {came}']),
  ...say('take.right', 'headline', 'man', ['Right about {last}'], yes('known')),
  ...say('take.wrong', 'headline', 'man', ['Wrong about {last}'], yes('known')),
  /** What it came to: the numbers that settled it. */
  ...say('take.came', 'also', 'gone', ['He is gone.'], (r) => r['settledBy'] === 'left'),
  ...say('take.came', 'also', 'retired', ['He has retired.'], (r) => r['settledBy'] === 'retired'),
  ...say('take.came', 'also', 'starts', ['He started {starts} of {of}.'], all((r) => r['settledBy'] === 'player_season', not((r) => r['ranked'] === true))),
  ...say('take.came', 'also', 'ranked', ['He had {n} {units}, {rank} in the league.'], all((r) => r['ranked'] === true, has('rank'))),
  ...say('take.came', 'also', 'unranked', ['He had {n} {units}, and that was not in the top {top}.'], all((r) => r['ranked'] === true, not(has('rank')))),
  ...say('take.came', 'also', 'nothing', ['He did not start a game this year.'], (r) => r['settledBy'] === 'season' && r['known'] === true),
  ...say('take.came', 'also', 'rest', ['The rest of it went {rest}.'], has('rest')),
  ...say('take.came', 'also', 'next', ['It went from {rec0} to {rec}.'], has('rec0')),
];

export const YEARS: readonly Phrase[] = [...STORIES, ...TAKES];
