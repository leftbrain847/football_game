/**
 * Dev-only page (never built into the app): the title screen with its live office, at /football-game/dev/office.html,
 * with a strip that sets the hour, hangs or takes down the TV (five reels of real snaps, played here first) and shows
 * the frame rate of each, so the two can be compared on a phone. `?hour=12|now&tv=0|1&bare` opens it set up; `bare`
 * leaves the strip off. `window.__office` has the numbers. `npx vite build -c dev/office.vite.ts` makes it one file.
 */
import { generateFranchise } from '../src/franchise';
import { DEFAULT_LEAGUE_SIM_CONFIG, gameSeed, isKickRow, newSeason, newWorld, nextWeekGames, playGame } from '../src/league';
import { entryOf, type ReelEntry } from '../src/league/store/reels';
import { OFFICE_SOURCES } from '../src/client/office';
import { OFFICE_TV, type TvReel } from '../src/client/office_tv';
import { showMenu } from '../src/client/menu';
import { el } from '../src/client/ui';
import '../src/client/styles.css';
import './office.css';

const q = new URLSearchParams(location.search);
const state = { hour: q.get('hour') ?? 'now', tv: q.get('tv') === '1' };

let reels: TvReel[] | null = null;
/** Five reels of three real snaps each, from one game of a small league. */
function realReels(): TvReel[] {
  if (reels) return reels;
  const fr = generateFranchise(31), w = newWorld(fr, { adaptive: true }), s = newSeason(w.franchise, DEFAULT_LEAGUE_SIM_CONFIG), g = nextWeekGames(s)[0]!;
  const wh = playGame(w.franchise, g.home, g.away, gameSeed(w.franchise, s.year, g.id), { config: DEFAULT_LEAGUE_SIM_CONFIG.game, log: { season: s.year, week: 1 } }).log!;
  const rows = wh.plays.map((p, i) => (isKickRow(p) ? -1 : i)).filter((i) => i >= 0).slice(3, 18);
  const snaps: ReelEntry[] = rows.map((i) => entryOf(wh, i, { world: 'dev', season: s.year, row: i }, `snap ${i}`));
  return (reels = Array.from({ length: OFFICE_TV.minReels }, (_, i) => ({ entries: snaps.slice(i * 3, i * 3 + 3) })));
}

OFFICE_SOURCES.now = () => { const d = new Date(); if (state.hour !== 'now') d.setHours(Math.floor(+state.hour), Math.round((+state.hour % 1) * 60), 0, 0); return d; };
OFFICE_SOURCES.reels = async () => (state.tv ? realReels() : realReels().slice(0, OFFICE_TV.minReels - 1));

/** Frames in the last few seconds: how many a second, and the slowest tenth's. */
const times: number[] = [];
let before = performance.now();
const tick = (now: number): void => { times.push(now - before); before = now; if (times.length > 300) times.shift(); requestAnimationFrame(tick); };
requestAnimationFrame(tick);
const rate = (): { fps: number; slow: number } => {
  const t = [...times].sort((a, b) => a - b), mean = t.reduce((a, b) => a + b, 0) / (t.length || 1);
  return { fps: Math.round(1000 / mean), slow: Math.round(1000 / (t[Math.floor(t.length * 0.9)] ?? mean)) };
};
const seen = { off: '–', on: '–' };
(window as unknown as { __office: unknown }).__office = { rate, clear: () => { times.length = 0; } };

let since = performance.now();
const again = (): void => { since = performance.now(); times.length = 0; showMenu(); paint(); };
const line = el('p'), strip = el('div', { className: 'dev-office' });
function paint(): void {
  const pick = (text: string, on: boolean, f: () => void): HTMLElement => el('button', { text, className: on ? 'on' : '', onClick: () => { f(); again(); } });
  strip.replaceChildren(
    ...[['Now', 'now'], ['Noon', '12'], ['Dusk', '18.9'], ['Night', '22']].map(([t, h]) => pick(t!, state.hour === h, () => { state.hour = h!; })),
    pick('TV', state.tv, () => { state.tv = !state.tv; }),
    pick(`Replay ${OFFICE_TV.live.fps}/s`, false, () => { OFFICE_TV.live.fps = OFFICE_TV.live.fps === 30 ? 60 : 30; }),
    pick(`Replay sharpness ${OFFICE_TV.live.maxPixelRatio}`, false, () => { OFFICE_TV.live.maxPixelRatio = OFFICE_TV.live.maxPixelRatio === 2 ? 1 : 2; }),
    Object.assign(el('button', { text: 'Hide', className: 'dev-hide', onClick: () => { strip.classList.toggle('small'); } })),
    line,
  );
}
window.setInterval(() => {
  const settled = performance.now() - since > 8000, r = rate();
  if (settled) seen[state.tv ? 'on' : 'off'] = `${r.fps} (slow moments ${r.slow})`;
  line.textContent = `Frames a second. No TV: ${seen.off}. With TV: ${seen.on}.${settled ? '' : ' Measuring…'}`;
}, 1000);
again();
if (!q.has('bare')) document.body.appendChild(strip);
