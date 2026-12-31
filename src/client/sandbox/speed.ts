/**
 * Adaptation speed on the rules screen (docs/decisions/adaptation_speed.md): offense and defense, four choices each, a
 * plain line under each saying what the choice does, and first when a change takes effect (clear of the Apply bar). The words and sizes are the league's
 * (src/league/adapt/speed_words.ts).
 */
import { ADAPT_SIDES, ADAPT_SPEEDS, type AdaptSide, type AdaptSpeed, type LeagueSpeed } from '../../league/adapt/speed';
import { SIDE_LABEL, SPEED_LABEL, SPEED_SAYS, SPEED_WHEN } from '../../league/adapt/speed_words';
import { segmented } from '../ds/components';
import { el } from '../ui';

export interface SpeedCardOptions {
  /** League setup: it all applies from season 1. */
  setup: boolean;
  /** The league's speeds now. */
  was: Record<AdaptSide, AdaptSpeed>;
  /** A season has begun: switching a side off says what it goes back to. */
  underWay: boolean;
}

export function speedCard(now: () => LeagueSpeed | undefined, pick: (side: AdaptSide, v: AdaptSpeed) => void, o: SpeedCardOptions): HTMLElement {
  const when = el('p', { className: 'sb-note sb-speed-when' });
  when.setAttribute('aria-live', 'polite');
  const say = (): void => {
    const off = o.underWay ? ADAPT_SIDES.filter((s) => now()?.[s] === 'off' && o.was[s] !== 'off') : [];
    when.textContent = [o.setup ? SPEED_WHEN.setup : SPEED_WHEN.league, ...off.map(SPEED_WHEN.offNow)].join(' ');
  };
  const rows = ADAPT_SIDES.map((side) => el('div', { className: 'sb-speed-row' }, [
    el('h3', { className: 'sb-ed-title', text: SIDE_LABEL[side] }),
    segmented(ADAPT_SPEEDS.map((v) => ({ id: v, label: SPEED_LABEL[v], note: SPEED_SAYS[side][v] })), now()?.[side] ?? 'normal', (v) => { pick(side, v); say(); }, `How fast ${SIDE_LABEL[side].toLowerCase()} adapt`),
  ]));
  say();
  return el('div', { className: 'sb-speed ds-card' }, [when, ...rows, el('p', { className: 'sb-note', text: SPEED_WHEN.always })]);
}
