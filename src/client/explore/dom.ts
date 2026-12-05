/** Small DOM pieces the explorer shares: spacers, bottom sheets, chips and labelled inputs. Text only, no inline styles. */
import { h, mount } from '../teams/svg';
import { el } from '../ui';

/** An empty block whose height is an attribute (not a style): the virtual table's top and bottom padding. */
export function spacer(): SVGElement {
  const s = mount(h('svg', { width: 1, height: 0, class: 'xg-spacer' }));
  s.setAttribute('aria-hidden', 'true');
  return s;
}

export interface Sheet { root: HTMLElement; body: HTMLElement; close: () => void; setTitle: (title: string) => void }

/** A bottom sheet over the screen: title, a close button, a scrolling body. Escape and the backdrop close it. */
export function openSheet(host: HTMLElement, title: string, onClose?: () => void): Sheet {
  const body = el('div', { className: 'xs-body' });
  const heading = el('h2', { text: title });
  const panel = el('div', { className: 'xs-panel' }, [
    el('div', { className: 'xs-top' }, [heading, el('button', { className: 'x-ib', text: '✕', onClick: () => close() })]),
    body,
  ]);
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', title);
  const root = el('div', { className: 'xs' }, [panel]);
  root.addEventListener('click', (e) => { if (e.target === root) close(); });
  const key = (e: KeyboardEvent): void => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', key);
  let open = true;
  function close(): void {
    if (!open) return;
    open = false;
    document.removeEventListener('keydown', key);
    root.remove();
    onClose?.();
  }
  host.appendChild(root);
  const setTitle = (t: string): void => { heading.textContent = t; panel.setAttribute('aria-label', t); };
  return { root, body, close, setTitle };
}

/** A pill button that can be on or off. */
export function chip(text: string, on: boolean, onClick: () => void, extra = ''): HTMLButtonElement {
  const b = el('button', { className: `x-chip${on ? ' on' : ''}${extra ? ` ${extra}` : ''}`, text, onClick });
  b.setAttribute('aria-pressed', String(on));
  return b;
}

/** A labelled input. */
export function field(label: string, input: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement): HTMLLabelElement {
  return el('label', { className: 'x-field' }, [el('span', { text: label }), input]);
}

export function input(type: string, value: string, placeholder = ''): HTMLInputElement {
  const i = el('input');
  i.type = type;
  i.value = value;
  if (placeholder) i.placeholder = placeholder;
  return i;
}

/** Append children (Element.append's type is shadowed by the Workers types in this project). */
export function add(parent: Node, ...children: Node[]): void { for (const c of children) parent.appendChild(c); }
