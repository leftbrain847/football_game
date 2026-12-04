/** A night game under the lights, drawn in CSS (title.css): the title screen's and the intro's backdrop. Decorative. */
import { el } from './ui';
import './title.css';

export function stadiumBackdrop(): HTMLElement {
  const b = el('div', { className: 'title-backdrop' }, [el('div', { className: 'title-lights' }), el('div', { className: 'title-stands' }), el('div', { className: 'title-field' }), el('div', { className: 'title-shade' })]);
  b.setAttribute('aria-hidden', 'true');
  return b;
}
