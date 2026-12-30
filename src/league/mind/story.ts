/**
 * Where he came from: the one line of a draft prospect's background that stays with him for life. Nothing is stored: his
 * class is worked out again from the league's seed (`classOf`, the same draws that made him) and he is found in it by
 * name, birth year, hand and school, so a league saved before this has the lines too. A man who didn't come through one of the league's own draft
 * classes (the players a league opens with) has none. The line is the public one; nothing here reads his hidden truth. Pure.
 */
import { DEFAULT_DRAFT_CONFIG, draftOf } from '../../franchise/draft';
import { POSITION_SPECS } from '../../franchise/positions';
import type { StoryKind } from '../../franchise/scouting/config';
import type { Prospect, StoryEvent } from '../../franchise/scouting/types';
import type { FranchiseState, Player, PlayerId } from '../../franchise/types';
import { classOf } from '../offseason';

/** Which line stays when he has several: the one that says most about him first. */
export const STORY_ORDER: readonly StoryKind[] = ['walk_on', 'late_start', 'two_sport', 'captain', 'position_change', 'breakout', 'legacy', 'transfer', 'injury_history'];

/** A line told years later: "last season" and "this year" were his college years. */
export function lifeLine(e: StoryEvent, p: Pick<Prospect, 'formerPosition'>): string {
  switch (e.kind) {
    case 'transfer': return e.text.replace(/^Transferred in from/, 'Transferred from');
    case 'position_change': return p.formerPosition ? `Played ${POSITION_SPECS[p.formerPosition].label.toLowerCase()} until his last year of college.` : e.text;
    case 'two_sport': return e.text.replace(/; .*$/, ' in college.');
    case 'injury_history': return e.text.replace(' last season ', ' in his last college season ');
    case 'breakout': return 'Came from nowhere in his last college season.';
    case 'captain': return 'Voted team captain two years running in college.';
    default: return e.text;
  }
}

/** Classes kept at hand (`KEEP`, newest asked last), each prospect with his school's name. */
const KEEP = 24;
const classes = new Map<string, readonly (readonly [Prospect, string])[]>();
function classFor(state: FranchiseState, year: number): readonly (readonly [Prospect, string])[] {
  const key = `${state.seed}|${state.league.teams.length}|${year}`;
  let c = classes.get(key);
  if (!c) {
    const { prospects, schools } = classOf(state, year, DEFAULT_DRAFT_CONFIG), name = new Map(schools.map((s) => [s.id, s.name] as const));
    c = prospects.map((p) => [p, name.get(p.schoolId) ?? ''] as const);
    classes.set(key, c);
    if (classes.size > KEEP) classes.delete(classes.keys().next().value!);
  }
  return c;
}

/** The draft he came out in, or would have: his own, the one on now, or the one before his first season. */
function classYear(state: FranchiseState, p: Player): number {
  const d = draftOf(state);
  if (p.draft) return p.draft.year;
  return d?.kind === 'rookie' && d.pool.includes(p.id) ? d.year : state.clock.year - p.experience - 1;
}

/** His line, as it was told at his draft while he is still in it, and as it is told after; null when he has none. */
export function storyOf(state: FranchiseState, id: PlayerId): string | null {
  const p = state.players[id];
  if (!p) return null;
  const d = draftOf(state), now = d?.kind === 'rookie' && d.pool.includes(id) && !p.draft;
  const same = classFor(state, classYear(state, p)).filter(([x, school]) => school === p.origin && x.lastName === p.lastName && x.firstName === p.firstName && x.birthYear === p.birthYear && x.truth.handedness === p.handedness);
  // Two men nobody can tell apart (about one pair in 40,000 prospects): better no line than the other man's.
  if (same.length !== 1) return null;
  const him = same[0]![0], e = STORY_ORDER.map((k) => him.story.find((x) => x.kind === k)).find((x) => x);
  return e ? (now ? e.text : lifeLine(e, him)) : null;
}
