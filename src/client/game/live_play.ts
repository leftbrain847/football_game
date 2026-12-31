/**
 * Is a play on right now? The field says so every frame while the ball is live (./screen.ts), so work behind the game
 * that would hold the page for a moment can wait for the whistle (a Look ahead's week, ../league/look.ts).
 */
export const LIVE_PLAY = {
  /** No live frame for this long: the play is over (or the game was left, or the page slept), ms. */
  overMs: 400,
  lookMs: 150,
};
let at = -Infinity;
/** A frame of a live play was just drawn. */
export const playOn = (): void => { at = performance.now(); };
/** Settles at once with no play on, else when it is over. */
export async function whistle(cfg = LIVE_PLAY): Promise<void> {
  while (performance.now() - at < cfg.overMs) await new Promise((ok) => setTimeout(ok, cfg.lookMs));
}
