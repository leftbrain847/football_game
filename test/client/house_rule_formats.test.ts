/**
 * The House rules tab's formats on trial (src/client/sandbox/formats): one switch, one draft. Whatever format shows
 * them, the rules being edited are the same, unsaved edits included; so is the practice-snaps setting. On the stand-in
 * DOM (`fake_dom.ts`).
 */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RULE_CONDITIONS, RULE_OUTCOMES, type CustomRule } from '../../engine/src';
import { startFranchise } from '../../src/franchise';
import { mountSandbox } from '../../src/client/sandbox';
import { FORMATS } from '../../src/client/sandbox/formats';
import { SANDBOX_STORE, loadExhibition, loadFormat, saveFormat } from '../../src/client/sandbox/store';
import { SANDBOX_PRESETS, withSandbox, type SandboxSettings } from '../../src/league/sandbox';
import { fakePage, type FakeNode } from './fake_dom';

const store = new Map<string, string>();
let page: ReturnType<typeof fakePage>;
beforeEach(() => { store.clear(); page = fakePage(store); });
afterEach(() => page.restore());

const app = (): HTMLElement => page.app as unknown as HTMLElement;
const mount = (saved: SandboxSettings = {}): void => {
  store.set(SANDBOX_STORE.key, JSON.stringify(saved));
  mountSandbox(app(), { onBack: () => {}, tab: 'rules' });
};
const press = (text: string, in_: FakeNode = page.app): void => {
  const b = in_.buttons().find((x) => x.textContent === text) ?? in_.button(text);
  b.click();
};
const show = (label: string): void => page.app.byClass('sb-formats')[0]!.button(label).click();
/** Every order the switch can be walked in, coming back to the first. */
const WALKS = [['Sentence', 'Chain', 'Idea', 'Sentence'], ['Idea', 'Chain', 'Sentence', 'Idea'], ['Chain', 'Sentence', 'Idea', 'Chain']];
const HURDLE: CustomRule = { when: [{ id: 'moveBeat', n: 3 }], then: { id: 'offensePoints', n: 3 } };
const savedRules = (): CustomRule[] | undefined => loadExhibition({ getItem: (k: string) => store.get(k) ?? null, setItem: () => {} } as never).houseRules;

describe('switching formats', () => {
  it('starts on Sentence, remembers the pick on this device, and stands up to a blocked or foreign store', () => {
    const ids = FORMATS.map((f) => f.id), box = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) } as never;
    expect(FORMATS.map((f) => f.label)).toEqual(['Sentence', 'Chain', 'Idea']);
    mount();
    expect(page.app.byClass('hr-sentence')).toHaveLength(1);
    show('Chain');
    expect([page.app.byClass('hr-chain').length, page.app.byClass('hr-sentence').length]).toEqual([1, 0]);
    expect(loadFormat(box, ids)).toBe('chain');
    mount();
    expect(page.app.byClass('hr-chain')).toHaveLength(1);
    store.set(SANDBOX_STORE.formatKey, 'gone');
    expect(loadFormat(box, ids)).toBe('sentence');
    const blocked = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } } as never;
    expect(loadFormat(blocked, ids)).toBe('sentence');
    expect(() => saveFormat(blocked, 'idea')).not.toThrow();
    expect(loadFormat(null, ids)).toBe('sentence');
  });

  it('every rule there can be comes through all three unchanged, "that caused" included, with nothing left to save', () => {
    const rules: CustomRule[] = [
      HURDLE, { ...HURDLE, name: 'Hops', off: true }, { when: [{ id: 'moveBeat' }], then: { id: 'touchdown' } },
      { when: [{ id: 'move', n: 3 }, { id: 'touchdown' }, { id: 'brokenTackle' }], then: { id: 'firstDown' } }, // apart: Sentence shows them side by side
      ...RULE_CONDITIONS.map((c): CustomRule => ({ when: [{ id: c.id }, { id: 'moveBeat', n: 1 }], then: { id: 'firstDown' } })),
      ...RULE_OUTCOMES.map((o): CustomRule => ({ when: [{ id: 'touchdown' }], then: { id: o.id } })),
      ...SANDBOX_PRESETS.flatMap((p) => p.settings.houseRules ?? []),
    ];
    for (const walk of WALKS) {
      mount({ houseRules: rules });
      for (const f of walk) { show(f); expect(page.app.button('Save for quick games').disabled, f).toBe(true); }
      // Something else changes, so the lot is saved again.
      show('Idea');
      page.app.button('Add a house rule').click();
      press('Save for quick games');
      expect(savedRules()!.slice(0, rules.length)).toEqual(rules);
    }
  });

  it('a rule built but not saved is the same rule in each, and is saved from any of them', () => {
    mount();
    show('Idea');
    press('A running move');
    expect(page.app.byClass('sb-formats')).toHaveLength(0); // the questions have the page to themselves
    press('A hurdle'); press('Only if it caused a broken tackle'); press('+3'); press('Keep this rule');
    expect(savedRules()).toBeUndefined();
    show('Sentence');
    expect(page.app.byClass('sb-say')[0]!.textContent).toBe('When there’s a hurdle that caused a broken tackle, the offense gets 3 points.');
    // Changed here ("that caused" tapped into "and", then back), seen there.
    const join = (): FakeNode => page.app.byClass('join')[0]!;
    join().click();
    show('Chain');
    expect(page.app.byClass('ch-sentence')[0]!.textContent).toBe('When there is a hurdle and a broken tackle, the offense gets 3 extra points.');
    page.app.byClass('ch-join-opt').find((b) => b.textContent === 'that caused')!.click();
    page.app.byClass('ch-stepper')[0]!.button('+').click();
    show('Idea');
    expect(page.app.byClass('sb-big')[0]!.textContent).toBe('When a hurdle causes a broken tackle, the offense gets 4\u00a0extra points.');
    press('Save for quick games');
    expect(savedRules()).toEqual([{ ...HURDLE, then: { id: 'offensePoints', n: 4 } }]);
  });

  it('a rule with nothing picked yet (Chain’s new one) opens in the others, which ask for its first part', () => {
    mount();
    show('Chain');
    press('Add a house rule');
    show('Sentence');
    expect(page.app.button('Pick what has to happen')).toBeDefined();
    show('Idea');
    expect(page.app.button('Pick what has to happen')).toBeDefined();
  });

  it('the rule open for changing in one is open in the next; Delete takes out that rule and no other', () => {
    mount({ houseRules: [{ ...HURDLE, name: 'One' }, { ...HURDLE, name: 'Two' }, { ...HURDLE, name: 'Three' }] });
    show('Chain');
    expect(page.app.byClass('ch')).toHaveLength(0);
    page.app.byClass('ch-fold')[1]!.click();
    show('Idea');
    expect(page.app.byClass('sb-editor2')).toHaveLength(1);
    const two = page.app.byClass('sb-rule')[1]!;
    expect(two.byClass('sb-editor2')).toHaveLength(1);
    two.button('Delete').click();
    show('Sentence');
    expect(page.app.byClass('sb-name').map((n) => n.value)).toEqual(['One', 'Three']);
  });
});

describe('one practice-snaps setting', () => {
  const state = withSandbox(startFranchise(7, 'pre_draft'), { houseRules: [HURDLE] });
  const league = (): SandboxSettings[] => {
    const applied: SandboxSettings[] = [];
    mountSandbox(app(), { state: () => state, onBack: () => {}, tab: 'rules', setup: { apply: async (s) => { applied.push(s); }, rulebook: { state: () => state, onConfirm: async () => {} } } });
    return applied;
  };
  const pickInSentence = (n: string): void => { page.app.button('1,000 snaps').click(); page.body.byClass('sb-pick')[0]!.button(n).click(); };

  it('picked in one format it stands in the others, and is saved once, with the rules', () => {
    const applied = league();
    pickInSentence('300 snaps');
    show('Chain');
    expect(page.app.byClass('ch-practice')[0]!.byClass('ds-seg-opt').find((b) => b.attrs['aria-checked'] === 'true')!.textContent).toBe('300');
    expect(page.app.button('Play 300 snaps')).toBeDefined();
    show('Idea');
    expect(page.app.byClass('sb-prac').find((b) => b.attrs['aria-checked'] === 'true')!.textContent).toContain('300');
    page.app.byClass('sb-prac')[2]!.click();
    show('Sentence');
    expect(page.app.byClass('sb-practice')[0]!.textContent).toContain('Teams practice these for 500 snaps.');
    press('Apply from season 1');
    expect(applied).toEqual([{ houseRules: [HURDLE], practiceSnaps: 500 }]);
  });
  it('back at the standard there is nothing to save', () => {
    league();
    const apply = (): FakeNode => page.app.button('Apply from season 1');
    pickInSentence('300 snaps');
    expect(apply().disabled).toBe(false);
    show('Idea');
    page.app.byClass('sb-prac')[3]!.click();
    expect(apply().disabled).toBe(true);
  });
  it('outside a league it is only for Try it: shared, and not a change to save', () => {
    mount({ houseRules: [HURDLE] });
    pickInSentence('100 snaps');
    show('Chain');
    expect(page.app.button('Play 100 snaps')).toBeDefined();
    expect(page.app.button('Save for quick games').disabled).toBe(true);
  });
});

describe('each format’s styles are its own', () => {
  it('every selector hangs under the format’s class; its sheets carry it', () => {
    for (const f of FORMATS) {
      const css = readFileSync(`src/client/sandbox/formats/${f.id}/${f.id}.css`, 'utf8').replace(/\/\*[^]*?\*\//g, '');
      const keyframes = new RegExp(`@keyframes ${f.scope}-[a-z]+ \\{(?:[^{}]*\\{[^{}]*\\})*[^{}]*\\}`, 'g');
      const selectors = [...css.replace(keyframes, '').matchAll(/([^{}]+)\{[^{}]*\}/g)].flatMap((m) => m[1]!.split(',')).map((s) => s.trim());
      expect(selectors.length).toBeGreaterThan(30);
      for (const s of selectors) expect(s, f.id).toContain(`:where(.${f.scope}) `);
    }
  });
  it('a sheet a format opens is in its scope and no other’s', () => {
    mount({ houseRules: [HURDLE] });
    const opens: Record<string, () => void> = { Sentence: () => page.app.byClass('sb-tap')[1]!.click(), Chain: () => page.app.byClass('ch-main')[0]!.click(), Idea: () => page.app.byClass('sb-answer')[0]!.click() };
    show('Sentence'); opens['Sentence']!();
    show('Chain'); opens['Chain']!();
    show('Idea'); press('Something else');
    const sheets = page.body.byClass('sb-pick');
    expect(sheets.map((s) => FORMATS.filter((f) => s.has(f.scope)).map((f) => f.id))).toEqual([['sentence'], ['chain'], ['idea']]);
  });
});
