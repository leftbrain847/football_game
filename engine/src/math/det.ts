/**
 * Deterministic transcendentals. `Math.sin`, `cos`, `atan2`, `exp` and
 * `hypot` are not required to give the same bits in every JavaScript engine,
 * so a replay on the server (V8) could drift from the browser (V8, JSC,
 * SpiderMonkey). These use only + − × ÷, `Math.sqrt`, `Math.floor` and
 * `Math.round`, which IEEE 754 and the spec pin exactly. Accurate to about
 * 1e-15 over the ranges the sim uses. The engine must not call the `Math`
 * versions (a test enforces it).
 */

const PI = 3.141592653589793;
const HALF_PI = 1.5707963267948966;
/** 2π split in two so `x − k·2π` loses no precision for moderate k. */
const TWO_PI_HI = 6.283185307179586;
const TWO_PI_LO = 2.4492935982947064e-16;
const LN2_HI = 0.6931471803691238;
const LN2_LO = 1.9082149292705877e-10;
const INV_LN2 = 1.4426950408889634;
const SQRT3 = 1.7320508075688772;
/** tan(π/12): above it, atan shifts by π/6 first. */
const TAN_PI_12 = 0.2679491924311227;
const PI_6 = 0.5235987755982989;

/** sin on [−π/2, π/2] (Taylor to x^19). */
function sinCore(x: number): number {
  const x2 = x * x;
  let term = x;
  let sum = x;
  for (let n = 1; n <= 9; n++) {
    term *= -x2 / ((2 * n) * (2 * n + 1));
    sum += term;
  }
  return sum;
}

/** Reduce to [−π, π]. */
function reduce(x: number): number {
  const k = Math.round(x / TWO_PI_HI);
  return x - k * TWO_PI_HI - k * TWO_PI_LO;
}

export function sin(x: number): number {
  if (!Number.isFinite(x)) return Number.NaN;
  let r = reduce(x);
  if (r > HALF_PI) r = PI - r;
  else if (r < -HALF_PI) r = -PI - r;
  return sinCore(r);
}

export function cos(x: number): number {
  return sin(x + HALF_PI);
}

/** atan on [−tan(π/12), tan(π/12)] (series to t^29). */
function atanCore(t: number): number {
  const t2 = t * t;
  let pow = t;
  let sum = t;
  for (let n = 1; n <= 14; n++) {
    pow *= -t2;
    sum += pow / (2 * n + 1);
  }
  return sum;
}

export function atan(x: number): number {
  if (Number.isNaN(x)) return Number.NaN;
  const neg = x < 0;
  let t = neg ? -x : x;
  let base = 0;
  if (t > 1) {
    t = 1 / t;
    base = HALF_PI;
  }
  let shift = 0;
  if (t > TAN_PI_12) {
    t = (t * SQRT3 - 1) / (SQRT3 + t);
    shift = PI_6;
  }
  let a = shift + atanCore(t);
  if (base) a = base - a;
  return neg ? -a : a;
}

export function atan2(y: number, x: number): number {
  if (x > 0) return atan(y / x);
  if (x < 0) return y >= 0 ? atan(y / x) + PI : atan(y / x) - PI;
  if (y > 0) return HALF_PI;
  if (y < 0) return -HALF_PI;
  return 0;
}

/** 2^k for an integer k, built from exact multiplications by powers of two. */
function pow2(k: number): number {
  let result = 1;
  let base = k < 0 ? 0.5 : 2;
  let n = k < 0 ? -k : k;
  while (n > 0) {
    if (n & 1) result *= base;
    base *= base;
    n = Math.floor(n / 2);
  }
  return result;
}

export function exp(x: number): number {
  if (Number.isNaN(x)) return Number.NaN;
  if (x > 709) return Number.POSITIVE_INFINITY;
  if (x < -745) return 0;
  const k = Math.round(x * INV_LN2);
  const r = x - k * LN2_HI - k * LN2_LO;
  let term = 1;
  let sum = 1;
  for (let n = 1; n <= 16; n++) {
    term *= r / n;
    sum += term;
  }
  // Split the scaling so 2^k never overflows or underflows on its own.
  const half = Math.floor(k / 2);
  return sum * pow2(half) * pow2(k - half);
}

export function hypot(x: number, y: number): number {
  return Math.sqrt(x * x + y * y);
}

/** Natural log (x > 0): halve or double into [√½, √2), then 2·atanh((m−1)/(m+1)). */
export function log(x: number): number {
  if (Number.isNaN(x) || x < 0) return Number.NaN;
  if (x === 0) return Number.NEGATIVE_INFINITY;
  if (x === Number.POSITIVE_INFINITY) return x;
  let m = x;
  let e = 0;
  while (m >= Math.SQRT2) {
    m /= 2;
    e++;
  }
  while (m < Math.SQRT1_2) {
    m *= 2;
    e--;
  }
  const s = (m - 1) / (m + 1);
  const s2 = s * s;
  let pow = s;
  let sum = s;
  for (let n = 1; n <= 20; n++) {
    pow *= s2;
    sum += pow / (2 * n + 1);
  }
  return 2 * sum + e * LN2_HI + e * LN2_LO;
}

/** x^y: exact repeated multiplication for small integer y, exp(y·ln x) otherwise. */
export function pow(x: number, y: number): number {
  if (Number.isInteger(y) && Math.abs(y) <= 64) {
    let r = 1;
    for (let i = 0; i < Math.abs(y); i++) r *= x;
    return y < 0 ? 1 / r : r;
  }
  if (x === 0) return y > 0 ? 0 : Number.POSITIVE_INFINITY;
  return exp(y * log(x));
}
