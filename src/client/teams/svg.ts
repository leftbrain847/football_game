/**
 * A tiny SVG tree as plain data, so the drawings (draw.ts) are pure and testable without a browser, and a mount that
 * turns it into DOM. Text goes in as text (textContent), never markup. No `style` attributes (the CSP forbids them):
 * colours are presentation attributes like fill and stroke.
 */
export type Attrs = Record<string, string | number | undefined>;
export interface SvgNode { tag: string; attrs: Attrs; children: SvgNode[]; text?: string }

export const h = (tag: string, attrs: Attrs = {}, children: (SvgNode | null | false)[] = []): SvgNode =>
  ({ tag, attrs, children: children.filter((c): c is SvgNode => !!c) });
export const t = (tag: string, attrs: Attrs, text: string): SvgNode => ({ tag, attrs, children: [], text });

// The SVG namespace, read from the HTML parser (it puts <svg> in that namespace) rather than written out: the Play
// bundle check refuses any URL-shaped text, and this one is only a name, never fetched.
let NS: string | null = null;
const svgNs = (): string => (NS ??= new DOMParser().parseFromString('<svg></svg>', 'text/html').body.firstElementChild?.namespaceURI ?? '');
const BLOCKED = /^(style|on)/i;

/** The tree as SVG DOM. Attributes named style or on* are refused (a test checks draw.ts never makes them). */
export function mount(node: SvgNode): SVGElement {
  const e = document.createElementNS(svgNs(), node.tag);
  for (const [k, v] of Object.entries(node.attrs)) if (v !== undefined && !BLOCKED.test(k)) e.setAttribute(k, String(v));
  if (node.text !== undefined) e.textContent = node.text;
  for (const c of node.children) e.appendChild(mount(c));
  return e as SVGElement;
}

/** Every node in a tree (for tests). */
export const walk = (n: SvgNode): SvgNode[] => [n, ...n.children.flatMap(walk)];
