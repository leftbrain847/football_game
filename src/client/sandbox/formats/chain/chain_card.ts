/**
 * The house-rule builder as a chain of cards, top to bottom: what happens, what it caused (or what else happened),
 * what the rule then does. Between two cards sits one switch, "and" or "that caused"; a pair the engine can't judge
 * keeps "that caused" greyed, and a tap on it says why. DOM only: the chain and its words are `chain.ts` (pure), and
 * the rule itself (`CustomRule`) is changed in place.
 */
import { RULE_GROUPS, conditionSpec, outcomeSpec, outcomeWords, type CustomRule, type RuleCondition, type RuleParam } from '../../../../../engine/src';
import { el } from '../../../ui';
import { OUTCOME_ITEMS, listLabel, openPicker } from '../../picker';
import { canCause, canSwap, capital, chainItems, chainOf, condOf, judged, judgedWords, partWords, pickId, whenOf, whyNotCaused, type Join, type Link } from './chain';

/** This format's class: its part of the tab and every sheet it opens (chain.css). */
export const SCOPE = 'hr-chain';

type NumberParam = Extract<RuleParam, { kind: 'number' }>;
const numberParam = (p: RuleParam | undefined): NumberParam | null => (p?.kind === 'number' ? p : null);

/** − 3 + under a card's words: the number is changed where it is read. */
function stepper(p: NumberParam, value: number, what: string, set: (n: number) => void, key: string): HTMLElement {
  const clamp = (v: number): number => Math.max(p.min, Math.min(p.max, Math.round(v)));
  const f = el('input', { className: 'sb-num ch-num' });
  f.type = 'number'; f.min = String(p.min); f.max = String(p.max); f.step = '1'; f.inputMode = 'numeric'; f.value = String(value);
  f.setAttribute('aria-label', `${what}: ${p.label.toLowerCase()}`);
  const btn = (d: number): HTMLButtonElement => {
    const b = el('button', { className: 'sb-step-btn', text: d < 0 ? '−' : '+', onClick: () => put(Number(f.value) + d) });
    b.type = 'button';
    b.dataset.key = `${key}${d < 0 ? 'less' : 'more'}`;
    b.setAttribute('aria-label', `${d < 0 ? 'Fewer' : 'More'} ${p.label.toLowerCase()}`);
    return b;
  };
  const less = btn(-1), more = btn(1);
  const put = (v: number): void => { const n = clamp(Number.isFinite(v) ? v : p.default); f.value = String(n); less.disabled = n <= p.min; more.disabled = n >= p.max; set(n); };
  less.disabled = value <= p.min; more.disabled = value >= p.max;
  f.addEventListener('change', () => put(f.value === '' ? NaN : Number(f.value)));
  return el('div', { className: 'ch-stepper' }, [less, f, more, el('span', { className: 'ch-unit', text: p.label.toLowerCase() })]);
}

/** The chain of `r`. `changed` runs after every change (the rule is already changed). */
export function chainCard(r: CustomRule, changed: () => void): HTMLElement {
  const root = el('div', { className: 'ch' });
  /** What the join before card `at` has to say (why "that caused" can't be, or that it was let go). */
  let said: { at: number; text: string; swap?: boolean } | null = null;

  const put = (links: Link[], focus: string): void => { r.when = whenOf(links); paint(focus); changed(); };

  function pick(links: Link[], at: number): void {
    const cur = links[at]?.c, key = `card${at}`;
    const result = at > 0, before = result && links[at - 1]!.join !== 'caused' ? links[at - 1]!.c : undefined;
    openPicker({
      scope: SCOPE,
      title: result ? `After “${partWords(links[at - 1]!.c)}”` : 'What has to happen?',
      note: !result ? undefined : before && chainItems(listLabel, RULE_GROUPS).some((x) => judged(before, condOf(x.id))) ? 'What it can have caused is at the top. Everything else joins with “and”.' : `These join with “and”. “That caused” works for ${judgedWords()}.`,
      items: chainItems(listLabel, RULE_GROUPS, before), current: cur ? pickId(cur) : '', tweak: false,
      // A number is set on the card itself; only a position is asked for here.
      param: (id) => { const p = conditionSpec(id)?.param; return p?.kind === 'role' ? p : undefined; }, value: { role: cur?.role },
      pick: (id, v) => {
        const c: RuleCondition = { ...condOf(id), ...(v.role ? { role: v.role } : {}) };
        if (cur && cur.id === c.id && c.id !== 'move' && cur.n !== undefined) c.n = cur.n;
        const next = links.map((l) => ({ ...l })), was = cur ? next[at]!.join : null;
        said = null;
        next[at] = { c, join: was ?? 'and' };
        // A new card that can be a result is one; "and" is a tap away. An old join stays as it was where it still can.
        if (at > 0) {
          const can = canCause(next, at);
          if (was === null && can) next[at]!.join = 'caused';
          else if (was === 'caused' && !can) { next[at]!.join = 'and'; said = { at, text: `Now joined with “and”. ${whyNotCaused(next[at - 1]!.c, c)}` }; }
        }
        if (next[at + 1]?.join === 'caused' && !judged(c, next[at + 1]!.c)) { next[at + 1]!.join = 'and'; said = { at: at + 1, text: `Now joined with “and”. ${whyNotCaused(c, next[at + 1]!.c)}` }; }
        put(next, key);
      },
      onClose: () => focusOn(key),
    });
  }

  function joinRow(links: Link[], at: number): HTMLElement {
    const on = links[at]!.join, can = on === 'caused' || canCause(links, at);
    const opt = (id: Join, text: string): HTMLButtonElement => {
      const b = el('button', { className: `ch-join-opt${on === id ? ' on' : ''}${id === 'caused' && !can ? ' cant' : ''}`, text, onClick: () => {
        const key = `join${at}${id}`;
        if (id === 'caused' && !can) {
          said = canSwap(links, at) ? { at, swap: true, text: `Not in this order: the top card is the cause. Swap them to make it “${partWords(links[at]!.c)} that caused ${partWords(links[at - 1]!.c)}”.` }
            : { at, text: links[at - 1]!.join === 'caused' ? `“${capital(partWords(links[at - 1]!.c))}” is already the result of the card above it, and the game can’t follow it further. Join this one with “and”.` : whyNotCaused(links[at - 1]!.c, links[at]!.c) };
          paint(key);
          return;
        }
        said = null;
        if (on === id) { paint(key); return; }
        put(links.map((l, i) => (i === at ? { ...l, join: id } : l)), key);
      } });
      b.type = 'button';
      b.dataset.key = `join${at}${id}`;
      b.setAttribute('aria-pressed', String(on === id));
      if (id === 'caused' && !can) b.setAttribute('aria-label', 'that caused: not for this pair, tap for why');
      return b;
    };
    const box = el('div', { className: 'ch-join-seg' }, [opt('and', 'and'), opt('caused', 'that caused')]);
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', 'How these two are joined');
    const kids: Node[] = [box];
    if (said?.at === at) {
      const say = el('div', { className: 'ch-say' }, [el('p', { text: said.text })]);
      say.setAttribute('role', 'status');
      if (said.swap) {
        const b = el('button', { className: 'ds-btn secondary ch-swap', text: 'Swap them', onClick: () => {
          const next = links.map((l) => ({ ...l })), c = next[at]!.c;
          next[at]!.c = next[at - 1]!.c; next[at - 1]!.c = c; next[at]!.join = 'caused';
          said = null;
          put(next, `join${at}caused`);
        } });
        b.type = 'button';
        say.appendChild(b);
      }
      kids.push(say);
    }
    return el('div', { className: 'ch-join' }, kids);
  }

  /** A card: its part in the chain, its words (tap to change), its number, and × to take it out. */
  function card(o: { kind: string; kicker: string; words: string; key: string; tap: () => void; remove?: () => void; number?: HTMLElement }): HTMLElement {
    const main = el('button', { className: 'ch-main', onClick: o.tap }, [el('span', { className: 'ch-kicker', text: o.kicker }), el('span', { className: 'ch-words' }, [el('span', { text: o.words }), el('span', { className: 'ch-caret', text: '▾' })])]);
    main.type = 'button';
    main.dataset.key = o.key;
    main.setAttribute('aria-haspopup', 'dialog');
    main.setAttribute('aria-label', `${o.kicker}: ${o.words}. Change`);
    const kids: Node[] = [main];
    if (o.remove) {
      const x = el('button', { className: 'ch-x', text: '×', onClick: o.remove });
      x.type = 'button';
      x.setAttribute('aria-label', `Take out ${o.words}`);
      kids.push(x);
    }
    if (o.number) kids.push(o.number);
    return el('div', { className: `ch-card ${o.kind}` }, kids);
  }

  function paint(focus?: string): void {
    const links = chainOf(r.when), kids: Node[] = [];
    if (!links.length) {
      const b = el('button', { className: 'ch-empty', onClick: () => pick([], 0) }, [el('span', { className: 'ch-kicker', text: 'What happens' }), el('span', { className: 'ch-words', text: 'Pick a play, a move, a spot…' })]);
      b.type = 'button';
      b.dataset.key = 'card0';
      kids.push(b);
    }
    links.forEach((l, i) => {
      if (i) kids.push(joinRow(links, i));
      const cause = links[i + 1]?.join === 'caused', result = i > 0 && l.join === 'caused', p = numberParam(l.c.id === 'move' ? undefined : conditionSpec(l.c.id)?.param);
      kids.push(card({
        kind: result ? 'result' : 'cause', kicker: cause ? 'Cause' : result ? 'Result' : i ? 'Also happens' : 'What happens',
        words: capital(partWords(l.c)), key: `card${i}`, tap: () => pick(links, i),
        remove: () => { said = null; const next = links.filter((_, k) => k !== i).map((x) => ({ ...x })); if (next[i]?.join === 'caused') next[i]!.join = 'and'; put(next, next.length ? `card${Math.max(0, i - 1)}` : 'card0'); },
        ...(p ? { number: stepper(p, Math.round(l.c.n ?? p.default), partWords(l.c), (n) => { l.c.n = n; put(links, ''); }, `num${i}`) } : {}),
      }));
    });
    if (links.length) {
      const first = links.length === 1, can = first && chainItems(listLabel, RULE_GROUPS).some((x) => judged(links[0]!.c, condOf(x.id)));
      const add = el('button', { className: 'ch-add', text: can ? '+ What it caused, or what else happens' : '+ Something else that must happen', onClick: () => pick(links, links.length) });
      add.type = 'button';
      add.dataset.key = `card${links.length}`;
      kids.push(add);
    }
    kids.push(el('div', { className: 'ch-then' }, [el('span', { text: 'then' })]));
    const spec = outcomeSpec(r.then.id), p = numberParam(spec?.param);
    const n = Math.round(r.then.n ?? p?.default ?? 0);
    kids.push(card({
      kind: 'reward', kicker: /Points$/.test(r.then.id) ? 'Reward' : 'What the rule does', key: 'then',
      words: p && r.then.id.endsWith('Points') ? `Points to the ${r.then.id === 'defensePoints' ? 'defense' : 'offense'}` : capital(outcomeWords(r.then)),
      tap: () => openPicker({
        scope: SCOPE, title: 'Then…', items: OUTCOME_ITEMS, current: r.then.id, tweak: false, param: () => undefined, value: {},
        pick: (id) => { const q = numberParam(outcomeSpec(id)?.param), keep = id.endsWith('Points') && r.then.id.endsWith('Points'); r.then = q ? { id, n: keep ? (r.then.n ?? q.default) : id === r.then.id ? n : q.default } : { id }; paint('then'); changed(); },
        onClose: () => focusOn('then'),
      }),
      ...(p ? { number: stepper(p, n, 'Reward', (v) => { r.then = { id: r.then.id, n: v }; if (!r.then.id.endsWith('Points')) paint(''); changed(); }, 'thenNum') } : {}),
    }));
    // The control under the finger stays focused through the redraw (a number's − and + keep their own).
    const held = focus === '' ? (document.activeElement as HTMLElement | null)?.dataset?.key : focus;
    root.replaceChildren(...kids);
    if (held) focusOn(held);
  }
  function focusOn(key: string): void { root.querySelector<HTMLElement>(`[data-key="${key}"]`)?.focus({ preventScroll: true }); }

  paint();
  return root;
}
