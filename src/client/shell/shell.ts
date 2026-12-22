/**
 * The app shell: one navigation for the whole game. A bottom bar on a phone (outside a franchise Play · League · Design ·
 * Film; inside one Team · Roster · League · Film · Design: routes.ts), a side rail from tablet width up. It holds
 * callbacks, never screens, so it imports none of them (no cycles): main.ts registers the first bar's places, an open
 * franchise's hub its own.
 *
 * Full-screen tools (the game, the explorer, the depth chart, the team editor, the intro) own the whole screen; the
 * bar hides itself under them by CSS (`body:has(...)`, shell.css), so no screen has to remember to.
 */
import { mount } from '../teams/svg';
import { el } from '../ui';
import { NAV_ICONS } from './icons';
import { routesOf, routeTarget, type HomeRoutes, type Route, type ShellState } from './routes';
import './shell.css';

export type { Route } from './routes';

const state: ShellState = { home: null, franchise: null };
let bar: HTMLElement | null = null;
let current: Route = 'play';

/** The places outside a franchise: always there (main.ts). */
export function setShellHome(home: HomeRoutes): void { state.home = home; }

/**
 * An open franchise's routes (the hub calls this when it opens, with its own closures), or null when none is open.
 * `label` names it in the rail ("HAR").
 */
export function setShellFranchise(f: ShellState['franchise']): void {
  state.franchise = f;
  draw();
}

/** Light the tab for where the user is (screens call this as they open). */
export function markRoute(r: Route): void {
  current = r;
  if (!bar) return;
  for (const b of bar.querySelectorAll<HTMLButtonElement>('.shell-tab')) {
    const on = b.dataset['route'] === r;
    b.classList.toggle('on', on);
    if (on) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  }
}

/** Go to a top-level place (what a tab does). */
export function go(r: Route): void {
  const t = routeTarget(state, r);
  if (!t) return;
  markRoute(r);
  t();
}

function draw(): void {
  if (!bar) return;
  const f = state.franchise;
  bar.replaceChildren(
    el('div', { className: 'shell-brand' }, [el('span', { className: 'shell-mark', text: f?.label ?? 'FG' })]),
    ...routesOf(state).map((r) => {
      const b = el('button', { className: `shell-tab${r.id === current ? ' on' : ''}`, onClick: () => go(r.id) }, [
        el('span', { className: 'shell-icon' }, [mount(NAV_ICONS[r.id])]),
        el('span', { className: 'shell-label', text: r.label }),
      ]);
      b.dataset['route'] = r.id;
      if (r.id === current) b.setAttribute('aria-current', 'page');
      return b;
    }),
  );
}

let chip: HTMLButtonElement | null = null;

/**
 * A small chip above the bar for a job that runs while you use the rest of the app (the league sim, ../league/job.ts):
 * its words and where a tap goes; null takes it away. Hidden by CSS under full-screen tools and where the job's own
 * panel shows (shell.css).
 */
export function setShellChip(c: { text: string; label?: string; onOpen: () => void } | null): void {
  if (!c) { chip?.remove(); chip = null; return; }
  if (!chip) {
    chip = el('button', { className: 'shell-chip' });
    chip.setAttribute('aria-live', 'polite');
    document.body.appendChild(chip);
  }
  const b = chip;
  b.replaceChildren(el('span', { className: 'shell-chip-dot' }), el('span', { className: 'shell-chip-text', text: c.text }), el('span', { className: 'shell-chip-go', text: '▸' }));
  b.setAttribute('aria-label', c.label ?? c.text);
  b.onclick = c.onOpen;
}

/** Put the navigation on the page (once; main.ts). */
export function installShell(): void {
  if (bar) return;
  bar = el('nav', { className: 'shell-nav' });
  bar.setAttribute('aria-label', 'Main');
  document.body.classList.add('shell');
  document.body.appendChild(bar);
  draw();
}
