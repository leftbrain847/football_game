/**
 * What the league learns from, on the rules screen beside adaptation speed (docs/decisions/new_learning.md): Classic or
 * New, and on New the two sliders, 1.0 marked. Under each, what it means at the number it is on and what moving it does.
 * The words are the league's (src/league/learning/words.ts).
 */
import { DEFAULT_LEARNING, LEARNING_SYSTEMS, SLIDER, type LearningConfig, type LearningSystem } from '../../league/learning/config';
import { LEARNING_SLIDERS, SLIDERS_SAY, SLIDER_LABEL, SLIDER_MOVES, SYSTEM_LABEL, SYSTEM_SAYS, SYSTEM_SWITCH, sliderNow, sliderText, type LearningSlider } from '../../league/learning/words';
import { segmented } from '../ds/components';
import { el } from '../ui';

/** A slider's step: tenths, as it is shown. */
const STEP = 0.1;

export function learningCard(now: () => LearningConfig, pick: (change: Partial<Pick<LearningConfig, 'system' | LearningSlider>>) => void, teams: number): HTMLElement {
  const box = el('div', { className: 'sb-learn-sliders' }), back = el('p', { className: 'sb-note' });
  back.setAttribute('aria-live', 'polite');
  // Classic has no sliders, so it saves none; they come back where they were if New is picked again here.
  let left: Partial<Pick<LearningConfig, LearningSlider>> = {};
  const choose = (system: LearningSystem): void => {
    if (system === 'classic') { const { coaches, players } = now(); left = { coaches, players }; pick({ system, coaches: DEFAULT_LEARNING.coaches, players: DEFAULT_LEARNING.players }); } else pick({ system, ...left });
    paint();
  };
  const paint = (): void => {
    const { system } = now();
    back.textContent = SYSTEM_SWITCH[system];
    box.replaceChildren(...(system === 'new' ? [el('p', { className: 'sb-note', text: SLIDERS_SAY }), ...LEARNING_SLIDERS.map(slider)] : []));
  };
  function slider(which: LearningSlider): HTMLElement {
    const standard = DEFAULT_LEARNING[which];
    const value = el('span', { className: 'sb-dial-val num' }), says = el('p', { className: 'sb-learn-now' }), range = el('input', { className: 'sb-range' });
    range.type = 'range'; range.min = String(SLIDER.min); range.max = String(SLIDER.max); range.step = String(STEP);
    range.setAttribute('aria-label', SLIDER_LABEL[which]);
    const reset = el('button', { className: 'ds-btn quiet sb-reset', text: `Back to ${sliderText(standard)}`, onClick: () => { set(standard); range.focus(); } });
    reset.type = 'button';
    const show = (v: number): void => {
      range.value = String(v); value.textContent = sliderText(v); says.textContent = sliderNow(which, v, teams);
      range.setAttribute('aria-valuetext', `${sliderText(v)}. ${sliderNow(which, v, teams)}`); reset.disabled = v === standard;
    };
    const set = (v: number): void => { const x = Math.round(v / STEP) * STEP, tidy = Number(x.toFixed(1)); show(tidy); pick({ [which]: tidy }); };
    range.addEventListener('input', () => set(Number(range.value)));
    show(now()[which]);
    const mark = el('div', { className: 'sb-learn-marks' }, [SLIDER.min, standard, SLIDER.max].map((v) => el('span', { className: `num${v === standard ? ' std' : ''}`, text: sliderText(v) })));
    mark.setAttribute('aria-hidden', 'true');
    return el('div', { className: 'sb-speed-row' }, [
      el('div', { className: 'sb-dial-head' }, [el('h3', { className: 'sb-ed-title', text: SLIDER_LABEL[which] }), value]),
      el('div', { className: 'sb-learn-track' }, [range, mark]),
      says,
      el('ul', { className: 'sb-learn-moves' }, [SLIDER_MOVES[which].lower, SLIDER_MOVES[which].standard, SLIDER_MOVES[which].higher].map((text) => el('li', { text }))),
      reset,
    ]);
  }
  paint();
  return el('div', { className: 'sb-speed sb-learn ds-card' }, [
    segmented(LEARNING_SYSTEMS.map((v: LearningSystem) => ({ id: v, label: SYSTEM_LABEL[v], note: SYSTEM_SAYS[v] })), now().system, choose, 'How the league learns'),
    back, box,
  ]);
}
