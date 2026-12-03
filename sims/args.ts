/** `--name value` arguments (and bare `--flag`s) for the sim scripts. */
export function parseArgs(argv: readonly string[]): { opts: Record<string, string>; rest: string[] } {
  const opts: Record<string, string> = {}, rest: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (!a.startsWith('--')) { rest.push(a); continue; }
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) opts[a.slice(2)] = 'true';
    else { opts[a.slice(2)] = next; i++; }
  }
  return { opts, rest };
}
