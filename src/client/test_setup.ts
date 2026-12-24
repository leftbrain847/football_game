/**
 * The tutorial's Test setup sheet (J's UAT sandbox; rules in src/game/test_setup.ts): any player at any spot of the
 * lessons, on your side or the defense, from a league team or your franchise, or made up with a chosen height, weight
 * and ratings. Reached from the tutorial's gear sheet, so a first-time player never meets it. Stored in localStorage
 * so a scenario can be run again; a change holds from the next snap. Text goes in as text; classes only.
 */
import { RATING_KEYS, type RatingKey } from '../../engine/src';
import type { Player, TeamLineup } from '../franchise';
import { customPlayer, DEFAULT_TEST_SETUP, EMPTY_TEST_SETUP, parseTestSetup, testPlayerOf, testTeamOf, TUTORIAL_SLOTS, type TestPlayer, type TestSetup, type TestSetupConfig, type TestSide, type TestSlot, type TestTeam } from '../game';
import type { KeyValue } from './teams/store';
import { el } from './ui';

/** Where players can be picked from: a league's or a franchise's teams, each with its players. */
export interface PlayerSource {
  label: string;
  /** `lineup`: the team by its depth chart (a franchise's `lineupOf`), for bringing in the whole team. */
  teams: { id: string; abbr: string; name: string; players: Player[]; lineup?: () => TeamLineup }[];
}

/** Which spots the sheet lists, and whether whole teams can be brought in for a side (Play rep). */
export interface TestSetupPanelOptions {
  slots?: readonly TestSlot[];
  teams?: boolean;
}

export const TEST_SETUP_COPY = {
  open: 'Test setup ▸',
  title: 'Test setup',
  intro: 'Put anyone at any spot in the lessons, on your side or the defense. Holds from the next snap and stays set for next time.',
  introRep: 'Everyone starts as a perfect average for his position. Bring in a team for either side, or put anyone at any spot. Holds from the next rep and stays set for next time.',
  standard: 'Standard',
  pick: 'Pick',
  custom: 'Custom',
  clear: 'Clear',
  clearAll: 'Clear all',
  use: 'Use',
  cancel: 'Cancel',
  loading: 'Loading players…',
  none: 'No players to pick from.',
  height: 'Height (in)',
  weight: 'Weight (lb)',
  allRatings: 'Every rating',
  eachRating: 'Each rating',
  teamsHead: 'Whole teams',
  teamsNote: 'Bring in a team for a side: its players by depth chart fill every spot. A spot set below still wins.',
  average: 'Average players',
  pickTeam: 'Pick team',
  sides: { offense: 'Offense', defense: 'Defense' } as Record<TestSide, string>,
  spotsHead: 'Spots',
};

export function loadTestSetup(store: KeyValue | null, c: TestSetupConfig = DEFAULT_TEST_SETUP): TestSetup {
  if (!store) return EMPTY_TEST_SETUP;
  try {
    return parseTestSetup(JSON.parse(store.getItem(c.storageKey) ?? '{}'), c);
  } catch {
    return EMPTY_TEST_SETUP;
  }
}

export function saveTestSetup(store: KeyValue | null, s: TestSetup, c: TestSetupConfig = DEFAULT_TEST_SETUP): void {
  try {
    store?.setItem(c.storageKey, JSON.stringify(s));
  } catch {
    // Storage full or blocked: the setup still holds for this session.
  }
}

const ftIn = (inches: number): string => `${Math.floor(inches / 12)}′${inches % 12}″`;
const describe = (p: TestPlayer): string => `${p.name}${p.from !== 'Custom' ? ` (${p.from} ${p.position})` : ''} · ${ftIn(p.heightIn)} ${p.weightLb} lb`;

function numberField(label: string, value: number, lim: { min: number; max: number }, cls: string): { row: HTMLElement; input: HTMLInputElement } {
  const input = el('input', { className: `ts-num ${cls}` });
  input.type = 'number';
  input.min = String(lim.min);
  input.max = String(lim.max);
  input.step = '1';
  input.value = String(value);
  input.setAttribute('aria-label', label);
  return { row: el('label', { className: 'ts-field' }, [el('span', { text: label }), input]), input };
}

const valueOf = (i: HTMLInputElement, lim: { min: number; max: number }, fallback: number): number => {
  const v = Number(i.value);
  return Number.isFinite(v) && i.value.trim() !== '' ? Math.min(lim.max, Math.max(lim.min, Math.round(v))) : fallback;
};

/**
 * The sheet's body: one row per slot (who's there, Pick, Custom, Clear), and Clear all. `sources` loads the players to
 * pick from (on first need); `onChange` gets every edit (the caller stores it).
 */
export function testSetupPanel(initial: TestSetup, onChange: (s: TestSetup) => void, sources: () => Promise<PlayerSource[]>, c: TestSetupConfig = DEFAULT_TEST_SETUP, o: TestSetupPanelOptions = {}): HTMLElement {
  const list = o.slots ?? TUTORIAL_SLOTS;
  let current: TestSetup = { ...initial, slots: { ...initial.slots } };
  let loaded: Promise<PlayerSource[]> | null = null;
  const root = el('div', { className: 'ts-panel' });
  const set = (slot: TestSlot, p: TestPlayer | null) => {
    const slots = { ...current.slots };
    if (p) slots[slot] = p;
    else delete slots[slot];
    current = { ...current, slots };
    onChange(current);
    paint();
  };
  const setTeam = (side: TestSide, t: TestTeam | null) => {
    const teams = { ...(current.teams ?? {}) };
    if (t) teams[side] = t;
    else delete teams[side];
    current = { slots: current.slots, ...(teams.offense || teams.defense ? { teams } : {}) };
    onChange(current);
    paint();
  };

  /** Pick a whole team for a side: the teams whose depth chart can be read. */
  function teamPicker(side: TestSide, row: HTMLElement): void {
    const box = el('div', { className: 'ts-editor' }, [el('p', { className: 'ts-note', text: TEST_SETUP_COPY.loading })]);
    row.appendChild(box);
    loaded ??= sources().catch(() => []);
    void loaded.then((srcs) => {
      const all = srcs.flatMap((s) => s.teams.filter((t) => !!t.lineup).map((t) => ({ s, t })));
      if (all.length === 0) return box.replaceChildren(el('p', { className: 'ts-note', text: TEST_SETUP_COPY.none }));
      const teamSel = el('select', { className: 'ts-select ts-team' });
      teamSel.setAttribute('aria-label', 'Team');
      all.forEach((x, i) => {
        const op = el('option', { text: `${x.s.label} · ${x.t.abbr} ${x.t.name}` });
        op.value = String(i);
        teamSel.appendChild(op);
      });
      const use = el('button', { className: 'ts-use', text: TEST_SETUP_COPY.use, onClick: () => {
        const x = all[Number(teamSel.value)];
        if (x?.t.lineup) setTeam(side, testTeamOf(x.t.lineup(), { name: x.t.name, abbr: x.t.abbr }, x.s.label, c));
      } });
      use.type = 'button';
      box.replaceChildren(teamSel, el('div', { className: 'ts-actions' }, [use, el('button', { className: 'ghost small', text: TEST_SETUP_COPY.cancel, onClick: paint })]));
    });
  }

  function picker(slot: TestSlot, row: HTMLElement): void {
    const box = el('div', { className: 'ts-editor' }, [el('p', { className: 'ts-note', text: TEST_SETUP_COPY.loading })]);
    row.appendChild(box);
    loaded ??= sources().catch(() => []);
    void loaded.then((srcs) => {
      const all = srcs.flatMap((s) => s.teams.map((t) => ({ s, t })));
      if (all.length === 0) return box.replaceChildren(el('p', { className: 'ts-note', text: TEST_SETUP_COPY.none }));
      const teamSel = el('select', { className: 'ts-select ts-team' });
      teamSel.setAttribute('aria-label', 'Team');
      all.forEach((x, i) => {
        const o = el('option', { text: `${x.s.label} · ${x.t.abbr} ${x.t.name}` });
        o.value = String(i);
        teamSel.appendChild(o);
      });
      const playerSel = el('select', { className: 'ts-select ts-player' });
      playerSel.setAttribute('aria-label', 'Player');
      const fill = () => {
        const x = all[Number(teamSel.value)];
        const players = [...(x?.t.players ?? [])].sort((a, b) => (a.position < b.position ? -1 : a.position > b.position ? 1 : a.lastName < b.lastName ? -1 : 1));
        playerSel.replaceChildren(...players.map((p) => {
          const o = el('option', { text: `${p.position} #${p.jersey} ${p.firstName} ${p.lastName} · ${ftIn(p.heightIn)} ${p.weightLb}` });
          o.value = p.id;
          return o;
        }));
      };
      teamSel.addEventListener('change', fill);
      fill();
      const use = el('button', { className: 'ts-use', text: TEST_SETUP_COPY.use, onClick: () => {
        const x = all[Number(teamSel.value)];
        const p = x?.t.players.find((q) => q.id === playerSel.value);
        if (x && p) set(slot, testPlayerOf(p, x.t.abbr, c));
      } });
      use.type = 'button';
      box.replaceChildren(teamSel, playerSel, el('div', { className: 'ts-actions' }, [use, el('button', { className: 'ghost small', text: TEST_SETUP_COPY.cancel, onClick: paint })]));
    });
  }

  function custom(slot: TestSlot, row: HTMLElement): void {
    const was = current.slots[slot];
    const L = c.limits;
    const h = numberField(TEST_SETUP_COPY.height, was?.heightIn ?? c.custom.heightIn, L.heightIn, 'ts-height');
    const w = numberField(TEST_SETUP_COPY.weight, was?.weightLb ?? c.custom.weightLb, L.weightLb, 'ts-weight');
    const all = numberField(TEST_SETUP_COPY.allRatings, c.custom.rating, L.rating, 'ts-all');
    const each = RATING_KEYS.map((k) => ({ k, f: numberField(k, was?.ratings[k] ?? c.custom.rating, L.rating, `ts-r-${k}`) }));
    // Every rating at once: sets each field below (each can still be changed after).
    all.input.addEventListener('input', () => { for (const e of each) e.f.input.value = all.input.value; });
    const details = el('details', { className: 'ts-each' }, [el('summary', { text: TEST_SETUP_COPY.eachRating }), el('div', { className: 'ts-grid' }, each.map((e) => e.f.row))]);
    // One tap fills in a size (Use still puts him on the field).
    const quick = (c.quick ?? []).map((k) => {
      const b = el('button', { className: 'ghost small ts-quick', text: k.label, onClick: () => { h.input.value = String(k.heightIn); w.input.value = String(k.weightLb); } });
      b.type = 'button';
      return b;
    });
    const use = el('button', { className: 'ts-use', text: TEST_SETUP_COPY.use, onClick: () => {
      const ratings: Partial<Record<RatingKey, number>> = {};
      for (const e of each) ratings[e.k] = valueOf(e.f.input, L.rating, c.custom.rating);
      set(slot, customPlayer(slot, { heightIn: valueOf(h.input, L.heightIn, c.custom.heightIn), weightLb: valueOf(w.input, L.weightLb, c.custom.weightLb) }, c.custom.rating, ratings, c));
    } });
    use.type = 'button';
    row.appendChild(el('div', { className: 'ts-editor' }, [el('div', { className: 'ts-grid' }, [h.row, w.row, all.row]), ...(quick.length ? [el('div', { className: 'ts-actions' }, quick)] : []), details, el('div', { className: 'ts-actions' }, [use, el('button', { className: 'ghost small', text: TEST_SETUP_COPY.cancel, onClick: paint })])]));
  }

  function teamRows(): HTMLElement[] {
    if (!o.teams) return [];
    const rows = (['offense', 'defense'] as const).map((side) => {
      const t = current.teams?.[side];
      const row = el('div', { className: `ts-row ts-team-row${t ? ' set' : ''}` });
      row.dataset['side'] = side;
      const btn = (text: string, f: () => void, cls = '') => {
        const b = el('button', { className: `ghost small ${cls}`, text, onClick: f });
        b.type = 'button';
        return b;
      };
      for (const n of [
        el('div', { className: 'ts-head' }, [el('span', { className: 'ts-slot', text: TEST_SETUP_COPY.sides[side] }), el('span', { className: 'ts-who', text: t ? `${t.abbr} ${t.name}${t.from ? ` · ${t.from}` : ''}` : TEST_SETUP_COPY.average })]),
        el('div', { className: 'ts-actions' }, [
          btn(TEST_SETUP_COPY.pickTeam, () => { paint(); const r = root.querySelector<HTMLElement>(`.ts-team-row[data-side="${side}"]`); if (r) teamPicker(side, r); }, 'ts-pick-team'),
          ...(t ? [btn(TEST_SETUP_COPY.clear, () => setTeam(side, null), 'ts-clear-team')] : []),
        ]),
      ]) row.appendChild(n);
      return row;
    });
    return [el('h4', { className: 'ts-sub', text: TEST_SETUP_COPY.teamsHead }), el('p', { className: 'ts-note', text: TEST_SETUP_COPY.teamsNote }), ...rows, el('h4', { className: 'ts-sub', text: TEST_SETUP_COPY.spotsHead })];
  }

  function paint(): void {
    const rows = list.map((slot) => {
      const p = current.slots[slot];
      const row = el('div', { className: `ts-row${p ? ' set' : ''}` });
      row.dataset['slot'] = slot;
      const btn = (text: string, f: () => void, cls = '') => {
        const b = el('button', { className: `ghost small ${cls}`, text, onClick: f });
        b.type = 'button';
        return b;
      };
      for (const n of [
        el('div', { className: 'ts-head' }, [el('span', { className: 'ts-slot', text: c.labels[slot] }), el('span', { className: 'ts-who', text: p ? describe(p) : TEST_SETUP_COPY.standard })]),
        el('div', { className: 'ts-actions' }, [
          btn(TEST_SETUP_COPY.pick, () => { paint(); const r = root.querySelector<HTMLElement>(`.ts-row[data-slot="${slot}"]`); if (r) picker(slot, r); }, 'ts-pick'),
          btn(TEST_SETUP_COPY.custom, () => { paint(); const r = root.querySelector<HTMLElement>(`.ts-row[data-slot="${slot}"]`); if (r) custom(slot, r); }, 'ts-custom'),
          ...(p ? [btn(TEST_SETUP_COPY.clear, () => set(slot, null), 'ts-clear')] : []),
        ]),
      ]) row.appendChild(n);
      return row;
    });
    const clearAll = el('button', { className: 'ghost small ts-clear-all', text: TEST_SETUP_COPY.clearAll, onClick: () => { current = { slots: {} }; onChange(current); paint(); } });
    clearAll.type = 'button';
    root.replaceChildren(el('p', { className: 'ts-note', text: o.teams ? TEST_SETUP_COPY.introRep : TEST_SETUP_COPY.intro }), ...teamRows(), ...rows, clearAll);
  }
  paint();
  return root;
}
