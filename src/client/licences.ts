/**
 * The Licences screen: the open-source notices for the code bundled into this build, shown as plain text (set as
 * textContent, never parsed as HTML). The text comes from the build (see notices_text.ts and licences/notices.mjs).
 */
import { NOTICES_TEXT, noticesBuilt, reflow } from './notices_text';
import { el, render } from './ui';
import './licences.css';

export const LICENCES_COPY = {
  title: 'Licences',
  back: '‹ Menu',
  intro: 'This game uses open-source code. Each package, its version, its licence and copyright notice are below, listed when this build was made.',
  devOnly: 'The notices are added when the game is built (npm run build). This dev server has none.',
};

export function licencesView(text: string, onBack: () => void): HTMLElement {
  const built = noticesBuilt(text);
  return el('main', { className: 'menu licences' }, [
    el('div', { className: 'row' }, [el('button', { text: LICENCES_COPY.back, className: 'ghost', onClick: onBack })]),
    el('h1', { text: LICENCES_COPY.title }),
    el('p', { className: 'muted', text: built ? LICENCES_COPY.intro : LICENCES_COPY.devOnly }),
    ...(built ? [el('pre', { className: 'licences-text', text: reflow(text) })] : []),
  ]);
}

export function showLicences(onBack: () => void): void {
  render(licencesView(NOTICES_TEXT, onBack));
  window.scrollTo(0, 0);
}
