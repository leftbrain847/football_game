/**
 * The writer's parts, joined: what the desk (./desk.ts) hands each week to. The one place that knows them all: the
 * week's facts are found (facts.ts), stories take them in (threads.ts), opinions meet them and may be made (takes.ts),
 * and the column is written from all of it (column.ts). Each part's memory is its own key of `mind`.
 */
import { teamIds } from '../../franchise/contracts';
import type { PlayerId } from '../../franchise/types';
import { PLAYOFF_WEEK } from '../season';
import { emptyPress, writeColumn, type Press } from './column';
import type { Setting, WriterParts, Written } from './desk';
import { offseasonFacts, playoffFacts, seasonFacts, weekFacts } from './facts';
import { DEFAULT_FACTS_CONFIG } from './facts_config';
import type { WriterMind } from './store';
import { noTakes, takesThrough, type TakeState } from './takes';
import { emptyStoryBook, factsNeeded, followStories, type StoryBook } from './threads';
import type { Fact, When } from './types';

const storiesIn = (m: WriterMind): StoryBook => (m['stories'] as StoryBook | undefined) ?? emptyStoryBook();
const takesIn = (m: WriterMind): TakeState => (m['takes'] as TakeState | undefined) ?? noTakes();
const pressIn = (m: WriterMind): Press => (m['press'] as Press | undefined) ?? emptyPress();

/** A moment's facts followed, judged and written up. `now`: every fact of the moment, the ones already kept included; `men`: who is on the team, when that has just changed. */
function told(x: Setting, when: When, facts: readonly Fact[], now: readonly Fact[] = facts, men?: readonly PlayerId[]): Written {
  const here: readonly PlayerId[] = teamIds(x.world.franchise, x.team);
  const { franchise: f } = x.world, all = [...x.past, ...facts];
  // Who is on the team: nobody prints it and it isn't kept. The stories forget men long gone by it once a summer; an opinion is never formed about a man it doesn't name.
  const roster = (ids: readonly PlayerId[]): Fact[] => [{ id: `${x.team}.${when.year}.${when.week}.roster`, when, kind: 'roster', team: x.team, players: [...ids], data: {}, weight: 0 }];
  const stories = followStories(storiesIn(x.mind), [...now, ...(men ? roster(men) : [])], when);
  const { takes, through } = takesThrough(takesIn(x.mind), [...all, ...roster(here)], when, x.team, f.seed);
  const { column, press } = writeColumn({ when, city: f.league.teams.find((t) => t.id === x.team)?.city ?? x.team, facts: now, past: all, book: stories, takes, seed: f.seed }, pressIn(x.mind));
  // An opinion the column had no room for never ran: he is only ever held to what a reader saw.
  const ran = takes.filter((t) => t.settled || press.said[t.id]);
  return { facts, mind: { ...x.mind, stories, takes: { takes: ran, through }, press }, column };
}

/** The men he still has a question open about, wherever they are now: what becomes of them is told. */
function watched(m: WriterMind): PlayerId[] {
  const stories = storiesIn(m).stories.filter((s) => !s.closed).flatMap((s) => [...(s.player ? [s.player] : []), ...s.men]);
  return [...new Set([...stories, ...takesIn(m).takes.flatMap((t) => (t.about && !t.settled ? [t.about] : []))])];
}

export const WRITER_PARTS: WriterParts = {
  week({ before, after, marks, was, ...x }) {
    const earlier = marks.find((m) => m.week === after.week - DEFAULT_FACTS_CONFIG.usage.games);
    return told(x, { year: after.year, week: after.week }, weekFacts({ world: x.world, team: x.team, before, after, past: x.past, watch: watched(x.mind), ...(earlier ? { earlier } : {}), ...(was ? { was } : {}) }));
  },
  playoff({ season, game, box, ...x }) {
    const facts = playoffFacts({ world: x.world, team: x.team, season, game, box, past: x.past, watch: watched(x.mind) });
    // The final is the year's last week: it is told together with the year (`season`), in one piece.
    return game.round === season.rounds ? { facts } : told(x, { year: season.year, week: PLAYOFF_WEEK + game.round }, facts);
  },
  season({ season, ...x }) {
    const facts = seasonFacts({ world: x.world, team: x.team, season, past: x.past, watch: watched(x.mind) }), when: When = { year: season.year, week: PLAYOFF_WEEK + season.rounds };
    return told(x, when, facts, [...x.past.filter((f) => f.when.year === when.year && f.when.week === when.week), ...facts]);
  },
  offseason({ before, season, ...x }) {
    return told(x, { year: x.world.franchise.clock.year, week: 0 }, offseasonFacts({ before, season, after: x.world, team: x.team, past: x.past, watch: watched(x.mind) }), undefined, teamIds(x.world.franchise, x.team));
  },
  needs(mind) {
    const out = factsNeeded(storiesIn(mind));
    for (const t of takesIn(mind).takes) for (const id of [...t.because, ...(t.settled?.by ?? [])]) out.add(id);
    return out;
  },
};
