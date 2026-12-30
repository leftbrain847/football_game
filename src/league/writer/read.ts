/**
 * The writer's work as a page reads it, from the franchise save alone: the book, the week just played, and (in the
 * playoffs, which a season keeps only once they are over) the team's games so far, written up on the spot the same way
 * the year's end will. Cheap: no game is played. Pure.
 */
import type { FranchiseState, PlayerId } from '../../franchise/types';
import { checkpointIn } from '../store/rewind';
import { worldOf } from '../saved';
import { deskGame, deskSeason, type WriterParts } from './desk';
import { nameIn } from './pack';
import { WRITER_PARTS } from './parts';
import { bookOf, columnsOf, factsOf, type WriterDesk, type WriterMind } from './store';
import type { Column, Fact } from './types';

export interface WriterRead {
  team: string;
  /** Every column in print, oldest first, word for word. */
  columns: Column[];
  /** Every fact kept about the team, oldest first. */
  facts: Fact[];
  mind: WriterMind;
  /** Years simmed in one go with others. */
  short: number[];
  /** Who he is, also for a man who has left the league. Null: nobody by that id was ever written about. */
  nameOf(id: PlayerId): { first: string; last: string } | null;
}

/** What the writer has for this franchise now; null when no writer covers its team. */
export function readWriter(state: FranchiseState, parts: WriterParts = WRITER_PARTS): WriterRead | null {
  const book = bookOf(state);
  if (!book || book.team !== state.userTeamId) return null;
  const cp = checkpointIn(state), season = cp?.year === state.clock.year ? cp.season : null;
  let desk: WriterDesk | undefined = season?.writer?.team === book.team ? season.writer : undefined;
  if (desk && season) {
    const b = cp!.bracket;
    let s = season;
    // Stopped part-way through the playoffs: the games so far are beside the season, in the order they were played.
    if (b?.results) b.results.forEach((r, i) => { const g = b.games[i]; if (g) s = deskGame(s, g, r.box); });
    const played = b ? { ...s, playoffs: b.games } : s;
    // The year's end is written up once the champion is crowned, before the offseason has been simmed too.
    if (s.writer?.boxes?.length || played.champion !== null) desk = deskSeason(worldOf(state), book, s.writer!, played, parts);
  }
  const years = [...book.years, ...(desk ? [desk.year] : [])];
  return {
    team: book.team, columns: columnsOf(book, desk), facts: factsOf(book, desk), mind: desk?.mind ?? book.mind,
    short: years.filter((y) => y.short).map((y) => y.facts.year),
    nameOf: (id) => {
      const p = state.players[id];
      if (p) return { first: p.firstName, last: p.lastName };
      const full = [...years].reverse().map((y) => nameIn(y.facts, id)).find((n) => n !== undefined);
      if (full === undefined) return null;
      const at = full.indexOf(' ');
      return at < 0 ? { first: '', last: full } : { first: full.slice(0, at), last: full.slice(at + 1) };
    },
  };
}
