/**
 * Where the Team page gets what the writer has written: the franchise's own record of it (`readWriter`,
 * src/league/writer/read.ts), as printed. Null with the writer off (as shipped), and then nothing is read or drawn,
 * whatever the file holds.
 */
import type { FranchiseState } from '../../franchise';
import { leagueOf } from '../../league';
import { readWriter } from '../../league/writer';
import { bookFrom, type Book } from '../../league/writer/book';
import { DEFAULT_WRITER_CONFIG, type WriterConfig } from '../../league/writer/types';
import type { PageThread, WriterPage } from './column_text';

/** Whose column it is. One writer, the same for every franchise and every year. */
export const WRITER_NAME = 'Ruth Dombrowski';

/** The stories in the writer's memory (`StoryBook`, src/league/writer/threads.ts); none in a file from before there were any. */
function storiesIn(mind: Readonly<Record<string, unknown>>): readonly PageThread[] {
  const book = mind['stories'] as { stories?: readonly PageThread[] } | undefined;
  return Array.isArray(book?.stories) ? book.stories : [];
}

export function writerPage(state: FranchiseState, config: WriterConfig = DEFAULT_WRITER_CONFIG): WriterPage | null {
  const r = config.enabled ? readWriter(state) : null;
  return r && { writer: WRITER_NAME, columns: r.columns, facts: r.facts, threads: storiesIn(r.mind), nameOf: r.nameOf };
}

/** Every column so far, bound as a book. Null with the writer off, or with nothing written. */
export function writerBook(state: FranchiseState, config: WriterConfig = DEFAULT_WRITER_CONFIG): Book | null {
  const r = config.enabled ? readWriter(state) : null;
  return r?.columns.length ? bookFrom(r, state.league, leagueOf(state)?.history ?? []) : null;
}
