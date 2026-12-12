/** Tiny DOM helpers. No innerHTML anywhere: all text goes in as text, so nothing a player types can run as code. */
import { endScreenRestore } from './nav/keep';

export interface ElOptions {
  text?: string;
  className?: string;
  onClick?: () => void;
}

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, opts: ElOptions = {}, children: Node[] = []): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (opts.text !== undefined) node.textContent = opts.text;
  if (opts.className) node.className = opts.className;
  if (opts.onClick) node.addEventListener('click', opts.onClick);
  for (const c of children) node.appendChild(c);
  return node;
}

/** Draw a screen on `#app`. The screen it replaces is left: a scroll restore still running for it ends (nav/keep.ts). */
export function render(root: Node): void {
  endScreenRestore();
  const app = document.getElementById('app');
  if (app) app.replaceChildren(root);
}
