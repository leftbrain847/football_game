/**
 * Difficulty settings on screen and in storage: the Settings screen from the title, and the same two rows in a sheet
 * during a game. The rules live in src/game/difficulty.ts; only the game screen turns the choice into a config layer.
 */
import { sitsAfter } from '../game/next/ad_level';
import { DEFAULT_DIFFICULTY, DIFFICULTY_AXES, guideOpacity, levelFeel, migrateDifficulty, parseDifficulty, type DifficultyAxis, type DifficultyConfig, type DifficultyId, type DifficultySettings } from '../game/difficulty';
import type { KeyValue } from './teams/store';
import { loadTries, saveTries, TRIES, triesPanel } from './tries';
import { GAME_SPEED, loadSpeed, saveSpeed, speedPanel } from './game_speed';
import { PACE_CHOICE, loadPace, pacePanel, savePace } from './pace';
import { CONTROLS_SIDE, controlsSidePanel, loadControlsSide, saveControlsSide } from './controls_side';
import { THROW_METHOD } from '../game/throw_method';
import { THROW_CONTROL, loadThrowControl, saveThrowControl, throwControlPanel } from './game/throw_control';
import { CONTROL_PLACES, controlPlacesPanel } from './game/control_places';
import { CAMERA_CHOICE, CAMERA_STYLE_CHOICE, cameraPanel, cameraStylePanel, loadCameraMode, loadCameraStyle, saveCameraMode, saveCameraStyle } from './camera_mode';
import { DEFAULT_SCREEN } from '../game/config';
import { CUSTOM_VIEWS, describeCustomView, pickStandardView, pickedView } from '../game/custom_views';
import { loadCustomViews, saveCustomViews } from './game/custom_views';
import type { CameraPresetId } from '../game/camera_presets';
import { fieldLookPanel, loadFieldLook, saveFieldLook } from './field_look';
import { FIELD_LOOK } from '../game/field_look';
import { TIPS_CHOICE, loadTipsOn, saveTipsOn, tipsPanel } from './tips_choice';
import { SUGGEST_CHOICE, loadSuggest, saveSuggest, suggestPanel } from './coach_suggest';
import { QUARTER_REPORT_CHOICE, loadQuarterReport, quarterReportPanel, saveQuarterReport } from './quarter_report';
import { appBar, page } from './kit';
import { card, pageHeader, section } from './ds/components';
import { el, render } from './ui';
import { BUILD_WORDS } from './build_stamp';
import './difficulty.css';

/**
 * `key`: the choice under today's names. `legacyKey`: a choice saved before the ladder moved up one name (2026-12-06),
 * read once as the same strength under its new name (`migrateDifficulty`), written to `key` and removed.
 */
export const DIFFICULTY_STORE = { key: 'football-game.difficulty.v2', legacyKey: 'football-game.difficulty.v1' };

export const DIFFICULTY_COPY = {
  settings: 'Settings',
  back: '‹ Menu',
  heading: 'Difficulty',
  note: 'Set them apart to even out how hard each feels.',
  rows: { run: 'Running game', pass: 'Passing game' } satisfies Record<DifficultyAxis, string>,
  scope: 'Only on snaps you play yourself. A season game you play still counts: its score, stats and injuries go in your league. Games you watch or sim are never affected.',
  inGame: 'Changes apply from the next snap.',
  done: 'Done',
};

const pct = (x: number): number => Math.round(Math.abs(x) * 100);
/** "defenders react 15% slower": null when it rounds to nothing. */
const part = (what: string, x: number, more: string, less: string): string | null => (pct(x) ? `${what} ${pct(x)}% ${x > 0 ? more : less}` : null);
const listed = (xs: (string | null)[]): string => { const a = xs.filter((x): x is string => x !== null); return a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)!}`; };

/**
 * What a level does to your snaps, in sizes worked out from the level itself (`levelFeel`): on your ball, when you
 * defend (the same edge the other way round, cut by `defendScale`), and the guide dots. The game as built: the dots alone.
 */
export function levelWords(axis: DifficultyAxis, level: DifficultyId, d: DifficultyConfig = DEFAULT_DIFFICULTY): string[] {
  const f = levelFeel(axis, level, 'offense', d), dots = Math.round(guideOpacity(axis, level, d) * 100);
  const yours = listed([
    part('defenders react', f.react, 'sooner', 'later'),
    part(axis === 'run' ? 'get off blocks' : 'the rush gets off blocks', f.shed, 'faster', 'slower'),
    part('your throws miss by', f.scatter, 'more', 'less'),
    f.arm > 0 ? 'can’t reach as far to tackle' : null,
  ]);
  return [
    ...(yours ? [`On your ${axis === 'run' ? 'runs' : 'passes'}, ${yours}.`, 'When you defend, it works the other way, by less.'] : []),
    dots >= 100 ? 'Guide dots: full.' : dots > 0 ? `Guide dots: ${dots}%.` : 'Guide dots: none.',
  ];
}

/**
 * How their defense reads your habits at a level (`reads`), in sizes worked out from its own reading: runs on the running row, passes on the
 * passing one. `rate`: how fast this league's defenses learn (absent: no league at hand, so it says which speed it means).
 */
export function readWords(axis: DifficultyAxis, level: DifficultyId, d: DifficultyConfig = DEFAULT_DIFFICULTY, rate?: number): string {
  if (rate !== undefined && rate <= 0) return 'Defenses don’t adapt in this league, so they never learn what you like to call.';
  const l = d.reads[axis][level], by = pct(l.hard - 1), n = sitsAfter(axis, l, rate), answer = by ? `answer ${by}% ${l.hard > 1 ? 'harder' : 'softer'} than at All-Pro` : 'answer in full';
  const sits = n === null ? `never quite sit on it: they ${answer}` : `sit on it after about ${n}, and ${answer}`, man = axis === 'run' ? '' : n === null ? ' They can still send a man with a receiver you keep throwing to.' : ' They watch who you throw to the same way.';
  return `With Smarter defense on, call one ${axis} over and over on first and ten and they ${sits}${rate === undefined ? ' (in a league that adapts at normal speed)' : ''}.${man}`;
}

export const storage = (): KeyValue | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

export function loadDifficulty(store: KeyValue | null, d: DifficultyConfig = DEFAULT_DIFFICULTY): DifficultySettings {
  if (!store) return { ...d.defaults };
  try {
    const now = store.getItem(DIFFICULTY_STORE.key);
    if (now !== null) return parseDifficulty(JSON.parse(now), d);
    const old = store.getItem(DIFFICULTY_STORE.legacyKey);
    if (old === null) return { ...d.defaults };
    const moved = migrateDifficulty(JSON.parse(old), d);
    saveDifficulty(store, moved);
    (store as Partial<Pick<Storage, 'removeItem'>>).removeItem?.(DIFFICULTY_STORE.legacyKey);
    return moved;
  } catch {
    return { ...d.defaults };
  }
}

export function saveDifficulty(store: KeyValue | null, s: DifficultySettings): void {
  try {
    store?.setItem(DIFFICULTY_STORE.key, JSON.stringify(s));
  } catch {
    // Storage full or blocked: the choice still holds for this session.
  }
}

/** The two rows (Running game, Passing game), each a segmented choice with the chosen level's line and what it does under it. `rate`: as in `readWords`. */
export function difficultyPanel(initial: DifficultySettings, onChange: (s: DifficultySettings) => void, d: DifficultyConfig = DEFAULT_DIFFICULTY, rate?: number): HTMLElement {
  let current: DifficultySettings = { ...initial };
  const row = (axis: DifficultyAxis): HTMLElement => {
    const labelId = `diff-${axis}-label`;
    const blurb = el('p', { className: 'diff-blurb' }), sizes = el('ul', { className: 'diff-sizes' });
    const buttons: HTMLButtonElement[] = [];
    const paint = () => {
      for (const b of buttons) {
        const on = b.dataset['level'] === current[axis];
        b.className = on ? 'diff-opt on' : 'diff-opt';
        b.setAttribute('aria-checked', String(on));
        b.tabIndex = on ? 0 : -1;
      }
      blurb.textContent = d.levels.find((l) => l.id === current[axis])?.blurb ?? '';
      sizes.replaceChildren(...[...levelWords(axis, current[axis], d), readWords(axis, current[axis], d, rate)].map((text) => el('li', { text })));
    };
    const choose = (id: DifficultyId) => {
      current = { ...current, [axis]: id };
      paint();
      onChange(current);
    };
    for (const l of d.levels) {
      const b = el('button', { className: 'diff-opt', text: l.label, onClick: () => choose(l.id) });
      b.type = 'button';
      b.dataset['level'] = l.id;
      b.setAttribute('role', 'radio');
      buttons.push(b);
    }
    const seg = el('div', { className: 'diff-seg' }, buttons);
    seg.setAttribute('role', 'radiogroup');
    seg.setAttribute('aria-labelledby', labelId);
    // Arrow keys move along the choice, as a radio group does.
    seg.addEventListener('keydown', (e) => {
      const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
      if (!step) return;
      e.preventDefault();
      e.stopPropagation();
      const i = d.levels.findIndex((l) => l.id === current[axis]);
      const next = d.levels[Math.min(d.levels.length - 1, Math.max(0, i + step))];
      if (next && next.id !== current[axis]) {
        choose(next.id);
        buttons.find((b) => b.dataset['level'] === next.id)?.focus();
      }
    });
    const label = el('h3', { className: 'diff-label', text: DIFFICULTY_COPY.rows[axis] });
    label.id = labelId;
    paint();
    return el('div', { className: `diff-row diff-${axis}` }, [label, seg, blurb, sizes]);
  };
  return el('div', { className: 'diff-panel' }, [el('p', { className: 'diff-note', text: DIFFICULTY_COPY.note }), ...DIFFICULTY_AXES.map(row)]);
}

/**
 * Tight, Medium or Wide chosen in Settings: stored, and a picked Custom view (a game's ⚙ › Camera) is no longer picked,
 * its saved slots kept, so the next game opens on this choice (docs/decisions/camera.md). Storage that throws changes
 * nothing and breaks nothing (the save helpers swallow it).
 */
export function chooseSettingsCamera(store: KeyValue | null, m: CameraPresetId): void {
  saveCameraMode(store, m);
  const views = loadCustomViews(store);
  if (views.pick !== null) saveCustomViews(store, pickStandardView(views));
}

/** Settings' read-only line while a Custom view is picked ("Games open on Custom 1 (Wide · +30°) …"); none picked: null. */
export function settingsCustomViewWords(store: KeyValue | null): string | null {
  const views = loadCustomViews(store);
  const view = pickedView(views);
  if (!view || views.pick === null) return null;
  return `Games open on ${CUSTOM_VIEWS.labels[views.pick] ?? ''} (${describeCustomView(view)}), saved in a game’s ⚙ › Camera. Choose Tight, Medium or Wide here to open on that instead.`;
}

/** The Settings screen (from the title). */
export function showSettings(onBack: () => void): void {
  const store = storage();
  const device = el('div', { className: 'sm-slot' });
  const customWords = settingsCustomViewWords(store);
  const customLine = el('p', { className: 'diff-blurb settings-custom-view', text: customWords ?? '' });
  customLine.hidden = customWords === null;
  render(
    page(appBar({ title: '', back: { label: 'Back to the menu', onClick: onBack } }), [
      pageHeader({ kicker: 'Game', title: DIFFICULTY_COPY.settings, sub: 'How the games you play feel. Games you watch or sim turn out the same whatever you pick.' }),
      section({ title: DIFFICULTY_COPY.heading, sub: DIFFICULTY_COPY.scope }, [
        card([difficultyPanel(loadDifficulty(store), (s) => saveDifficulty(store, s))], { className: 'settings-card' }),
      ]),
      section({ title: TRIES.heading }, [card([triesPanel(loadTries(store), (t) => saveTries(store, t))], { className: 'settings-card' })]),
      section({ title: GAME_SPEED.heading }, [card([speedPanel(loadSpeed(store), (s) => saveSpeed(store, s))], { className: 'settings-card' })]),
      ...(THROW_METHOD.choose ? [section({ title: THROW_CONTROL.heading }, [card([throwControlPanel(loadThrowControl(store), (c) => saveThrowControl(store, c))], { className: 'settings-card' })])] : []),
      section({ title: CONTROLS_SIDE.heading }, [card([controlsSidePanel(loadControlsSide(store), (c) => saveControlsSide(store, c))], { className: 'settings-card' })]),
      section({ title: CONTROL_PLACES.heading }, [card([controlPlacesPanel(store)], { className: 'settings-card' })]),
      section({ title: PACE_CHOICE.heading }, [card([pacePanel(loadPace(store), (p) => savePace(store, p))], { className: 'settings-card' })]),
      section({ title: CAMERA_CHOICE.heading }, [card([cameraPanel(loadCameraMode(store), (m) => { chooseSettingsCamera(store, m); customLine.hidden = true; }), customLine], { className: 'settings-card' })]),
      section({ title: CAMERA_STYLE_CHOICE.heading }, [card([cameraStylePanel(loadCameraStyle(store) ?? DEFAULT_SCREEN.camera.style, (c) => saveCameraStyle(store, c))], { className: 'settings-card' })]),
      section({ title: FIELD_LOOK.heading }, [card([fieldLookPanel(loadFieldLook(store), (l) => saveFieldLook(store, l))], { className: 'settings-card' })]),
      section({ title: TIPS_CHOICE.heading }, [card([tipsPanel(loadTipsOn(store), (on) => saveTipsOn(store, on))], { className: 'settings-card' })]),
      section({ title: SUGGEST_CHOICE.heading }, [card([suggestPanel(loadSuggest(store), (on) => saveSuggest(store, on))], { className: 'settings-card' })]),
      section({ title: QUARTER_REPORT_CHOICE.heading }, [card([quarterReportPanel(loadQuarterReport(store), (on) => saveQuarterReport(store, on))], { className: 'settings-card' })]),
      // This device (reload with the build stamp, move a league): loaded on demand, it carries the franchise save code
      // (./save_move_panel.ts). If it can't load, the build stamp alone.
      device,
    ], 'settings'),
  );
  window.scrollTo(0, 0);
  void import('./save_move_panel').then((m) => { if (device.isConnected) device.replaceWith(m.deviceSection()); }, () => { device.replaceWith(el('p', { className: 'build-stamp', text: BUILD_WORDS })); });
}
