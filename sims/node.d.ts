// The few Node built-ins the sim scripts use (the repo has no @types/node: the app itself never runs on Node).
declare module 'node:fs' {
  export function readFileSync(path: string, encoding: 'utf8'): string;
  export function writeFileSync(path: string, data: string): void;
  export function appendFileSync(path: string, data: string): void;
  export function existsSync(path: string): boolean;
  export function mkdirSync(path: string, o?: { recursive?: boolean }): void;
  export function renameSync(from: string, to: string): void;
}
declare module 'node:path' {
  export function join(...parts: string[]): string;
}
