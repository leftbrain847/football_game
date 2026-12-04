/**
 * The Licences screen: the open-source notices for the code bundled into this build, shown as plain text (set as
 * textContent, never parsed as HTML). The text comes from the build (see notices_text.ts and licences/notices.mjs).
 */
import { NOTICES_TEXT, noticesBuilt, reflow } from './notices_text';
import { INTER_OFL } from './fonts/inter_licence';
import { appBar, page } from './kit';
import { el, render } from './ui';
import './licences.css';

export const LICENCES_COPY = {
  title: 'Licences',
  back: 'Back to the menu',
  intro: 'This game uses open-source code. Each package, its version, its licence and copyright notice are below, listed when this build was made.',
  devOnly: 'The notices are added when the game is built (npm run build). This dev server has none.',
  fonts: 'Typeface',
  fontsIntro: 'Inter, by The Inter Project Authors, is bundled with the game under the SIL Open Font License 1.1.',
};

export function licencesView(text: string, onBack: () => void): HTMLElement {
  const built = noticesBuilt(text);
  return page(appBar({ kicker: 'About', title: LICENCES_COPY.title, back: { label: LICENCES_COPY.back, onClick: onBack } }), [
    el('p', { className: 'muted', text: built ? LICENCES_COPY.intro : LICENCES_COPY.devOnly }),
    ...(built ? [el('pre', { className: 'licences-text', text: reflow(text) })] : []),
    // The typeface is a file beside the code, not a package: its licence (SIL Open Font License 1.1) is listed here.
    el('h2', { text: LICENCES_COPY.fonts }),
    el('p', { className: 'muted', text: LICENCES_COPY.fontsIntro }),
    el('pre', { className: 'licences-text', text: INTER_OFL.trim() }),
  ], 'licences');
}

export function showLicences(onBack: () => void): void {
  render(licencesView(NOTICES_TEXT, onBack));
  window.scrollTo(0, 0);
}
