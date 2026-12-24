/**
 * The engine's one-off events (a hit, a catch, a handoff, a move) reach the figures with the view that is drawn, read once per
 * tick. When a frame is late, two or more ticks run before the next one is drawn and only the last tick's view is seen:
 * the earlier events would be lost, and the man would never make the motion. This holds the events of ticks not drawn
 * yet and hands them on with the next view. With a tick or less a frame, every view is what it was. Pure.
 */
import type { SimEvent } from '../../engine/src';

export interface UndrawnConfig {
  /** Off: a late frame loses the earlier ticks' events, as before 2026-12-23. */
  keep: boolean;
}

export const DEFAULT_UNDRAWN: UndrawnConfig = { keep: true };

export class UndrawnEvents {
  private held: SimEvent[] = [];
  constructor(private readonly c: UndrawnConfig = DEFAULT_UNDRAWN) {}

  /** A tick's view: with the events of the ticks since the last drawn frame before its own, in order. */
  add<V extends { events: SimEvent[] }>(view: V): V {
    if (!this.c.keep) return view;
    const before = this.held;
    this.held = before.length ? [...before, ...view.events] : view.events;
    return before.length ? { ...view, events: this.held } : view;
  }

  /** The view has been drawn, or a new snap is lined up: nothing waits. */
  clear(): void {
    this.held = [];
  }
}
