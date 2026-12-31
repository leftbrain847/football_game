/**
 * Where the game screen's buttons live (J, 2026-12-21: every button but the camera toggle in the pause menu; Learn to
 * play keeps ? too): the table, and which of the menu's buttons each moment of each mode offers.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BUTTON_PLACES, HUD_BUTTONS, menuButtons, onScreen, pickerButtons, type HudButton, type MenuState } from '../../src/game/hud_buttons';

const quick: MenuState = {
  tutorial: false, rep: false, drill: false, league: false, noWatch: false, clocked: true, watching: false, takingOver: false,
  at: 'call', busy: false, over: false, trying: false, canHurry: true, defenses: false,
};
const always: HudButton[] = ['help', 'sound', 'settings', 'leave'];
const modes: Record<string, Partial<MenuState>> = {
  quick: {}, league: { league: true }, franchiseNoWatch: { noWatch: true }, rep: { rep: true, clocked: false, defenses: true },
  tutorial: { tutorial: true, clocked: false }, daily: { noWatch: true }, gauntlet: {}, sandbox: { league: true },
  oklahoma: { rep: true, drill: true, clocked: false },
};
const stages: MenuState['at'][] = ['call', 'tryPick', 'presnap', 'live', 'result', 'theirsCall', 'theirsPresnap', 'theirsLive', 'theirsResult', 'final'];
const got = (s: Partial<MenuState>) => menuButtons({ ...quick, ...s });

describe('where each button lives', () => {
  it('on the screen: ❚❚ and the camera toggle; Learn to play adds ?', () => {
    expect(HUD_BUTTONS.filter((id) => onScreen(id, false))).toEqual(['pause', 'camera']);
    expect(HUD_BUTTONS.filter((id) => onScreen(id, true))).toEqual(['pause', 'camera', 'help']);
    expect(Object.keys(BUTTON_PLACES).sort()).toEqual([...HUD_BUTTONS].sort());
  });

  it('every button the game screen builds is the table\'s, a prompt, or inside a sheet', () => {
    const src = readFileSync('src/client/game/hud.ts', 'utf8') + readFileSync('src/client/game/screen.ts', 'utf8');
    // Each `el('button', {…`: named by its class, or by its words where the class is only a look (ghost, small, none).
    const made = src.split(/el\('button', \{/).slice(1).map((after) => {
      const props = after.slice(0, 300);
      const cls = props.match(/^\s*className: [`']([^` '$]*)/)?.[1];
      return cls && cls !== 'ghost' && cls !== 'small' ? cls : props.match(/text: ([^,\n}]+)/)![1]!.trim();
    });
    const known = [
      // The table's, on the screen.
      'hud-pause', 'hud-cam', 'hud-help-btn', 'PS.words.flip',
      // Your saved views 1, 2 and 3, before the snap (J, 2026-12-31: "easy to lock these as custom 1, 2 and 3 without pausing").
      'hud-view',
      // Prompts the game can't go on without.
      'help-close', 'sheet-done', 'thumbs-go', 'tab', 'play-card', 'chip', 'coach-suggest-pick', 'hurry-pick', 'try-opt', 'next',
      'picker-act', 'def-action', 'W.play', 'W.again', 'QUICK_REPLAY_WORDS.topButton', "'Play again'", "'Menu'", "'Next ▸'", 'CONTROL_PLACES.reset', 'CONTROL_PLACES.done',
      // Inside the pause menu or a sheet.
      'pm-tab', 'pm-watch', 'pm-str', 'm.name', 'pm-save', 'pm-act', 'W.reset', 'W.confirmNo', 'CONTROL_PLACES.place',
      'TEST_SETUP_COPY.open', 'skip-drill', 'W.skipAll', 'W.skipStay',
    ];
    expect(made.length).toBeGreaterThan(25);
    expect([...new Set(made)].filter((m) => !known.includes(m))).toEqual([]);
    for (const gone of ['hud-quit', 'hud-mute', 'hud-gear', 'tut-skip', 'rep-back', 'rep-side', 'rep-call', "'Take over'", "'Watch ▸'", "'Change'", "'Change play'"]) expect(made).not.toContain(gone);
  });
});

describe('what the pause menu offers', () => {
  it('leave, sound and settings at every moment of every mode; ? everywhere but Learn to play, where it is on the screen', () => {
    for (const [name, m] of Object.entries(modes)) for (const at of stages) for (const watching of [false, true]) {
      const list = got({ ...m, at, watching });
      for (const id of always) expect(list.includes(id), `${id} ${name} ${at} ${watching}`).toBe(id !== 'help' || !m.tutorial);
      for (const id of list) expect(onScreen(id, !!m.tutorial), id).toBe(false);
    }
  });

  it('quick play, moment by moment', () => {
    expect(got({})).toEqual(['watch', 'timeout', 'hurry', ...always]);
    expect(got({ canHurry: false })).toEqual(['watch', 'timeout', ...always]);
    expect(got({ clocked: false })).toEqual(['watch', ...always]);
    expect(got({ at: 'tryPick', trying: true })).toEqual(always);
    expect(got({ trying: true })).toEqual(['watch', ...always]);
    expect(got({ at: 'presnap' })).toEqual(['changePlay', ...always]);
    expect(got({ at: 'live' })).toEqual(always);
    // Timeout shows (disabled by the screen) at the whistle, when your picker is next.
    expect(got({ at: 'result' })).toEqual(['timeout', ...always]);
    expect(got({ at: 'result', trying: true })).toEqual(always);
    expect(got({ at: 'result', clocked: false })).toEqual(always);
    expect(got({ at: 'result', over: true })).toEqual(always);
    expect(got({ at: 'theirsCall' })).toEqual(['sim', 'watch', 'timeout', ...always]);
    expect(got({ at: 'theirsPresnap' })).toEqual(['sim', 'changeDefense', ...always]);
    expect(got({ at: 'theirsLive' })).toEqual(always);
    expect(got({ at: 'theirsResult' })).toEqual(['timeout', ...always]);
    expect(got({ at: 'final', over: true })).toEqual(always);
    // The beat before a picker, the quarter's card, Place controls: nothing that acts on the field.
    const timeoutNext = ['call', 'theirsCall', 'result', 'theirsResult'];
    for (const at of stages) expect(got({ at, busy: true }), at).toEqual([...(timeoutNext.includes(at) ? ['timeout'] : []), ...always]);
  });

  it('a game without Watch: none; Sim drive at your defense as before, no Sim once your call is lined up', () => {
    expect(got({ noWatch: true })).toEqual(['timeout', 'hurry', ...always]);
    expect(got({ noWatch: true, at: 'theirsCall' })).toEqual(['sim', 'timeout', ...always]);
    expect(got({ noWatch: true, at: 'theirsPresnap' })).toEqual(['changeDefense', ...always]);
  });

  it('watching: Take over until it is pressed; Sim only in a league game and between snaps', () => {
    for (const at of stages.filter((a) => a !== 'final')) {
      const between = at !== 'live' && at !== 'theirsLive';
      expect(got({ watching: true, at }), at).toEqual(['takeOver', ...always]);
      expect(got({ watching: true, at, league: true }), at).toEqual(['takeOver', ...(between ? ['sim'] : []), ...always]);
      expect(got({ watching: true, at, league: true, takingOver: true }), at).toEqual([...(between ? ['sim'] : []), ...always]);
    }
    expect(got({ watching: true, league: true, at: 'final', over: true })).toEqual(always);
  });

  it('Play rep: the defense it faces before the snap, the other side after a rep and on your defense; Oklahoma Run neither', () => {
    const rep = modes['rep']!;
    expect(got({ ...rep, at: 'presnap' })).toEqual(['nextDefense', ...always]);
    expect(got({ ...rep, at: 'presnap', defenses: false })).toEqual(always);
    expect(got({ ...rep, at: 'result' })).toEqual(['changeSide', ...always]);
    expect(got({ ...rep, at: 'theirsResult' })).toEqual(['changeSide', ...always]);
    expect(got({ ...rep, at: 'theirsCall' })).toEqual(['changeSide', ...always]);
    expect(got({ ...rep, at: 'theirsPresnap' })).toEqual(['changeDefense', ...always]);
    for (const at of stages) expect(got({ ...modes['oklahoma'], at }), at).toEqual(always);
  });

  it('Learn to play: Skip tutorial until the end card', () => {
    for (const at of stages) expect(got({ ...modes['tutorial'], at }), at).toEqual([...(at !== 'final' ? ['skipTutorial'] : []), 'sound', 'settings', 'leave']);
  });

  it('nothing is unreachable: every button in the menu is offered somewhere', () => {
    const seen = new Set<HudButton>();
    for (const m of Object.values(modes)) for (const at of stages) for (const watching of [false, true]) for (const id of got({ ...m, at, watching })) seen.add(id);
    expect([...seen].sort()).toEqual(HUD_BUTTONS.filter((id) => !onScreen(id, false)).sort());
  });
});

describe('what a picker offers beside its cards (J, 2026-12-25: "Add watch/ sim back to the playcall menu")', () => {
  const inPicker = (s: Partial<MenuState>) => pickerButtons({ ...quick, ...s });

  it('your play picker: Watch; your defense picker: Sim drive and Watch; both stay in the pause menu too', () => {
    expect(inPicker({})).toEqual(['watch']);
    expect(inPicker({ at: 'theirsCall' })).toEqual(['sim', 'watch']);
    for (const at of ['call', 'theirsCall'] as const) for (const id of inPicker({ at })) expect(got({ at })).toContain(id);
  });

  it('only while a picker is up: never at the line, live, at the whistle, the final, or while something holds the row', () => {
    for (const at of stages) if (at !== 'call' && at !== 'theirsCall') expect(inPicker({ at }), at).toEqual([]);
    for (const at of ['call', 'theirsCall'] as const) {
      expect(inPicker({ at, busy: true })).toEqual([]);
      expect(inPicker({ at, watching: true })).toEqual([]);
      for (const m of Object.values(modes)) expect(inPicker({ ...m, at, watching: true })).toEqual([]);
      expect(inPicker({ at, over: true })).toEqual([]);
    }
  });

  it('a game without Watch keeps Sim drive on defense; reps and Learn to play get neither', () => {
    expect(inPicker({ noWatch: true })).toEqual([]);
    expect(inPicker({ noWatch: true, at: 'theirsCall' })).toEqual(['sim']);
    for (const m of [modes['rep']!, modes['tutorial']!, modes['oklahoma']!]) for (const at of ['call', 'theirsCall'] as const) expect(inPicker({ ...m, at })).toEqual([]);
  });

  it('only buttons the table marks, and the picker never offers one the menu would not', () => {
    expect(HUD_BUTTONS.filter((id) => BUTTON_PLACES[id].inPicker)).toEqual(['sim', 'watch']);
    for (const [name, m] of Object.entries(modes)) for (const at of stages) for (const watching of [false, true]) {
      const menu = got({ ...m, at, watching });
      for (const id of inPicker({ ...m, at, watching })) expect(menu, `${id} ${name} ${at}`).toContain(id);
    }
  });
});
