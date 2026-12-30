/**
 * The writer's parts, joined: what the desk (./desk.ts) hands each week to. The one place that knows them all, so a
 * part goes in here and nowhere else. The facts are found (facts.ts) and kept; stories, opinions and words come next.
 */
import type { WriterParts } from './desk';
import { offseasonFacts, playoffFacts, seasonFacts, weekFacts } from './facts';
import { DEFAULT_FACTS_CONFIG } from './facts_config';

export const WRITER_PARTS: WriterParts = {
  week({ world, team, past, before, after, marks, was }) {
    const earlier = marks.find((m) => m.week === after.week - DEFAULT_FACTS_CONFIG.usage.games);
    return { facts: weekFacts({ world, team, before, after, past, ...(earlier ? { earlier } : {}), ...(was ? { was } : {}) }) };
  },
  playoff: ({ world, team, past, season, game, box }) => ({ facts: playoffFacts({ world, team, season, game, box, past }) }),
  season: ({ world, team, past, season }) => ({ facts: seasonFacts({ world, team, season, past }) }),
  offseason: ({ world, before, team, past, season }) => ({ facts: offseasonFacts({ before, season, after: world, team, past }) }),
  needs: () => new Set(),
};
