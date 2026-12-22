/**
 * One save at a time (pure: the state and the writing are handed in). A save asked for while one runs waits for it and
 * then writes the state as it is by then, so two never write the slot at once and the last write is always the newest.
 * What's in the slot counts as current only if nothing changed while it was being written.
 */
export interface SaveQueueOptions<S> {
  current: () => S;
  write: (s: S) => Promise<void>;
  /** The slot now holds exactly the current state. */
  clean: () => void;
  /** A save ended: null, or why it failed. */
  ended: (error: string | null) => void;
}

/** Ask for a save; resolves true once the newest state asked for is stored, false if it couldn't be. */
export function saveQueue<S>(o: SaveQueueOptions<S>): () => Promise<boolean> {
  let running: Promise<boolean> | null = null, again = false;
  const run = async (): Promise<boolean> => {
    try {
      do {
        again = false;
        const s = o.current();
        await o.write(s);
        if (o.current() === s) o.clean();
      } while (again);
      o.ended(null);
      return true;
    } catch (e) {
      o.ended(e instanceof Error ? e.message : String(e));
      return false;
    } finally { running = null; }
  };
  return () => {
    if (running) again = true; else running = run();
    return running;
  };
}
