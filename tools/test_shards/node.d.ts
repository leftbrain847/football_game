// The Node members affected.ts uses, added to the ones declared in sims/node.d.ts and test/setup/node_builtins.d.ts
// (there is no @types/node here; see the latter for why).
declare module 'node:child_process' { export function execFileSync(command: string, args: string[], options: { encoding: 'utf8' }): string }
declare module 'node:fs' { export function statSync(path: string): { isFile(): boolean } }
declare module 'node:path' {
  export function dirname(path: string): string;
  export const posix: { join(...parts: string[]): string; normalize(path: string): string };
}
