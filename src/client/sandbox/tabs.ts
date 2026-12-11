/**
 * The rules screen's tabs (src/client/sandbox/index.ts), pure so tests can hold every entry to the same editors. In a
 * league, League setup included, it is one rules screen: the commissioner's rulebook first, then presets, players
 * (bodies), house rules, physics and coaches. Outside a league (exhibition games) it is the plain Sandbox.
 */
export type SandboxTab = 'rulebook' | 'presets' | 'players' | 'rules' | 'physics' | 'coaches';

export interface TabSpec { id: SandboxTab; label: string }

export function sandboxTabs(league: boolean): TabSpec[] {
  return [
    ...(league ? [{ id: 'rulebook' as const, label: 'Rulebook' }] : []),
    { id: 'presets', label: 'Presets' },
    ...(league ? [{ id: 'players' as const, label: 'Players' }] : []),
    { id: 'rules', label: 'House rules' },
    { id: 'physics', label: 'Physics' },
    ...(league ? [{ id: 'coaches' as const, label: 'Coaches' }] : []),
  ];
}
