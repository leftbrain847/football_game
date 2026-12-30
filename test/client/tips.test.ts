/** Loading tips (src/client/tips): every tip names something that is on and works as it says, and none comes twice in a row. */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { DEFAULT_GAME_CONFIG, resolveConfig } from '../../engine/src';
import { conditionSpec, outcomeSpec, RULE_MOVES } from '../../engine/src/config/customRules';
import { DEFAULT_NEXT_CV } from '../../engine/src/config/next/cv';
import { DEFAULT_NEXT_KI } from '../../engine/src/config/next/ki';
import { DEFAULT_NEXT_PS } from '../../engine/src/config/next/ps';
import { DEFAULT_NEXT_QB } from '../../engine/src/config/next/qb';
import { DEFAULT_NEXT_STAMINA } from '../../engine/src/config/next/wx_stamina';
import { DEFAULT_AFTER_WHISTLE, rushWay } from '../../src/game/after_whistle';
import { classifyGesture, DEFAULT_MOVE_CONTROLS } from '../../src/game/moves';
import { NEXT_FEATURES, nextHas, nextLayers, DEFAULT_NEXT_SETTINGS, NEXT_NONE } from '../../src/game/next';
import { catchWay, DEFAULT_CATCH_PAD } from '../../src/game/next/ct_pad';
import { DEFAULT_DU_PAD } from '../../src/game/next/du_pad';
import { ENERGY_BAR } from '../../src/game/next/energy_bar';
import { DEFAULT_PUMP_CONTROL } from '../../src/game/next/qb_pump';
import { PLACEMENT_HELP } from '../../src/game/next/placement_drag';
import { DEFAULT_LINE_CONTROLS, flickKeeps, jobOf } from '../../src/game/next/ps_controls';
import { tapsAway } from '../../src/game/tap_throw';
import { STAR_WORDS, starTags } from '../../src/game/next/st';
import { duRing } from '../../src/client/game/next/du_draw';
import { DEFENSE_CAMERA_CHOICE } from '../../src/client/game/defense_camera';
import { OFFICE_TV, tvOn } from '../../src/client/office_tv';
import { SECTIONS } from '../../src/client/roster/config';
import { FRANCHISE_ROUTES } from '../../src/client/shell/routes';
import { DESIGN_WORDS } from '../../src/client/design';
import { sandboxTabs } from '../../src/client/sandbox/tabs';
import { VIDEO_WORDS } from '../../src/client/film/video';
import { DEFAULT_MILESTONE_CONFIG } from '../../src/franchise';
import { DEFAULT_TRADE_CONFIG } from '../../src/franchise/trade/config';
import { DEFAULT_SCOUT_MODEL } from '../../src/franchise/trade/models';
import { HOUSE_FORMATION_RULES } from '../../src/league/adapt/legality/rules';
import { coachTraits } from '../../src/league/adapt/coach';
import { RULEBOOK } from '../../src/league/rulebook';
import { limitsOf } from '../../src/league/sandbox';
import { holdMs } from '../../src/client/tips/wait';
import { BOOT_TIPS, DEFAULT_TIP_SETUP, tipDeck, tipHolds, TIPS } from '../../src/client/tips/list';

/** This file still says this on its screen. */
const says = (file: string, ...words: string[]): void => { const s = readFileSync(file, 'utf8'); for (const w of words) expect(s, `${file} no longer says ${w}`).toContain(w); };
const tab = (label: string): void => expect(FRANCHISE_ROUTES.map((r) => r.label)).toContain(label);
const rulesTab = (league: boolean, label: string): void => { tab('Design'); expect(DESIGN_WORDS.sections.map((s) => s.label)).toContain('Rules'); expect(sandboxTabs(league).map((t) => t.label)).toContain(label); };
const CALLS = 'src/client/game/screen.ts';
/** A game's config with every feature as shipped. */
const cfg = resolveConfig(DEFAULT_GAME_CONFIG, ...nextLayers(DEFAULT_NEXT_SETTINGS));
const flick = (x: number, y: number) => ({ x, y });

/** One check a tip: what it tells is on, and says what the tip says. A tip with none fails below. */
const CHECKS: Record<string, () => void> = {
  hot_route: () => { expect(cfg.next.ps.enabled).toBe(true); expect(DEFAULT_LINE_CONTROLS.hot.up.length).toBeGreaterThan(0); says(CALLS, 'hotRoute('); },
  keep_back: () => { expect(flickKeeps({ role: 'RB' } as never, flick(0, -1))).toBe(true); expect(flickKeeps({ role: 'RB' } as never, flick(0, 1))).toBe(false); says(CALLS, 'if (flickKeeps(man, f)) return lineMove(keepMove('); },
  name_mike: () => { expect(DEFAULT_NEXT_PS.protect.countShedFactor).toBeLessThan(1); expect(DEFAULT_NEXT_PS.protect.missShedFactor).toBeGreaterThan(1); says(CALLS, 'mikeMove('); },
  pump_fake: () => { expect(DEFAULT_PUMP_CONTROL.words.pad).toBe('Fake'); expect(cfg.next.qb.enabled).toBe(true); says('engine/src/sim/next/qb_pump.ts', "a?.type !== 'zone'"); says(CALLS, 'pumpOn()'); },
  look_off: () => { expect(cfg.next.cv.enabled).toBe(true); expect(DEFAULT_NEXT_CV.eyes.enabled).toBe(true); expect(DEFAULT_NEXT_CV.eyes.leanYds).toBeGreaterThan(0); },
  set_feet: () => { const B = DEFAULT_NEXT_QB.body; expect(B.setBonus).toBeGreaterThan(0); expect(B.backFoot.longPerYdPerS).toBeGreaterThan(0); expect(B.across.shortPerYdPerS).toBeGreaterThan(0); },
  place_ball: () => { expect(cfg.next.qb.enabled).toBe(true); expect(PLACEMENT_HELP.how).toMatch(/drag a little and let go: ahead of his run leads him, behind it/); },
  throw_away: () => { const qb = { x: 26, y: 20 }; expect(tapsAway({ x: 0, y: 0 }, [], { x: 26, y: 15 }, qb, 53)).toBe(true); expect(tapsAway({ x: 0, y: 0 }, [], { x: 26, y: 30 }, qb, 53)).toBe(false); says(CALLS, "away ? { type: 'throwAway' }"); },
  catch_call: () => { expect([catchWay('up'), catchWay('down'), catchWay('left'), catchWay('right')]).toEqual(['high', 'secure', 'run', 'run']); says(CALLS, 'catchWay('); expect(DEFAULT_CATCH_PAD.words.high).toBe('Go up'); expect(cfg.next.ct.enabled).toBe(true); },
  move_energy: () => { for (const m of ['juke', 'spin', 'truck'] as const) expect(cfg.moves.moves[m].cost).toBeGreaterThan(0); expect(cfg.moves.stamina.regenPerS).toBeLessThan(0.2); },
  protect_ball: () => { const P = cfg.moves.moves.protect; expect(P.fumbleFactor).toBeLessThan(0.5); expect(P.speedScale).toBeLessThan(1); expect(P.speedScale).toBeGreaterThan(0.85); const g = classifyGesture([0, 30, 60, 90].map((y, i) => ({ x: 100, y: 100 + y, at: i * 40 })), 180, 12, DEFAULT_MOVE_CONTROLS.gestures); expect(g).toMatchObject({ kind: 'move', move: 'protect' }); },
  mix_calls: () => { expect(cfg.next.ad.enabled).toBe(true); expect(cfg.next.ad.learn.maxSwap).toBeGreaterThan(0.3); },
  tired_bar: () => { expect(cfg.next.wx.stamina.on).toBe(true); expect(ENERGY_BAR.lowBelow).toBeLessThan(ENERGY_BAR.showBelow); expect([ENERGY_BAR.colors.tired, ENERGY_BAR.colors.low]).toEqual(['#ffc93c', '#ff5a3c']); expect(DEFAULT_NEXT_STAMINA.effects.speed).toBeGreaterThan(0); },
  hurry_rest: () => { const R = DEFAULT_NEXT_STAMINA.rest; expect(R.hurry / R.huddle).toBeGreaterThan(0.4); expect(R.hurry / R.huddle).toBeLessThan(0.6); expect(R.timeout).toBeGreaterThan(R.huddle); },
  after_whistle: () => { expect(DEFAULT_AFTER_WHISTLE.presses).toBe(2); expect([rushWay('up'), rushWay('down')]).toEqual(['hurry', 'spike']); says(CALLS, 'rushWay('); },
  star_tag: () => { expect(cfg.next.st.enabled).toBe(true); const men = [{ id: 'a', side: 'offense', star: 'burner', pos: { x: 0, y: 0 } }]; const tag = (me: 'offense' | 'defense') => starTags({ phase: 'presnap', losY: 0, disks: men } as never, me, () => 7)[0]!.lines; expect(tag('defense')).toEqual(['★ #7 Burner', STAR_WORDS.burner.beat]); expect(tag('offense')).toEqual(['★ #7 Burner']); },
  corner_punt: () => { expect(cfg.next.ki.enabled).toBe(true); expect(DEFAULT_NEXT_KI.meter.punt.hemmedShare).toBe(0.5); },
  give_job: () => { expect(jobOf({ role: 'LB' } as never, flick(0, -1))).toBe('blitz'); expect(jobOf({ role: 'LB' } as never, flick(0, 1))).toBe('deep'); expect(jobOf({ role: 'DL' } as never, flick(0, 1))).toBe('hook'); says(CALLS, 'jobMove('); },
  ring: () => { expect(cfg.next.du.enabled).toBe(true); expect(DEFAULT_DU_PAD.hint.touch).toContain('as the ring closes'); const at = (ms: number) => duRing({ bestInMs: ms, timing: ms === 0 ? 1 : 0 })!; expect(at(0).r).toBeLessThan(at(150).r); expect(at(0).now).toBe(true); expect(at(150).now).toBe(false); },
  behind_defense: () => { expect(DEFENSE_CAMERA_CHOICE.flip.heading).toBe('Behind the defense'); says(CALLS, "settings: '⚙ Settings'", "defenseCameraRow('flip'", '[behindRow().row, playerRow.row]'); },
  follow: () => { expect(Object.keys(DEFAULT_MILESTONE_CONFIG.marks).length).toBeGreaterThan(5); says('src/client/explore/card.ts', "'Follow'"); says('src/client/franchise/season.ts', 'milestones: miles'); says('src/client/franchise/hub.ts', 'milestones: miles'); },
  pin: () => { tab('Team'); says('src/client/depth/screen.ts', 'Pin him here'); says('src/league/cap.ts', 'cands = all.filter((id) => !pinned.has(id)'); says('src/client/franchise/hub.ts', "tile('Depth chart'"); },
  true_ratings: () => { expect(DEFAULT_TRADE_CONFIG.scout.current.min).toBeGreaterThan(0); says('src/client/explore/card.ts', "text: 'Trade for him'"); const read = DEFAULT_SCOUT_MODEL.read({ seed: 5 } as never, 'aaa', { id: 'p1' } as never, false, DEFAULT_TRADE_CONFIG); expect(Math.abs(read.current)).toBeGreaterThan(0); },
  coach_style: () => { expect(SECTIONS.map((s) => s.label)).toContain('Teams'); const his = coachTraits({ runLean: 0, trust: 1, curiosity: 0.5, copycat: 0.5 }).map((x) => x.id); expect(his).toContain('runLean'); expect(his).toContain('copycat'); says('src/client/roster/teams_view.ts', "text: 'The staff'", 'traitLines(coachTraits('); },
  what_pays: () => { tab('Roster'); expect(SECTIONS.map((s) => s.label)).toContain('What pays'); says('src/client/league/what_pays.ts', "measure: 'Measure this league'"); },
  go_back: () => { tab('League'); says('src/client/league/screen.ts', "text: '⟲ Go back in time'"); says('src/client/plays/rewind_screen.ts', "text: 'This file is unchanged.'"); },
  play_rep: () => { says('src/client/league/screen.ts', "{ id: 'plays', label: 'Plays' }", "section('Play rep'", "'Run it ▸'", "'Defend it ▸'"); },
  family_tree: () => { says('src/client/league/screen.ts', "text: 'Its family tree and who copied it ›'"); says('src/client/insight/people.ts', "section('Its family tree'", "section('Who copied it'"); },
  your_play: () => { expect(DESIGN_WORDS.sections.map((s) => s.label)).toContain('Plays'); says('src/client/designer/designer.ts', "text: 'Add to playbook'"); says('src/client/designer/host.ts', 'Staffs copy what works'); },
  house_rule: () => { rulesTab(false, 'House rules'); rulesTab(true, 'House rules'); expect(RULE_MOVES).toContain('hurdle'); expect(conditionSpec('move')).toBeTruthy(); expect(outcomeSpec('offensePoints')!.param).toMatchObject({ kind: 'number', min: 1, max: 12 }); says('src/client/sandbox/formats/sentence/index.ts', "'Try it'"); },
  anyone_catches: () => { rulesTab(true, 'Rulebook'); expect(HOUSE_FORMATION_RULES.find((h) => h.id === 'anyEligible')?.title).toBe('Anyone can catch'); expect(RULEBOOK.some((r) => r.id === 'formation.house.anyEligible')).toBe(true); },
  big_backs: () => { rulesTab(true, 'Players'); expect(limitsOf('RB', 'weightLb')[1]).toBeGreaterThanOrEqual(300); says('src/client/sandbox/index.ts', "'Preview next draft class'"); },
  office_tv: () => { expect(OFFICE_TV.minReels).toBe(5); expect(tvOn(Array.from({ length: 5 }, () => ({ entries: [] })))).toBe(true); says(CALLS, "save: 'Save to reel'", 'text: PAUSE_WORDS.save'); says('src/client/office.ts', 'officeTv()'); },
  save_video: () => { tab('Film'); expect(VIDEO_WORDS.reelButton).toBe('Save video of the reel'); says('src/client/film/reels.ts', 'VIDEO_WORDS.reelButton'); },
};

describe('loading tips', () => {
  it('every tip has a check that what it names is on, and no check is left over', () => {
    expect(new Set(TIPS.map((t) => t.id)).size).toBe(TIPS.length);
    expect(Object.keys(CHECKS).sort()).toEqual(TIPS.map((t) => t.id).sort());
    for (const t of TIPS) if (t.next) { const f = NEXT_FEATURES.find((x) => x.id === t.next); expect(f?.ready, t.id).toBe(true); expect(nextHas(DEFAULT_NEXT_SETTINGS, t.next), t.id).toBe(true); }
  });

  for (const t of TIPS) it(`is true: ${t.id}`, () => CHECKS[t.id]!());

  it('says where in words the screens use: every step of a way there is a tab, a section or a button of the game', () => {
    const labels = new Set([
      ...FRANCHISE_ROUTES.map((r) => r.label), ...DESIGN_WORDS.sections.map((s) => s.label), ...SECTIONS.map((s) => s.label), ...sandboxTabs(true).map((t) => t.label), DEFENSE_CAMERA_CHOICE.flip.heading,
      // Each held to its own button by the checks above.
      'The staff', 'Depth chart', 'Go back in time', 'Play rep', 'Follow', 'Trade for him', 'Save to reel', 'Save video of the reel', '❚❚', 'Settings',
      // Things on the way, not names.
      'His card', 'his card', 'tap him', 'a team', 'a play', 'a reel',
    ]);
    for (const t of TIPS) if (t.where.includes('›')) for (const step of t.where.replace(/^In a (game|franchise): /, '').split(' › ')) expect([...labels], `${t.id}: ${step}`).toContain(step);
  });

  it('the docked card keeps taps off what it hides, leaves room to scroll clear of it, and stays off a screen that fills the phone', () => {
    const css = readFileSync('src/client/tips/tips.css', 'utf8');
    expect(css).not.toContain('pointer-events');
    expect(Number(/body:has\(\.wait-card\) #app::after \{[^}]*height: (\d+)px/.exec(css)![1])).toBeGreaterThan(300);
    // Over the tab bar (25), under a player's card (30) and any sheet (40).
    const z = Number(/\.wait-card \{[^}]*z-index: (\d+)/.exec(css)![1]);
    expect(z).toBeGreaterThan(25);
    expect(z).toBeLessThan(30);
    expect(css).toMatch(/body:has\(#app > :is\(\.game,[^)]*\)\) \.wait-card \{ display: none; \}/);
  });

  it('a tip about a feature someone turned off, or done with a finger he isn’t using, is not shown to him', () => {
    for (const t of TIPS.filter((x) => x.next)) expect(tipHolds(t, { ...DEFAULT_TIP_SETUP, next: { on: true, off: [t.next!] } }), t.id).toBe(false);
    const keys = { ...DEFAULT_TIP_SETUP, touch: false };
    for (const t of TIPS) if (/\b(flick|swipe|tap|press|drag)\b/i.test(t.text)) expect(tipHolds(t, keys), t.id).toBe(false);
    expect(tipHolds(TIPS.find((t) => t.id === 'place_ball')!, { ...DEFAULT_TIP_SETUP, throwControl: 'flick' })).toBe(false);
  });

  it('shows every tip before any comes again, and never one twice in a row', () => {
    for (let seed = 1; seed <= 20; seed++) {
      let x = seed;
      const draw = tipDeck(() => (x = (x * 16807) % 2147483647) / 2147483647);
      const seen = Array.from({ length: TIPS.length * 5 }, () => draw()!.id);
      seen.forEach((id, i) => expect(id).not.toBe(seen[i - 1]));
      expect(BOOT_TIPS).not.toContain(seen[0]);
      expect(new Set(seen.slice(0, TIPS.length + BOOT_TIPS.length)).size).toBe(TIPS.length);
    }
  });

  it('with everything but a few tips off it still answers', () => {
    const none = { next: NEXT_NONE, touch: false, throwControl: 'flick' as const }, draw = tipDeck(), one = tipDeck(Math.random, TIPS.slice(0, 1), []);
    for (let i = 0; i < 60; i++) expect(tipHolds(draw(none)!, none)).toBe(true);
    expect([one()?.id, one()?.id]).toEqual([TIPS[0]!.id, TIPS[0]!.id]);
    expect(tipDeck(Math.random, [])()).toBeNull();
  });

  it('the page’s own first tips, before the script is here, are these ones word for word, and hold for anyone', () => {
    const want = BOOT_TIPS.map((id) => { const t = TIPS.find((x) => x.id === id)!; expect(t.next ?? t.touch ?? t.tapThrow).toBeUndefined(); return `<span class="boot-tip">${t.text}<i>${t.where}</i></span>`; }).join('');
    for (const f of ['index.html', 'demo/index.html']) says(f, `<p class="boot-tips" aria-hidden="true">${want}</p>`);
    // One turn a tip in the stylesheet, one after another.
    const css = readFileSync('src/client/styles.css', 'utf8');
    expect(css.match(/\.boot-tip:nth-child\(\d\)/g)?.length).toBe(BOOT_TIPS.length);
    const starts = [...css.matchAll(/\.boot-tip:nth-child\(\d\) \{[^}]*animation-delay: (-?\d+)s/g)].map((m) => Number(m[1]));
    expect(starts).toEqual(BOOT_TIPS.map((_, i) => i * Number(/boot-tip (\d+)s linear/.exec(css)![1]) / BOOT_TIPS.length - 1));
    // Gone before the next one's turn begins.
    const gone = Number(/@keyframes boot-tip .*? ([\d.]+)%, 100% \{ opacity: 0; \}/.exec(css)![1]);
    expect(gone).toBeLessThanOrEqual(100 / BOOT_TIPS.length);
    // Each is up as long as the box would hold it.
    const turn = Number(/boot-tip (\d+)s linear/.exec(css)![1]) * 1000 / BOOT_TIPS.length;
    for (const id of BOOT_TIPS) expect(turn, id).toBeGreaterThanOrEqual(holdMs(TIPS.find((t) => t.id === id)!));
  });
});
