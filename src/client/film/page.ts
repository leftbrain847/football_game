/** Film with no franchise open: your reels, from any league and any game, under the shell's Film tab. */
import { appBar, page } from '../kit';
import { markRoute } from '../shell/shell';
import { el, render } from '../ui';
import { openFilmHome, type FilmHome } from './index';

export function showFilm(onBack: () => void): void {
  markRoute('film');
  let film: FilmHome | null = null;
  const root = el('div', { className: 'fr-film' });
  render(page(appBar({ kicker: 'Film', title: 'Reels', back: { label: 'Back to the menu', onClick: () => { if (!film?.back()) onBack(); } } }), [root], 'film'));
  film = openFilmHome({ root });
  window.scrollTo(0, 0);
}
