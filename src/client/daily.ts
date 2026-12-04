/**
 * The Daily Drive screen: today's drive (the same for everyone), your streak, play it, see and share the result. The
 * rules are pure in src/game/daily.ts; this file holds the date, the storage and the DOM.
 */
import { dailyChallenge, dailyStats, readDailyHistory, recordDaily, scoreDaily, shareText, shortDate, type DailyChallenge, type DailyHistory, type GameState } from '../game';
import { DEFAULT_GAME_CONFIG, deepMerge } from '../../engine/src';
import { matchLineups } from '../franchise';
import { teamName } from '../teams';
import { allTeams, leagueRosters } from './game/pick';
import { DEFAULT_GAME_SCREEN, runGame } from './game/screen';
import { el, render } from './ui';

export const DAILY_UI = {
  storageKey: 'football-game:daily',
  words: {
    kicker: 'Daily Drive',
    play: 'Play today’s drive',
    practice: 'Practice again',
    practiceNote: 'Today’s score is in. Practice runs don’t count.',
    streak: (n: number) => (n === 1 ? '1 day' : `${n} days`),
    share: 'Share',
    copied: 'Copied',
    noClipboard: 'Couldn’t reach the clipboard',
    back: '‹ Menu',
    vs: 'against',
    counted: 'Counted for today',
    practiceDone: 'Practice run',
  },
};

const storage = (): Storage | null => { try { return window.localStorage; } catch { return null; } };
const load = (): DailyHistory => readDailyHistory(storage()?.getItem(DAILY_UI.storageKey) ?? null);
const save = (h: DailyHistory): void => { try { storage()?.setItem(DAILY_UI.storageKey, JSON.stringify(h)); } catch { /* private mode: the streak lives for this visit */ } };

/** Today as `YYYY-MM-DD`, in the player's own time zone (the drive changes at their midnight). */
export function today(now = new Date()): string {
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

const stat = (label: string, value: string): HTMLElement => el('div', { className: 'daily-stat' }, [el('span', { className: 'daily-stat-value', text: value }), el('span', { className: 'daily-stat-label', text: label })]);

/** The day's card: the situation, the matchup, your numbers, and Play. */
export function showDaily(onExit: () => void): void {
  const W = DAILY_UI.words, date = today(), { league } = allTeams();
  const ch = dailyChallenge(date, league.length);
  const home = league[ch.offense]!, away = league[ch.defense]!;
  const h = load(), st = dailyStats(h, date), done = h.days[date];
  render(el('main', { className: 'menu daily' }, [
    el('div', { className: 'row' }, [el('button', { text: W.back, className: 'ghost', onClick: onExit })]),
    el('span', { className: 'title-kicker', text: `${W.kicker} · ${shortDate(date)}` }),
    el('h1', { text: ch.kind.title }),
    el('p', { className: 'daily-blurb', text: ch.blurb }),
    el('p', { className: 'muted', text: `${teamName(home)} ${W.vs} ${teamName(away)}` }),
    el('div', { className: 'daily-stats' }, [stat('Streak', W.streak(st.streak)), stat('Played', String(st.played)), stat('Touchdowns', String(st.touchdowns)), stat('Best', String(st.bestPoints))]),
    ...(done ? [el('div', { className: 'daily-done' }, [el('div', { className: 'daily-squares', text: done.squares }), el('p', { className: 'muted', text: W.practiceNote })])] : []),
    el('div', { className: 'menu-actions' }, [el('button', { text: done ? W.practice : W.play, className: done ? 'ghost' : 'menu-play', onClick: () => play(ch, onExit) })]),
  ]));
}

function play(ch: DailyChallenge, onExit: () => void): void {
  const { league } = allTeams();
  const home = league[ch.offense]!, away = league[ch.defense]!;
  const base = deepMerge(DEFAULT_GAME_CONFIG, { sport: { series: { startYardsToGoal: ch.yardsToGoal } } });
  const C = DEFAULT_GAME_SCREEN;
  const config = { ...C, screen: { ...C.screen, flow: { ...C.screen.flow, drivesPerTeam: 1, theirDrives: 0, snapLimit: ch.snaps } } };
  runGame(home, away, () => showDaily(onExit), {
    seed: ch.seed, base, config, lineups: matchLineups(leagueRosters(), home.id, away.id),
    finalCard: (game, again, menu) => resultCard(ch, game, again, menu),
  });
}

/** The result over the field: the line, the points, the squares, Share, Practice, Menu. The first try of the day is saved. */
function resultCard(ch: DailyChallenge, game: GameState, again: () => void, menu: () => void): HTMLElement {
  const W = DAILY_UI.words;
  const r = scoreDaily(ch, game.log);
  const rec = recordDaily(load(), ch, r);
  if (rec.counted) save(rec.history);
  const st = dailyStats(rec.history, ch.date);
  const text = shareText(ch, r, st.streak);
  const note = el('div', { className: 'final-line daily-note', text: rec.counted ? `${W.counted} · ${W.streak(st.streak)} streak` : W.practiceDone });
  const share = el('button', {
    text: W.share,
    onClick: () => {
      const nav = navigator as Navigator & { share?: (d: { text: string }) => Promise<void> };
      if (nav.share) { void nav.share({ text }).catch(() => undefined); return; }
      void navigator.clipboard?.writeText(text).then(() => { note.textContent = W.copied; }, () => { note.textContent = W.noClipboard; });
    },
  });
  return el('div', { className: 'final daily-final' }, [
    el('div', { className: 'final-head', text: r.touchdown ? 'Touchdown' : 'Drive over' }),
    el('div', { className: 'final-score', text: `${r.points} pts` }),
    el('div', { className: 'final-line', text: r.line }),
    el('div', { className: 'daily-squares', text: r.squares }),
    note,
    el('div', { className: 'final-actions' }, [share, el('button', { className: 'ghost', text: W.practice, onClick: again }), el('button', { className: 'ghost', text: 'Menu', onClick: menu })]),
  ]);
}

