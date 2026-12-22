/**
 * A phone makes no `click` from a finger that lands while another is down (a thumb on the run stick), so a button on the
 * field would do nothing mid-play. Such a finger acts as it lands; the first finger, the mouse and the keyboard go on
 * through `click`. Should a browser send that finger's click after all, it is dropped (`echoMs`).
 */
export const SECOND_FINGER = { echoMs: 700 };

export function actOnSecondFinger(button: HTMLElement, act: () => void, c = SECOND_FINGER): void {
  let actedAt = -Infinity;
  button.addEventListener('pointerdown', (e) => {
    if (e.isPrimary || e.pointerType !== 'touch') return;
    actedAt = performance.now();
    act();
  });
  button.addEventListener('click', (e) => {
    if (performance.now() - actedAt > c.echoMs) return;
    e.stopImmediatePropagation();
    e.preventDefault();
  }, true);
}
