/** Recursive partial: every nested field optional, arrays replaced wholesale. */
export type DeepPartial<T> = T extends readonly (infer _U)[]
  ? T
  : T extends object
    ? { [K in keyof T]?: DeepPartial<T[K]> }
    : T;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A nested object holding `value` at a dotted `path` (`'a.b'` → `{ a: { b: value } }`). */
export function atPath(path: string, value: unknown): Record<string, unknown> {
  return path
    .split('.')
    .reduceRight<unknown>((inner, key) => ({ [key]: inner }), value) as Record<string, unknown>;
}

/**
 * Deep-merge `overrides` onto `base` without mutating either. Plain objects
 * merge key by key; arrays and primitives replace. `undefined` is ignored.
 */
export function deepMerge<T>(base: T, ...overrides: NoInfer<DeepPartial<T> | undefined>[]): T {
  let result: unknown = base;
  for (const override of overrides) {
    if (override !== undefined) result = mergeValue(result, override);
  }
  return result as T;
}

function mergeValue(base: unknown, override: unknown): unknown {
  if (override === undefined) return base;
  if (!isPlainObject(base) || !isPlainObject(override)) return override;
  const out: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(override)) {
    out[key] = mergeValue(base[key], value);
  }
  return out;
}
