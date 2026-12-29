/** How the test files are dealt to CI's runners (`vitest --shard=i/n`). Pure, so every runner works out the same deal. */

/** What a file with no measured time counts as (s): most take under 5. */
export const UNMEASURED_SECONDS = 1.5;

export const secondsOf = (file: string, seconds: Readonly<Record<string, number>>): number => seconds[file] ?? UNMEASURED_SECONDS;

const byName = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Longest first; the name settles a tie, so the order the files were found in never matters. */
export const longestFirst = (files: readonly string[], seconds: Readonly<Record<string, number>>): string[] =>
  [...files].sort((a, b) => secondsOf(b, seconds) - secondsOf(a, seconds) || byName(a, b));

/** Every file to exactly one of `count` runners: longest first, each to the runner with the least so far. */
export function deal(files: readonly string[], count: number, seconds: Readonly<Record<string, number>>): string[][] {
  const runners = Array.from({ length: count }, () => ({ files: [] as string[], total: 0 }));
  for (const f of longestFirst(files, seconds)) {
    const least = runners.reduce((a, b) => (b.total < a.total ? b : a));
    least.files.push(f);
    least.total += secondsOf(f, seconds);
  }
  return runners.map((r) => r.files);
}
