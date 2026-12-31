/**
 * The draft room and the card's Move to… (Q6, J 2026-12-11; docs/decisions/move_to_position.md). The room used to
 * register `moveTo: undefined` (and its own franchise) on the shared explore hooks and never put the hub's back, so
 * after the draft room every card's Move to… said "Open a franchise to move players" until the hub was opened again.
 * Now the room borrows the hooks and puts them back on every way out, and its own cards' Move to… lists one of your
 * players as the hub does (a starter drops to 3rd; no depth chart screen), saved at once; in the offseason's room the
 * listing is carried onto the file (`carryRelists`). The real room on a small stand-in DOM (no DOM library in tests).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  carryRelists, changePosition, draftOf, generateFranchise, isRoleSlot, makePick, PACKAGE_IDS, PACKAGES, simToUserPick, startFranchise, teamChart,
  type ChartSlot, type FranchiseState, type PlayerId, type Position,
} from '../../src/franchise';
import { borrowExploreHooks, openDraftRoom } from '../../src/client/franchise/draft';
import { interviewsNow, wasInterviewed } from '../../src/franchise/mind/interviews';
import { draftRoomKeep } from '../../src/client/franchise/season';
import { exploreHooks, registerExploreHooks } from '../../src/client/explore/hooks';

const ME = generateFranchise(41, { year: 2026 }).league.teams[3]!.id;
const PRE = startFranchise(41, 'pre_draft', { year: 2026, userTeamId: ME });
/** A starter of yours at an offense slot of his own position (base package), and that slot. */
function aStarter(s: FranchiseState): { id: PlayerId; slot: ChartSlot; to: Position } {
  const c = teamChart(s, ME).packages.off_base;
  for (const slot of PACKAGES.off_base.slots) {
    const id = c[slot]?.[0];
    if (!id || isRoleSlot(slot) || (c[slot]?.length ?? 0) < 3 || s.players[id]!.position === 'RB') continue;
    return { id, slot, to: 'RB' };
  }
  throw new Error('no starter');
}

// A stand-in DOM, just enough for the room to draw (the same kind as test/client/restore_screens.test.ts).
class FakeNode {
  children: FakeNode[] = [];
  parent: FakeNode | null = null;
  className = ''; id = ''; value = ''; type = ''; title = ''; min = ''; max = ''; placeholder = '';
  checked = false; disabled = false; hidden = false;
  dataset: Record<string, string> = {};
  attrs: Record<string, string> = {};
  style: Record<string, string> & { setProperty: () => void } = { setProperty: () => {} } as never;
  scrollTop = 0; scrollLeft = 0; scrollHeight = 0; clientHeight = 0; scrollWidth = 0; clientWidth = 0;
  private own: string | null = null;
  private on = new Map<string, ((e: unknown) => void)[]>();
  constructor(readonly tagName: string, text: string | null = null) { this.own = text; }
  get textContent(): string { return this.own ?? this.children.map((c) => c.textContent).join(''); }
  set textContent(t: string) { this.own = t; this.children = []; }
  get isConnected(): boolean { let n: FakeNode | null = this; while (n.parent) n = n.parent; return n === doc; }
  get firstElementChild(): FakeNode | null { return this.children[0] ?? null; }
  get firstChild(): FakeNode | null { return this.children[0] ?? null; }
  get lastChild(): FakeNode | null { return this.children[this.children.length - 1] ?? null; }
  get childNodes(): FakeNode[] { return this.children; }
  get parentNode(): FakeNode | null { return this.parent; }
  get parentElement(): FakeNode | null { return this.parent; }
  appendChild(c: FakeNode): FakeNode { c.remove(); c.parent = this; this.children.push(c); return c; }
  append(...cs: (FakeNode | string)[]): void { for (const c of cs) this.appendChild(typeof c === 'string' ? new FakeNode('#text', c) : c); }
  prepend(...cs: FakeNode[]): void { for (const c of cs) c.parent = this; this.children.unshift(...cs); }
  insertBefore(c: FakeNode, ref: FakeNode | null): FakeNode { c.remove(); c.parent = this; const i = ref ? this.children.indexOf(ref) : -1; if (i < 0) this.children.push(c); else this.children.splice(i, 0, c); return c; }
  removeChild(c: FakeNode): FakeNode { c.remove(); return c; }
  remove(): void { if (this.parent) { this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; } }
  replaceChildren(...cs: FakeNode[]): void { for (const c of this.children) c.parent = null; this.own = null; this.children = []; for (const c of cs) this.appendChild(c); }
  setAttribute(k: string, v: string): void { this.attrs[k] = v; }
  getAttribute(k: string): string | null { return this.attrs[k] ?? null; }
  removeAttribute(k: string): void { delete this.attrs[k]; }
  addEventListener(t: string, f: (e: unknown) => void): void { this.on.set(t, [...(this.on.get(t) ?? []), f]); }
  removeEventListener(): void {}
  click(): void { if (this.disabled) return; for (let n: FakeNode | null = this; n; n = n.parent) for (const f of n.on.get('click') ?? []) f({ target: this, stopPropagation: () => {}, preventDefault: () => {} }); }
  focus(): void {}
  blur(): void {}
  closest(): null { return null; }
  getBoundingClientRect(): { top: number; left: number; width: number; height: number; right: number; bottom: number } { return { top: 0, left: 0, width: 0, height: 0, right: 0, bottom: 0 }; }
  scrollIntoView(): void {}
  scrollTo(): void {}
  contains(n: unknown): boolean { return this.all().includes(n as FakeNode); }
  classList = {
    add: (...cs: string[]): void => { for (const c of cs) if (!this.has(c)) this.className = `${this.className} ${c}`.trim(); },
    remove: (...cs: string[]): void => { this.className = this.className.split(' ').filter((x) => !cs.includes(x)).join(' '); },
    toggle: (c: string, on?: boolean): void => { if (on ?? !this.has(c)) this.classList.add(c); else this.classList.remove(c); },
    contains: (c: string): boolean => this.has(c),
  };
  has(c: string): boolean { return this.className.split(' ').includes(c); }
  all(): FakeNode[] { return [this, ...this.children.flatMap((c) => c.all())]; }
  querySelectorAll(sel: string): FakeNode[] {
    const one = (n: FakeNode, s: string): boolean => s.startsWith('.') ? n.has(s.slice(1)) : s.startsWith('#') ? n.id === s.slice(1) : n.tagName === s;
    const list = sel.split(',').map((s) => s.trim());
    return this.all().slice(1).filter((n) => list.some((s) => one(n, s.split(/[ >]/).pop()!.trim())));
  }
  querySelector(sel: string): FakeNode | null { return this.querySelectorAll(sel)[0] ?? null; }
}

const doc = new FakeNode('#document');
const app = new FakeNode('div');
app.id = 'app';
doc.appendChild(app);
const body = new FakeNode('body');
doc.appendChild(body);
let timers: (() => void)[] = [];
/** Run the room's deferred work (its moves wait a tick so the label paints). */
const runTimers = (): void => { for (let k = 0; k < 50 && timers.length; k++) { const now = timers; timers = []; for (const f of now) f(); } };

const g = globalThis as Record<string, unknown>;
const had = { document: g['document'], window: g['window'], requestAnimationFrame: g['requestAnimationFrame'], DOMParser: g['DOMParser'], ResizeObserver: g['ResizeObserver'], HTMLElement: g['HTMLElement'], Element: g['Element'] };
beforeAll(() => {
  g['document'] = Object.assign(doc, {
    createElement: (t: string) => new FakeNode(t), createElementNS: (_ns: string, t: string) => new FakeNode(t), createTextNode: (t: string) => new FakeNode('#text', t),
    getElementById: (id: string) => doc.all().find((n) => n.id === id) ?? null,
    addEventListener: () => {}, removeEventListener: () => {},
    body, documentElement: { scrollHeight: 0, style: {} }, activeElement: body,
  });
  g['window'] = {
    scrollY: 0, innerHeight: 844, innerWidth: 390, scrollTo: () => {}, addEventListener: () => {}, removeEventListener: () => {},
    setTimeout: (f: () => void) => timers.push(f), clearTimeout: () => {}, localStorage: undefined, matchMedia: () => ({ matches: false, addEventListener: () => {} }),
    requestAnimationFrame: () => 0, cancelAnimationFrame: () => {},
  };
  g['requestAnimationFrame'] = (): number => 0;
  g['HTMLElement'] = FakeNode;
  g['Element'] = FakeNode;
  g['ResizeObserver'] = class { observe(): void {} unobserve(): void {} disconnect(): void {} };
  g['DOMParser'] = class { parseFromString(): unknown { return { body: { firstElementChild: { namespaceURI: 'svg' } } }; } };
});
afterAll(() => { for (const [k, v] of Object.entries(had)) g[k] = v; });

/** The hooks a hub registers (src/client/franchise/hub.ts), as markers. */
function hubHooks(state: FranchiseState): { moveTo: () => void; tradeFor: () => void; franchise: () => FranchiseState } {
  const h = { moveTo: () => {}, tradeFor: () => {}, franchise: () => state };
  registerExploreHooks(h);
  return h;
}

describe('the draft room and Move to…', () => {
  it('borrowing the hooks puts back exactly what they replaced', () => {
    const hub = hubHooks(PRE), follow = { is: () => false, toggle: () => {} };
    registerExploreHooks({ follow });
    const room = (): void => {};
    const restore = borrowExploreHooks({ franchise: () => PRE, tradeFor: undefined, moveTo: room });
    expect(exploreHooks().moveTo).toBe(room);
    expect(exploreHooks().tradeFor).toBeUndefined();
    restore();
    expect(exploreHooks().moveTo).toBe(hub.moveTo);
    expect(exploreHooks().tradeFor).toBe(hub.tradeFor);
    expect(exploreHooks().franchise).toBe(hub.franchise);
    expect(exploreHooks().follow).toBe(follow);
  });

  it('a restore works once: a late way out of a room already left keeps the next room’s hooks', () => {
    hubHooks(PRE);
    const a = (): void => {}, b = (): void => {};
    const leaveA = borrowExploreHooks({ moveTo: a });
    leaveA();
    borrowExploreHooks({ moveTo: b });
    leaveA();
    expect(exploreHooks().moveTo).toBe(b);
  });

  it('leaving the room by Back gives the hub its Move to… and Trade for him back (the bug)', () => {
    const hub = hubHooks(PRE);
    let left = 0;
    openDraftRoom(PRE, { save: async () => {}, onLeave: () => { left++; }, onDone: () => {} });
    expect(exploreHooks().moveTo).not.toBe(hub.moveTo);
    expect(exploreHooks().tradeFor).toBeUndefined();
    const back = app.querySelectorAll('button').find((b) => b.textContent === '‹')!;
    back.click();
    expect(left).toBe(1);
    expect(exploreHooks().moveTo).toBe(hub.moveTo);
    expect(exploreHooks().tradeFor).toBe(hub.tradeFor);
    expect(exploreHooks().franchise).toBe(hub.franchise);
  });

  it('…and so does finishing the draft (onDone and the offseason’s complete)', async () => {
    for (const how of ['done', 'complete'] as const) {
      const hub = hubHooks(PRE);
      let ended = 0;
      openDraftRoom(PRE, { save: async () => {}, onLeave: () => {}, onDone: () => { ended++; }, ...(how === 'complete' ? { complete: () => { ended++; } } : {}) });
      app.querySelectorAll('button').find((b) => b.textContent === 'To end')!.click();
      runTimers();
      for (let k = 0; k < 5; k++) await Promise.resolve();
      expect(ended).toBe(1);
      expect(exploreHooks().moveTo).toBe(hub.moveTo);
    }
  });

  it('…and so does the report (What’s working)', () => {
    const hub = hubHooks(PRE);
    let reported = 0;
    openDraftRoom(PRE, { save: async () => {}, onLeave: () => {}, onDone: () => {}, report: () => { reported++; } });
    expect(exploreHooks().moveTo).not.toBe(hub.moveTo);
    app.querySelectorAll('button').find((b) => b.textContent === 'What’s working')!.click();
    expect(reported).toBe(1);
    expect(exploreHooks().moveTo).toBe(hub.moveTo);
    expect(exploreHooks().franchise).toBe(hub.franchise);
  });

  it('tapping a position chip on his card (My team → card → Move to…) lists him there and opens his card again', async () => {
    hubHooks(PRE);
    const saved: FranchiseState[] = [];
    openDraftRoom(PRE, { save: async (s) => { saved.push(s); }, onLeave: () => {}, onDone: () => {} });
    const { id, slot, to } = aStarter(PRE), p = PRE.players[id]!;
    const before = teamChart(PRE, ME).packages.off_base[slot]!;
    app.querySelectorAll('button').find((b) => b.textContent === 'My team')!.click();
    app.querySelectorAll('.dr-tm-p').find((b) => b.textContent.includes(`${p.firstName[0]}. ${p.lastName}`))!.click();
    const card = (): FakeNode => app.querySelectorAll('.xc-sheet').at(-1)!;
    card().querySelectorAll('button').find((b) => b.textContent === 'Move to…')!.click();
    // The note says what will happen before the pick.
    expect(card().querySelector('.xc-movenote')!.textContent).toContain('drops him to 3rd');
    card().querySelectorAll('button').find((b) => b.getAttribute('aria-label') === 'List him at Running back')!.click();
    await Promise.resolve();
    expect(saved).toHaveLength(1);
    expect(saved[0]!.players[id]!.position).toBe(to);
    expect(teamChart(saved[0]!, ME).packages.off_base[slot]!.slice(0, 3)).toEqual([before[1], before[2], id]);
    // His card is open again, on the new listing.
    expect(card().querySelector('.xc-sub')!.textContent).toMatch(/^Running back/);
  });

  it('a move tapped while a sim runs waits for it and is saved with its result', async () => {
    hubHooks(PRE);
    const saved: FranchiseState[] = [];
    openDraftRoom(PRE, { save: async (s) => { saved.push(s); }, onLeave: () => {}, onDone: () => {} });
    const { id, to } = aStarter(PRE);
    app.querySelectorAll('button').find((b) => b.textContent === 'Round')!.click();
    exploreHooks().moveTo!(PRE.players[id]!, to);
    expect(app.querySelector('.dr-status')!.textContent).toContain(`moves to ${to} once this finishes`);
    expect(saved).toHaveLength(0);
    runTimers();
    await Promise.resolve();
    expect(saved).toHaveLength(1);
    expect(saved[0]!.players[id]!.position).toBe(to);
    expect(draftOf(saved[0]!)!.picks.length).toBeGreaterThan(0);
  });

  it('in the room, Move to… lists one of your players there and saves it; a starter drops to 3rd, no chart screen', async () => {
    hubHooks(PRE);
    const saved: FranchiseState[] = [];
    openDraftRoom(PRE, { save: async (s) => { saved.push(s); }, onLeave: () => {}, onDone: () => {} });
    const { id, slot, to } = aStarter(PRE);
    const before = teamChart(PRE, ME).packages.off_base[slot]!;
    const screen = app.firstElementChild;
    exploreHooks().moveTo!(PRE.players[id]!, to);
    await Promise.resolve();
    expect(saved).toHaveLength(1);
    const s = saved[0]!;
    expect(s.players[id]!.position).toBe(to);
    expect(s).toEqual(changePosition(PRE, id, to));
    expect(teamChart(s, ME).packages.off_base[slot]!.slice(0, 3)).toEqual([before[1], before[2], id]);
    // The room stays (no depth chart screen) and its draft is untouched.
    expect(app.firstElementChild).toBe(screen);
    expect(draftOf(s)).toEqual(draftOf(PRE));
  });
});

describe('the offseason room’s keep (season.ts draftRoomKeep)', () => {
  const { id, to } = aStarter(PRE);
  const home = PRE.players[id]!.position;

  it('moved and moved back before the first save is stored: the file ends where the room is', async () => {
    let file = PRE;
    const pending: (() => void)[] = [];
    // The hub's save: the file changes at once, the store resolves later.
    const keep = draftRoomKeep(PRE, 2026, { state: () => file, save: (next) => { file = next; return new Promise<void>((r) => pending.push(r)); } });
    const moved = changePosition(PRE, id, to);
    const k1 = keep(moved, false);
    expect(file.players[id]!.position).toBe(to);
    const k2 = keep(changePosition(moved, id, home), false);
    expect(file.players[id]!.position).toBe(home);
    for (const r of pending) r();
    await Promise.all([k1, k2]);
    expect(file.players[id]!.position).toBe(home);
  });

  it('a save that fails is tried again with the next keep', async () => {
    let file = PRE, fail = true;
    const keep = draftRoomKeep(PRE, 2026, { state: () => file, save: async (next) => { if (fail) throw new Error('simming'); file = next; } });
    const moved = changePosition(PRE, id, to);
    await expect(keep(moved, false)).rejects.toThrow('simming');
    expect(file.players[id]!.position).toBe(home);
    fail = false;
    await keep(moved, false);
    expect(file.players[id]!.position).toBe(to);
  });
});

describe('carryRelists: the offseason room’s listings onto the file', () => {
  const { id, to } = aStarter(PRE);
  const moved = changePosition(PRE, id, to);

  it('a listing changed in the room is done again on the file (with its depth drop)', () => {
    const file = { ...PRE, extra: { ...PRE.extra, other: 1 } };
    const out = carryRelists(PRE, moved, file);
    expect(out.players[id]!.position).toBe(to);
    expect(teamChart(out, ME)).toEqual(teamChart(moved, ME));
    expect(out.extra?.['other']).toBe(1);
  });

  it('listed back in the room: listed back on the file', () => {
    const back = changePosition(moved, id, PRE.players[id]!.position);
    const out = carryRelists(moved, back, moved);
    expect(out.players[id]!.position).toBe(PRE.players[id]!.position);
    expect(out.players[id]!.trainedAt).toBeUndefined();
  });

  it('picks and sims change nobody’s listing; players the file doesn’t have are left out', () => {
    expect(carryRelists(PRE, simToUserPick(PRE), PRE)).toBe(PRE);
    const prospect = draftOf(PRE)!.pool[0]!;
    const room = changePosition(PRE, prospect, PRE.players[prospect]!.position === 'RB' ? 'TE' : 'RB');
    const { [prospect]: _gone, ...rest } = PRE.players;
    const file = { ...PRE, players: rest };
    expect(carryRelists(PRE, room, file)).toBe(file);
  });

  it('no starter is lost: every package still has a starter at every slot it had', () => {
    for (const p of PACKAGE_IDS) for (const sl of PACKAGES[p].slots) {
      if (teamChart(PRE, ME).packages[p][sl]?.[0]) expect(teamChart(moved, ME).packages[p][sl]?.[0]).toBeDefined();
    }
  });
});

describe('interviews in the room (docs/decisions/who_he_is.md)', () => {
  const button = (within: FakeNode, text: RegExp): FakeNode | undefined => within.all().find((n) => n.tagName === 'button' && text.test(n.textContent));
  const sheets = (): FakeNode[] => app.all().filter((n) => n.has('xs'));
  const top = (): FakeNode => sheets().at(-1)!;
  const head = (): string => app.all().find((n) => n.has('dr-talkbtn'))!.textContent;
  let saved: FranchiseState;
  const enter = (s: FranchiseState): void => { saved = s; timers = []; openDraftRoom(s, { save: async (x) => { saved = x; }, onLeave: () => {}, onDone: () => {} }); };
  const openMan = (): void => app.all().find((n) => n.has('dr-sel-txt'))!.click();

  it('one tap on his card spends one, saves it, and his card says what he told you; the sheet lists him', () => {
    enter(simToUserPick(PRE));
    expect(head()).toBe('10 interviews left');
    openMan();
    expect(top().textContent).toMatch(/top conference|mid conference|small conference|lower division/);
    expect(top().textContent).toContain('Only a first look, from before the draft.');
    button(top(), /^Interview \(10 left\)$/)!.click();
    expect(head()).toBe('9 interviews left');
    const [id] = interviewsNow(saved)!.held;
    expect(wasInterviewed(saved, id!)).toBe(true);
    expect(top().textContent).toContain('A first look and your interview before the draft.');
    expect(top().textContent).toMatch(/GrowthProbably /);
    expect(button(top(), /^Interviewed ✓$/)!.disabled).toBe(true);
    button(top(), /^✕$/)!.click();
    button(app, /^9 interviews left$/)!.click();
    expect(top().textContent).toContain(saved.players[id!]!.lastName);
    expect(top().textContent).toContain('Probably ');
  });

  it('a card left under another one still says what its own interview told you', () => {
    enter(simToUserPick(PRE));
    openMan();
    top().all().find((n) => n.has('xc-like-row'))!.click();
    expect(sheets()).toHaveLength(2);
    button(top(), /^✕$/)!.click();
    expect(sheets()).toHaveLength(1);
    button(top(), /^Interview \(10 left\)$/)!.click();
    expect(top().textContent).toContain('A first look and your interview before the draft.');
    expect(button(top(), /^Interviewed ✓$/)).toBeDefined();
  });

  it('says so when none are left, and a full draft has none', () => {
    const at = simToUserPick(PRE), d = draftOf(at)!, taken = new Set(d.picks.map((p) => p.playerId));
    enter({ ...at, extra: { ...at.extra, interviews: { [d.year]: d.pool.filter((id) => !taken.has(id)).slice(-10) } } });
    expect(head()).toBe('0 interviews left');
    openMan();
    expect(button(top(), /^No interviews left$/)!.disabled).toBe(true);
    enter(simToUserPick(startFranchise(41, 'full_draft', { year: 2026, userTeamId: ME })));
    expect(app.all().find((n) => n.has('dr-talkbtn'))!.hidden).toBe(true);
    openMan();
    expect(button(top(), /interview/i)).toBeUndefined();
  });

  it('once the last pick is in, a card still open can’t put the unfinished draft back over the finished one', () => {
    // The user's own pick is the last of the draft; the finished draft's save has not come back yet.
    const at = simToUserPick(PRE), d = draftOf(at)!;
    const last = { ...at, extra: { ...at.extra, draft: { ...d, order: d.order.slice(0, d.picks.length + 1) } } } as FranchiseState;
    const saves: FranchiseState[] = [];
    timers = [];
    openDraftRoom(last, { save: (x) => { saves.push(x); return new Promise(() => {}); }, onLeave: () => {}, onDone: () => {} });
    openMan();
    // The buttons of the next man, who stays undrafted; then back to the one you take.
    button(top(), /^›$/)!.click();
    const talk = button(top(), /^Interview \(10 left\)$/)!, watch = button(top(), /Watch$/)!;
    button(top(), /^‹$/)!.click();
    button(top(), /^Draft /)!.click();
    runTimers();
    expect(saves).toHaveLength(1);
    expect(draftOf(saves[0]!)).toBeNull();
    talk.click();
    watch.click();
    expect(saves).toHaveLength(1);
  });

  const facts = (): string => top().all().find((n) => n.has('xc-facts'))!.textContent;
  const abbrOf = (s: FranchiseState, id: string): string => s.league.teams.find((t) => t.id === id)!.abbreviation;

  it('a prospect is in the draft, not a free agent who went undrafted; once taken, his card says who drafted him', () => {
    enter(simToUserPick(PRE));
    openMan();
    expect(top().textContent).toContain(' · In the draft · #');
    expect(top().textContent).not.toMatch(/UDFA| · FA/);
    expect(facts()).not.toContain('Rd');
    button(top(), /^Draft /)!.click();
    runTimers();
    expect(draftOf(saved)!.picks.at(-1)!.teamId).toBe(ME);
    expect(top().textContent).toContain(` · Drafted by ${abbrOf(PRE, ME)} · #`);
    // As before: a man drafted in the room can't be moved from it.
    expect(button(top(), /^Move to/)!.disabled).toBe(true);
  });

  it('moving one of your men keeps who drafted whom on the other cards', () => {
    enter(simToUserPick(PRE));
    openMan();
    button(top(), /^Draft /)!.click();
    runTimers();
    const taken = draftOf(saved)!.picks.at(-1)!.playerId;
    exploreHooks().moveTo!(PRE.players[aStarter(PRE).id]!, 'RB');
    while (sheets().length) button(top(), /^✕$/)!.click();
    button(app, /^My team$/)!.click();
    top().all().filter((n) => n.textContent.includes(`${PRE.players[taken]!.lastName}Drafted`)).at(-1)!.click();
    expect(top().textContent).toContain(`Drafted by ${abbrOf(PRE, ME)}`);
  });

  it('a full draft: a veteran keeps his own round, and one never drafted is still UDFA', () => {
    const full = simToUserPick(startFranchise(41, 'full_draft', { year: 2026, userTeamId: ME }));
    enter(full);
    openMan();
    const name = top().textContent, man = draftOf(full)!.pool.map((id) => full.players[id]!).find((p) => name.startsWith(`${p.firstName} ${p.lastName}`))!;
    const round = man.draft ? `Rd${man.draft.round}` : 'RdUDFA';
    expect(facts()).toContain(round);
    button(top(), /^Draft /)!.click();
    runTimers();
    expect(top().textContent).toContain(`Drafted by ${abbrOf(full, ME)}`);
    expect(facts()).toContain(round);
    // One with a round on his record, drafted by you before the room opened.
    const old = draftOf(full)!.pool.map((id) => full.players[id]!).find((p) => (p.draft?.round ?? 0) >= 5 && !draftOf(full)!.picks.some((x) => x.playerId === p.id))!;
    enter(makePick(full, old.id));
    button(app, /^My team$/)!.click();
    top().all().filter((n) => n.textContent.includes(`${old.lastName}Drafted`)).at(-1)!.click();
    expect(top().textContent).toContain(`Drafted by ${abbrOf(full, ME)}`);
    expect(facts()).toContain(`Rd${old.draft!.round}`);
  });
});
