/**
 * Design: plays, defenses, teams and rules, with or without a franchise (docs/decisions/reorg_2026_12_22.md). Without
 * one, plays and defenses are the device library's, judged by the quick games' rules; with one, they're that league's.
 * Teams are the device's in both. The header always says whose. DOM only: the logic is library.ts, copy.ts and
 * quick_rules.ts, the editors are src/client/designer.
 */
import type { FranchiseState } from '../../franchise';
import { generateLeague, type TeamSpec } from '../../teams';
import { editDefense, defenseSection } from '../designer/defense_designer';
import { openPlayEditor, playsSection, type DesignerOptions } from '../designer/designer';
import { deviceDefenseHost, devicePlayHost, franchiseDefenseHost, franchisePlayHost } from '../designer/host';
import { teamButton } from '../game/pick';
import { appBar, page, tabs, toast } from '../kit';
import { returnTo } from '../nav/keep';
import { labCard } from '../lab/anytime';
import { openSandbox, type SandboxTab } from '../sandbox';
import { exhibitionLayer } from '../sandbox/store';
import { markRoute } from '../shell/shell';
import { EDITOR, openEditor } from '../teams/editor';
import { loadTeams, type KeyValue } from '../teams/store';
import { el, render } from '../ui';
import { QUICK_OWNER, quickRulesSummary } from './quick_rules';
import '../designer/designer.css';
import './design.css';

export type DesignSection = 'plays' | 'defenses' | 'teams' | 'rules';

export const DESIGN_WORDS = {
  title: 'Design',
  sections: [{ id: 'plays', label: 'Plays' }, { id: 'defenses', label: 'Defenses' }, { id: 'teams', label: 'Teams' }, { id: 'rules', label: 'Rules' }] as const,
  owner: (name: string | null): string => (name === null ? 'Plays and rules for quick games, on this device' : `Plays, defenses and rules of ${name}. Teams are saved on this device.`),
  busy: 'The league is simming: stop it on Team to change its designs.',
  back: 'Back to Design',
  standard: 'The standard rules. Nothing changed.',
  bent: 'Quick games and mini games ask before using these:',
  openRules: 'Change the rules',
  leagueRules: (name: string): string => `${name} plays by its own rules: the rulebook, house rules, physics, bodies and coaches.`,
  openLeagueRules: 'Open the league’s rules',
  create: 'Create a team',
  copy: 'Copy a league team',
  noTeams: 'Teams you create or copy show up here.',
};

export interface DesignHomeOptions {
  onBack?: () => void;
  backLabel?: string;
  /** The section to open on (default Plays). */
  section?: DesignSection;
  franchise?: {
    name: string;
    state: () => FranchiseState;
    save: (next: FranchiseState) => void | Promise<void>;
    /** A league sim is running: its designs can't change under it. */
    busy: () => boolean;
    openPlay?: DesignerOptions['openPlay'];
    onRules: (tab?: SandboxTab) => void;
  };
}

const storage = (): KeyValue | null => { try { return window.localStorage; } catch { return null; } };

export function openDesignHome(o: DesignHomeOptions = {}): void {
  const fr = o.franchise;
  let section: DesignSection = o.section ?? 'plays';
  const plays = fr ? franchisePlayHost(fr) : devicePlayHost(storage());
  const defenses = fr ? franchiseDefenseHost(fr) : deviceDefenseHost(storage());
  /** Not while the league sims. */
  const free = (): boolean => {
    if (!fr?.busy()) return true;
    toast(DESIGN_WORDS.busy, 'bad');
    return false;
  };

  function draw(): void {
    markRoute('design');
    const name = fr ? fr.name : null;
    const body = section === 'plays'
      ? playsSection(plays, (d) => { if (free()) openPlayEditor(plays, d, returnTo(draw), DESIGN_WORDS.back); }, draw)
      : section === 'defenses' ? defenseSection(defenses, (d) => { if (free()) editDefense(defenses, d, returnTo(draw), DESIGN_WORDS.back); }, draw)
        : section === 'teams' ? teamsSection() : rulesSection();
    render(page(appBar({ kicker: name ?? QUICK_OWNER, title: DESIGN_WORDS.title, ...(o.onBack ? { back: { label: o.backLabel ?? 'Back', onClick: o.onBack } } : {}) }), [
      el('p', { className: 'dh-owner', text: DESIGN_WORDS.owner(name) }),
      tabs(DESIGN_WORDS.sections, section, (s) => { section = s; draw(); window.scrollTo(0, 0); }),
      ...body,
    ], 'dz dh'));
  }

  /** The team editor over an empty page; closing it lands back on Design's teams. */
  function editTeam(back: () => void, team?: TeamSpec, saved = false): void {
    render(el('main', { className: 'menu' }));
    openEditor({ ...(team ? { team } : {}), saved, storage: storage(), onClose: back });
  }

  function teamsSection(): HTMLElement[] {
    const mine = loadTeams(storage());
    return [
      el('div', { className: 'dz-new' }, [
        el('button', { text: DESIGN_WORDS.create, onClick: () => editTeam(returnTo(draw)) }),
        el('button', { className: 'ghost', text: DESIGN_WORDS.copy, onClick: () => leagueTeams(returnTo(draw)) }),
      ]),
      mine.length
        ? el('div', { className: 'team-list dh-teams' }, mine.map((t) => teamButton(t, `dh-${t.id}`, () => editTeam(returnTo(draw), t, true))))
        : el('p', { className: 'muted', text: DESIGN_WORDS.noTeams }),
    ];
  }

  /** The made-up league's teams: tap one to make your own copy. */
  function leagueTeams(back: () => void): void {
    const L = generateLeague(EDITOR.leagueSeed);
    const parts: HTMLElement[] = [el('p', { className: 'dh-owner', text: `${L.name}. Tap a team to make your own copy of it.` })];
    for (const c of L.conferences) {
      parts.push(el('h2', { text: c.name }));
      for (const d of c.divisions) {
        parts.push(el('h3', { text: d.name }));
        parts.push(el('div', { className: 'team-list dh-teams' }, d.teams.map((id) => {
          const t = L.teams.find((x) => x.id === id)!;
          return teamButton(t, `dhl-${t.id}`, () => editTeam(back, t));
        })));
      }
    }
    render(page(appBar({ kicker: DESIGN_WORDS.title, title: DESIGN_WORDS.copy, back: { label: DESIGN_WORDS.back, onClick: back } }), parts, 'dh'));
    window.scrollTo(0, 0);
  }

  function rulesSection(): HTMLElement[] {
    if (fr) {
      return [
        el('p', { className: 'ui-note', text: DESIGN_WORDS.leagueRules(fr.name) }),
        el('div', { className: 'dz-actions' }, [el('button', { text: DESIGN_WORDS.openLeagueRules, onClick: () => fr.onRules() })]),
        labCard({ from: () => ({ state: fr.state() }), league: true, redraw: () => { section = 'rules'; draw(); } }),
      ];
    }
    const rules = quickRulesSummary(storage());
    return [
      el('p', { className: 'ui-note', text: rules.bent ? DESIGN_WORDS.bent : DESIGN_WORDS.standard }),
      ...(rules.bent ? [el('ul', { className: 'dh-rules' }, rules.lines.map((t) => el('li', { text: t })))] : []),
      el('div', { className: 'dz-actions' }, [el('button', { text: DESIGN_WORDS.openRules, onClick: () => openSandbox({ onBack: returnTo(draw), backLabel: DESIGN_WORDS.back, route: 'design' }) })]),
      labCard({ from: () => ({ layer: exhibitionLayer(storage()) }), league: false, redraw: () => { section = 'rules'; draw(); } }),
    ];
  }

  draw();
  window.scrollTo(0, 0);
}
