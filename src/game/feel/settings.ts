/**
 * Sound and impact (docs/decisions/next_gameplay.md): what you hear and feel, never what happens. Nothing here reaches
 * the engine, so no snap, log or replay changes with it. In force only while the Next gameplay master switch is on (off
 * by default, never in shared-level modes); each part then has its own row and switch, stored with the other features'.
 */
import type { NextFeature, NextSettings } from '../next';

export type FeelPart = 'feel-sound' | 'feel-impact' | 'feel-haptics';

/** The gear sheet's rows (`nextPanel` draws them after the engine features; an empty layer: the engine never hears). */
export const FEEL_FEATURES: readonly (NextFeature & { id: FeelPart })[] = [
  { id: 'feel-sound', title: 'Game-day sound', note: 'Pads, cadence and a crowd that follows the down, the distance and big plays.', ready: true, layer: {} },
  { id: 'feel-impact', title: 'Big hits', note: 'A short hold and a small camera kick on a big hit.', ready: true, layer: {} },
  { id: 'feel-haptics', title: 'Vibration', note: 'A buzz on hits and big plays, on phones that have it.', ready: true, layer: {} },
];

/** Is a part of the feel in force? */
export const feelOn = (s: NextSettings, id: FeelPart, features: readonly NextFeature[] = FEEL_FEATURES): boolean =>
  s.on && !s.off.includes(id) && features.some((f) => f.id === id && f.ready);

/** The rows to show: Vibration only where the phone can (no iPhone browser can). */
export const feelRows = (canVibrate: boolean): NextFeature[] => FEEL_FEATURES.filter((f) => canVibrate || f.id !== 'feel-haptics');
