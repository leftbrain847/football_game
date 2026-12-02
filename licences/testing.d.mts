// Types for licences/testing.mjs.
export function fixtureRoot(): { root: string; add(name: string, pkg?: Record<string, unknown>, files?: Record<string, string>): string; remove(): void };
export function filesContaining(root: string, dir: string, needle: string): string[];
export function joinPath(...parts: string[]): string;
