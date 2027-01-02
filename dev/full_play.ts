/** Dev-only page (never built into the app): the full-play test by itself, at /football-game/dev/full_play.html. */
import { startFullPlay } from '../src/client/full_play';

void startFullPlay(() => location.reload());
