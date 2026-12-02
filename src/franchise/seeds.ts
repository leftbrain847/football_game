/**
 * Seeds. A franchise has one master seed; every generator derives its own from it and a label
 * (`deriveSeed(seed, 'roster', teamId)`), so adding a new generator never shifts the numbers an old one draws,
 * and one team's roster doesn't depend on the order teams are built in.
 */

/** FNV-1a (32-bit) of the seed and labels: the same in every JavaScript engine. */
export function deriveSeed(seed: number, ...labels: (string | number)[]): number {
  let h = 0x811c9dc5;
  const text = [seed >>> 0, ...labels].join('␟');
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

export const franchiseIdOf = (seed: number): string => `fr_${(seed >>> 0).toString(36)}`;
export const playerIdOf = (n: number): string => `p${String(n).padStart(6, '0')}`;
