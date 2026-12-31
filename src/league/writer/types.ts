/**
 * The writer (J, 2026-12-29: "Less accounts, more depth, and stories followed over years"; docs/away/queue.md): one
 * voice who covers your team for the whole franchise. These shapes are the contract between the parts built side by
 * side: facts are found, threads follow a person's story for years, takes are opinions that later prove right or
 * wrong, a column is what is read. Counted, never invented: every sentence points at the facts it stands on. Plain JSON.
 */
import type { PlayerId, TeamId } from '../../franchise/types';

/** The writer's own settings. Each part keeps its tuning in its own file; this is only what they all share. */
export interface WriterConfig {
  /**
   * The one switch, on as shipped (J, 2026-12-30: "Approving all to go in on"). Off: nothing is worked out, nothing is added to a save, no screen shows a column, and
   * every game, save and pinned number is what it was before the writer existed.
   */
  enabled: boolean;
}

export const DEFAULT_WRITER_CONFIG: WriterConfig = { enabled: true };

/** A point in the league's time. `week`: 0 the offseason before the season, then the regular season's weeks, then 100 + the playoff round. */
export interface When { year: number; week: number }

/** Something that happened, from what the league keeps. `id` is the same whenever it is worked out again. */
export interface Fact {
  id: string;
  when: When;
  /** What sort (`game`, `streak`, `signed`, `kept`, `first_start`, `milestone`, `injury`, `return`, `retired`, …). */
  kind: string;
  team: TeamId;
  players: PlayerId[];
  /** The numbers and names a sentence may use; nothing else may be said. */
  data: Readonly<Record<string, string | number | boolean>>;
  /** How much a reader of this team would care, 0 to 1. */
  weight: number;
}

/** One person's (or the team's) story over years, as a chain of facts. */
export interface Thread {
  id: string;
  /** The shape it has taken (`late_pick`, `long_wait`, `comeback`, `last_season`, `one_that_stayed`, …). */
  kind: string;
  player: PlayerId | null;
  opened: When;
  /** Fact ids, oldest first. */
  beats: string[];
  /** The question it leaves a reader with, by phrase key; answered when it closes. */
  asks: string;
  closed: { when: When; how: string } | null;
}

/** An opinion the writer put in print: made from facts, settled by facts, owned up to either way. */
export interface Take {
  id: string;
  made: When;
  kind: string;
  /** What it stands on, and what will settle it. */
  because: string[];
  about: PlayerId | null;
  test: Readonly<Record<string, string | number>>;
  settled: { when: When; right: boolean; by: string[] } | null;
}

/** A piece of a column, and every fact, thread and take it stands on. */
export interface Item { text: string; facts: string[]; thread?: string; take?: string; players: PlayerId[] }
export interface Column { when: When; headline: Item; items: Item[] }
export interface Chapter { year: number; title: string; opening: Item[]; columns: Column[]; closing: Item[] }
