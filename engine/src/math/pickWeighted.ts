/** An item drawn with probability ∝ `weight` (`u` uniform in [0, 1)); uniform when every weight is 0. */
export function pickWeighted<T>(items: T[], weight: (t: T) => number, u: number): T | undefined {
  const total = items.reduce((s, t) => s + weight(t), 0);
  if (total <= 0) return items[Math.floor(u * items.length)];
  let acc = 0;
  for (const t of items) {
    acc += weight(t);
    if (u * total < acc) return t;
  }
  return items[items.length - 1];
}
