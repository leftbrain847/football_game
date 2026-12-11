import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { callTimeout, DEFAULT_GAME_CONFIG, resolveConfig } from '../../engine/src';
import { clockWords, newGame } from '../../src/game';
import { bugClock, bugDrops, DEFAULT_SCORE_BUG, placeBug, settleBug, timeoutPips, timeoutWords, type BugDrop } from '../../src/game/score_bug';

const css = readFileSync('src/client/game/game.css', 'utf8');
const cfg = resolveConfig(DEFAULT_GAME_CONFIG);
const B = DEFAULT_SCORE_BUG;

describe('the TV score bug (J, 2026-12-11)', () => {
  it('carries every fact the old situation line did: period, time, both sides’ timeouts, the hurry-up', () => {
    const g = newGame(1, DEFAULT_GAME_CONFIG, true);
    const clock = callTimeout(g.clock!, 1, cfg);
    const b = bugClock(g.series, clock, cfg, 'Hurry-up');
    expect(b).toEqual({ time: 'Q1 5:00', hurry: 'Hurry-up', timeouts: [3, 2], max: cfg.clock.timeoutsPerHalf });
    // The same words the line had, apart.
    expect(clockWords(g.series, clock, cfg, 'Hurry-up')).toBe(`${b.time} · TO ${b.timeouts[0]}–${b.timeouts[1]} · ${b.hurry}`);
    expect(bugClock(g.series, clock, cfg).hurry).toBeNull();
  });

  it('in overtime the pips are overtime\u2019s timeouts, not the half\u2019s', () => {
    const g = newGame(1, DEFAULT_GAME_CONFIG, true);
    const ot = { ...g.clock!, quarter: cfg.clock.quarters + 1, timeouts: [cfg.clock.overtime.timeouts, cfg.clock.overtime.timeouts - 1] as [number, number] };
    const b = bugClock(g.series, ot, cfg);
    expect(cfg.clock.overtime.timeouts).not.toBe(cfg.clock.timeoutsPerHalf);
    expect(b.max).toBe(cfg.clock.overtime.timeouts);
    expect(timeoutPips(b.timeouts[1], b.max)).toEqual([...Array(cfg.clock.overtime.timeouts - 1).fill(true), false]);
    expect(b.time.startsWith('OT')).toBe(true);
    expect(bugClock(g.series, { ...g.clock!, quarter: cfg.clock.quarters }, cfg).max).toBe(cfg.clock.timeoutsPerHalf);
  });

  it('timeouts are pips: one per timeout of the half, the ones left lit', () => {
    expect(timeoutPips(2, 3)).toEqual([true, true, false]);
    expect(timeoutPips(0, 3)).toEqual([false, false, false]);
    expect(timeoutPips(3, 3)).toEqual([true, true, true]);
    expect(timeoutPips(1, 0)).toEqual([]);
    expect(timeoutWords(1)).toBe('1 timeout left');
    expect(timeoutWords(0)).toBe('0 timeouts left');
  });

  it('game.css sizes the bug from the config', () => {
    const vars = css.match(/^\.game \{ --bug-text: [^}]*\}/m)?.[0] ?? '';
    expect(vars).toContain(`--bug-text: ${B.upright.textPx}px;`);
    expect(vars).toContain(`--bug-score: ${B.upright.scorePx}px;`);
    expect(vars).toContain(`--bug-logo: ${B.upright.logoPx}px;`);
    expect(vars).toContain(`--bug-h: ${B.heightPx}px;`);
    expect(vars).toContain(`--bug-pip-w: ${B.pipW}px; --bug-pip-h: ${B.pipH}px; --bug-pip-gap: ${B.pipGap}px;`);
    expect(vars).toContain(`--bug-bg: rgba(8, 11, 16, ${B.restBgAlpha});`);
    // Held sideways: bigger type, bottom centre, the widest share, lifted over Watch's row.
    expect(css).toContain(`.game { --bug-text: ${B.textPx}px; --bug-score: ${B.scorePx}px; --bug-logo: ${B.logoPx}px; }`);
    expect(css).toContain(`.hud-bug { top: auto; bottom: max(${B.bottomPx}px, var(--safe-b)); max-width: ${Math.round(B.maxWidthShare * 100)}%; }`);
    expect(css).toContain(`.hud-bug { bottom: calc(max(${B.bottomPx}px, var(--safe-b)) + ${B.liftPx}px); }`);
    expect(css).toContain(`--bug-side: ${B.sideReservePx.upright}px; }`);
    expect(css).toContain(`.game { --bug-side: calc(${B.sideReservePx.sideways}px + max(var(--safe-l), var(--safe-r))); }`);
    expect(css).toContain(`@container (max-width: ${B.narrow.belowPx}px) { .hud-bug { font-size: ${B.narrow.textPx}px; } .bug-score { font-size: ${B.narrow.scorePx}px; } }`);
  });

  it('is translucent, never a blur box, and takes no taps (the field under it does)', () => {
    const rule = css.match(/^\.hud-bug \{[^}]*\}/m)?.[0] ?? '';
    expect(rule).toContain('background: var(--bug-bg)');
    expect(rule).toContain('pointer-events: none');
    expect(rule).not.toContain('backdrop-filter');
    expect(B.restBgAlpha).toBeLessThan(1);
    expect(B.heightPx).toBeLessThanOrEqual(32);
  });
});

describe('a row too wide gives things up in order, never down and distance, scores or clock', () => {
  it('drops the fewest, in the config\u2019s order: the spot, then the logos, then the hurry-up word', () => {
    expect(B.dropOrder).toEqual(['spot', 'logos', 'hurry']);
    // Widths (px) of the row's parts, as measured; the budget decides.
    const row = { must: 200, spot: 40, logos: 36, hurry: 44, hurryMark: 18 };
    const width = (d: readonly BugDrop[]) => row.must + (d.includes('spot') ? 0 : row.spot) + (d.includes('logos') ? 0 : row.logos) + (d.includes('hurry') ? row.hurryMark : row.hurry);
    const fit = (avail: number) => bugDrops(B.dropOrder, (d) => width(d) <= avail);
    expect(fit(400)).toEqual({ drops: [], over: false });
    expect(fit(300)).toEqual({ drops: ['spot'], over: false });
    expect(fit(250)).toEqual({ drops: ['spot', 'logos'], over: false });
    expect(fit(220)).toEqual({ drops: ['spot', 'logos', 'hurry'], over: false });
    // Still too wide: everything dropped and the bug goes past its widest (nothing that must show is cut).
    expect(fit(150)).toEqual({ drops: ['spot', 'logos', 'hurry'], over: true });
  });
});

describe('held sideways the bug keeps clear of the bottom controls and the safe area', () => {
  const W = 844;
  it('stays centred when nothing is in the way', () => {
    const p = placeBug(W, 380, { left: 0, right: 0 }, []);
    expect(p.left).toBeCloseTo((W - 380) / 2, 6);
  });

  it('moves left of Change play and Hike (844 x 390), never over them', () => {
    const change = { left: 617, right: 730 }, hike = { left: 744, right: 828 }, pad = { left: 36, right: 172 };
    const p = placeBug(W, 384, { left: 0, right: 0 }, [change, hike, pad]);
    expect(p.left).toBeGreaterThanOrEqual(pad.right + B.clearPx);
    expect(p.left + 384).toBeLessThanOrEqual(change.left - B.clearPx);
  });

  it('keeps out of a notch\u2019s safe area and narrows rather than overlap', () => {
    const change = { left: 573, right: 686 }, pad = { left: 80, right: 216 };
    const p = placeBug(W, 384, { left: 47, right: 47 }, [change, pad]);
    expect(p.left).toBeGreaterThanOrEqual(pad.right + B.clearPx);
    expect(p.left + Math.min(384, p.maxWidth)).toBeLessThanOrEqual(change.left - B.clearPx);
    expect(p.maxWidth).toBe(change.left - B.clearPx - (pad.right + B.clearPx));
  });
});

describe('fit and place settle together (review of #250)', () => {
  // A model of the bottom bug at 844 px: its natural width by drops, and the room `placeBug` leaves it.
  const W = 844;
  const natural = (d: readonly BugDrop[]) => 390 - (d.includes('spot') ? 60 : 0) - (d.includes('logos') ? 40 : 0) - (d.includes('hurry') ? 30 : 0);
  function run(blocked: { left: number; right: number }[]) {
    let max = Math.round(W * B.maxWidthShare);
    let drops: BugDrop[] = [];
    let place = { left: 0, maxWidth: max };
    const passes = settleBug(
      () => {
        drops = bugDrops(B.dropOrder, (d) => natural(d) <= max).drops;
      },
      () => {
        const p = placeBug(W, Math.min(natural(drops), Math.round(W * B.maxWidthShare)), { left: 0, right: 0 }, blocked);
        const m = Math.min(p.maxWidth, Math.round(W * B.maxWidthShare));
        const changed = m !== max || p.left !== place.left;
        max = m;
        place = p;
        return changed;
      },
    );
    return { passes, drops, place, width: natural(drops) };
  }

  it('the last place uses the width of the last fit, so the bug ends clear of Change play', () => {
    const change = { left: 560, right: 673 }, pad = { left: 36, right: 172 };
    const r = run([change, pad]);
    expect(r.passes).toBeLessThanOrEqual(3);
    expect(r.width).toBeLessThanOrEqual(r.place.maxWidth);
    expect(r.place.left).toBeGreaterThanOrEqual(pad.right + B.clearPx);
    expect(r.place.left + r.width).toBeLessThanOrEqual(change.left - B.clearPx);
    // It had to drop to fit the room left of Change play.
    expect(r.drops.length).toBeGreaterThan(0);
  });

  it('with the pad gone (watching, defending) the bug has the room back: whole, as near the centre as Change play lets it', () => {
    const change = { left: 617, right: 730 };
    const r = run([change]);
    expect(r.drops).toEqual([]);
    expect(r.place.left + r.width).toBeCloseTo(change.left - B.clearPx, 6);
    // With the stale pad still counted it would have had to drop.
    expect(run([change, { left: 36, right: 290 }]).drops.length).toBeGreaterThan(0);
  });

  it('stops after the most passes even if the place keeps changing', () => {
    let fits = 0;
    expect(settleBug(() => fits++, () => true, 3)).toBe(3);
    expect(fits).toBe(3);
  });
});
