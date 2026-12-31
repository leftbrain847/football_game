/**
 * "By weather" on a season's page (League, Seasons): what its games and plays were like under each sky. The numbers
 * are src/league/insight/weather.ts. DOM only.
 */
import type { SeasonSummary } from '../../league/history';
import { weatherRows, type InsightSource, type Sky, type SkyRow } from '../../league/insight';
import { el } from '../ui';
import './league.css';

export const WEATHER_TABLE = {
  title: 'By weather',
  sky: { clear: 'Clear', heat: 'Hot', wind: 'Windy', rain: 'Rain', snow: 'Snow' } as Record<Sky, string>,
  note: 'Regular season. Points: by a team in a game. Per run and Per pass: points added a play. A sky with few games says little.',
  /** The season's games aren't on this device any more: what the league itself kept. */
  noGames: 'This season’s games are no longer on this device, so games and points are blank.',
};

const pts = (v: number): string => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(2)}`;

export function weatherTable(rows: readonly SkyRow[]): HTMLElement {
  const cell = (tag: 'td' | 'th', text: string, n = true): HTMLElement => el(tag, { text, ...(n ? { className: 'n' } : {}) });
  return el('div', { className: 'ui-table-wrap' }, [el('table', { className: 'ui-table lg-table lg-weather' }, [
    el('thead', {}, [el('tr', {}, [cell('th', '', false), cell('th', 'Games'), cell('th', 'Points'), cell('th', 'Runs'), cell('th', 'Per run'), cell('th', 'Per pass')])]),
    el('tbody', {}, rows.map((r) => el('tr', {}, [
      cell('td', WEATHER_TABLE.sky[r.sky], false), cell('td', r.games === null ? '–' : String(r.games)), cell('td', r.points === null ? '–' : r.points.toFixed(1)),
      cell('td', `${Math.round(100 * r.runShare)}%`), cell('td', r.run.snaps ? pts(r.run.epa) : '–'), cell('td', r.pass.snaps ? pts(r.pass.epa) : '–'),
    ]))),
  ])]);
}

/** Fills `host` with the season's table, or leaves it empty when the season recorded no weather. */
export async function fillWeather(host: HTMLElement, h: Pick<SeasonSummary, 'year' | 'tape'>, source: Promise<InsightSource> | null): Promise<void> {
  const src = await source?.catch(() => null) ?? null;
  const film = h.tape.skies, names = await src?.names?.(h.year).catch(() => null) ?? null;
  // The film says it all but the games; the index is only read to count a season whose film is gone.
  const idx = src && names && !film ? await src.index(h.year).catch(() => null) : null;
  const rows = weatherRows(film, names ? { games: names.games, ...(src && idx ? { again: { idx, dict: src.dictionary() } } : {}) } : null);
  if (!rows) return;
  host.replaceChildren(el('section', { className: 'lg-sec lg-bare' }, [
    el('h2', { text: WEATHER_TABLE.title }), weatherTable(rows),
    el('p', { className: 'ui-note lg-weather-note', text: `${WEATHER_TABLE.note}${rows.every((r) => r.games === null) ? ` ${WEATHER_TABLE.noGames}` : ''}` }),
  ]));
}
