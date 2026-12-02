/**
 * The third-party notices shown on the Licences screen. The build (licences/notices.mjs) replaces this placeholder
 * with the text of THIRD_PARTY_NOTICES.txt for that bundle, so the single-file demo page carries it too. In dev and
 * tests it stays the placeholder. Keep this string written exactly once in the client.
 */
export const NOTICES_TEXT: string = '@@THIRD_PARTY_NOTICES@@';

/** False until the build has put the notices in (the placeholder starts with "@@"; notices never do). */
export const noticesBuilt = (text: string): boolean => !text.startsWith('@@');

/**
 * For a narrow screen: join the hard-wrapped lines of each paragraph so the text wraps to the screen instead of in
 * ragged halves. Words and line order are unchanged; blank lines, `=` rules, indented lines, list items (`1.`, `-`,
 * `*`, `(a)`), `Label: value` lines and copyright lines keep their own line.
 */
export function reflow(text: string): string {
  const keeps = (line: string): boolean => !line.trim() || /^(\s|=|\[|\d+\.|[-*•]\s|\([a-z0-9]+\)|[A-Z][\w-]*: |copyright\b|\(c\)|©)/i.test(line);
  const out: string[] = [];
  for (const line of text.split('\n')) {
    const prev = out[out.length - 1];
    if (prev !== undefined && !keeps(line) && prev.trim() && !/^=+$/.test(prev) && !/:$/.test(prev)) out[out.length - 1] = `${prev} ${line}`;
    else out.push(line);
  }
  return out.join('\n');
}
