/**
 * Dev-only page (never built into the app): one snap of a small league played in the browser, opened straight on the
 * 3D replay, at /football-game/dev/clip.html. For looking at the graphics: tools/clip/shoot.mjs drives it headless
 * and saves frames. `?kind=pass|run` and `?n=N` pick the Nth such snap, `?seed=S` the league, `?game=G` the game.
 * `window.__clip` says which row was opened; the replay's own hooks are `window.__replay` (src/client/game/replay3d.ts).
 */
import { generateFranchise } from '../src/franchise';
import { DEFAULT_LEAGUE_SIM_CONFIG, gameSeed, isKickRow, newSeason, newWorld, nextWeekGames, playGame } from '../src/league';
import { replayReel } from '../src/game/replay_reel';
import { franchiseLook } from '../src/client/game/watch3d';
import { openReplay3d } from '../src/client/game/replay3d';
import { DEFAULT_STAGE, type StageConfig } from '../src/client/game/stage';

function main(): void {
  const q = new URLSearchParams(location.search);
  const kind = q.get('kind') ?? 'pass', n = Number(q.get('n') ?? 0), seed = Number(q.get('seed') ?? 31), gi = Number(q.get('game') ?? 0);
  const fr = generateFranchise(seed);
  const w = newWorld(fr, { adaptive: true }), s = newSeason(w.franchise, DEFAULT_LEAGUE_SIM_CONFIG);
  const g = nextWeekGames(s)[gi]!;
  const wh = playGame(w.franchise, g.home, g.away, gameSeed(w.franchise, s.year, g.id), { config: DEFAULT_LEAGUE_SIM_CONFIG.game, log: { season: s.year, week: 1 } }).log!;
  const look = franchiseLook(() => fr);
  let seen = 0;
  for (let i = 0; i < wh.plays.length; i++) {
    if (isKickRow(wh.plays[i]!)) continue;
    const reel = replayReel(wh, i, (id) => look.person(id));
    const thrown = reel.states.some((st) => st.ball.status === 'inFlight');
    const is = kind === 'pass' ? thrown : kind === 'run' ? reel.states[reel.start]!.call.type === 'run' : true;
    if (!is || seen++ < n) continue;
    const home = look.team(reel.home)!, away = look.team(reel.away)!;
    const throwAt = reel.states.findIndex((st) => st.ball.status === 'inFlight');
    (window as unknown as { __clip?: unknown }).__clip = {
      row: i, ticks: reel.states.length, start: reel.start, tickMs: reel.config.sim.tickMs,
      throwMs: throwAt < 0 ? null : (throwAt - reel.start) * reel.config.sim.tickMs,
      call: reel.states[reel.start]!.call,
      events: reel.views.flatMap((v, k) => v.events.map((e) => ({ ms: (k - reel.start) * reel.config.sim.tickMs, type: e.type, who: (e as { receiverId?: string }).receiverId ?? (e as { carrierId?: string }).carrierId ?? null }))).filter((e, k, all) => all.findIndex((x) => x.type === e.type && x.ms === e.ms) === k && e.ms >= 0),
      players: reel.views[reel.start]!.players.map((p) => ({ id: p.id, role: p.role })),
    };
    // `?stage={...}`: StageConfig overrides as JSON (a light preset to try: {"time":{...}}).
    const stage = q.get('stage') ? { ...DEFAULT_STAGE, ...(JSON.parse(q.get('stage')!) as Partial<StageConfig>) } : undefined;
    openReplay3d(reel, { home, away, title: `row ${i} (${kind} ${n})`, ...(stage ? { stage } : {}) });
    document.body.dataset['ready'] = '1';
    return;
  }
  document.body.dataset['ready'] = 'none';
}
main();
